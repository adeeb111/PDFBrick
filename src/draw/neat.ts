// Links, their words and the titles of groups, put where nothing is in their way: for a picture of its own (picture.ts),
// where nobody moves things by hand afterwards. The boxes stay where the layout put them; a page in Draw is not touched.
import { portPoint, slantOf, type Pt } from './geometry';
import { crosses, linkRoute, routeCtx } from './display';
import { textWidth } from './measure';
import type { DBox, DLink, DPage } from './model';

export interface Rect { left: number; right: number; top: number; bottom: number }
/** A link's words: their lines, round x, the first one's baseline at y. */
export interface Words { lines: string[]; x: number; y: number }
export interface Neat { routes: Map<string, Pt[]>; words: Map<string, Words>; /** titles that a link still runs through, by their frame */ crossed: string[]; /** how much is still in the way */ faults: number; /** so many links that not all were looked at: some may run through boxes */ loose?: boolean }

const SIZE = 10, ROW = 12.5, MOST = 1500;
const rectOf = (b: DBox, pad = 0): Rect => ({ left: b.x - b.w / 2 - pad, right: b.x + b.w / 2 + pad, top: b.y - b.h / 2 - pad, bottom: b.y + b.h / 2 + pad });
const meet = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const holds = (o: DBox, b: DBox) => o !== b && Math.abs(o.x - b.x) <= (o.w - b.w) / 2 + 0.1 && Math.abs(o.y - b.y) <= (o.h - b.h) / 2 + 0.1;
const round = (pts: Pt[]): Rect => { const r = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }; for (const p of pts) { r.left = Math.min(r.left, p.x); r.right = Math.max(r.right, p.x); r.top = Math.min(r.top, p.y); r.bottom = Math.max(r.bottom, p.y); } return r; };
export const runsThrough = (pts: Pt[], o: Rect) => pts.some((q, i) => i > 0 && crosses(pts[i - 1], q, o));
const long = (pts: Pt[]) => pts.reduce((s, q, i) => (i ? s + Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y) : 0), 0);
/** Points at even steps along a line. */
function steps(pts: Pt[], step: number): Pt[] {
  const out: Pt[] = []; let left = 0;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y); let at = left; for (; at < L; at += step) out.push({ x: a.x + (b.x - a.x) * at / L, y: a.y + (b.y - a.y) * at / L }); left = at - L; }
  return out;
}
const inside = (b: DBox, p: Pt) => { const x = Math.abs(p.x - b.x) / (b.w / 2), y = Math.abs(p.y - b.y) / (b.h / 2); return b.shape === 'circle' ? x * x + y * y < 1 : b.shape === 'diamond' ? x + y < 1 : b.shape === 'slant' ? y < 1 && Math.abs(p.x - b.x + slantOf(b) * (p.y - b.y) / b.h) < (b.w - slantOf(b)) / 2 : x < 1 && y < 1; };
/** A line from middle to middle, cut where it leaves the first box and where it comes to the last. */
function cutAt(pts: Pt[], A: DBox, B: DBox): Pt[] | null {
  let i = 0, j = pts.length - 1; while (i < j && inside(A, pts[i])) i++; while (j > i && inside(B, pts[j])) j--;
  if (!i || j === pts.length - 1 || j <= i) return null;
  const edge = (b: DBox, p: Pt, q: Pt) => { for (let k = 0; k < 12; k++) { const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; if (inside(b, m)) p = m; else q = m; } return q; };
  return [edge(A, pts[i - 1], pts[i]), ...pts.slice(i, j + 1), edge(B, pts[j + 1], pts[j])];
}
const curve = (a: Pt, c: Pt, d: Pt, z: Pt, n = 28): Pt[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return { x: u * u * u * a.x + 3 * u * u * t * c.x + 3 * u * t * t * d.x + t * t * t * z.x, y: u * u * u * a.y + 3 * u * u * t * c.y + 3 * u * t * t * d.y + t * t * t * z.y }; });

const FAR = [24, 36, 50, 66, 84, 106, 132, 165, 210, 270, 350, 460];
/** The ways a link may go round what is between its boxes: out of one side and back in at the same side, or in a bow. */
function* ways(A: DBox, B: DBox, n = 28): Generator<Pt[] | null> {
  for (const s of [1, -1]) for (const d of FAR) {
    const a = portPoint(A, { u: s, v: 0 }), z = portPoint(B, { u: s, v: 0 }), x = (s > 0 ? Math.max(a.x, z.x) : Math.min(a.x, z.x)) + s * d; yield curve(a, { x, y: a.y }, { x, y: z.y }, z, n);
    const b = portPoint(A, { u: 0, v: s }), y = portPoint(B, { u: 0, v: s }), h = (s > 0 ? Math.max(b.y, y.y) : Math.min(b.y, y.y)) + s * d; yield curve(b, { x: b.x, y: h }, { x: y.x, y: h }, y, n);
  }
  const L = Math.hypot(B.x - A.x, B.y - A.y) || 1, nx = -(B.y - A.y) / L, ny = (B.x - A.x) / L;
  for (const s of [1, -1]) for (const d of FAR) { const k = s * d * 4 / 3, c = cutAt(curve(A, { x: A.x + (B.x - A.x) * 0.25 + nx * k, y: A.y + (B.y - A.y) * 0.25 + ny * k }, { x: A.x + (B.x - A.x) * 0.75 + nx * k, y: A.y + (B.y - A.y) * 0.75 + ny * k }, B, Math.round(n * 1.3)), A, B); yield c; }
}
/** A box's loops to itself: off each corner, the next ones wider. */
function* loops(A: DBox): Generator<Pt[]> {
  for (const k of [1, 1.7, 2.4, 3.1]) for (const [sx, sy] of [[1, -1], [1, 1], [-1, -1], [-1, 1]]) {
    const r = Math.max(8, Math.min(18, A.h / 2)), x = A.x + sx * A.w / 2, y = A.y + sy * A.h / 2;
    if (A.shape === 'circle' || A.shape === 'diamond') { const p = portPoint(A, { u: sx * 0.45, v: sy }), q = portPoint(A, { u: sx, v: sy * 0.3 }), e = { x: x + sx * r * k * 0.8, y: y + sy * r * k * 0.8 }; yield [p, { x: p.x, y: e.y }, e, { x: e.x, y: q.y }, q]; }
    else yield [{ x: x - sx * r, y }, { x: x - sx * r, y: y + sy * r * 1.6 * k }, { x: x + sx * r * 1.6 * k, y: y + sy * r * 1.6 * k }, { x: x + sx * r * 1.6 * k, y: y - sy * r * 0.9 }, { x, y: y - sy * r * 0.9 }];
  }
}

/** Streets between the boxes, for links that no curve takes to the other end: beside every box, three to a side, and
 *  to the middle of each side. */
interface Streets { xs: number[]; ys: number[]; shut: Uint8Array; /** for one walk after the other: what a place cost, where it was come from, and in which walk */ cost: Float64Array; back: Int32Array; seen: Int32Array; done: Int32Array; walks: number }
function streets(solid: DBox[]): Streets | null {
  const lanes = (l: number[]) => [...new Set(l.map(v => Math.round(v / 3) * 3))].sort((a, b) => a - b);
  const xs = lanes(solid.flatMap(b => [b.x, ...[10, 18, 26].flatMap(d => [b.x - b.w / 2 - d, b.x + b.w / 2 + d])])), ys = lanes(solid.flatMap(b => [b.y, ...[10, 18, 26].flatMap(d => [b.y - b.h / 2 - d, b.y + b.h / 2 + d])]));
  if (xs.length * ys.length > 400_000) return null;
  const shut = new Uint8Array(xs.length * ys.length), first = (l: number[], v: number) => { let a = 0, b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m] <= v) a = m + 1; else b = m; } return a; };
  for (const b of solid) { const r = rectOf(b, 5); for (let j = first(ys, r.top); j < ys.length && ys[j] < r.bottom; j++) for (let i = first(xs, r.left); i < xs.length && xs[i] < r.right; i++) shut[j * xs.length + i] = 1; }
  const n = shut.length * 2; return { xs, ys, shut, cost: new Float64Array(n), back: new Int32Array(n), seen: new Int32Array(n), done: new Int32Array(n), walks: 0 };
}
/** The shortest way along the streets with few turns, away from `busy` places. */
function walk(S: Streets, A: DBox, B: DBox, busy: (x: number, y: number) => boolean): Pt[] | null {
  const { xs, ys, shut } = S, W = xs.length, near = (l: number[], v: number) => { let k = 0; for (let i = 1; i < l.length; i++) if (Math.abs(l[i] - v) < Math.abs(l[k] - v)) k = i; return k; };
  const doors = (b: DBox) => [[1, 0], [-1, 0], [0, 1], [0, -1]].flatMap(([u, v]) => { const d = Math.abs(u) === 1 ? 0 : 1, n = near(ys, b.y + v * (b.h / 2 + (d ? 10 : 0))) * W + near(xs, b.x + u * (b.w / 2 + (d ? 0 : 10))); return shut[n] ? [] : [{ n, d, p: portPoint(b, { u, v }) }]; });
  const from = doors(A), to = doors(B); if (!from.length || !to.length) return null;
  const { cost, back, seen, done } = S, now = ++S.walks, set = (s: number, c: number, b: number) => { seen[s] = now; cost[s] = c; back[s] = b; }, heap: number[] = [], what: number[] = [], far = (n: number) => (Math.abs(xs[n % W] - B.x) + Math.abs(ys[Math.floor(n / W)] - B.y)) * 1.2;
  /* (the next place to look at comes from a heap: its costs and its places, in two lists) */
  const push = (c: number, s: number) => { let i = heap.length; heap.push(c); what.push(s); while (i) { const j = (i - 1) >> 1; if (heap[j] <= c) break; heap[i] = heap[j]; what[i] = what[j]; i = j; } heap[i] = c; what[i] = s; };
  const pop = () => { const top = what[0], c = heap.pop()!, s = what.pop()!, n = heap.length; if (n) { let i = 0; for (;;) { let m = 2 * i + 1; if (m >= n) break; if (m + 1 < n && heap[m + 1] < heap[m]) m++; if (heap[m] >= c) break; heap[i] = heap[m]; what[i] = what[m]; i = m; } heap[i] = c; what[i] = s; } return top; };
  for (const { n, d } of from) { const c = busy(xs[n % W], ys[Math.floor(n / W)]) ? 50 : 0; set(n * 2 + d, c, -1); push(c + far(n), n * 2 + d); }
  const goal = new Map(to.map(q => [q.n * 2 + q.d, q])); let end = -1;
  while (heap.length) {
    const s = pop(); if (goal.has(s)) { end = s; break; } if (done[s] === now) continue; done[s] = now;
    const n = s >> 1, d = s & 1, i = n % W, j = Math.floor(n / W), c = cost[s];
    const go = (s2: number, more: number) => { if (goal.has(s2) && busy(xs[(s2 >> 1) % W], ys[Math.floor((s2 >> 1) / W)])) more += 50; if (seen[s2] !== now || c + more < cost[s2]) { set(s2, c + more, s); push(c + more + far(s2 >> 1), s2); } };
    go(n * 2 + (1 - d), 28);
    for (const k of [-1, 1]) { const i2 = d ? i : i + k, j2 = d ? j + k : j; if (i2 < 0 || j2 < 0 || i2 >= W || j2 >= ys.length) continue; const n2 = j2 * W + i2; if (shut[n2]) continue; const L = Math.abs(xs[i2] - xs[i]) + Math.abs(ys[j2] - ys[j]); go(n2 * 2 + d, L * (busy((xs[i] + xs[i2]) / 2, (ys[j] + ys[j2]) / 2) ? 5 : 1)); }
  }
  if (end < 0) return null;
  const pts: Pt[] = [goal.get(end)!.p]; let s = end; for (;;) { const n = s >> 1; if (back[s] < 0 || back[s] >> 1 !== n) pts.push({ x: xs[n % W], y: ys[Math.floor(n / W)] }); if (back[s] < 0) break; s = back[s]; }
  pts.push(from.find(q => q.n * 2 + q.d === s)!.p); pts.reverse();
  /* only the corners, a little rounded; the ends stand square on their boxes */
  for (const [a, b] of [[0, 1], [pts.length - 1, pts.length - 2]]) if (Math.abs(pts[a].x - pts[b].x) < Math.abs(pts[a].y - pts[b].y)) pts[b].x = pts[a].x; else pts[b].y = pts[a].y;
  const flat = pts.filter((q, i) => !i || i === pts.length - 1 || Math.abs((q.x - pts[i - 1].x) * (pts[i + 1].y - q.y) - (q.y - pts[i - 1].y) * (pts[i + 1].x - q.x)) > 0.6);
  return flat.flatMap((q, i) => {
    if (!i || i === flat.length - 1) return [q]; const a = flat[i - 1], b = flat[i + 1], la = Math.hypot(a.x - q.x, a.y - q.y), lb = Math.hypot(b.x - q.x, b.y - q.y), r = Math.min(6, la / 2, lb / 2); if (r < 1) return [q];
    const p1 = { x: q.x + (a.x - q.x) * r / la, y: q.y + (a.y - q.y) * r / la }, p2 = { x: q.x + (b.x - q.x) * r / lb, y: q.y + (b.y - q.y) * r / lb };
    return [p1, { x: (p1.x + p2.x + 2 * q.x) / 4, y: (p1.y + p2.y + 2 * q.y) / 4 }, p2];
  });
}

/** Finds the ways and places. `titles`: which frame each title (a text) belongs to; a title is moved on the page. */
export function neat(p: DPage, titles: Map<string, string>): Neat {
  const out: Neat = { routes: new Map(), words: new Map(), crossed: [], faults: 0 };
  if (p.links.length > MOST) { out.loose = true; return out; }
  const ctx = routeCtx(p), frames = p.boxes.filter(b => b.fill === 'none' && !b.text), frame = new Set(frames.map(f => f.id)), solid = p.boxes.filter(b => !frame.has(b.id)), room = solid.map(b => ({ b, r: rectOf(b, 5) }));
  // ---- ways: the straight links are where they are; the others go round, the short ones first
  /* (points on the lines kept, x and y one after the other, by the square of 8 they lie in) */
  const lines: { l: DLink; pts: Pt[]; r: Rect }[] = [], dots = new Map<number, number[]>(), cell = (x: number, y: number) => (Math.floor(x / 8) + 1_000_000) * 4_000_000 + Math.floor(y / 8);
  const keep = (l: DLink, pts: Pt[]) => { out.routes.set(l.id, pts); lines.push({ l, pts, r: round(pts) }); for (const q of steps(pts, 6)) { const k = cell(q.x, q.y), d = dots.get(k); if (d) d.push(q.x, q.y); else dots.set(k, [q.x, q.y]); } };
  const beside = (x: number, y: number) => { const k = cell(x, y); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const d = dots.get(k + i * 4_000_000 + j); if (d) for (let m = 0; m < d.length; m += 2) { const dx = d[m] - x, dy = d[m + 1] - y; if (dx * dx + dy * dy < 49) return true; } } return false; };
  /* how much of a line lies on others (where links meet at a box they come together). It, and the two below, stop at `most`:
     a way that is worse than the best one already is not looked at to its end */
  const shared = (pts: Pt[], most = Infinity) => {
    const a = pts[0], z = pts[pts.length - 1]; let n = 0, left = 0;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], L = Math.hypot(q.x - p.x, q.y - p.y); let at = left;
      for (; at < L; at += 6) { const x = p.x + (q.x - p.x) * at / L, y = p.y + (q.y - p.y) * at / L; if ((x - a.x) ** 2 + (y - a.y) ** 2 < 484 || (x - z.x) ** 2 + (y - z.y) ** 2 < 484) continue; if (beside(x, y) && ++n >= most) return n; }
      left = at - L;
    }
    return n;
  };
  const over = (pts: Pt[], most = Infinity) => {
    const r = round(pts); let n = 0;
    for (const o of lines) if (meet(r, o.r)) for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], ux = b.x - a.x, uy = b.y - a.y, l = Math.min(a.x, b.x), g = Math.max(a.x, b.x), t = Math.min(a.y, b.y), f = Math.max(a.y, b.y); if (g < o.r.left || l > o.r.right || f < o.r.top || t > o.r.bottom) continue;
      for (let j = 1; j < o.pts.length; j++) {
        const c = o.pts[j - 1], d = o.pts[j]; if ((c.x < l && d.x < l) || (c.x > g && d.x > g) || (c.y < t && d.y < t) || (c.y > f && d.y > f)) continue;
        const vx = d.x - c.x, vy = d.y - c.y; if ((ux * (c.y - a.y) - uy * (c.x - a.x)) * (ux * (d.y - a.y) - uy * (d.x - a.x)) < 0 && (vx * (a.y - c.y) - vy * (a.x - c.x)) * (vx * (b.y - c.y) - vy * (b.x - c.x)) < 0 && ++n >= most) return n;
      }
    }
    return n;
  };
  /* (through a box is out of the question; close by one is only not nice) */
  const through = (pts: Pt[], A: DBox, B: DBox, most = Infinity) => { const r = round(pts); let n = 0; for (const o of room) if (n >= most) return n; else if (o.b !== A && o.b !== B && meet(r, o.r) && runsThrough(pts, o.r)) n += runsThrough(pts, rectOf(o.b, 1)) ? 5000 : 120; return n; };
  let net: Streets | null | undefined;
  const round2: { l: DLink; A: DBox; B: DBox; pts: Pt[]; long: number }[] = [];
  for (const l of p.links) { const A = ctx.byId.get(l.a), B = ctx.byId.get(l.b), r = linkRoute(p, l, ctx); if (!A || !B || !r) continue; if ((r.pts.length === 2 && !shared(r.pts) && through(r.pts, A, B) < 5000) || (A !== B && (frame.has(A.id) || frame.has(B.id)))) keep(l, r.pts); else round2.push({ l, A, B, pts: r.pts, long: A === B ? 0 : long(r.pts) }); }
  round2.sort((a, b) => a.long - b.long);
  round2.forEach(({ l, A, B, pts }, at) => {
    /* (in a tangle of hundreds only the first ones look for a better way, so it stays quick) */
    if (at > 40_000 / p.links.length) { if (A !== B && !out.loose && through(pts, A, B) >= 5000) out.loose = true; keep(l, pts); return; }
    const others = frames.filter(f => f !== A && f !== B && !holds(f, A) && !holds(f, B)), few = lines.length < 200;
    let best = pts, least = Infinity;
    const take = (c: Pt[], more = 0) => {
      let n = long(c) + more; if (n >= least) return; n += through(c, A, B, least - n); if (n >= least) return;
      for (const f of others) if (runsThrough(c, rectOf(f))) n += 400; if (n >= least) return;
      n += Math.min(4000, shared(c, (least - n) / 60) * 60); if (n < least && few) n += over(c, (least - n) / 45) * 45; if (n < least) { least = n; best = c; }
    };
    if (A === B) for (const c of loops(A)) take(c); else { take(pts, pts.length > 2 && pts.length < 10 ? 40 : 0); let k = 0, won = -1; for (const c of ways(A, B)) { const was = least; if (c) take(c); if (least < was) won = k; k++; } /* (drawn finer when it is long) */ if (won >= 0 && long(best) > 250) { k = 0; for (const c of ways(A, B, Math.min(160, Math.round(long(best) / 9)))) if (k++ === won && c) best = c; } }
    if (A !== B && (through(best, A, B) >= 5000 || shared(best) > 3) && (net === undefined ? (net = streets(solid)) : net)) { const c = walk(net!, A, B, (x, y) => dots.has(cell(x, y))); if (c) take(c); }
    out.faults += (through(best, A, B) >= 5000 ? 4 : 0) + (shared(best) > 3 ? 1 : 0); keep(l, best);
  });
  // ---- titles: along the top of their frame, else along its bottom, where no link runs
  const taken: Rect[] = [], hits = (r: Rect) => lines.reduce((n, o) => n + (meet(r, o.r) && runsThrough(o.pts, r) ? 1 : 0), 0);
  for (const x of p.texts) {
    const f = ctx.byId.get(titles.get(x.id) ?? ''); if (!f) continue;
    const rows = x.text.split('\n'), size = x.size ?? 11, w = Math.max(...rows.map(s => textWidth(s, size))) * 1.03, tall = (rows.length - 1) * size * 1.3, L = f.x - f.w / 2 + 10, R = f.x + f.w / 2 - 10 - w, own = frames.filter(o => holds(f, o)).map(o => rectOf(o));
    let least = Infinity, spot = { x: x.x, y: x.y }, area: Rect | null = null;
    for (const y of rows.length > 1 ? [x.y] : [x.y, f.y + f.h / 2 - 7]) for (let left = L; ; left = Math.min(left + 8, Math.max(R, L))) {
      const r = { left: left - 3, right: left + w + 3, top: y - size, bottom: y + tall + 4 };
      const n = hits(r) * 100 + (solid.some(b => meet(r, rectOf(b))) ? 500 : 0) + (own.some(o => meet(r, o)) ? 200 : 0) + (y === x.y ? 0 : 20) + (left - L) / 1000;
      if (n < least) { least = n; spot = { x: left, y }; area = r; }
      if (least < 20 || left >= R) break;
    }
    x.x = spot.x; x.y = spot.y; if (area) taken.push(area); if (least >= 100) { out.crossed.push(f.id); out.faults += 2; }
  }
  // ---- words of links: beside their own line, away from everything else
  const solidR = solid.map(b => rectOf(b, 2)), clear = (r: Rect, self: string, most: number) => {
    let n = 0; for (const o of solidR) if (meet(r, o)) { n += 1000; if (n >= most) return n; } const air = { left: r.left - 6, right: r.right + 6, top: r.top - 5, bottom: r.bottom + 5 }; for (const o of taken) if (meet(r, o)) n += 800; if (n) return n; if (taken.some(o => meet(air, o))) n += 16;
    for (const o of lines) if (n >= most) return n; else if (meet(r, o.r) && runsThrough(o.pts, r)) n += o.l.id === self ? 200 : 90;
    for (const f of frames) { const o = rectOf(f); if (meet(r, o) && !(r.left > o.left && r.right < o.right && r.top > o.top && r.bottom < o.bottom)) n += 12; }
    return n;
  };
  for (const { l, pts } of [...lines]) if (l.label) {
    const whole = long(pts), at = (t: number): { q: Pt; nx: number; ny: number } => { let left = whole * t; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y); if (left <= L && L) return { q: { x: a.x + (b.x - a.x) * left / L, y: a.y + (b.y - a.y) * left / L }, nx: -(b.y - a.y) / L, ny: (b.x - a.x) / L }; left -= L; } return { q: pts[pts.length - 1], nx: 0, ny: -1 }; };
    const forms = [[l.label], ...[60, 110, 170].filter(w => textWidth(l.label!, SIZE, false) > w + 10).map(w => wrapped(l.label!, w)).filter(x => x.length > 1)]; let least = Infinity, best: Words | null = null, area: Rect | null = null;
    forms.forEach((ls, form) => {
      const w = Math.max(...ls.map(s => textWidth(s, SIZE, false))) * 1.04, h = ls.length * ROW - 1.5;
      for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.1, 0.9]) for (const gap of [4, 10]) for (const side of [1, -1]) {
        const { q, nx, ny } = at(t), away = side * (nx > 0.3 || (Math.abs(nx) <= 0.3 && ny < 0) ? 1 : -1), far = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2 + gap, x = q.x + nx * away * far, y = q.y + ny * away * far;
        const r = { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 }, cost = Math.abs(t - 0.5) * 40 + (side < 0 ? 2 : 0) + (gap - 4) * 2 + (form ? 14 + form : 0); if (cost >= least) continue;
        const n = cost + clear(r, l.id, least - cost); if (n < least) { least = n; area = r; best = { lines: ls, x, y: r.top + 8.6 }; }
      }
    });
    if (best && area) { out.words.set(l.id, best); taken.push(area); if (least >= 800) out.faults += 2; else if (least >= 90) out.faults++; }
  }
  return out;
}
/** Words in lines of this width; a longer word keeps its line. */
function wrapped(s: string, w: number): string[] {
  const out: string[] = []; let now = ''; for (const x of s.split(' ')) { const y = now ? `${now} ${x}` : x; if (now && textWidth(y, SIZE, false) > w) { out.push(now); now = x; } else now = y; } return now ? [...out, now] : out;
}
