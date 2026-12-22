// @vitest-environment happy-dom
// Found by testing 1.3.0's PDF tools: photos with an orientation, links on pages next to deleted ones, lists with codes,
// overlays on turned pages.
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, degrees } from 'pdf-lib';
import { deletePages } from '../src/core/ops';
import { fillForm } from '../src/core/pages-tools';
import { flattenForms, overlay, addPicture } from '../src/core/pages-more';
import { fieldsOf } from '../src/forms/model';
import { streamText } from '../src/core/content';

const N = (s: string) => PDFName.of(s);

describe('Remove pages next to a link with a frame', () => {
  const file = async (border?: number[]) => {
    const d = await PDFDocument.create(), a = d.addPage(), b = d.addPage(); d.addPage();
    const link = d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 90, 30], Dest: [b.ref, 'Fit'], ...(border ? { Border: border } : {}) }));
    a.node.set(N('Annots'), d.context.obj([link])); return d.save();
  };
  const left = async (bytes: Uint8Array) => { const d = await PDFDocument.load(await deletePages([1]).run(bytes, undefined as never)); return (d.getPage(0).node.lookup(N('Annots')) as PDFArray | undefined)?.lookup(0) as PDFDict | undefined; };
  it('the frame stays, opening nothing; a link without one goes', async () => {
    for (const b of [undefined, [0, 0, 1]]) { const a = await left(await file(b)); expect(a?.get(N('Rect'))).toBeTruthy(); expect(a?.has(N('Dest'))).toBe(false); }
    expect(await left(await file([0, 0, 0]))).toBeUndefined();
  });
});

describe('a list that keeps codes', () => {
  const file = async (v?: string) => {
    const d = await PDFDocument.create(), p = d.addPage(), f = d.getForm().createDropdown('City'); f.setOptions(['x']); f.addToPage(p, { x: 10, y: 10, width: 200, height: 20 });
    f.acroField.dict.set(N('Opt'), d.context.obj([[PDFString.of('mtl'), PDFHexString.fromText('Montréal')], [PDFString.of('ott'), PDFString.of('Ottawa')]]));
    if (v) f.acroField.dict.set(N('V'), PDFString.of(v)); return d.save();
  };
  const kept = async (b: Uint8Array) => (((await PDFDocument.load(b)).getForm().getDropdown('City').acroField.dict.lookup(N('V'))) as PDFString).decodeText();
  const shown = async (b: Uint8Array) => { const d = await PDFDocument.load(b), w = d.getForm().getDropdown('City').acroField.getWidgets()[0]; return streamText(d, (w.dict.lookup(N('AP')) as PDFDict).lookup(N('N')) as never); };
  it('is filled by its words or its code; the file keeps the code and shows the words', async () => {
    for (const v of ['Montréal', 'mtl']) { const r = await fillForm(await file(), { City: v }); expect([r.changed, r.skipped]).toEqual([1, []]); expect(await kept(r.bytes)).toBe('mtl'); expect((await shown(r.bytes)).toUpperCase()).toContain(Buffer.from('Montr').toString('hex').toUpperCase()); }
  });
  it('a code already there reads as its words, and saving it untouched changes nothing', async () => {
    const b = await file('ott'); expect(fieldsOf(await PDFDocument.load(b))[0].value).toBe('Ottawa');
    const r = await fillForm(b, { City: 'Ottawa' }); expect([r.changed, r.skipped]).toEqual([0, []]); expect(await kept(r.bytes)).toBe('ott');
    expect((await flattenForms(b)).left).toEqual([]);
  });
  it('a list without codes is as before', async () => {
    const d = await PDFDocument.create(), f = d.getForm().createDropdown('City'); f.setOptions(['A', 'B']); f.addToPage(d.addPage());
    const r = await fillForm(await d.save(), { City: 'B' }); expect(await kept(r.bytes)).toBe('B');
  });
});

/** A JPEG header with an EXIF orientation: enough for what pdf-lib reads of it. */
const jpeg = (turn: number) => Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0,
  0xff, 0xc0, 0, 17, 8, 0, 100, 0, 200, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 0xff, 0xda, 0, 12, 3, 1, 0, 2, 0, 3, 0, 0, 0x3f, 0, 1, 2, 0xff, 0xd9);

/** Where the unit square's corner points land, through every cm of the page's last stream. */
const corners = async (bytes: Uint8Array) => {
  const d = await PDFDocument.load(bytes), text = streamText(d, d.getPage(0).node.lookup(N('Contents')) as never);
  let m = [1, 0, 0, 1, 0, 0];
  for (const x of text.matchAll(/((?:-?[\d.e-]+\s+){6})cm/g)) { const [a, b, c, e, f, g] = x[1].trim().split(/\s+/).map(Number), [A, B, C, D, E, F] = m; m = [a * A + b * C, a * B + b * D, c * A + e * C, c * B + e * D, f * A + g * C + E, f * B + g * D + F]; }
  const at = (u: number, v: number) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]].map(Math.round);
  return { m, bl: at(0, 0), tl: at(0, 1) };
};

it('Add picture: a photo stands the way up its orientation says, without its EXIF', async () => {
  const d = await PDFDocument.create(); d.addPage([400, 400]);
  const put = async (turn: number) => addPicture(await d.save(), jpeg(turn), 'jpg', { pages: [0], spot: 'bottom-left', widthShare: 0.25, opacity: 1, margin: 0 });
  /* stored 200 x 100: as it is 100 x 50, on its side 100 x 200, with the stored top at the right */
  expect((await corners(await put(1))).tl).toEqual([0, 50]);
  const six = await corners(await put(6)); expect([six.bl, six.tl]).toEqual([[0, 200], [100, 200]]);
  expect(Buffer.from(await put(6)).includes('Exif')).toBe(false);
});

it('Overlay stands upright on a page shown turned', async () => {
  const over = await PDFDocument.create(); over.addPage([600, 400]).drawText('x');
  for (const [turn, size] of [[0, [600, 400]], [90, [400, 600]], [180, [600, 400]], [270, [400, 600]]] as [number, [number, number]][]) {
    const d = await PDFDocument.create(), p = d.addPage(size); p.drawText('y'); p.setRotation(degrees(turn));
    const out = await PDFDocument.load(await overlay(await d.save(), await over.save(), { behind: false, matchPages: false, opacity: 1 }));
    const all = out.getPage(0).node.lookup(N('Contents')) as PDFArray, text = streamText(out, all.lookup(all.size() - 1) as never);
    let m = [1, 0, 0, 1, 0, 0]; for (const x of text.matchAll(/((?:-?[\d.e-]+\s+){6})cm/g)) { const [a, b, c, e, f, g] = x[1].trim().split(/\s+/).map(Number), [A, B, C, D, E, F] = m; m = [a * A + b * C, a * B + b * D, c * A + e * C, c * B + e * D, f * A + g * C + E, f * B + g * D + F]; }
    /* the overlay's right (1, 0) must be the shown page's right, which on a page turned by R is R anticlockwise on paper */
    expect([Math.round(m[0]) + 0, Math.round(m[1]) + 0]).toEqual([Math.round(Math.cos(turn * Math.PI / 180)) + 0, Math.round(Math.sin(turn * Math.PI / 180)) + 0]);
    /* and it covers the whole page */
    const xs = [m[4], m[0] * 600 + m[4], m[2] * 400 + m[4], m[0] * 600 + m[2] * 400 + m[4]], ys = [m[5], m[1] * 600 + m[5], m[3] * 400 + m[5], m[1] * 600 + m[3] * 400 + m[5]];
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(v => Math.round(v) + 0)).toEqual([0, size[0], 0, size[1]]);
  }
});

it('pictures decoded for Compress and Extract images leave the EXIF orientation out', () => {
  for (const f of ['compress', 'extract-images']) expect(readFileSync(`src/tools/optimize/${f}.ts`, 'utf8')).toMatch(/createImageBitmap\(new Blob\(\[stripJpegMeta\(/);
  void vi;
});
