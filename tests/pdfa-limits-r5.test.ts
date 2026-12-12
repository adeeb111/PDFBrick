// @vitest-environment happy-dom
// The PDF/A copy is never called clean while veraPDF fails it (R5B-06). What can be put right without changing the look
// is (a pop-up's F without the Print flag, a picture's metadata that is not XMP, LZW in streams and inline pictures);
// what cannot is reported (a CMYK transparency group, a string, name or integer past PDF/A's limits, q nested past 28,
// an operator PDF does not have). A form's /DR font that no content uses is not reported as not embedded (R5B-07).
// Each case was checked with veraPDF 1.28 (PDF/A-2B): compliant where the list is empty, failing where it is not.
import { it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { join } from 'path';
import { PDFDocument, PDFName, PDFNumber, PDFString, PDFArray, PDFDict, PDFRawStream, decodePDFRawStream, StandardFonts } from 'pdf-lib';
import { makePdfa } from '../src/tools/convert/pdfa';
import { lzwDecode } from '../src/tools/convert/pdfa-limits';
import { fillForm } from '../src/core/pages-tools';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});
/* set PDFA_OUT to a folder to keep each copy (for veraPDF) */
const keep = (name: string, b: Uint8Array) => { if (process.env.PDFA_OUT) fs.writeFileSync(join(process.env.PDFA_OUT, `${name}.pdfa.pdf`), b); };

const base = async () => { const d = await PDFDocument.create(); const p = d.addPage([300, 300]); p.drawRectangle({ x: 20, y: 20, width: 100, height: 50 }); return d; };
const addContent = (doc: PDFDocument, ops: Uint8Array | string, res?: Record<string, Record<string, unknown>>) => {
  const p = doc.getPage(0), s = doc.context.flateStream(typeof ops === 'string' ? Uint8Array.from(ops, c => c.charCodeAt(0)) : ops);
  const c = p.node.lookup(PDFName.of('Contents'));
  const arr = c instanceof PDFArray ? c : doc.context.obj([p.node.get(PDFName.of('Contents'))!]);
  arr.push(doc.context.register(s)); p.node.set(PDFName.of('Contents'), arr);
  if (res) { const r = p.node.Resources()!; for (const [k, v] of Object.entries(res)) { let d = r.lookup(PDFName.of(k)) as PDFDict | undefined; if (!d) { d = doc.context.obj({}); r.set(PDFName.of(k), d); } for (const [k2, v2] of Object.entries(v)) d.set(PDFName.of(k2), v2 as never); } }
};
const annot = (doc: PDFDocument, d: Record<string, unknown>) => { const p = doc.getPage(0); const a = doc.context.register(doc.context.obj({ Type: 'Annot', Rect: [50, 50, 70, 70], F: 4, ...d } as never)); const ar = p.node.lookup(PDFName.of('Annots')); if (ar instanceof PDFArray) ar.push(a); else p.node.set(PDFName.of('Annots'), doc.context.obj([a])); };
/* the example in ISO 32000-1 7.4.4.2: "-----A---B" */
const LZW = [0x80, 0x0b, 0x60, 0x50, 0x22, 0x0c, 0x0c, 0x85, 0x01];
const run = async (name: string, d: PDFDocument) => { const r = await makePdfa(await d.save(), name); keep(name, r.out); return r; };

it('reads PDF LZW (the standard\'s example)', () => {
  const r = lzwDecode(Uint8Array.from(LZW));
  expect(new TextDecoder().decode(r!.out)).toBe('-----A---B');
  expect(r!.used).toBe(LZW.length);
});

it('a pop-up written with F 0 loses the F and the copy is clean; a hidden one is reported', async () => {
  const d = await base(); annot(d, { Subtype: 'Popup', F: 0 });
  const r = await run('popup', d);
  expect(r.problems).toEqual([]);
  const a = (await PDFDocument.load(r.out)).getPage(0).node.lookup(PDFName.of('Annots'), PDFArray).lookup(0, PDFDict);
  expect(a.get(PDFName.of('F'))).toBeUndefined();
  const h = await base(); annot(h, { Subtype: 'Popup', F: 2 });
  expect((await run('popup-hidden', h)).problems.join(' ')).toMatch(/hidden/);
});

it('a picture\'s metadata that is not XMP is taken out; proper XMP is kept', async () => {
  for (const [name, xml, kept] of [['bad-img-metadata', '<x:xmpmeta><not closed', false],
    ['good-img-metadata', '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:format>image/png</dc:format></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>', true]] as const) {
    const d = await base();
    const m = d.context.register(d.context.stream(new TextEncoder().encode(xml), { Type: 'Metadata', Subtype: 'XML' }));
    const im = d.context.register(d.context.stream(new Uint8Array([0, 255, 0, 255]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 2, ColorSpace: 'DeviceGray', BitsPerComponent: 8, Metadata: m }));
    addContent(d, 'q 20 0 0 20 200 200 cm /ImR5 Do Q', { XObject: { ImR5: im } });
    const r = await run(name, d);
    expect(r.problems, name).toEqual([]);
    const img = (await PDFDocument.load(r.out)).context.enumerateIndirectObjects().map(([, o]) => o).find(o => o instanceof PDFRawStream && String(o.dict.get(PDFName.of('Subtype'))) === '/Image') as PDFRawStream;
    expect(!!img.dict.get(PDFName.of('Metadata')), name).toBe(kept);
  }
}, 30_000);

it('an inline picture packed with LZW is packed with Flate instead, the same pixels', async () => {
  const d = await base();
  const head = Uint8Array.from('q 50 0 0 20 100 100 cm BI /W 5 /H 2 /CS /G /BPC 8 /F /LZW ID ', c => c.charCodeAt(0)), tail = Uint8Array.from(' EI 0 g 1 1 m 2 2 l S Q', c => c.charCodeAt(0));
  addContent(d, new Uint8Array([...head, ...LZW, ...tail]));
  const r = await run('inline-lzw', d);
  expect(r.problems).toEqual([]);
  const doc = await PDFDocument.load(r.out), c = doc.getPage(0).node.lookup(PDFName.of('Contents'), PDFArray);
  const s = new TextDecoder('latin1').decode(decodePDFRawStream(c.lookup(c.size() - 1) as PDFRawStream).decode());
  expect(s).toMatch(/BI .*\/F \[\/AHx \/Fl\] ID\n[0-9a-f]+>\nEI 0 g 1 1 m 2 2 l S Q/s);
  expect(s).not.toMatch(/LZW/);
  const hex = /ID\n([0-9a-f]+)>/.exec(s)![1], { unzlibSync } = await import('fflate');
  expect(new TextDecoder().decode(unzlibSync(Uint8Array.from(hex.match(/../g)!, h => parseInt(h, 16))))).toBe('-----A---B');
});

it('a stream packed with LZW is packed with Flate instead', async () => {
  const d = await base();
  const s = d.context.register(d.context.stream(Uint8Array.from(LZW), { Filter: 'LZWDecode' }));
  d.catalog.set(PDFName.of('PieceInfoR5'), s);
  const r = await run('stream-lzw', d);
  expect(r.problems).toEqual([]);
  const st = (await PDFDocument.load(r.out)).catalog.lookup(PDFName.of('PieceInfoR5')) as PDFRawStream;
  expect(String(st.dict.get(PDFName.of('Filter')))).toBe('/FlateDecode');
  expect(new TextDecoder().decode(decodePDFRawStream(st).decode())).toBe('-----A---B');
});

it('what cannot be put right is reported, so the copy is not named PDF/A', async () => {
  const cases: [string, (d: PDFDocument) => void, RegExp][] = [
    ['page-group-cmyk', d => d.getPage(0).node.set(PDFName.of('Group'), d.context.obj({ S: 'Transparency', CS: 'DeviceCMYK' })), /CMYK/],
    ['long-string', d => annot(d, { Subtype: 'Square', Contents: PDFString.of('x'.repeat(40000)), AP: d.context.obj({ N: d.context.register(d.context.stream(new Uint8Array(0), { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 20, 20] })) }) }), /32,767/],
    ['long-name', d => { const n = 'G' + 'a'.repeat(200); addContent(d, `/${n} gs`, { ExtGState: { [n]: d.context.register(d.context.obj({ Type: 'ExtGState', CA: 1 })) } }); }, /127/],
    ['big-int', d => d.getPage(0).node.set(PDFName.of('PieceInfoX'), PDFNumber.of(3000000000)), /numbers/],
    ['q-depth', d => addContent(d, 'q '.repeat(40) + 'Q '.repeat(40)), /28/],
    ['unknown-op', d => addContent(d, 'q 1 0 0 1 0 0 cm 5 zzfoo Q'), /does not define/],
  ];
  for (const [name, add, msg] of cases) {
    const d = await base(); add(d);
    const r = await run(name, d);
    expect(r.problems.join(' '), name).toMatch(msg);
  }
  /* (q nested 28 deep is allowed, and marked content with true in its properties has no unknown operator) */
  const ok = await base(); addContent(ok, 'q '.repeat(28) + 'Q '.repeat(28) + '/Span <</MCID 0 /X true>> BDC EMC');
  expect((await run('limits-ok', ok)).problems).toEqual([]);
}, 60_000);

it('a filled form whose words use an embedded font is not said to have Helvetica not embedded (R5B-07)', async () => {
  const d = await PDFDocument.create(); const p = d.addPage([300, 300]);
  d.getForm().createTextField('name').addToPage(p, { x: 20, y: 200, width: 200, height: 24 });
  const filled = await fillForm(await d.save(), { name: 'مرحبا أحمد' });
  const r = await makePdfa(filled.bytes, 'form');
  keep('form-filled-arabic', r.out);
  expect(r.problems.join(' ')).not.toMatch(/Helvetica/);
  /* a font that content does use is still reported */
  const s = await PDFDocument.create(); s.addPage([300, 300]).drawText('Hello', { font: await s.embedFont(StandardFonts.Helvetica), x: 20, y: 200 });
  expect((await makePdfa(await s.save(), 'std')).problems.join(' ')).toMatch(/Helvetica/);
}, 60_000);

/* R5R-05: a picture asked to be smoothed (inline /I true, or Interpolate true in its dictionary) and a PostScript
   drawing were named PDF/A, yet veraPDF fails them (6.2.8-3, 6.2.9-3): they are put right, and veraPDF passes the
   copies. R5R-12: the document's own scripts (/Names /JavaScript) are taken out, objects and all. */
const contentOf = async (out: Uint8Array) => {
  const doc = await PDFDocument.load(out), c = doc.getPage(0).node.lookup(PDFName.of('Contents'), PDFArray);
  return { doc, s: new TextDecoder('latin1').decode(decodePDFRawStream(c.lookup(c.size() - 1) as PDFRawStream).decode()) };
};
it('an inline picture asked to be smoothed is drawn without smoothing; its pixels stay', async () => {
  const d = await base();
  addContent(d, 'q 10 0 0 10 100 100 cm BI /W 2 /H 2 /CS /G /BPC 8 /I true ID \x00\xff\x00\xff EI Q q 10 0 0 10 150 100 cm BI /W 2 /H 2 /CS /G /BPC 8 /Interpolate true /IM false ID \xff\x00\xff\x00 EI Q');
  const r = await run('inline-interpolate', d);
  expect(r.problems).toEqual([]);
  const { s } = await contentOf(r.out);
  expect(s).not.toMatch(/true/);
  expect(s).toContain('/BPC 8   ID \x00\xff\x00\xff EI Q');
  expect(s).toContain('/IM false ID \xff\x00\xff\x00 EI Q');
});
it('a picture dictionary asked to be smoothed loses the entry', async () => {
  const d = await base();
  const im = d.context.register(d.context.stream(new Uint8Array([0, 255, 0, 255]), { Type: 'XObject', Subtype: 'Image', Width: 2, Height: 2, ColorSpace: 'DeviceGray', BitsPerComponent: 8, Interpolate: true }));
  addContent(d, 'q 50 0 0 50 100 100 cm /ImR Do Q', { XObject: { ImR: im } });
  const r = await run('img-interpolate', d);
  expect(r.problems).toEqual([]);
  const img = (await PDFDocument.load(r.out)).context.enumerateIndirectObjects().map(([, o]) => o).find(o => o instanceof PDFRawStream && String(o.dict.get(PDFName.of('Subtype'))) === '/Image') as PDFRawStream;
  expect(img.dict.get(PDFName.of('Interpolate'))).toBeUndefined();
});
it('a PostScript drawing becomes an empty drawing; a drawing\'s PostScript stand-in goes', async () => {
  const d = await base();
  const ps = d.context.register(d.context.stream(new TextEncoder().encode('0 0 moveto'), { Type: 'XObject', Subtype: 'PS' }));
  const alt = d.context.register(d.context.stream(new TextEncoder().encode('showpage'), {}));
  const fm = d.context.register(d.context.stream(new TextEncoder().encode('0 0 1 rg 0 0 5 5 re f'), { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 5, 5], PS: alt, Subtype2: 'PS' }));
  addContent(d, '/PsR Do q 1 0 0 1 200 200 cm /FmR Do Q', { XObject: { PsR: ps, FmR: fm } });
  const r = await run('ps-xobject', d);
  expect(r.problems).toEqual([]);
  const doc = await PDFDocument.load(r.out), xo = doc.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict);
  const p = xo.lookup(PDFName.of('PsR')) as PDFRawStream, f = xo.lookup(PDFName.of('FmR')) as PDFRawStream;
  expect(String(p.dict.get(PDFName.of('Subtype')))).toBe('/Form');
  expect(decodePDFRawStream(p).decode().length).toBe(0);
  expect(f.dict.get(PDFName.of('PS'))).toBeUndefined();
  expect(f.dict.get(PDFName.of('Subtype2'))).toBeUndefined();
  expect(new TextDecoder().decode(decodePDFRawStream(f).decode())).toContain('re f');
});
it('the document\'s own scripts are taken out with their objects, and the copy is not reported for them', async () => {
  const d = await base();
  const js = d.context.register(d.context.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(1)') }));
  const kid = d.context.register(d.context.obj({ Names: [PDFString.of('b'), d.context.obj({ S: 'JavaScript', JS: PDFString.of('2') })], Limits: [PDFString.of('b'), PDFString.of('b')] }));
  d.catalog.set(PDFName.of('Names'), d.context.obj({ JavaScript: { Names: [PDFString.of('a'), js], Kids: [kid] } }));
  const r = await run('names-js', d);
  expect(r.problems).toEqual([]);
  const doc = await PDFDocument.load(r.out);
  expect(doc.catalog.get(PDFName.of('Names'))).toBeUndefined();
  const left = doc.context.enumerateIndirectObjects().some(([, o]) => o instanceof PDFDict && String(o.get(PDFName.of('S'))) === '/JavaScript');
  expect(left).toBe(false);
  /* (other names stay; a script also used as the opening action stays, and is reported) */
  const e = await base();
  const js2 = e.context.register(e.context.obj({ S: 'JavaScript', JS: PDFString.of('1') }));
  e.catalog.set(PDFName.of('OpenAction'), js2);
  e.catalog.set(PDFName.of('Names'), e.context.obj({ JavaScript: { Names: [PDFString.of('a'), js2] }, Dests: { Names: [PDFString.of('top'), e.context.obj([e.getPage(0).ref, PDFName.of('Fit')])] } }));
  const r2 = await run('names-js-open', e);
  expect(r2.problems.join(' ')).toMatch(/JavaScript/);
  const doc2 = await PDFDocument.load(r2.out), names = doc2.catalog.lookup(PDFName.of('Names'), PDFDict);
  expect(names.get(PDFName.of('JavaScript'))).toBeUndefined();
  expect(names.get(PDFName.of('Dests'))).toBeDefined();
});
