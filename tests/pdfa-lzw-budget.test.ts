// @vitest-environment happy-dom
// LZW unpacked for the PDF/A copy has a ceiling (owner's source review, December 2026): a stream made to grow thousands
// of times over is refused before it fills the memory, and so is one cut short (no end code). Either is left as it is,
// and the report says LZW is still there, so the copy is never named -PDFA. A proper stream still becomes Flate, and the
// copy passes veraPDF (when veraPDF is on this computer: VERAPDF=path/to/vp.sh).
import { it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import { join } from 'path';
import { execFileSync } from 'child_process';
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { makePdfa } from '../src/tools/convert/pdfa';
import { lzwDecode, lzwBudget, LZW_MAX } from '../src/tools/convert/pdfa-limits';
import { lzwEncode, lzwCodes, bombCodes } from './helpers/lzw-encode';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

const text = new TextEncoder().encode('Quarterly figures: 4471 units, 2210 returned. '.repeat(400));

it('reads LZW written with and without the table started again, EarlyChange 0 and 1', () => {
  for (const reset of [true, false]) for (const early of [0, 1]) {
    const r = lzwDecode(lzwEncode(text, { reset, early }), early);
    expect(new TextDecoder().decode(r!.out)).toBe(new TextDecoder().decode(text));
  }
  /* (a picture that is all one colour, packed as most makers do, still fits) */
  const blank = new Uint8Array(3_000_000), packed = lzwEncode(blank);
  expect(lzwDecode(packed)!.out.length).toBe(blank.length);
});

it('refuses a stream cut short (no end code)', () => {
  const whole = lzwEncode(text);
  expect(lzwDecode(whole)).not.toBeNull();
  expect(lzwDecode(lzwEncode(text, { end: false }))).toBeNull();
  expect(lzwDecode(whole.subarray(0, whole.length >> 1))).toBeNull();
});

it('refuses a small stream that would unpack past its budget, quickly and within it', () => {
  /* 11 KB that unpack to 22 MB (2,000 times): past 1,500 times its size */
  const bomb = lzwEncode(new Uint8Array(22_000_000), { reset: false });
  expect(bomb.length).toBeLessThan(12_000);
  expect(lzwBudget(bomb.length)).toBeLessThan(22_000_000);
  let t0 = performance.now();
  expect(lzwDecode(bomb)).toBeNull();
  expect(performance.now() - t0).toBeLessThan(2000);
  /* a larger one (300 KB that would unpack to 770 MB) stops at its budget, never holding more than it */
  const huge = lzwCodes(bombCodes(200_000));
  expect(huge.length).toBeLessThan(310_000);
  t0 = performance.now();
  expect(lzwDecode(huge, 1, 4 << 20)).toBeNull();
  expect(performance.now() - t0).toBeLessThan(500);
  t0 = performance.now();
  expect(lzwDecode(huge)).toBeNull();
  expect(performance.now() - t0).toBeLessThan(5000);
  /* (the same codes, fewer of them, are read whole: it is the budget that refused them) */
  expect(lzwDecode(lzwCodes(bombCodes(100)))!.out.length).toBe(3839 * 3840 / 2 + 100 * 3839);
  expect(lzwBudget(10 << 20)).toBe(LZW_MAX);
});

it('a stream it refuses is left as LZW and reported, so the copy is not named PDF/A', async () => {
  for (const [name, data] of [['bomb', lzwEncode(new Uint8Array(22_000_000), { reset: false })], ['cut', lzwEncode(text, { end: false })]] as const) {
    const d = await PDFDocument.create(); d.addPage([300, 300]).drawRectangle({ x: 20, y: 20, width: 100, height: 50 });
    d.catalog.set(PDFName.of('PieceInfoR7'), d.context.register(d.context.stream(data, { Filter: 'LZWDecode' })));
    const t0 = performance.now(), r = await makePdfa(await d.save(), name);
    expect(performance.now() - t0, name).toBeLessThan(10_000);
    expect(r.problems.join(' '), name).toMatch(/LZW/);
    const st = (await PDFDocument.load(r.out)).catalog.lookup(PDFName.of('PieceInfoR7')) as PDFRawStream;
    expect(String(st.dict.get(PDFName.of('Filter'))), name).toBe('/LZWDecode');
  }
  /* (one that is the page's own content too: it is not unpacked anywhere else on the way) */
  const d = await PDFDocument.create(), p = d.addPage([300, 300]);
  p.node.set(PDFName.of('Contents'), d.context.register(d.context.stream(lzwCodes(bombCodes(200_000)), { Filter: 'LZWDecode' })));
  const t0 = performance.now(), r = await makePdfa(await d.save(), 'bomb-content');
  expect(performance.now() - t0).toBeLessThan(10_000);
  expect(r.problems.join(' ')).toMatch(/LZW/);
}, 30_000);

it('a proper LZW stream still becomes Flate, and veraPDF passes the copy', async () => {
  const d = await PDFDocument.create(); d.addPage([300, 300]).drawRectangle({ x: 20, y: 20, width: 100, height: 50 });
  d.catalog.set(PDFName.of('PieceInfoR7'), d.context.register(d.context.stream(lzwEncode(text), { Filter: 'LZWDecode' })));
  const r = await makePdfa(await d.save(), 'lzw-ok');
  expect(r.problems).toEqual([]);
  const st = (await PDFDocument.load(r.out)).catalog.lookup(PDFName.of('PieceInfoR7')) as PDFRawStream;
  expect(String(st.dict.get(PDFName.of('Filter')))).toBe('/FlateDecode');
  expect(decodePDFRawStream(st).decode()).toEqual(text);
  const vp = process.env.VERAPDF;
  if (vp && fs.existsSync(vp)) {
    const f = join(fs.mkdtempSync(join(os.tmpdir(), 'lzw-')), 'lzw-ok.pdf'); fs.writeFileSync(f, r.out);
    let xml = ''; try { xml = execFileSync(vp, ['--flavour', '2b', f], { encoding: 'utf8', timeout: 120_000 }); } catch (e) { xml = String((e as { stdout?: string }).stdout ?? e); }
    expect(xml).toMatch(/isCompliant="true"/);
  }
}, 150_000);
