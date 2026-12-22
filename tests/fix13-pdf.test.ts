/* Faults of 1.3 in the PDF tools: details left in JPEG 2000 pictures, passwords drawn in clear, bookmarks that lost their
   look, files dropped by Pages per sheet, frames lost round shaped answers, headings read from hidden layers. */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import fs from 'fs';
import { PDFDocument, PDFName, PDFDict, PDFNumber, PDFString, PDFHexString, PDFArray, PDFRawStream, StandardFonts, rgb, decodePDFRawStream, type PDFField } from 'pdf-lib';
import { fillForm } from '../src/core/pages-tools';
import { flattenForms } from '../src/core/pages-more';
import { stripJp2Meta } from '../src/formats/photo-meta';
import { secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';
import { editableMarks, saveMarks } from '../src/tools/_bookmarks';
import type { ToolContext } from '../src/tools/types';
import { nodeRenderer } from './helpers/node-pdfium';

/* a 24 by 24 picture in colour, with "Camera 12345" as its comment */
const JP2 = new Uint8Array(Buffer.from('AAAADGpQICANCocKAAAAFGZ0eXBqcDIgAAAAAGpwMiAAAAAtanAyaAAAABZpaGRyAAAAGAAAABgAAwcHAAAAAAAPY29scgEAAAAAABAAAAGranAyY/9P/1EALwAAAAAAGAAAABgAAAAAAAAAAAAAABgAAAAYAAAAAAAAAAAAAwcBAQcBAQcBAf9SAAwAAAABAAQEBAAB/1wAEEBASEhQSEhQSEhQSEhQ/2QAEAABQ2FtZXJhIDEyMzQ1/5AACgAAAAABPAAB/5PfgDAJQLjXdH/fgCgGkVs5R9+AKAd/+dCWwHwhAAh/oD4QgAh/w+oEh9QHD7QICi3/fwotvwdfw+oDABWS5qH1AgAMvTZBx9oPH2hEfgFAE2U/wqf5fxg8fguDIeoHGUTRVvb/N3aLP8HzhAAsX9CfoPnBgDZJR8/AUn4CcfgKgFCMrGJTD11xvTWhcC5Q5IO/WoR/KUnk/UP9hiNc7KXS9jrjzdjH3y2UpxTyGBIlIA7QXipupEut1x7uf8D5A4BLJfXxNfaDoHyBwIQgKj62V+DPwH5+BBH4CgCLbOwaD96Ii2hp2GRHlNqg13tLDAzpOqDhhucqZm8ve1sNQ27oNsBYn2v3+J5NAudhzvwzh/ItnZ+N+zkI/Cl7kLwss3vRbHkn+iQXKvy6LKXyzP/Z', 'base64'));
const N = PDFName.of, latin = (b: Uint8Array) => Buffer.from(b).toString('latin1'), join = (...p: Uint8Array[]) => new Uint8Array(Buffer.concat(p));
const box = (type: string, body: Uint8Array | string) => { const b = Buffer.from(body as string, 'latin1'), h = Buffer.alloc(8); h.writeUInt32BE(b.length + 8); h.write(type, 4, 'latin1'); return join(h, b); };
const uuid = (what: string) => box('uuid', `\xbe\x7a\xcf\xcb\x97\xa9\x42\xe8\x9c\x71\x99\x94\x91\xe3\xaf\xac${what}`);
const at = Buffer.from(JP2).indexOf('jp2c', 0, 'latin1') - 4;
const head = JP2.subarray(0, at), code = JP2.subarray(at), bare = JP2.subarray(at + 8);

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

const withPicture = async (b: Uint8Array, wrap = false) => {
  const d = await PDFDocument.create(), p = d.addPage([48, 48]);
  const dict = { Type: 'XObject', Subtype: 'Image', Width: 24, Height: 24, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 };
  const s = wrap ? d.context.flateStream(b, { ...dict }) : d.context.stream(b, { ...dict, Filter: 'JPXDecode' });
  if (wrap) s.dict.set(N('Filter'), d.context.obj(['FlateDecode', 'JPXDecode']));
  p.node.setXObject(N('Im'), d.context.register(s));
  p.node.set(N('Contents'), d.context.register(d.context.stream('48 0 0 48 0 0 cm /Im Do')));
  return d.save();
};
const pixels = (bytes: Uint8Array) => (nodeRenderer() as { withDoc: Function; pixels: Function }).withDoc(bytes, async (e: unknown, doc: unknown) => {
  const r = await (nodeRenderer() as { pixels: Function }).pixels(e, doc, 0, 1);
  return Buffer.from(r.data).toString('base64');
}) as Promise<string>;

describe('Secure Export and JPEG 2000 pictures', () => {
  it('takes XMP, EXIF, xml and links out, blanks comments, and the picture draws the same', async () => {
    const asoc = box('asoc', join(box('lbl ', 'gml.data'), box('xml ', '<gml>SECRET</gml>')));
    const dirty = join(head, uuid('<x:xmpmeta>SECRET</x:xmpmeta>'), box('xml ', '<a>SECRET</a>'), asoc, code, box('uinf', box('url ', 'SECRET')));
    for (const wrap of [false, true]) {
      const before = await withPicture(dirty, wrap), { out, removed, left } = await secureClean(before, { ...CLEAN_DEFAULTS });
      const pic = (await PDFDocument.load(out)).context.enumerateIndirectObjects().map(([, o]) => o).find(o => o instanceof PDFRawStream && o.dict.get(N('Subtype')) === N('Image')) as PDFRawStream;
      expect(pic.dict.get(N('Filter'))).toBe(N('JPXDecode'));
      expect(pic.contents.length).toBe(JP2.length);
      expect(latin(pic.contents)).not.toMatch(/SECRET|Camera/);
      expect(removed.join()).toMatch(/Camera details in 1 photo/);
      expect(left).toEqual([]);
      const seen = await pixels(before);
      expect(new Set(Buffer.from(seen, 'base64')).size).toBeGreaterThan(20);
      expect(await pixels(out)).toBe(seen);
    }
  });
  it('a bare codestream loses its comment only', () => {
    const r = stripJp2Meta(bare);
    expect(r.sure).toBe(true);
    expect(r.out.length).toBe(bare.length);
    expect(latin(r.out)).toBe(latin(bare).replace('Camera 12345', ' '.repeat(12)));
    expect(stripJp2Meta(r.out).out).toBe(r.out);
  });
  it('one that cannot be followed is left byte for byte, and said', async () => {
    const long = join(head, Uint8Array.of(0, 0, 9, 9), Buffer.from('uuidSECRET'), code);
    const places = join(head, uuid('SECRET'), box('ftbl', ''), code);
    for (const bad of [long, JP2.subarray(0, 40), Uint8Array.of(1, 2, 3), bare.subarray(0, 30), new Uint8Array(0)]) expect(stripJp2Meta(bad)).toEqual({ out: bad, sure: false });
    expect(latin(stripJp2Meta(places).out)).toContain('SECRET');
    expect(stripJp2Meta(places).sure).toBe(false);
    const { left, out } = await secureClean(await withPicture(long), { ...CLEAN_DEFAULTS });
    expect(left.join()).toMatch(/JPEG 2000 picture that could not be read through/);
    expect((await PDFDocument.load(out)).context.enumerateIndirectObjects().some(([, o]) => o instanceof PDFRawStream && Buffer.from(o.contents).equals(Buffer.from(long)))).toBe(true);
  });
  it('never fails or changes the length of the picture data, whatever byte is damaged', () => {
    for (let i = 0; i < JP2.length; i++) for (const v of [0, 1, 0x64, 0xff]) {
      const b = JP2.slice(); b[i] = v;
      const r = stripJp2Meta(b);
      if (r.out !== b) expect(r.out.length).toBeLessThanOrEqual(b.length);
      if (r.out.length === b.length) { const changed = [...b.keys()].filter(k => r.out[k] !== b[k]); expect(changed.every(k => r.out[k] === 0x20)).toBe(true); expect(changed.length).toBeLessThan(40); }
    }
  });
});

const ops = (f: PDFField) => latin(decodePDFRawStream(f.acroField.getWidgets()[0].dict.lookup(N('AP'), PDFDict).lookup(N('N')) as PDFRawStream).decode());
const hexOf = (s: string) => Buffer.from(s, 'latin1').toString('hex').toUpperCase();
const words = (bytes: Uint8Array) => (nodeRenderer() as { withDoc: Function }).withDoc(bytes, async (e: { getPageTextRuns: Function }, doc: { pages: unknown[] }) =>
  (await e.getPageTextRuns(doc, doc.pages[0]).toPromise()).runs.map((r: { text: string }) => r.text).join(' ')) as Promise<string>;

describe('password fields', () => {
  const form = async () => { const d = await PDFDocument.create(), f = d.getForm().createTextField('pw'); f.addToPage(d.addPage([300, 200]), { x: 20, y: 20, width: 200, height: 24 }); f.enablePassword(); return d.save(); };
  it('filled: drawn as stars, the answer itself kept', async () => {
    for (const v of ['secret', 'গোপন']) {
      const r = await fillForm(await form(), { pw: v }), d = await PDFDocument.load(r.bytes), f = d.getForm().getTextField('pw');
      expect(f.getText()).toBe(v);
      expect(ops(f)).toContain(hexOf('*'.repeat(v.length)));
      expect(ops(f)).not.toContain(hexOf('secret'));
      expect((await words((await flattenForms(r.bytes)).bytes)).trim()).toBe('*'.repeat(v.length));
    }
  });
  it('flattened: one another program drew in clear becomes stars', async () => {
    const d = await PDFDocument.load(await form()), f = d.getForm().getTextField('pw');
    f.setText('secret'); f.updateAppearances(await d.embedFont(StandardFonts.Helvetica));
    const bytes = await d.save();
    expect(await words(bytes)).not.toContain('*');
    expect((await words((await flattenForms(bytes)).bytes)).trim()).toBe('******');
  });
});

describe('frames of fields drawn again', () => {
  const form = async (change: (d: PDFDocument, w: PDFDict) => void) => {
    const d = await PDFDocument.create(), f = d.getForm().createTextField('a');
    f.addToPage(d.addPage([300, 200]), { x: 20, y: 20, width: 200, height: 30, borderColor: rgb(1, 0, 0), backgroundColor: rgb(0.8, 1, 0.8), borderWidth: 2 });
    change(d, f.acroField.getWidgets()[0].dict);
    return d.save({ updateFieldAppearances: false });
  };
  const after = async (b: Uint8Array, v: string) => { const d = await PDFDocument.load((await fillForm(b, { a: v })).bytes); return ops(d.getForm().getTextField('a')); };
  it('a border colour with no width said is 1 pt wide, or as /Border says', async () => {
    for (const v of ['আমার বাংলা', 'مرحبا', 'Hello']) {
      expect(await after(await form((_, w) => w.delete(N('BS'))), v)).toMatch(/1 0 0 RG\s+1 w/);
      expect(await after(await form((d, w) => { w.delete(N('BS')); w.set(N('Border'), d.context.obj([0, 0, 3])); }), v)).toMatch(/1 0 0 RG\s+3 w/);
    }
  });
  it('a frame that is only in the old drawing stays, the old answer does not', async () => {
    const drawn = (frame: string) => form((d, w) => {
      w.delete(N('BS')); w.delete(N('MK'));
      w.set(N('AP'), d.context.obj({ N: d.context.register(d.context.stream(`${frame} /Tx BMC q BT /Helv 9 Tf (OLD) Tj ET Q EMC`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 202, 32] })) }));
    });
    for (const v of ['আমার বাংলা', 'مرحبا', 'Hello']) {
      const s = await after(await drawn('q 0.9 g 0 0 202 32 re f 0 0 1 RG 1 1 200 30 re S'), v);
      expect(s).toMatch(/^q\s+q 0.9 g 0 0 202 32 re f 0 0 1 RG 1 1 200 30 re S\s+Q\s+Q/);
      expect(s).not.toContain('OLD');
      expect(s.match(/\/Tx BMC/g)).toHaveLength(1);
      expect(await after(await drawn('BT (OLD) Tj ET 0 0 9 9 re f'), v)).not.toContain('OLD');
    }
  });
});

describe('Edit bookmarks', () => {
  const book = async () => {
    const d = await PDFDocument.create(), ps = [0, 1, 2].map(() => d.addPage([200, 200])), c = d.context;
    const [root, a, a1, b, js, web] = Array.from({ length: 6 }, () => c.nextRef());
    c.assign(root, c.obj({ Type: 'Outlines', First: a, Last: web, Count: 5 }));
    c.assign(a, c.obj({ Title: PDFString.of('A'), Parent: root, Next: b, First: a1, Last: a1, Count: 1, C: [1, 0, 0], F: 2, Dest: PDFString.of('chapter') }));
    c.assign(a1, c.obj({ Title: PDFString.of('A1'), Parent: a, F: 1, Dest: [ps[1].ref, 'XYZ', 10, 150, 2] }));
    c.assign(b, c.obj({ Title: PDFString.of('B'), Parent: root, Prev: a, Next: js, C: [0, 0, 1], A: { S: 'GoTo', D: [ps[2].ref, 'FitH', 90] } }));
    c.assign(js, c.obj({ Title: PDFString.of('Other'), Parent: root, Prev: b, Next: web, A: { S: 'GoToR', F: PDFString.of('other.pdf'), D: [3, 'Fit'] } }));
    c.assign(web, c.obj({ Title: PDFString.of('Web'), Parent: root, Prev: js, A: { S: 'URI', URI: PDFString.of('https://example.com') } }));
    d.catalog.set(N('Outlines'), root);
    d.catalog.set(N('Names'), c.obj({ Dests: { Names: [PDFString.of('chapter'), [ps[0].ref, 'Fit']] } }));
    return d.save();
  };
  const items = async (bytes: Uint8Array) => {
    const d = await PDFDocument.load(bytes), out: Record<string, Record<string, string>> = {};
    const walk = (p: PDFDict) => { for (let i = p.lookup(N('First')); i instanceof PDFDict; i = i.lookup(N('Next'))) { const e: Record<string, string> = {}; for (const k of ['C', 'F', 'Count', 'Dest', 'A']) { const v = i.lookup(N(k)); if (v) e[k] = v.toString().replace(/\s+/g, ' '); } out[(i.lookup(N('Title')) as PDFHexString).decodeText()] = e; walk(i); } };
    walk(d.catalog.lookup(N('Outlines'), PDFDict));
    return { out, pages: d.getPages().map(p => p.ref.toString()) };
  };
  it('keeps the colour, style, open state, places and actions of the bookmarks it keeps', async () => {
    const src = await book(), marks = await editableMarks(src), before = (await items(src)).out;
    expect(marks.map(m => [m.title, m.page, m.level, m.opens])).toEqual([['A', 0, 0, undefined], ['A1', 1, 1, undefined], ['B', 2, 0, undefined], ['Other', -1, 0, 'An action'], ['Web', -1, 0, 'https://example.com']]);
    marks[0].title = 'Renamed';
    marks.push({ title: 'New', page: 1, level: 0 });
    const { out, pages } = await items(await saveMarks(src, marks));
    const { A, ...rest } = before;
    expect(out).toMatchObject({ Renamed: A, ...rest });
    expect(out.New.Dest).toBe(`[ ${pages[1]} /Fit ]`);
  });
  it('one given another page opens that page and keeps its look; a closed one stays closed', async () => {
    const d = await PDFDocument.load(await book()), a = d.catalog.lookup(N('Outlines'), PDFDict).lookup(N('First'), PDFDict);
    a.set(N('Count'), PDFNumber.of(-1));
    const src = await d.save(), marks = await editableMarks(src);
    marks[0].page = 2; marks.splice(2, 1);
    const { out, pages } = await items(await saveMarks(src, marks));
    expect(out.A).toEqual({ C: '[ 1 0 0 ]', F: '2', Count: '-1', Dest: `[ ${pages[2]} /Fit ]` });
    expect(Object.keys(out)).toEqual(['A', 'A1', 'Other', 'Web']);
    expect((await PDFDocument.load(await saveMarks(src, []))).catalog.has(N('Outlines'))).toBe(false);
  });
});

describe('Pages per sheet and Table of contents', () => {
  it('Pages per sheet keeps the attached files', async () => {
    const d = await PDFDocument.create(); for (let i = 0; i < 2; i++) d.addPage([200, 200]).drawText('x');
    await d.attach(new TextEncoder().encode('hello'), 'notes.txt', { mimeType: 'text/plain' });
    const bytes = await d.save(); let made: Uint8Array | undefined;
    const { run } = await import('../src/tools/organize/n-up');
    await run({ docId: 'a', controller: { current: () => ({ bytes, pageCount: 2 }) }, docName: () => 'a.pdf', toast: vi.fn(), form: async () => ({ n: '2', paper: 'a4', order: 'row', margin: 18, border: true }), openAsNew: async (_n: string, b: Uint8Array) => { made = b; } } as unknown as ToolContext);
    const names = (await PDFDocument.load(made!)).catalog.lookup(N('Names'), PDFDict).lookup(N('EmbeddedFiles'), PDFDict).lookup(N('Names'), PDFArray);
    expect((names.lookup(0) as PDFHexString).decodeText()).toBe('notes.txt');
    const file = names.lookup(1, PDFDict).lookup(N('EF'), PDFDict).lookup(N('F')) as PDFRawStream;
    expect(latin(decodePDFRawStream(file).decode())).toBe('hello');
  });
  it('headings on a hidden layer are not listed', async () => {
    const d = await PDFDocument.create(), p = d.addPage([400, 400]), c = d.context, font = await d.embedFont(StandardFonts.Helvetica);
    const layer = (name: string) => c.register(c.obj({ Type: 'OCG', Name: PDFString.of(name) })), off = layer('off'), on = layer('on');
    p.node.setFontDictionary(N('F1'), font.ref);
    p.node.Resources()!.set(N('Properties'), c.obj({ L0: off, L1: on }));
    p.node.set(N('Contents'), c.register(c.stream('/OC /L0 BDC BT /F1 24 Tf 20 350 Td (Secret heading) Tj ET EMC /OC /L1 BDC BT /F1 24 Tf 20 300 Td (Shown heading) Tj ET EMC BT /F1 10 Tf 20 250 Td (Body text that is much longer than the headings on this page are) Tj ET')));
    d.catalog.set(N('OCProperties'), c.obj({ OCGs: [off, on], D: { OFF: [off], ON: [on] } }));
    const bytes = await d.save(); let titles = '';
    const { run } = await import('../src/tools/edit/toc');
    await run({ docId: 'a', renderer: nodeRenderer(), controller: { current: () => ({ bytes, pageCount: 1 }), apply: async (_i: string, op: { run(b: Uint8Array): Promise<Uint8Array> }) => {
      titles = (await words(await op.run(bytes))).replace(/\s/g, ''); } }, toast: vi.fn(), form: async () => ({ title: 'Contents', depth: '2' }) } as unknown as ToolContext);
    expect(titles).toContain('Shownheading');
    expect(titles).not.toContain('Secret');
  });
});
