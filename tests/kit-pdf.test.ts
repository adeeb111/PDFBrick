// The kit's PDF reader (kit/src/pdf.ts) and page pictures (kit/src/render.ts), on files made here and the reference files.
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFOperator, PDFOperatorNames, PDFString, StandardFonts, degrees, rgb } from 'pdf-lib';
import { fontFiles } from '../src/text/font-files';
import { nodeRenderer } from './helpers/node-pdfium';
import { pdfLines, pdfPageCount, pdfText } from '../kit/src/pdf';
import { renderPage } from '../kit/src/render';
import { readPng } from '../src/formats/png';
import { makeKit } from '../kit/src/client';
import type { Engine } from '../src/engine/pdfium';

const kit = makeKit();
type Page = import('pdf-lib').PDFPage;
async function pdf(pages: ((p: Page) => void)[], size: [number, number] = [612, 792]) { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (const draw of pages) { const p = d.addPage(size); p.setFont(f); draw(p); } return d.save({ addDefaultPage: false }); }
const say = (...lines: string[]) => (p: Page) => lines.forEach((l, i) => p.drawText(l, { x: 50, y: 700 - 20 * i, size: 12 }));
/** Locked with a password, by the same engine the app locks files with. */
const lock = (b: Uint8Array) => (nodeRenderer() as { withDoc(b: Uint8Array, f: (e: Engine, d: never) => Promise<Uint8Array>): Promise<Uint8Array> }).withDoc(b, async (e, d) => { await e.setDocumentEncryption(d, 'open me', 'owner', 0).toPromise(); return new Uint8Array(await e.saveAsCopy(d).toPromise()); });
const flat = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const pixels = (png: Uint8Array) => { const p = readPng(png), out = new Uint8Array(p.w * p.h * 4); p.rows((y, r) => out.set(r.subarray(0, p.w * 4), y * p.w * 4)); return { w: p.w, h: p.h, at: (x: number, y: number) => [...out.subarray((y * p.w + x) * 4, (y * p.w + x) * 4 + 3)] }; };

describe('the words of a PDF', () => {
  it('page by page, with accents, and what was not read is said', async () => {
    const r = await pdfText(await pdf([say('Café Zürich', 'naïve façade'), p => p.drawRectangle({ x: 50, y: 50, width: 200, height: 200 }), say('Third'), say('Fourth')]), 3);
    expect(r.parts).toEqual([{ where: 'Page 1', page: 1, text: 'Café Zürich\nnaïve façade' }, { where: 'Page 3', page: 3, text: 'Third' }]); expect(r.pages).toBe(4);
    expect(r.notes).toEqual([expect.stringMatching(/^Page 2 has no words.*scan/), 'Only the first 3 of 4 pages were read.']);
  });
  it('answers in a form stand after what they answer; comments, which do not show, in a part of their own', async () => {
    const d = await PDFDocument.create(), p = d.addPage([400, 400]), form = d.getForm(); p.drawText('Name:', { x: 20, y: 306, size: 12 }); p.drawText('Town:', { x: 20, y: 256, size: 12 }); p.drawText('Signed below', { x: 20, y: 156, size: 12 });
    const field = (name: string, value: string, y: number, hidden = false) => { const f = form.createTextField(name); f.setText(value); f.addToPage(p, { x: 80, y, width: 200, height: 22, hidden }); return f; };
    field('a', 'Ann Lee', 300); field('b', 'Zorblatt', 250).acroField.getWidgets()[0].dict.delete(PDFName.of('AP')); field('c', 'Not shown', 200, true);
    for (const [kind, said] of [['Text', 'A sticky note'], ['Highlight', 'Said of this']]) p.node.addAnnot(d.context.register(d.context.obj({ Type: 'Annot', Subtype: kind, Rect: [20, 20, 120, 60], Contents: PDFString.of(said) })));
    const bytes = await d.save({ updateFieldAppearances: false }), r = await pdfText(bytes);
    expect(r.parts).toEqual([{ where: 'Page 1', page: 1, text: 'Name: Ann Lee\nTown: Zorblatt\nSigned below' }, { where: 'Page 1, comments', page: 1, text: 'A sticky note\nSaid of this' }]); expect(r.notes).toEqual(['Page 1 has words that do not show, which are not read.']);
    expect((await pdfLines({ bytes })).pages[0].lines).toEqual(['Name: Ann Lee', 'Town: Zorblatt', 'Signed below']);
  });
  it('a page with nothing on it is empty, not a scan', async () => { expect((await pdfText(await pdf([say('a'), () => {}]))).notes).toEqual(['Page 2 is empty.']); });
  it('with the fonts beside the kit, words named by their shapes only are read too', async () => {
    const had = fontFiles.own; await import('../kit/src/fonts');
    try { for (const f of ['bn_noto', 'kan', 'guj']) { const key = `xelatex/${f}.pdf`, want = (JSON.parse(readFileSync('tests/corpus/expected.json', 'utf8')) as Record<string, string[]>)[key].map(l => flat(l.replace(/^~/, ''))); expect((await pdfText(new Uint8Array(readFileSync(`tests/corpus/${key}`)))).parts[0].text.split('\n').map(flat)).toEqual(want); } } finally { fontFiles.own = had; }
  }, 60_000);
  it('two and three columns are read one after the other', async () => {
    const cols = (n: number) => (p: Page) => { p.drawText('A heading over all the columns of this page', { x: 50, y: 740, size: 16 }); const w = 512 / n; for (let c = 0; c < n; c++) for (let l = 0; l < 20; l++) p.drawText(`c${c + 1}l${l + 1} ${'words '.repeat(12)}`.slice(0, Math.floor((w - 20) / 4.7)), { x: 50 + c * w, y: 700 - l * 14, size: 9 }); };
    for (const n of [2, 3]) {
      const { parts: [{ text }] } = await pdfText(await pdf([cols(n)])), seen = [...text.matchAll(/c(\d+)l(\d+)/g)].map(m => +m[1] * 100 + +m[2]);
      expect(text.startsWith('A heading')).toBe(true); expect(seen).toHaveLength(20 * n); expect(seen).toEqual([...seen].sort((a, b) => a - b));
    }
  });
  it('columns that change down the page, and a table, each as they read', async () => {
    const { parts: [{ text }] } = await pdfText(new Uint8Array(readFileSync('tests/corpus/mixed/c-2col.pdf')));
    expect(text).toMatch(/^Two column report\nNetwork engineers often measure latency, jitter and loss across\nlinks\. When/); expect(text).toContain('Q1 1,234.50 -12.3% 99\nQ2 234.00 4.1% 100');
  });
  it('a page turned, and one whose words are drawn on their side, read as they show', async () => {
    const lines = ['The first line here', 'and the second line', 'and then a third one'];
    for (const turn of [90, 180, 270]) expect((await pdfText(await pdf([p => { say(...lines)(p); p.setRotation(degrees(turn)); }]))).parts[0].text).toBe(lines.join('\n'));
    const side = await pdf([p => { lines.forEach((l, i) => p.drawText(l, { x: 100 + 20 * i, y: 50, size: 12, rotate: degrees(90) })); p.setRotation(degrees(90)); }]);
    expect((await pdfText(side)).parts[0].text).toBe(lines.join('\n'));
  });
  it('Arabic, Bangla and other joined scripts as written', async () => {
    const truth = JSON.parse(readFileSync('tests/corpus/truth.json', 'utf8')) as Record<string, string[]>;
    for (const f of Object.keys(truth).filter(f => /^(chrome|libreoffice)\//.test(f))) expect((await pdfText(new Uint8Array(readFileSync(`tests/corpus/${f}`)))).parts[0].text.split('\n').filter(l => truth[f].some(w => flat(w) === flat(l))).length, f).toBe(truth[f].length);
  });
  it('pages from one on, in the time given, for a program that indexes documents', async () => {
    const b = await pdf(['a', 'b', 'c', 'd'].map(x => say(`page ${x}`)));
    expect(await kit.pdfReader().read(b, { maxPages: 2, from: 2 })).toMatchObject({ total: 4, pages: [{ page: 2, lines: ['page b'] }, { page: 3, lines: ['page c'] }] });
    const r = await pdfLines({ bytes: b, ms: -1 }); expect(r).toMatchObject({ late: true, total: 4 }); expect(r.pages).toHaveLength(1);
    expect(await pdfPageCount(b)).toBe(4);
  });
});

describe('files that are not right', () => {
  it('forms inside forms that ask for gigabytes: stopped, nothing said on the host\'s screen, and the next file reads', async () => {
    const d = await PDFDocument.create(), p = d.addPage([200, 200]); let last = d.context.register(d.context.stream('0 0 9 9 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 200] }));
    for (let i = 0; i < 12; i++) last = d.context.register(d.context.stream('/X Do '.repeat(10), { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 200], Resources: { XObject: { X: last } } }));
    p.node.setXObject(PDFName.of('X'), last); p.pushOperators(PDFOperator.of(PDFOperatorNames.DrawObject, [PDFName.of('X')])); const bytes = await d.save();
    const said = [vi.spyOn(console, 'log'), vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')], before = process.memoryUsage().rss;
    for (const r of [await kit.renderPage(bytes, 1, 200), await kit.readText('a.pdf', bytes)]) expect(r).toMatchObject({ ok: false, error: { code: 'failed', message: 'It needs more memory than there is.' } });
    expect(process.memoryUsage().rss - before).toBeLessThan(1_700_000_000); for (const s of said) { expect(s).not.toHaveBeenCalled(); s.mockRestore(); }
    expect((await pdfText(await pdf([say('still here')]))).parts[0].text).toBe('still here');
  }, 60_000);
  it('locked, cut short, random, empty of pages: an answer each time, and the next file reads', async () => {
    const good = await pdf([say('Good words')]), locked = await lock(good);
    await expect(pdfText(locked)).rejects.toMatchObject({ code: 'locked' }); await expect(kit.pdfReader().read(locked, { maxPages: 1 })).rejects.toMatchObject({ code: 'locked' }); expect(await kit.renderPage(locked, 1, 100)).toMatchObject({ ok: false, error: { code: 'locked' } });
    for (const cut of [0.02, 0.3, 0.6, 0.95]) { const r = await pdfText(good.slice(0, Math.floor(good.length * cut))).catch(e => e as { code: string }); if ('code' in r) expect(r.code).toBe('damaged'); else expect(r.notes.length + r.parts.length).toBeGreaterThan(0); }
    for (let s = 1; s < 6; s++) { let x = s * 7919; const junk = Uint8Array.from({ length: 5000 }, () => (x = (x * 1103515245 + 12345) & 0x7fffffff) >> 16); await expect(pdfText(junk)).rejects.toMatchObject({ code: 'damaged' }); junk.set(new TextEncoder().encode('%PDF-1.7\n')); expect((await kit.renderPage(junk, 1, 100)).ok).toBe(false); }
    const none = await pdf([]); expect(await pdfText(none)).toEqual({ parts: [], pages: 0, notes: ['No pages were found in it.'] }); expect(await kit.renderPage(none, 1, 100)).toMatchObject({ ok: false, error: { code: 'bad-input' } });
    expect((await pdfText(good)).parts[0].text).toBe('Good words');
  });
});

describe('a page as a picture', () => {
  it('its colours, its notes and the answers in its form, as the app draws them', async () => {
    const d = await PDFDocument.create(), p = d.addPage([300, 200]); p.drawRectangle({ x: 0, y: 100, width: 150, height: 100, color: rgb(1, 0, 0) });
    const box = d.getForm().createTextField('name'); box.setText('MMMMMMMM'); box.addToPage(p, { x: 160, y: 20, width: 130, height: 60, backgroundColor: rgb(0, 0, 1), textColor: rgb(1, 1, 1) });
    const bytes = await d.save(), r = await renderPage({ bytes, page: 1, width: 600 }), got = pixels(r.png);
    expect([r.width, r.height, got.w, got.h, r.pages]).toEqual([600, 400, 600, 400, 1]); expect(got.at(20, 20)).toEqual([255, 0, 0]); expect(got.at(590, 10)).toEqual([255, 255, 255]);
    const app = nodeRenderer() as { withDoc<T>(b: Uint8Array, f: (e: never, doc: never) => Promise<T>): Promise<T>; pixels(e: never, doc: never, i: number, s: number): Promise<{ data: Uint8ClampedArray; width: number }> };
    const same = await app.withDoc(bytes, (e, doc) => app.pixels(e, doc, 0, 2)); let off = 0; for (let y = 0; y < 400; y += 3) for (let x = 0; x < 600; x += 3) { const a = got.at(x, y), i = (y * 600 + x) * 4; if (a.some((v, k) => v !== same.data[i + k])) off++; }
    expect(off).toBe(0); expect(got.at(340, 300)).not.toEqual([255, 255, 255]);
  });
  it('a turned page shows turned; a huge one, or a thin one, is drawn smaller', async () => {
    const t = await renderPage({ bytes: await pdf([p => p.setRotation(degrees(90))]), page: 1, width: 792 }); expect([t.width, t.height]).toEqual([792, 612]);
    const huge = await renderPage({ bytes: await pdf([say('x')], [100_000, 100_000]), page: 1, width: 9000 }); expect(huge.width * huge.height).toBeLessThanOrEqual(16_100_000); expect(huge.width).toBe(huge.height);
    const thin = await renderPage({ bytes: await pdf([say('x')], [2, 14_000]), page: 1, width: 500 }); expect(thin.height).toBeLessThanOrEqual(30_000);
    expect(await pdfText(await pdf([say('far')], [1_000_000, 1_000_000]))).toMatchObject({ parts: [{ text: 'far' }] });
  }, 60_000);
  it('a page without colour is kept in greys, one with colour is not', async () => {
    const kind = async (c?: ReturnType<typeof rgb>) => (await renderPage({ bytes: await pdf([p => p.drawText('words', { x: 50, y: 500, size: 40, color: c })]), page: 1, width: 300 })).png[25]; expect([await kind(), await kind(rgb(1, 0, 0))]).toEqual([0, 2]);
  });
  it('a page or a width that cannot be is said', async () => {
    const b = await pdf([say('a')]);
    for (const n of [0, 2, -1, 1.5, NaN]) expect(await kit.renderPage(b, n, 100)).toMatchObject({ ok: false, error: { code: 'bad-input' } });
    for (const w of [0, -5, NaN, Infinity, 1e9]) expect(await kit.renderPage(b, 1, w)).toMatchObject({ ok: false, error: { code: 'bad-input' } });
  });
  it('PDF to images saves the pages chosen, each the size its resolution gives', async () => {
    const bytes = await pdf([say('one'), say('two')]), files: { name: string; bytes: Uint8Array }[] = [], { run } = await import('../src/tools/convert/pdf-to-images');
    await run({ docId: 'd', docName: () => 'a.pdf', controller: { current: () => ({ bytes, pageCount: 2 }) }, renderer: nodeRenderer(), form: async () => ({ fmt: 'png', dpi: '150', pages: '2' }), saveFiles: async (f: typeof files) => { files.push(...f); }, toast: () => {} } as never);
    expect(files.map(f => f.name)).toEqual(['a-p002.png']); const p = pixels(files[0].bytes); expect([p.w, p.h]).toEqual([1275, 1650]);
  });
});
