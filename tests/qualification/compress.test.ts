// @vitest-environment happy-dom
// Qualification, Compress (PES-2.0, phase 1): each compressed file is checked on its own, not taken on the tool's word:
//   - it opens, with every page, and every page's words the same (PDFium reads them);
//   - every page looks the same, drawn by PDFium before and after, within a tolerance for the level;
//   - it is never bigger, and a file of big photos gets clearly smaller;
//   - no picture is left over the level's size, a picture's transparency (SMask) stays;
//   - the file given is not changed.
// The browser's picture functions compress uses (createImageBitmap, OffscreenCanvas) stand in here, made with jpeg-js:
// decoded, shrunk by averaging, and saved as JPEG at the quality the level asks.
// 12 PDFs from a fixed seed (photos 1,200 to 3,000 px, raw pictures, one with transparency, text), at the three levels.
// QUAL_REPORT=1 writes tests/qualification/report-compress.json.
import { it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'fs';
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, StandardFonts, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject } from 'pdf-lib';
import jpeg from 'jpeg-js';

vi.mock('../../src/app/state', () => ({ renderer: {} }));
const { useWasm, readPage, closeFile } = await import('../../src/engine/text-read');
const { drawPages, difference } = await import('../../src/engine/render-check');
const { compress } = await import('../../src/tools/optimize/compress');
useWasm(async () => new Uint8Array(readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm')));

/* ---- the browser's picture functions, in jpeg-js */
type Bmp = { width: number; height: number; data: Uint8ClampedArray; close(): void };
function shrink(src: { width: number; height: number; data: Uint8ClampedArray | Uint8Array }, w: number, h: number): Bmp {
  const out = new Uint8ClampedArray(w * h * 4), fx = src.width / w, fy = src.height / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx)), y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * src.width + xx) * 4; r += src.data[i]; g += src.data[i + 1]; b += src.data[i + 2]; n++; }
    const o = (y * w + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
  }
  return { width: w, height: h, data: out, close() {} };
}
class FakeImageData { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} }
Object.assign(globalThis, {
  ImageData: FakeImageData,
  createImageBitmap: async (from: Blob | FakeImageData, o?: { resizeWidth?: number; resizeHeight?: number }) => {
    const img = from instanceof FakeImageData ? from : jpeg.decode(new Uint8Array(await from.arrayBuffer()), { useTArray: true, formatAsRGBA: true });
    return shrink(img, o?.resizeWidth ?? img.width, o?.resizeHeight ?? img.height);
  },
  OffscreenCanvas: class {
    pic: Bmp | null = null;
    constructor(public width: number, public height: number) {}
    getContext() { return { drawImage: (b: Bmp, _x: number, _y: number, w: number, h: number) => { this.pic = b.width === w && b.height === h ? b : shrink(b, w, h); } }; }
    async convertToBlob(o: { quality: number }) { return new Blob([new Uint8Array(jpeg.encode({ ...this.pic!, data: Buffer.from(this.pic!.data) }, Math.round(o.quality * 100)).data)]); }
  },
});

/* ---- the files */
function rng(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(5150), int = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
/* a photo-like picture: soft colour fields, a few shapes, a little grain */
function photo(w: number, h: number): Uint8Array {
  const px = new Uint8Array(w * h * 4), c = [int(0, 255), int(0, 255), int(0, 255)], cx = int(0, w), cy = int(0, h), rad = int(w / 8, w / 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, inDisc = (x - cx) ** 2 + (y - cy) ** 2 < rad * rad, n = (R() - 0.5) * 12;
    px[i] = (inDisc ? 255 - c[0] : c[0] * x / w + 40) + n; px[i + 1] = (inDisc ? 255 - c[1] : c[1] * y / h + 30) + n; px[i + 2] = (inDisc ? 255 - c[2] : c[2]) + n; px[i + 3] = 255;
  }
  return px;
}
const LEVELS: [string, number, number][] = [['low', 4000, 0.03], ['medium', 2200, 0.03], ['high', 1300, 0.06]];

it('compressed files keep every page, its words and its look, and get smaller, on 12 generated PDFs at three levels', async () => {
  const fails: Record<string, string[]> = { 'opens, same pages and words': [], 'looks the same': [], 'never bigger; photos smaller': [], 'pictures within the level': [], 'transparency kept': [], 'original unchanged': [] };
  const sizes: { level: string; before: number; after: number }[] = [];
  let worst = 0;
  /* a control: two different photos drawn by PDFium differ past every tolerance (the look check is not blind) */
  {
    const one = async (seed: number) => { const d = await PDFDocument.create(), w = 800, h = 600; R(); const px = photo(w, h); void seed; d.addPage([612, 792]).drawImage(await d.embedJpg(jpeg.encode({ width: w, height: h, data: Buffer.from(px) }, 90).data), { x: 40, y: 80, width: 532, height: 399 }); return (await drawPages(await d.save()))![0]; };
    expect(difference(await one(1), await one(2))).toBeGreaterThan(0.06);
  }
  for (let i = 0; i < 12; i++) {
    const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica);
    let masked = false;
    for (let p = 0; p < int(1, 2); p++) {
      const page = d.addPage([612, 792]);
      page.drawText(`Report ${i} page ${p + 1} with words to keep`, { x: 40, y: 750, size: 14, font });
      const w = int(1200, 3000), h = Math.round(w * (0.5 + R() * 0.4)), px = photo(w, h);
      if (i % 4 === 3 && p === 0) {
        /* a raw picture (not a JPEG) with a soft transparency mask */
        const rgb = new Uint8Array(w * h * 3), alpha = new Uint8Array(w * h);
        for (let k = 0; k < w * h; k++) { rgb[k * 3] = px[k * 4]; rgb[k * 3 + 1] = px[k * 4 + 1]; rgb[k * 3 + 2] = px[k * 4 + 2]; alpha[k] = (k % w) * 255 / w; }
        const ctx = d.context, sm = ctx.register(ctx.flateStream(alpha, { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }));
        const ref = ctx.register(ctx.flateStream(rgb, { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, SMask: sm }));
        page.node.normalizedEntries().Resources.set(PDFName.of('XObject'), ctx.obj({ Im9: ref }));
        page.pushOperators(pushGraphicsState(), concatTransformationMatrix(532, 0, 0, 532 * h / w, 40, 80), drawObject('Im9'), popGraphicsState());
        masked = true;
      } else {
        const jpg = await d.embedJpg(jpeg.encode({ width: w, height: h, data: Buffer.from(px) }, 95).data);
        page.drawImage(jpg, { x: 40, y: 80, width: 532, height: 532 * h / w });
      }
    }
    const bytes = await d.save(), before = bytes.slice(), n = d.getPageCount();
    const read = async (b: Uint8Array, key: string) => { const out: string[] = []; for (let p = 0; p < n; p++) out.push((await readPage({ id: p, key, bytes: b, page: p })).page?.chars.map(c => String.fromCodePoint(c.u)).join('').replace(/\s+/g, '') ?? ''); await closeFile(key); return out; };
    const words = await read(bytes, `c${i}`), look = await drawPages(bytes);

    for (const [level, max, tol] of LEVELS) {
      const { out } = await compress(bytes, level);
      const doc = await PDFDocument.load(out).catch(() => null);
      if (!doc || doc.getPageCount() !== n || JSON.stringify(await read(out, `c${i}${level}`)) !== JSON.stringify(words)) { fails['opens, same pages and words'].push(`file ${i} ${level}`); continue; }
      const now = await drawPages(out), diff = now && look ? Math.max(...look.map((g, k) => difference(g, now[k]))) : 1;
      worst = Math.max(worst, diff);
      if (diff > tol) fails['looks the same'].push(`file ${i} ${level}: ${(diff * 100).toFixed(1)}% of pixels off`);
      sizes.push({ level, before: bytes.length, after: out.length });
      if (out.length > bytes.length || (level !== 'low' && out.length > bytes.length * 0.7)) fails['never bigger; photos smaller'].push(`file ${i} ${level}: ${bytes.length} → ${out.length}`);
      let biggest = 0, maskKept = false;
      for (const [, o] of doc.context.enumerateIndirectObjects()) {
        if (!(o instanceof PDFRawStream) || o.dict.get(PDFName.of('Subtype'))?.toString() !== '/Image' || o.dict.get(PDFName.of('ColorSpace'))?.toString() === '/DeviceGray') continue;
        biggest = Math.max(biggest, (o.dict.get(PDFName.of('Width')) as PDFNumber).asNumber(), (o.dict.get(PDFName.of('Height')) as PDFNumber).asNumber());
        if (o.dict.get(PDFName.of('SMask'))) maskKept = true;
      }
      if (biggest > max) fails['pictures within the level'].push(`file ${i} ${level}: ${biggest} px`);
      if (masked && !maskKept) fails['transparency kept'].push(`file ${i} ${level}`);
    }
    if (Buffer.compare(Buffer.from(bytes), Buffer.from(before)) !== 0) fails['original unchanged'].push(`file ${i}`);
  }
  const by = (l: string) => { const s = sizes.filter(x => x.level === l); return s.length ? Math.round(100 - (100 * s.reduce((a, x) => a + x.after, 0)) / s.reduce((a, x) => a + x.before, 0)) : 0; };
  const report = { at: new Date().toISOString(), documents: 12, smaller: Object.fromEntries(LEVELS.map(([l]) => [l, `${by(l)}%`])), worstPixelsOff: `${(worst * 100).toFixed(2)}%`, checks: Object.entries(fails).map(([check, f]) => ({ check, count: f.length, failed: f.slice(0, 10) })) };
  process.stderr.write(`\nQualification, Compress: 12 PDFs × 3 levels; smaller by ${LEVELS.map(([l]) => `${l} ${by(l)}%`).join(', ')}; worst page ${report.worstPixelsOff} of pixels off\n${report.checks.map(c => `  ${c.check.padEnd(30)} ${c.count ? `× ${c.count}: ${c.failed.slice(0, 3).join('; ')}` : 'passed'}`).join('\n')}\n`);
  if (process.env.QUAL_REPORT) writeFileSync('tests/qualification/report-compress.json', `${JSON.stringify(report, null, 2)}\n`);
  for (const c of report.checks) expect(c.failed, c.check).toEqual([]);
}, 300_000);
