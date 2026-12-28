// How much room a drawing takes.
import type { Prim } from './display';

/** Bounds of what is drawn, including stroke width (DR292: exported SVGs were cut at the edge), a little space round
 *  it; null when nothing is drawn. `textW`: how wide words are, as the one who shows them measures. */
export function boundsOf(prims: Prim[], textW: (text: string, size: number, bold?: boolean) => number): { x: number; y: number; w: number; h: number } | null {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (x: number, y: number, pad = 0) => { x1 = Math.min(x1, x - pad); y1 = Math.min(y1, y - pad); x2 = Math.max(x2, x + pad); y2 = Math.max(y2, y + pad); };
  for (const pr of prims) {
    if (pr.t === 'frame') { add(pr.x, pr.y); add(pr.x + pr.w, pr.y + pr.h); continue; }
    if (pr.t === 'run') { add(pr.x, pr.y - pr.size); add(pr.x + textW(pr.s, pr.size), pr.y + pr.size * 0.3); continue; }
    if (pr.t === 'rect' || pr.t === 'image') { const sw = pr.t === 'rect' ? pr.sw : 0; add(pr.x, pr.y, sw); add(pr.x + pr.w, pr.y + pr.h, sw); }
    else if (pr.t === 'glyph') { add(pr.x, pr.y); add(pr.x + pr.size, pr.y + pr.size); }
    else if (pr.t === 'ellipse') { add(pr.cx - pr.rx, pr.cy - pr.ry, pr.sw); add(pr.cx + pr.rx, pr.cy + pr.ry, pr.sw); }
    else if (pr.t === 'poly') pr.pts.forEach(q => add(q.x, q.y, pr.sw / 2 + (pr.arrowEnd || pr.arrowStart ? 8 : 0)));
    else { const w = textW(pr.s, pr.size, pr.bold); add(pr.anchor === 'middle' ? pr.x - w / 2 : pr.x, pr.y - pr.size); add(pr.anchor === 'middle' ? pr.x + w / 2 : pr.x + w, pr.y + pr.size * 0.3); }
  }
  if (!Number.isFinite(x1)) return null;
  const m = 8;
  return { x: x1 - m, y: y1 - m, w: x2 - x1 + 2 * m, h: y2 - y1 + 2 * m };
}
