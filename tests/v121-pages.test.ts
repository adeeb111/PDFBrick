// Version 1.2 findings, PDF page tools: BO-01 to BO-08.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { blankPages } from '../src/tools/organize/remove-blank';
import { fingerprint, repeats, sameLook } from '../src/core/pages-tools';
import { addBlank, booklet, divide, flattenForms } from '../src/core/pages-more';
import { extract } from '../src/core/ops';
import { buildPrintPdf, printSource } from '../src/print/build';
import { shownSize } from '../src/core/page-size';

const file = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/v121/${n}.pdf`));
const R = nodeRenderer() as any;
const text = (b: Uint8Array) => R.withDoc(b, async (e: any, d: any) => { let s = ''; for (let i = 0; i < d.pages.length; i++) s += `${await e.extractText(d, [i]).toPromise()}\n`; return s; }) as Promise<string>;
const links = async (b: Uint8Array) => (await PDFDocument.load(b)).getPages().map(p => { const a = p.node.lookup(PDFName.of('Annots')); return (a instanceof PDFArray ? a.asArray().map((_, i) => a.lookup(i, PDFDict)) : []).flatMap(x => { const u = x.lookupMaybe(PDFName.of('A'), PDFDict)?.lookup(PDFName.of('URI')); return u instanceof PDFString || u instanceof PDFHexString ? [u.decodeText()] : []; }); });

describe('PDF page tools', () => {
  it('BO-01: a page with a pen stroke is not blank; an empty one is', async () => {
    /* (the bare engine gives noise for a page with no text; the app's Renderer gives none) */
    const bare = R as any, ctx = { renderer: { pixels: bare.pixels, withDoc: (b: Uint8Array, fn: any) => bare.withDoc(b, (e: any, d: any) => fn({ renderPageRaw: e.renderPageRaw.bind(e), extractText: (_d: unknown, [i]: number[]) => ({ toPromise: async () => (await e.getPageTextRuns(d, d.pages[i]).toPromise()).runs.map((r: any) => r.text).join('') }) }, d)) } } as never, marked: number[] = [];
    expect(await blankPages(ctx, file('blankSplit'), 0.003, 200, marked)).toEqual([]); expect(marked).toEqual([1]);
    expect((await blankPages(ctx, file('realBlank'), 0.003, 200)).length).toBeGreaterThan(0);
  });
  it.each([['checkbox', 0], ['colour', 0], ['identical', 1]] as const)('BO-02: %s', async (n, found) => {
    const px = await R.withDoc(file(n), async (e: any, d: any) => { const o = []; for (let i = 0; i < d.pages.length; i++) o.push({ small: await R.pixels(e, d, i, 0.25), big: await R.pixels(e, d, i, 1) }); return o; }) as any[];
    expect(await repeats(px.map(p => ({ text: '', print: fingerprint(p.small) })), 6, async (i, j) => sameLook(px[i].big, px[j].big))).toHaveLength(found);
  });
  it('BO-03: a blank page is as large as the one beside it', async () => {
    const d = await PDFDocument.load(await addBlank(file('units'), 'each'));
    expect(shownSize(d.getPage(1))).toEqual(shownSize(d.getPage(0))); expect(shownSize(d.getPage(1)).w).toBe(1224);
  });
  it('BO-04: a date in another form does not stop an extract, and is kept', async () => {
    const out = await PDFDocument.load(await extract(file('badDate'), [0]));
    expect(out.getPageCount()).toBe(1); expect(out.getCreationDate()!.toISOString()).toMatch(/^2023-01-15/);
  });
  const printed = async (n: string) => buildPrintPdf(await printSource(file(n), [0], true), [{ w: 600, h: 800, cells: [{ i: 0, x: 0, y: 0, w: 600, h: 800 }] }], { which: 'all', range: '', subset: 'all', reverse: false, handling: 'scale', sizing: 'fit', scale: 100, paper: 'letter', orient: 'auto', perSheet: 1, gray: false, marks: true, white: false }, { name: n });
  it('BO-05: an answer that is hidden stays hidden', async () => {
    for (const b of [(await flattenForms(file('hidden'))).bytes, await booklet(file('hidden')), await printed('hidden')]) { const s = await text(b); expect(s).toContain('LEFT'); expect(s).not.toContain('ANSWER'); }
    expect(await text((await flattenForms(file('normal'))).bytes)).toContain('ANSWER');
  });
  it('BO-06: the answer now is drawn, not the one before it', async () => {
    for (const b of [(await flattenForms(file('current'))).bytes, await booklet(file('current')), await printed('current')]) { const s = await text(b); expect(s).toContain('UPDATED'); expect(s).not.toContain('ANSWER'); }
  });
  it('BO-07: link addresses with a bracket survive', async () => {
    const was = (await links(file('valid')))[0]; expect(was).toHaveLength(3);
    expect((await links(await booklet(file('valid')))).flat().sort()).toEqual([...was].sort());
  });
  it('BO-08: a mark and a link over the cut are on both halves', async () => {
    const out = await divide(file('cross'), 2, 1);
    const ink = (await R.withDoc(out, async (e: any, d: any) => Promise.all([0, 1].map(async i => { const p = await R.pixels(e, d, i, 1); let n = 0; for (let y = 224; y < 237; y++) for (let x = 0; x < p.width; x++) if (p.data[(y * p.width + x) * 4 + 1] < 128) n++; return n; })))) as number[];
    expect(ink[0]).toBeGreaterThan(300); expect(Math.abs(ink[0] - ink[1])).toBeLessThan(30);
    expect((await links(out)).map(l => l.length)).toEqual([1, 1]);
  });
});
