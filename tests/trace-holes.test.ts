// Tracing a picture keeps its see-through holes open: a black ring on a clear background comes back as a ring (a
// filled outline with its inside cut out), on screen, in an SVG export and in the PDF; it once came back a solid
// disc (T53-1). The hole goes with the shape when it is moved, scaled, copied and saved.
import { it, expect } from 'vitest';
import { PDFDocument, PDFArray, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import tracer from 'imagetracerjs';
import { traceToInk, traceOptions, type TraceData } from '../src/draw/trace';
import { emptyPage, sanitizePage, mapInk, type DInk, type DPage } from '../src/draw/model';
import { toPrims, toSvg } from '../src/draw/display';
import { saveDrawingsOp } from '../src/draw/pdf';
import { shift } from '../src/draw/arrange';
import { scaleItems } from '../src/draw/features';

/* a 100 x 100 black ring (radius 20 to 40) on a clear background */
function ring(): ImageData {
  const w = 100, h = 100, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = Math.hypot(x + 0.5 - 50, y + 0.5 - 50);
    if (r >= 20 && r <= 40) data[(y * w + x) * 4 + 3] = 255;
  }
  return { width: w, height: h, data, colorSpace: 'srgb' } as ImageData;
}
/* even-odd: inside the outline and in none of its holes */
const inside = (pts: number[][], x: number, y: number) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const filled = (k: DInk, x: number, y: number) => [k.pts, ...(k.holes ?? [])].filter(r => inside(r, x, y)).length % 2 === 1;

function traced() {
  const td = (tracer as unknown as { imagedataToTracedata: (d: ImageData, o: object) => TraceData }).imagedataToTracedata(ring(), traceOptions());
  let i = 0;
  return traceToInk(td, { x: 0, y: 0, w: 100, h: 100 }, 1500, () => `K:${i++}`);
}

it('a ring traced keeps its hole', () => {
  const ink = traced();
  expect(ink).toHaveLength(1);
  const [k] = ink;
  expect(k.fill).toBe('#000000');
  expect(k.holes).toHaveLength(1);
  expect(filled(k, 50, 50)).toBe(false);
  expect(filled(k, 50, 20)).toBe(true);
});

it('the hole is cut out on screen and in an SVG, and kept through a save and reopen', () => {
  const [k] = traced();
  const p: DPage = { ...emptyPage(), ink: [k] };
  const svg = toSvg(toPrims(p));
  expect(svg).toMatch(/fill-rule="evenodd" fill="#000000"/);
  expect(svg.match(/ Z/g)!.length).toBeGreaterThanOrEqual(1);
  const back = sanitizePage(JSON.parse(JSON.stringify(p)));
  expect(back.ink[0].holes).toEqual(k.holes);
});

it('the hole is cut out in the PDF (filled even-odd)', async () => {
  const [k] = traced();
  const d = await PDFDocument.create(); d.addPage([200, 200]);
  const out = await saveDrawingsOp(new Map([[0, { ...emptyPage(), ink: [k] }]]), 'flatten').run(await d.save());
  const doc = await PDFDocument.load(out), c = doc.getPage(0).node.get(PDFName.of('Contents'));
  const ops = (c instanceof PDFArray ? c.asArray() : [c]).map(r => { const s = doc.context.lookup(r as PDFRef); return s instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()) : ''; }).join('\n');
  expect(ops).toMatch(/\bB\*/);
  expect(ops.match(/\bh\b/g)!.length).toBeGreaterThanOrEqual(2);
});

it('the hole moves and scales with its shape', () => {
  const [k] = traced();
  const p: DPage = { ...emptyPage(), ink: [structuredClone(k)] };
  shift(p, k.id, 100, 0);
  expect(filled(p.ink[0], 150, 50)).toBe(false);
  expect(filled(p.ink[0], 150, 20)).toBe(true);
  scaleItems(p, new Set([k.id]), { x: 150, y: 50 }, 2);
  expect(filled(p.ink[0], 150, 50)).toBe(false);
  expect(filled(p.ink[0], 150, 50 - 60)).toBe(true);
  const m = structuredClone(k); mapInk(m, q => [q[0], q[1] + 10, q[2]]);
  expect(m.holes![0][0][1]).toBeCloseTo(k.holes![0][0][1] + 10);
});
