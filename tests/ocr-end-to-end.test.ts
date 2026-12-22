/* Make searchable (OCR) end to end: a page of known text drawn into a picture (a scan) is read by the real Tesseract
   with the English model the app ships, and the words go into the PDF as its invisible layer, where they show. The
   app reads in the browser; here Tesseract runs in Node and the page's canvas is a stand-in that keeps its pixels. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import jpeg from 'jpeg-js';

const canvasDoc = { createElement: () => { const c = { width: 0, height: 0, img: null as unknown, getContext: () => ({ putImageData: (d: unknown) => { c.img = d; } }) }; return c; } };
vi.mock('tesseract.js', async orig => {
  const T = await orig<typeof import('tesseract.js')>();
  return { ...T, createWorker: async (langs: string[], oem: number) => {
    /* (Tesseract takes itself for a browser where there is a document: the stand-in comes after it starts) */
    delete (globalThis as { document?: unknown }).document;
    const w = await T.createWorker(langs, oem, { langPath: 'node_modules/@tesseract.js-data/eng/4.0.0_best_int', gzip: true, cacheMethod: 'none' } as never);
    (globalThis as { document?: unknown }).document = canvasDoc;
    return { setParameters: w.setParameters.bind(w), terminate: async () => { delete (globalThis as { document?: unknown }).document; return w.terminate(); },
      recognize: (c: { img: ImageData }, a: unknown, b: unknown) => w.recognize(Buffer.from(jpeg.encode({ data: c.img.data, width: c.img.width, height: c.img.height }, 92).data), a as never, b as never) };
  } };
});
vi.stubGlobal('location', { href: 'http://localhost/' });
vi.stubGlobal('ImageData', class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} });

import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';

type Run = { text: string; rect: { origin: { x: number; y: number }; size: { width: number; height: number } } };

describe('Make searchable (OCR) end to end', () => {
  it('reads a scanned page and puts each word over where it shows', async () => {
    globalThis.fetch = (async (u: string) => new Response(readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
    const { setSubsetWasm } = await import('../src/text/embed');
    const w = readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
    setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
    const R = nodeRenderer() as never as { withDoc: Function; pixels: Function };
    /* a page of text, drawn into a picture: a scan */
    const src = await PDFDocument.create(), f = await src.embedFont(StandardFonts.Helvetica), p = src.addPage([612, 792]);
    p.drawText('Invoice number 4471', { x: 72, y: 700, size: 24, font: f });
    p.drawText('Total amount due', { x: 300, y: 400, size: 24, font: f });
    const px = await R.withDoc(await src.save(), (e: never, d: never) => R.pixels(e, d, 0, 2));
    const scan = await PDFDocument.create(), img = await scan.embedJpg(new Uint8Array(jpeg.encode({ data: px.data, width: px.width, height: px.height }, 90).data));
    scan.addPage([612, 792]).drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
    const bytes = await scan.save();
    const { recognise, addTextLayer } = await import('../src/tools/optimize/ocr');
    const found = await recognise(R as never, bytes, 'eng', null, true);
    expect(found.get(0)!.map(x => x.s)).toEqual(['Invoice', 'number', '4471', 'Total', 'amount', 'due']);
    const runs = await R.withDoc(await addTextLayer(bytes, found), async (e: { getPageTextRuns: Function }, d: { pages: unknown[] }) => (await e.getPageTextRuns(d, d.pages[0]).toPromise()).runs) as Run[];
    const at = (word: string) => runs.find(r => r.text.trim() === word)!.rect;
    /* (drawn at x 72 and 300, their tops about 75 and 375 points from the top of the page) */
    expect(Math.abs(at('Invoice').origin.x - 72)).toBeLessThan(6);
    expect(Math.abs(at('Invoice').origin.y - 75)).toBeLessThan(8);
    expect(Math.abs(at('Total').origin.x - 300)).toBeLessThan(6);
    expect(Math.abs(at('due').origin.y - 375)).toBeLessThan(8);
  }, 120_000);

  it('a scan on its side or upside down is read turned, and each word is found where it shows', async () => {
    globalThis.fetch = (async (u: string) => new Response(readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
    const { setSubsetWasm } = await import('../src/text/embed');
    const w = readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
    setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
    const R = nodeRenderer() as never as { withDoc: Function; pixels: Function };
    const { turned } = await import('../src/text/ocr-turn');
    const src = await PDFDocument.create(), f = await src.embedFont(StandardFonts.Helvetica), p = src.addPage([612, 792]);
    p.drawText('Invoice number 4471', { x: 72, y: 700, size: 24, font: f });
    p.drawText('Total amount due', { x: 300, y: 400, size: 24, font: f });
    const px = await R.withDoc(await src.save(), (e: never, d: never) => R.pixels(e, d, 0, 2));
    /* the scan turned clockwise by `by`; one of them in a page that is itself shown turned (its /Rotate) */
    const scan = await PDFDocument.create();
    for (const [by, rotate] of [[1, 0], [2, 0], [3, 0], [1, 90]]) {
      const q = turned({ data: new Uint8ClampedArray(px.data), width: px.width, height: px.height }, by), size: [number, number] = [q.width / 2, q.height / 2];
      const img = await scan.embedJpg(new Uint8Array(jpeg.encode({ data: q.data, width: q.width, height: q.height }, 90).data));
      const pg = scan.addPage(size); pg.drawImage(img, { x: 0, y: 0, width: size[0], height: size[1] }); pg.setRotation(degrees(rotate));
    }
    const bytes = await scan.save();
    const { recognise, addTextLayer } = await import('../src/tools/optimize/ocr');
    const found = await recognise(R as never, bytes, 'eng', null, true, undefined, 30, undefined, true);
    expect(found.poor).toBeUndefined();
    for (const i of [0, 1, 2, 3]) expect(found.get(i)!.map(x => x.s)).toEqual(['Invoice', 'number', '4471', 'Total', 'amount', 'due']);
    /* the first word's own ink: 72 to about 150 across and 75 to 92 down the upright page, turned with the scan */
    const near = (a: { x: number; y: number }, x: number, y: number) => { expect(Math.abs(a.x - x)).toBeLessThan(8); expect(Math.abs(a.y - y)).toBeLessThan(10); };
    near(found.get(0)![0], 792 - 92, 72); near(found.get(1)![0], 612 - 150, 792 - 92); near(found.get(2)![0], 75, 612 - 150);
    /* and the layer itself: written along the way each page reads, so the engine gives the words back */
    const out = await addTextLayer(bytes, found);
    const runs = await R.withDoc(out, async (e: { getPageTextRuns: Function }, d: { pages: unknown[] }) => Promise.all([0, 1, 2].map(async i => (await e.getPageTextRuns(d, d.pages[i]).toPromise()).runs))) as Run[][];
    const at = (i: number) => runs[i].find(r => r.text.trim() === 'Invoice')!.rect.origin;
    near(at(0), 792 - 92, 72); near(at(2), 75, 612 - 150);
    /* (an upside-down line is one piece, so that its words keep their order: it starts at its right end) */
    const line = runs[1].find(r => r.text.startsWith('Invoice'))!; expect(line.text.trim()).toBe('Invoice number 4471');
    near({ x: line.rect.origin.x + line.rect.size.width, y: line.rect.origin.y }, 612 - 72, 792 - 92);
  }, 240_000);

  /* a made-up photo: smooth hills of light and dark with grain, `w` by `h` */
  const photo = (w: number, h: number, seed = 7) => {
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 120 + 60 * Math.sin(x / 37 + Math.sin(y / 23) * 2) + 40 * Math.sin(y / 17) + (rnd() - 0.5) * 60, o = (y * w + x) * 4; data[o] = v; data[o + 1] = v * 0.9; data[o + 2] = v * 0.7; data[o + 3] = 255; }
    return { data, width: w, height: h };
  };
  const pageOf = async (px: { data: Uint8ClampedArray; width: number; height: number }) => {
    const scan = await PDFDocument.create(), img = await scan.embedJpg(new Uint8Array(jpeg.encode({ data: px.data, width: px.width, height: px.height }, 90).data));
    scan.addPage([px.width / 2, px.height / 2]).drawImage(img, { x: 0, y: 0, width: px.width / 2, height: px.height / 2 });
    return scan.save();
  };

  it('a photo has no words, and none are made up; a label in a photo is read, also on its side, and nothing else', async () => {
    const R = nodeRenderer() as never as { withDoc: Function; pixels: Function };
    const { recognise } = await import('../src/tools/optimize/ocr'), { turned } = await import('../src/text/ocr-turn');
    const read = async (px: Parameters<typeof pageOf>[0]) => recognise(R as never, await pageOf(px), 'eng', null, true, undefined, 30, undefined, true);
    const none = await read(photo(900, 1100));
    expect(none.get(0)).toEqual([]); expect(none.none).toEqual([0]); expect(none.poor).toBeUndefined();
    const src = await PDFDocument.create(), f = await src.embedFont(StandardFonts.HelveticaBold), p = src.addPage([200, 60]);
    p.drawText('Fresh coffee', { x: 14, y: 34, size: 18, font: f }); p.drawText('Batch 2041', { x: 14, y: 10, size: 18, font: f });
    const label = await R.withDoc(await src.save(), (e: never, d: never) => R.pixels(e, d, 0, 2)) as { data: Uint8ClampedArray; width: number; height: number };
    const all = photo(900, 1100);
    for (let y = 0; y < label.height; y++) all.data.set(label.data.subarray(y * label.width * 4, (y + 1) * label.width * 4), ((500 + y) * 900 + 250) * 4);
    const up = await read(all);
    expect(up.get(0)!.map(w => w.s)).toEqual(['Fresh', 'coffee', 'Batch', '2041']); expect(up.none).toBeUndefined();
    /* (at 2 pixels a point: 250 and 500 pixels in, 14 points into the label) */
    expect(Math.abs(up.get(0)![0].x - 139)).toBeLessThan(5); expect(Math.abs(up.get(0)![0].y - 262)).toBeLessThan(8);
    const side = await read(turned(all, 1));
    expect(side.get(0)!.map(w => w.s)).toEqual(['Fresh', 'coffee', 'Batch', '2041']); expect(side.get(0)![0].turn).toBe(3);
  }, 240_000);

  it('a page of scribble is said to read badly, and its junk is not kept', async () => {
    const R = nodeRenderer() as never as { withDoc: Function; pixels: Function };
    let seed = 11; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const w = 900, h = 700, data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let k = 0; k < 260; k++) { let x = 60 + (k % 26) * 30, y = 60 + Math.floor(k / 26) * 55; for (let n = 0; n < 60; n++) { x += (rnd() - 0.5) * 5; y += (rnd() - 0.5) * 5; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const o = ((Math.round(y) + j) * w + Math.round(x) + i) * 4; data[o] = data[o + 1] = data[o + 2] = 0; } } }
    const { recognise, poorly } = await import('../src/tools/optimize/ocr');
    const found = await recognise(R as never, await pageOf({ data, width: w, height: h }), 'eng', null, true, undefined, 30, undefined, true);
    expect(found.poor).toEqual([0]); expect(poorly(found)).toContain('Page 1 could not be read well');
  }, 240_000);

  it('Stop ends it within a second, also while the reader starts', async () => {
    const R = nodeRenderer() as never as { withDoc: Function; pixels: Function };
    const { recognise } = await import('../src/tools/optimize/ocr'), bytes = await pageOf(photo(900, 1100));
    for (const after of [1, 400, 1500]) {
      const ac = new AbortController(); let at = 0;
      const run = recognise(R as never, bytes, 'eng', [0, 0, 0, 0, 0, 0, 0, 0], false, undefined, 30, ac.signal, true).then(() => 'read', e => (e as Error).message);
      setTimeout(() => { at = Date.now(); ac.abort(); }, after);
      expect(await run).toBe('cancelled'); expect(Date.now() - at).toBeLessThan(1000);
    }
  }, 60_000);

  it('a second run does not add a second layer to a page it already read, but reads a scan with a little real text', async () => {
    globalThis.fetch = (async (u: string) => new Response(readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
    const { setSubsetWasm } = await import('../src/text/embed');
    const w = readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
    setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
    const R = nodeRenderer() as never as { withDoc: Function; pixels: Function };
    /* a scan of a few words (under 80 letters), and a scan with a real page number in text over it */
    const src = await PDFDocument.create(), f = await src.embedFont(StandardFonts.Helvetica), p = src.addPage([612, 792]);
    p.drawText('Invoice number 4471', { x: 72, y: 700, size: 24, font: f });
    const px = await R.withDoc(await src.save(), (e: never, d: never) => R.pixels(e, d, 0, 2));
    const scan = await PDFDocument.create(), img = await scan.embedJpg(new Uint8Array(jpeg.encode({ data: px.data, width: px.width, height: px.height }, 90).data));
    scan.addPage([612, 792]).drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
    const p2 = scan.addPage([612, 792]), hf = await scan.embedFont(StandardFonts.Helvetica);
    p2.drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
    p2.drawText('Page 2', { x: 290, y: 30, size: 10, font: hf });
    const bytes = await scan.save();
    const { recognise, addTextLayer } = await import('../src/tools/optimize/ocr');
    const once = await addTextLayer(bytes, await recognise(R as never, bytes, 'eng', [0], true));
    const again = await recognise(R as never, once, 'eng', null, true);
    expect(again.has(0)).toBe(false);
    expect(again.get(1)!.map(x => x.s)).toContain('Invoice');
  }, 120_000);

  it('Paper to Data reads a scanned table into rows, its amounts as numbers', async () => {
    const R = nodeRenderer() as never as { withDoc: Function; pixels: Function };
    const src = await PDFDocument.create(), f = await src.embedFont(StandardFonts.Helvetica), p = src.addPage([612, 792]);
    const rows = [['Item', 'Qty', 'Amount'], ['Coffee beans', '2', '24.50'], ['Milk', '1', '3.25'], ['Bread loaf', '3', '12.00'], ['Total', '', '39.75']];
    rows.forEach((r, ri) => r.forEach((c, ci) => p.drawText(c, { x: [72, 300, 420][ci], y: 700 - ri * 30, size: 16, font: f })));
    const px = await R.withDoc(await src.save(), (e: never, d: never) => R.pixels(e, d, 0, 2));
    const scan = await PDFDocument.create(), img = await scan.embedJpg(new Uint8Array(jpeg.encode({ data: px.data, width: px.width, height: px.height }, 90).data));
    scan.addPage([612, 792]).drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
    const { recognise } = await import('../src/tools/optimize/ocr');
    const { readPaper, paperBook } = await import('../src/paper/table');
    const found = await recognise(R as never, await scan.save(), 'eng', [0], false, undefined, 10);
    const t = readPaper(found.get(0)!);
    expect(t.rows.map(r => r.length)).toEqual([3, 3, 3, 3, 3]);
    expect([t.rows[1], t.rows[3], t.rows[4]]).toEqual([['Coffee beans', '2', '24.50'], ['Bread loaf', '3', '12.00'], ['Total', '', '39.75']]);
    /* (a figure misread, "3.25" as "3:25", is caught: the items do not add up to the total) */
    expect(t.rows[2][2] === '3.25' || t.flags.some(f => f.sum)).toBe(true);
    const book = paperBook([{ page: 0, t }]);
    expect(book.map(s => s.name)).toContain('Page 1');
  }, 120_000);
});
