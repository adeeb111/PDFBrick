// Tracing a picture into shapes: a painting or a photo of a drawing becomes filled vector shapes that can be moved,
// recoloured and printed sharp at any size. The tracer is imagetracerjs (public domain, the Unlicense): it reduces
// the picture to a few colours and follows the edge of each patch of colour. Each patch becomes a filled shape on the
// page, where the picture was; the biggest first, so the smaller patches inside them lie on top. A patch with a
// see-through hole (a ring, a donut, the inside of an O) keeps the hole open: it is cut out of the shape.
import type { DInk } from './model';

interface Seg { type: 'L' | 'Q'; x1: number; y1: number; x2: number; y2: number; x3?: number; y3?: number }
interface TPath { segments: Seg[]; boundingbox: [number, number, number, number]; isholepath?: boolean; /** the holes in it: their places in its layer */ holechildren?: number[] }
export interface TraceData { layers: TPath[][]; palette: { r: number; g: number; b: number; a: number }[]; width: number; height: number }

const hex = (c: { r: number; g: number; b: number }) => `#${[c.r, c.g, c.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** The traced patches as filled shapes in the area `at` (page points), at most `max` of them (the biggest kept). */
export function traceToInk(td: TraceData, at: { x: number; y: number; w: number; h: number }, max = 1500, id: () => string): DInk[] {
  const kx = at.w / Math.max(1, td.width), ky = at.h / Math.max(1, td.height);
  const all: { area: number; ink: DInk }[] = [];
  /* a traced edge as points on the page (each curve as four short lines) */
  const outline = (p: TPath) => {
    const pts: [number, number, number][] = [];
    const put = (x: number, y: number) => pts.push([+(at.x + x * kx).toFixed(2), +(at.y + y * ky).toFixed(2), 0.4]);
    put(p.segments[0].x1, p.segments[0].y1);
    for (const s of p.segments) {
      if (s.type === 'Q' && s.x3 != null && s.y3 != null) for (let i = 1; i <= 4; i++) { const u = i / 4, v = 1 - u; put(v * v * s.x1 + 2 * v * u * s.x2 + u * u * s.x3, v * v * s.y1 + 2 * v * u * s.y2 + u * u * s.y3); }
      else put(s.x2, s.y2);
    }
    return pts;
  };
  td.layers.forEach((layer, ci) => {
    const c = td.palette[ci];
    /* a see-through patch keeps its colour and its opacity, so what lies under it still shows; a fully clear one is the
       background */
    if (!c || c.a < 8) return;
    const a = Math.round(Math.min(1, c.a / 255) * 100) / 100, op = a < 1 ? { op: a } : {};
    for (const p of layer) {
      /* a hole is drawn as part of the patch around it (below), not as a shape of its own */
      if (p.isholepath || !p.segments.length) continue;
      const [x1, y1, x2, y2] = p.boundingbox, area = (x2 - x1) * (y2 - y1);
      if (area < 2) continue;
      const pts = outline(p);
      const holes = (p.holechildren ?? []).map(i => layer[i]).filter(h => h?.isholepath && h.segments.length).map(outline).filter(h => h.length > 2);
      const col = hex(c);
      all.push({ area, ink: { id: id(), kind: 'pen', col, fill: col, straight: true, ...op, pts, ...(holes.length ? { holes } : {}) } });
    }
  });
  return all.sort((a, b) => b.area - a.area).slice(0, max).map(x => x.ink);
}

/** How the tracer is asked to trace: a few colours, each traced on its own (so a ring's inside is a hole in it). */
export const traceOptions = (colours = 12) => ({ numberofcolors: colours, colorquantcycles: 3, pathomit: 6, ltres: 1, qtres: 1, blurradius: 0, layering: 0 });

/** Traces a picture (a data or blob address) into shapes for the area `at`; null when it could not be read. */
export async function tracePicture(src: string, at: { x: number; y: number; w: number; h: number }, id: () => string, colours = 12): Promise<DInk[] | null> {
  const im = new Image(); im.src = src;
  try { await im.decode(); } catch { return null; }
  /* traced at most 360 pixels across: enough for a drawing, quick, and a few hundred shapes rather than thousands */
  const k = Math.min(1, 360 / Math.max(im.naturalWidth, im.naturalHeight, 1));
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
  const g = cv.getContext('2d', { willReadFrequently: true }); if (!g) return null;
  g.drawImage(im, 0, 0, cv.width, cv.height);
  const data = g.getImageData(0, 0, cv.width, cv.height);
  const { default: tracer } = await import('imagetracerjs') as unknown as { default: { imagedataToTracedata: (d: ImageData, o: object) => TraceData } };
  const td = tracer.imagedataToTracedata(data, traceOptions(colours));
  return traceToInk(td, at, 1500, id);
}
