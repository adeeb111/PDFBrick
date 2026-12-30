// @vitest-environment happy-dom
// The 1.4 hunt's smaller findings about the PDF tools: one short test for each.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8 } from 'fflate';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, type PDFObject } from 'pdf-lib';
import { cleanForOffice, cleanXml, offlineHtml } from '../src/tools/convert/office-clean';
import { inlinePictures, run as extractImages } from '../src/tools/optimize/extract-images';
import { fieldCount, repeats } from '../src/core/pages-tools';
import { addBlank, divide, flattenForms } from '../src/core/pages-more';
import { extractFrom, merge } from '../src/core/ops';
import { insertPageLike, visibleBox } from '../src/core/page-size';
import { hasMark } from '../src/tools/organize/remove-blank';
import { makePdfa, pdfaProblems } from '../src/tools/convert/pdfa';
import { withProperties } from '../src/tools/edit/metadata';
import { filesElsewhere, run as extractAttachments } from '../src/tools/optimize/extract-attachments';
import { flattenForPrint } from '../src/print/annots';
import { buildPrintPdf } from '../src/print/build';
import { nodeRenderer } from './helpers/node-pdfium';

const marksIn = vi.hoisted(() => ({ list: [] as { title: string; page: number; level: number }[] }));
vi.mock('../src/tools/_bookmarks', () => ({ readMarks: async () => marksIn.list, writeMarks: async (_r: unknown, b: Uint8Array) => b }));
vi.mock('../src/office/markdown', () => ({ markdownToHtml: async () => { throw new Error('cannot be read'); } }));
beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed'), w = readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

const N = PDFName.of;
const load = (b: Uint8Array) => PDFDocument.load(b, { updateMetadata: false });
const pdf = async (n = 1, size: [number, number] = [400, 400]) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage(size).drawRectangle({ x: 9 + i, y: 9, width: 5, height: 5 }); return d; };
const annots = (d: PDFDocument, i: number) => { const a = d.getPage(i).node.lookup(N('Annots')); return a instanceof PDFArray ? a.asArray().map((_, k) => a.lookup(k, PDFDict)) : []; };
/** A tool run on a file: what it said, what it saved, and the file after it. */
async function use(run: (c: never) => Promise<void>, bytes: Uint8Array, answers: Record<string, unknown> = {}, more: Record<string, unknown> = {}) {
  const got = { said: [] as string[], files: [] as { name: string; bytes: Uint8Array }[], bytes };
  const pageCount = (await load(bytes)).getPageCount();
  await run({
    docId: 'a', currentPage: 0, docName: () => 'a.pdf', renderer: nodeRenderer(), form: async () => answers, toast: (s: string) => { got.said.push(s); },
    controller: { current: () => ({ bytes: got.bytes, pageCount }), get: () => ({ name: 'a.pdf' }), apply: async (_i: string, op: { run: (b: Uint8Array) => Promise<Uint8Array> }) => { got.bytes = await op.run(got.bytes); } },
    saveFiles: async (f: { name: string; bytes: Uint8Array }[]) => { got.files.push(...f); }, openAsNew: async (name: string, b: Uint8Array) => { got.files.push({ name, bytes: b }); }, ...more,
  } as never);
  return got;
}

describe('cleaning before Office converts', () => {
  const cell = (f: string) => cleanXml(`<c r="A1"><f>${f}</f><v>1</v></c>`);
  it('H4-2: INDIRECT to another file goes, and one inside the workbook stays', () => {
    for (const f of [`INDIRECT("'[http://host/x.xlsx]Sheet1'!A1")`, `INDIRECT("'["&amp;B1&amp;"]Sheet1'!A1")`, `INDIRECT("'file:///C:/b.ods'#$Sheet1.A1")`]) expect(cell(f)).not.toContain('INDIRECT');
    for (const f of [`INDIRECT("A:A")`, `SUM(INDIRECT("Table1[Total]"))`, `INDIRECT("'My sheet'!A"&amp;B1)`]) expect(cell(f)).toContain('INDIRECT');
  });
  it('H4-3: a fetching formula behind a byte-order mark is kept as text', async () => {
    const f = '=WEBSERVICE("http://host/")\n', wide = new Uint8Array([0xff, 0xfe, ...[...f].flatMap(c => [c.charCodeAt(0), 0])]);
    expect(strFromU8((await cleanForOffice('a.csv', new Uint8Array([0xef, 0xbb, 0xbf, ...strToU8(f)]))).subarray(3))).toBe(f.replace('=', ' '));
    expect(new TextDecoder('utf-16le').decode(await cleanForOffice('a.csv', wide))).toBe(f.replace('=', ' '));
  });
  it('H4-4: a drawing or page whose style names an address outside loses it', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><style>@import "http://host/a.css"; .b{fill:red}</style><rect style="fill:url(http://host/x);stroke:url(#in)" fill="url(\'file:///c:/x\')"/></svg>';
    const out = cleanXml(svg);
    expect(out).not.toMatch(/host|file:/); expect(out).toContain('.b{fill:red}'); expect(out).toContain('stroke:url(#in)');
    expect(cleanXml(svg, { odf: true })).not.toMatch(/host|file:/);
    const word = '<w:style xmlns:w="urn:w" w:styleId="a"><w:name w:val="Title"/></w:style>'; expect(cleanXml(word)).toBe(word);
    const html = strFromU8(offlineHtml(strToU8('<html><body><svg><rect fill="url(http://host/x)" stroke="red"/></svg></body></html>')));
    expect(html).not.toContain('host'); expect(html).toContain('stroke="red"');
  });
});

describe('pictures, fields and files', () => {
  it('H4-8: a picture written straight into the page is said, not passed over', async () => {
    const d = await pdf(), data = 'x'.repeat(100 * 100);
    d.getPage(0).node.set(N('Contents'), d.context.register(d.context.stream(`q 100 0 0 100 0 0 cm BI /W 100 /H 100 /BPC 8 /CS /G ID ${data} EI Q BI /W 2 /H 2 /BPC 8 /CS /G ID abcd EI`)));
    const b = await d.save();
    expect(inlinePictures(await load(b))).toEqual([{ w: 100, h: 100 }, { w: 2, h: 2 }]);
    const got = await use(extractImages, b); expect(got.said.join()).toMatch(/Found 1 picture/); expect(got.said.join()).toMatch(/1 very small/);
  });
  it('H4-10: a form with only a signature field can be flattened', async () => {
    const d = await pdf(), look = d.context.register(d.context.stream('0 0 10 10 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 50, 20] }));
    const w = d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('Sign'), Rect: [10, 10, 60, 30], F: 4, AP: { N: look } }));
    d.getPage(0).node.set(N('Annots'), d.context.obj([w])); d.catalog.set(N('AcroForm'), d.context.obj({ Fields: [w] }));
    const b = await d.save(); expect(await fieldCount(b)).toBe(1);
    const r = await flattenForms(b), o = await load(r.bytes); expect(r.fields).toBe(1); expect(annots(o, 0)).toHaveLength(0); expect(o.getPage(0).node.Resources()!.lookup(N('XObject'), PDFDict).keys().length).toBe(1);
  });
  it('T4-3: a second copy of the details that cannot be read is said', async () => {
    const was = { title: '', author: 'A', subject: '', keywords: '', creator: '', producer: '' }, unread = vi.fn();
    const file = async (s: (d: PDFDocument) => PDFRawStream) => { const d = await pdf(); d.setAuthor('A'); d.catalog.set(N('Metadata'), d.context.register(s(d))); return d.save(); };
    await withProperties(await file(d => d.context.stream('<x:xmpmeta/>', {}) as PDFRawStream), { ...was, author: '' }, was, unread); expect(unread).not.toHaveBeenCalled();
    await withProperties(await file(d => d.context.stream('zz', { Filter: 'Crypt' }) as PDFRawStream), { ...was, author: '' }, was, unread); expect(unread).toHaveBeenCalled();
  });
  it('T4-4: an attachment that cannot be unpacked is said', async () => {
    const d = await pdf(), f = d.context.register(d.context.stream('zz', { Type: 'EmbeddedFile', Filter: 'JBIG2Decode' }));
    const a = d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [1, 1, 9, 9], FS: { Type: 'Filespec', F: PDFString.of('plan.txt'), EF: { F: f } } }));
    d.getPage(0).node.set(N('Annots'), d.context.obj([a]));
    const b = await d.save(), left: string[] = [];
    expect(await filesElsewhere(b, left)).toEqual([]); expect(left).toEqual(['plan.txt']);
    const engine = { withDoc: async (_b: Uint8Array, fn: (e: unknown, x: unknown) => unknown) => fn({ getAttachments: () => ({ toPromise: async () => [] }) }, {}) };
    expect((await use(extractAttachments, b, {}, { renderer: engine })).said.join()).toMatch(/plan\.txt/);
  });
  it('T4-8: a rule for when to show a field that cannot be read is said', async () => {
    const d = await pdf(); d.getForm().createTextField('More').addToPage(d.getPage(0), { x: 9, y: 50, width: 90, height: 20 });
    d.catalog.set(N('PDFBrickForm'), PDFString.of('{"More":{"showIf":"1 +* 2"}}'));
    const { run } = await import('../src/tools/edit/fill-form');
    expect((await use(run, await d.save(), { f0: 'yes' })).said.join()).toMatch(/cannot be read: More/);
  });
  it('H4-25: a blank line on a hidden layer becomes no field', async () => {
    const d = await pdf(), f = await d.embedFont('Helvetica'), p = d.getPage(0), off = d.context.register(d.context.obj({ Type: 'OCG', Name: PDFString.of('Old') }));
    p.drawText('Name: ________', { x: 20, y: 300, size: 12, font: f });
    p.node.Resources()!.set(N('Properties'), d.context.obj({ L: off })); d.catalog.set(N('OCProperties'), d.context.obj({ OCGs: [off], D: { OFF: [off] } }));
    const old = d.context.register(d.context.stream('/OC /L BDC BT /F9 12 Tf 20 100 Td (Old: ________) Tj ET EMC'));
    p.node.Resources()!.lookup(N('Font'), PDFDict).set(N('F9'), f.ref); p.node.normalize(); p.node.lookup(N('Contents'), PDFArray).push(old);
    vi.doMock('../src/app/form', async o => ({ ...(await o<object>()), ask: async () => true }));
    const { run } = await import('../src/tools/edit/make-fillable');
    const got = await use(run, await d.save()); expect((await load(got.bytes)).getForm().getFields()).toHaveLength(1);
  });
});

describe('pages', () => {
  const px = (W: number, H: number, ink: [number, number][]) => { const data = new Uint8Array(W * H * 4).fill(255); for (const [x, y] of ink) data[(y * W + x) * 4] = 0; return { width: W, height: H, data }; };
  const marked = (ink: [number, number][]) => { const p = px(100, 100, ink); return hasMark(p, o => p.data[o] < 128); };
  it('H4-15: a pen stroke that runs off one edge is a mark; a shadow along the edge is not', () => {
    const line = (n: number, f: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => f(i));
    expect(marked(line(30, i => [30 + i, 99 - i]))).toBe(true);
    expect(marked(line(100, i => [i, 99]))).toBe(false);
    expect(marked(line(600, i => [20 + (i % 40), 85 + Math.floor(i / 40)]))).toBe(false);
    expect(marked([...line(100, i => [i, 99]), ...line(100, i => [0, i])])).toBe(false);
    expect(marked(line(100, i => [50, i]))).toBe(false);
  });
  it('H4-16: a blank page is not cut by a crop box of its page group', async () => {
    const d = await pdf(2); d.catalog.Pages().set(N('CropBox'), d.context.obj([100, 100, 300, 250]));
    const o = await load(await addBlank(await d.save(), 'end')); expect(visibleBox(o.getPage(2))).toEqual({ x: 0, y: 0, width: 200, height: 150 });
    expect(visibleBox(insertPageLike(d, 1, d.getPage(0)))).toEqual({ x: 0, y: 0, width: 200, height: 150 });
  });
  it('H4-17: dividing pages keeps a field with no usable place, and one off the page', async () => {
    const d = await pdf(), w = (T: string, Rect?: number[]) => d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of(T), V: PDFString.of('kept'), ...(Rect ? { Rect } : {}) }));
    const all = [w('none'), w('short', [1, 2]), w('off', [900, 900, 950, 920]), w('right', [300, 100, 350, 120])];
    d.getPage(0).node.set(N('Annots'), d.context.obj(all)); d.catalog.set(N('AcroForm'), d.context.obj({ Fields: all }));
    const o = await load(await divide(await d.save(), 2, 1));
    expect([0, 1].map(i => annots(o, i).map(a => a.lookup(N('T'), PDFString).decodeText()))).toEqual([['none', 'short', 'off'], ['right']]);
    expect(o.getForm().getFields()).toHaveLength(4);
  });
  const layered = async (states: boolean[], listed = true) => {
    const d = await pdf(), l = states.map(() => d.context.register(d.context.obj({ Type: 'OCG', Name: PDFString.of('Notes') })));
    d.getPage(0).node.set(N('Resources'), d.context.obj({ Properties: Object.fromEntries(l.map((r, i) => [`L${i}`, r])) }));
    if (listed) d.catalog.set(N('OCProperties'), d.context.obj({ OCGs: l, D: { OFF: l.filter((_, i) => !states[i]) } }));
    return d.save();
  };
  /* which of a page's layers show, and that no sign is left on any */
  const shown = (d: PDFDocument, res: PDFDict) => {
    const off = d.catalog.lookup(N('OCProperties'), PDFDict).lookup(N('D'), PDFDict).lookup(N('OFF'), PDFArray).asArray().map(String), p = res.lookup(N('Properties'), PDFDict);
    for (const [, o] of d.context.enumerateIndirectObjects()) if (o instanceof PDFDict) expect(o.has(N('PDFBrickHidden'))).toBe(false);
    return p.keys().map(k => !off.includes(String(p.get(k))));
  };
  it('H4-18: of two layers with one name, the one that shows still shows', async () => {
    const b = await layered([true, false]), src = await load(b);
    for (const k of [1, 2]) { const o = await load(await extractFrom(src, [0])); expect(shown(o, o.getPage(0).node.Resources()!), `time ${k}`).toEqual([true, false]); }
    const plain = await load(await merge([{ name: 'b.pdf', bytes: await layered([false]) }]).run(await layered([true], false)));
    expect([0, 1].map(i => shown(plain, plain.getPage(i).node.Resources()!))).toEqual([[true], [false]]);
    const cell = { i: 0, x: 0, y: 0, w: 400, h: 400 }, paper = await load(await buildPrintPdf(await load(b), [{ w: 400, h: 400, cells: [cell] }] as never, {} as never, { name: 'a' }));
    const x = paper.getPage(0).node.Resources()!.lookup(N('XObject'), PDFDict), form = x.lookup(x.keys()[0]) as PDFRawStream;
    expect(shown(paper, form.dict.lookup(N('Resources'), PDFDict))).toEqual([true, false]);
  });
  it('H4-19: a link to a name its own file does not have opens nothing after a merge', async () => {
    const d = await pdf(3); d.catalog.set(N('Dests'), d.context.obj({ chapter1: [d.getPage(2).ref, 'Fit'] }));
    const s = await pdf(), link = (Border: number[]) => s.context.register(s.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [1, 1, 50, 50], Border, Dest: PDFString.of('chapter1') } as never));
    s.getPage(0).node.set(N('Annots'), s.context.obj([link([0, 0, 1]), link([0, 0, 0])]));
    const o = await load(await merge([{ name: 'b.pdf', bytes: await s.save() }]).run(await d.save())), a = annots(o, 3);
    expect(a).toHaveLength(1); expect(a[0].has(N('Dest'))).toBe(false);
  });
  it('H4-28: repeated pages are found as before, whatever their spaces', () => {
    const print = [1, 2, 3]; expect(repeats([{ text: 'a  b', print }, { text: ' a b\n', print }, { text: 'a c', print }])).toEqual([[1, 0]]);
  });
  it('H4-32: bookmarks that share a page are said when only one gets a file', async () => {
    marksIn.list = [{ title: 'Chapter 2', page: 0, level: 0 }, { title: '2.1', page: 0, level: 0 }, { title: 'Chapter 3', page: 1, level: 0 }];
    const { run } = await import('../src/tools/organize/split-bookmarks'), got = await use(run, await (await pdf(2)).save(), { level: '0' });
    expect(got.files).toHaveLength(2); expect(got.said.join()).toMatch(/1 bookmark starts on the same page/);
  });
});

describe('making files', () => {
  it('H4-21: what the archive copy leaves out does not count against it', async () => {
    const d = await pdf(); d.context.register(d.context.obj({ S: 'JavaScript', JS: PDFString.of('x') }));
    const r = await makePdfa(await d.save(), 'x'); expect(r.problems).toEqual([]);
  });
  it('T4-5: a colour profile that cannot be read is a problem', async () => {
    for (const s of [{ body: 'short', more: {} }, { body: 'zz', more: { Filter: 'JBIG2Decode' } }]) {
      const d = await pdf(); d.context.register(d.context.obj([N('ICCBased'), d.context.register(d.context.stream(s.body, { N: 3, ...s.more }))] as PDFObject[]));
      expect(pdfaProblems(await load(await d.save())).join()).toMatch(/profile in the file cannot be read/);
    }
  });
  it('H4-26: a QR code larger than the page is made to fit it, and said', async () => {
    const { run } = await import('../src/tools/edit/qr');
    const got = await use(run, await (await pdf(1, [200, 150])).save(), { text: 'https://example.com', size: 400, pos: 'br', caption: '', pages: '1' });
    const R = nodeRenderer() as any, img = await R.withDoc(got.bytes, (e: unknown, x: unknown) => R.pixels(e, x, 0, 1)) as { width: number; height: number; data: Uint8Array };
    let l = 999, r = 0, top = 999, foot = 0; for (let i = 0; i < img.width * img.height; i++) { const x = i % img.width, y = (i - x) / img.width; if (img.data[i * 4] >= 100 || (x < 16 && y > 130)) continue; l = Math.min(l, x); r = Math.max(r, x); top = Math.min(top, y); foot = Math.max(foot, y); }
    expect(l).toBeGreaterThan(20); expect(r).toBeLessThan(180); expect(top).toBeGreaterThan(5); expect(foot).toBeLessThan(145);
    expect(got.said.join()).toMatch(/On 1 page it is smaller/);
  });
  it('H4-27: a file that could not be made is not counted', async () => {
    const { run } = await import('../src/tools/convert/text-to-pdf');
    const got = await use(run, await (await pdf()).save(), {}, { unattended: true, pickFiles: async () => [{ name: 'a.txt', bytes: strToU8('hello') }, { name: 'b.md', bytes: strToU8('# hi') }] });
    expect(got.files.map(f => f.name)).toEqual(['a.pdf']); expect(got.said.join('|')).toMatch(/b\.md: cannot be read/); expect(got.said.join('|')).toMatch(/1 file opened/);
  });
  it('H4-31: one PDF with every row leaves nothing unused in it', async () => {
    const d = await pdf(2), rows = 'name\nAda\nGrace\nLin\n'; d.getForm().createTextField('name').addToPage(d.getPage(0), { x: 50, y: 50, width: 200, height: 20 });
    d.getPage(0).node.lookup(N('Annots'), PDFArray).push(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [1, 1, 9, 9], Dest: [d.getPage(1).ref, 'Fit'] })));
    const { run } = await import('../src/tools/forms/fill-many');
    const got = await use(run, await d.save(), { out: 'one', lock: false, name: '' }, { pickFiles: async () => [{ name: 'r.csv', bytes: strToU8(rows) }] });
    const o = await load(got.files[0].bytes), { reachable } = await import('../src/core/gc'), live = reachable(o);
    expect(got.files[0].name).toBe('a (3 filled).pdf'); expect(o.getPageCount()).toBe(6); expect(o.getForm().getFields().map(f => f.getName())).toEqual(['name', 'name (2)', 'name (3)']);
    expect(o.context.enumerateIndirectObjects().filter(([r]) => !live.has(r.toString()))).toEqual([]);
    expect(got.said.join()).toMatch(/Filled 3 forms/);
  });
  it('T5-7: a markup with a rectangle cut short is left out of the print, not written as NaN', async () => {
    for (const [Rect, BBox] of [[[0, 0, 100], [0, 0, 10, 10]], [[0, 0, 100, 100], [0, 0, 10]]]) {
      const d = await pdf(), look = d.context.register(d.context.stream('0 0 5 5 re f', { Type: 'XObject', Subtype: 'Form', BBox }));
      d.getPage(0).node.set(N('Annots'), d.context.obj([d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Stamp', F: 4, Rect, AP: { N: look } }))]));
      flattenForPrint(d, [0], true);
      const c = d.getPage(0).node.lookup(N('Contents')), text = (c instanceof PDFArray ? c.asArray().map((_, i) => c.lookup(i)) : [c]).map(String).join(); expect(text).not.toContain('NaN');
    }
  });
});
