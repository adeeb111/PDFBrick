// @vitest-environment happy-dom
// Saving the same editable drawing again and again keeps the file the same size (R5C-01): each save takes out the
// fonts, pictures and opacity states the earlier art put in the page's resources, not only its drawn content. The
// page's own resources, and art flattened into it for good, are kept.
import { it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { deflateSync } from 'node:zlib';
import { PDFDocument, PDFDict, PDFName, StandardFonts } from 'pdf-lib';
import { emptyPage, type DPage } from '../src/draw/model';
import { saveDrawingsOp, emptyLayout, type TextLayout } from '../src/draw/pdf';
import { layoutPages } from '../src/text/layout';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

function crc(buf: Buffer) { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; }
function png(w: number, h: number) {
  const raw = Buffer.alloc((w * 3 + 1) * h); let s = 12345;
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 3; x++) { s = (s * 1103515245 + 12345) & 0x7fffffff; raw[y * (w * 3 + 1) + 1 + x] = s >> 16; }
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const src = 'data:image/png;base64,' + png(120, 120).toString('base64');
const drawing = (i: number): DPage => ({ ...emptyPage(), pics: [{ id: 'P1', x: 50, y: 50, w: 120, h: 120, src }],
  boxes: [{ id: 'B1', text: 'Bold words', bold: true, shape: 'rect', x: 300 + (i % 3), y: 300, w: 120, h: 40, opacity: 0.5 } as never],
  texts: [{ id: 'T1', text: 'Plain words', x: 40, y: 400 }] });
const counts = async (b: Uint8Array) => {
  const res = (await PDFDocument.load(b)).getPage(0).node.Resources() as PDFDict;
  const n = (k: string) => (res.lookup(PDFName.of(k)) as PDFDict | undefined)?.keys().map(x => x.decodeText()) ?? [];
  return { Font: n('Font'), XObject: n('XObject'), ExtGState: n('ExtGState') };
};

async function base() {
  const d = await PDFDocument.create();
  const p = d.addPage([612, 792]);
  /* the page's own font, used by its own words */
  p.drawText('Original page text', { x: 50, y: 700, size: 12, font: await d.embedFont(StandardFonts.TimesRoman) });
  return d.save();
}

it('ten saves with embedded fonts, a picture and opacity keep the size and resources flat', async () => {
  let bytes = await base();
  const sizes: number[] = [];
  let first: Awaited<ReturnType<typeof counts>> | null = null;
  for (let i = 0; i < 10; i++) {
    const pages = new Map([[0, drawing(i)]]);
    bytes = await saveDrawingsOp(pages, 'editable', await layoutPages(pages)).run(bytes);
    sizes.push(bytes.byteLength);
    const c = await counts(bytes);
    first ??= c;
    expect(c.Font.length).toBe(first.Font.length);
    expect(c.XObject.length).toBe(first.XObject.length);
    expect(c.ExtGState.length).toBe(first.ExtGState.length);
  }
  expect(sizes[9]).toBeLessThan(sizes[0] * 1.05);
  /* the page's own Times font is still there and still used */
  const doc = await PDFDocument.load(bytes);
  expect((await counts(bytes)).Font.some(n => !n.startsWith('Ork'))).toBe(true);
  expect(doc.context.enumerateIndirectObjects().some(([, o]) => o instanceof PDFDict && String(o.get(PDFName.of('BaseFont'))) === '/Times-Roman')).toBe(true);
}, 120_000);

it('two hundred saves stay the same size and do not get slower', async () => {
  let bytes = await base();
  const sizes: number[] = [], ms: number[] = [];
  const layout: TextLayout = emptyLayout();
  for (let i = 0; i < 200; i++) {
    const t0 = performance.now();
    bytes = await saveDrawingsOp(new Map([[0, drawing(i)]]), 'editable', layout).run(bytes);
    ms.push(performance.now() - t0);
    sizes.push(bytes.byteLength);
  }
  expect(Math.max(...sizes.slice(1))).toBeLessThan(sizes[1] * 1.05);
  const c = await counts(bytes);
  expect(c.XObject.length).toBe(1);
  expect(c.Font.length).toBeLessThanOrEqual(3);
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  expect(avg(ms.slice(-30))).toBeLessThan(avg(ms.slice(10, 40)) * 2 + 5);
}, 300_000);

it('art flattened for good keeps its fonts and picture when an editable drawing is saved over it', async () => {
  const flat = new Map([[0, drawing(0)]]);
  let bytes = await saveDrawingsOp(flat, 'flatten').run(await base());
  const flatNames = await counts(bytes);
  for (let i = 0; i < 3; i++) bytes = await saveDrawingsOp(new Map([[0, { ...emptyPage(), texts: [{ id: 'T9', text: `Edit ${i}`, x: 10, y: 10 }] }]]), 'editable').run(bytes);
  const after = await counts(bytes);
  for (const k of ['Font', 'XObject', 'ExtGState'] as const) for (const n of flatNames[k]) expect(after[k], `${k} ${n}`).toContain(n);
  expect(after.XObject.length).toBe(flatNames.XObject.length);
}, 120_000);
