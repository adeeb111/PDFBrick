// Finds a sheet of paper on a busy table: straight lines in the picture, then the four of them that best make one page.
// The colour of the table does not matter (detect.ts compares colours, which fails among other papers). Works on a
// small copy, fast enough to follow the camera.
import type { Pt } from './detect';

export interface Found { quad: Pt[]; /** 0 to 1: how much of the outline has an edge under it */ sure: number }
interface Line { c: number; s: number; r: number; v: number; a: number }

const BINS = 180;
/** The page in a small RGBA picture (its long side about 240), corners clockwise from the top left; null when four
 *  sides are not there. `lines`: how many lines to try (fewer is faster). `was`: the page followed until now (a camera),
 *  kept unless another is clearly better. */
export function findSheet(d: Uint8ClampedArray, w: number, h: number, lines = 30, was: Pt[] | null = null): Found | null {
  const { mag, ang, top } = edges(d, w, h);
  if (top < 12) return null;
  const all = straight(mag, ang, w, h, lines);
  // pairs of lines that run about the same way, well apart: a page's opposite sides
  const min = Math.min(w, h) * 0.22, pairs: [Line, Line, number][] = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const p = all[i], q = all[j]; let da = Math.abs(p.a - q.a), flip = false;
    if (da > 90) { da = 180 - da; flip = true; }
    if (da > 24) continue;
    /* (how far apart they are in the middle of the picture) */
    const at = (l: Line) => l.c * w / 2 + l.s * h / 2 - l.r, gap = flip ? Math.abs(at(p) + at(q)) : Math.abs(at(p) - at(q));
    if (gap >= min) pairs.push([p, q, flip ? (p.a + q.a + 180) / 2 % 180 : (p.a + q.a) / 2]);
  }
  const side = sideScore(mag, ang, w, h);
  let best: Found | null = null, most = 0, same: Found | null = null, held = 0;
  const reach = Math.hypot(w, h) * 0.02, KEEP = 0.72;
  for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) {
    let turn = Math.abs(pairs[i][2] - pairs[j][2]); if (turn > 90) turn = 180 - turn;
    if (turn < 62) continue;
    const [a, b] = pairs[i], [e, f] = pairs[j], q = [meet(a, e), meet(a, f), meet(b, f), meet(b, e)];
    if (q.some(p => !p || p.x < -w * 0.06 || p.y < -h * 0.06 || p.x > w * 1.06 || p.y > h * 1.06)) continue;
    const c = clockwise(q as Pt[]), area = areaOf(c) / (w * h);
    if (area < 0.15 || area > 0.985) continue;
    /* (the whole sheet, not a box printed on it or the part above a fold) */
    const size = Math.pow(area, 1.1);
    /* (even with perfect sides it would not win) */
    const kept = !!was && c.every((p, k) => Math.hypot(p.x - was[k].x, p.y - was[k].y) < reach);
    if (size <= most && !(kept && size > held)) continue;
    let sum = 0, low = 1;
    for (let k = 0; k < 4; k++) { const v = side(c[k], c[(k + 1) % 4]); sum += v; if (v < low) low = v; if (low < 0.3) break; }
    if (low < 0.3) continue;
    /* (a box printed on the page has paper on both sides of its line; the page's own edge has the table outside) */
    if (steps(d, w, h, c) < 3) continue;
    const sure = sum / 4 * 0.6 + low * 0.4, score = Math.pow(sure, 1.5) * size;
    if (score > most) { most = score; best = { quad: c, sure }; }
    if (kept && score > held) { held = score; same = { quad: c, sure }; }
  }
  if (same && held > most * KEEP) best = same;
  return best && best.sure >= 0.5 ? best : null;
}

/** How strongly the picture changes at each point and which way, thinned to the ridge of each edge. */
function edges(d: Uint8ClampedArray, w: number, h: number) {
  const n = w * h, raw = new Float32Array(n), ang = new Float32Array(n), mag = new Float32Array(n), ch = new Float32Array(n * 3);
  // a light blur, so print and cloth weave count for less than the edge of a sheet
  for (let c = 0; c < 3; c++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const g = (2 - Math.abs(dx)) * (2 - Math.abs(dy)); s += d[(Y * w + X) * 4 + c] * g; k += g; }
    ch[c * n + y * w + x] = s / k;
  }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; let m = 0, bx = 0, by = 0;
    for (let c = 0; c < 3; c++) {
      const o = c * n + i, gx = ch[o + 1] - ch[o - 1] + (ch[o + 1 - w] - ch[o - 1 - w] + ch[o + 1 + w] - ch[o - 1 + w]) / 2, gy = ch[o + w] - ch[o - w] + (ch[o + w - 1] - ch[o - w - 1] + ch[o + w + 1] - ch[o - w + 1]) / 2, v = Math.hypot(gx, gy);
      if (v > m) { m = v; bx = gx; by = gy; }
    }
    raw[i] = m; ang[i] = Math.atan2(by, bx);
  }
  let top = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, m = raw[i]; if (m < 6) continue;
    const dx = Math.round(Math.cos(ang[i])), dy = Math.round(Math.sin(ang[i]));
    if (m >= raw[i + dy * w + dx] && m > raw[i - dy * w - dx]) { mag[i] = m; if (m > top) top = m; }
  }
  return { mag, ang, top };
}

/** The strongest straight lines (Hough): each edge point votes for the lines it can lie on, facing the way it faces. */
function straight(mag: Float32Array, ang: Float32Array, w: number, h: number, want: number): Line[] {
  const R = Math.ceil(Math.hypot(w, h)), cols = 2 * R + 1, acc = new Float32Array(BINS * cols);
  const cos = Array.from({ length: BINS }, (_, a) => Math.cos(a * Math.PI / BINS)), sin = Array.from({ length: BINS }, (_, a) => Math.sin(a * Math.PI / BINS));
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const m = mag[y * w + x]; if (!m) continue;
    /* (a faint edge counts too: white paper on white paper) */
    const v = Math.min(1, m / 40) * 0.6 + 0.4, a0 = Math.round(ang[y * w + x] * BINS / Math.PI);
    for (let k = -6; k <= 6; k++) { const a = ((a0 + k) % BINS + BINS) % BINS, r = Math.round(x * cos[a] + y * sin[a]) + R; acc[a * cols + r] += v; }
  }
  const out: Line[] = [], floor = Math.min(w, h) * 0.16;
  // neighbouring distances are read together: a page's side is rarely perfectly straight
  const sum = new Float32Array(acc.length);
  for (let a = 0; a < BINS; a++) for (let r = 1; r < cols - 1; r++) sum[a * cols + r] = acc[a * cols + r - 1] * 0.7 + acc[a * cols + r] + acc[a * cols + r + 1] * 0.7;
  const heap: { a: number; r: number; v: number }[] = [];
  for (let a = 0; a < BINS; a++) for (let r = 1; r < cols - 1; r++) { const v = sum[a * cols + r]; if (v > floor && v >= sum[a * cols + r - 1] && v >= sum[a * cols + r + 1]) heap.push({ a, r: r - R, v }); }
  heap.sort((p, q) => q.v - p.v);
  for (const p of heap) {
    if (out.length >= want) break;
    /* (nearly the line of one already taken: the same angle and place, or the opposite angle) */
    const near = out.some(o => { let da = Math.abs(o.a - p.a), r = p.r; if (da > 90) { da = 180 - da; r = -r; } return da < 7 && Math.abs(o.r - r) < 7; });
    if (!near) out.push({ a: p.a, r: p.r, v: p.v, c: cos[p.a], s: sin[p.a] });
  }
  return out;
}

const meet = (p: Line, q: Line): Pt | null => { const k = p.c * q.s - p.s * q.c; return Math.abs(k) < 1e-6 ? null : { x: (p.r * q.s - q.r * p.s) / k, y: (p.c * q.r - q.c * p.r) / k }; };

/** Part of a side with an edge under it, running its way (0 to 1). A side along the picture's own border has none to
 *  show, and counts as half there. */
function sideScore(mag: Float32Array, ang: Float32Array, w: number, h: number) {
  return (p: Pt, q: Pt) => {
    const len = Math.hypot(q.x - p.x, q.y - p.y), n = Math.max(12, Math.round(len / 3)), nx = -(q.y - p.y) / len, ny = (q.x - p.x) / len, face = Math.atan2(ny, nx);
    let hit = 0;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t;
      if (x < 2 || y < 2 || x > w - 3 || y > h - 3) { hit += 0.5; continue; }
      let got = 0;
      for (let k = -4; k <= 4 && got < 1; k++) {
        const X = Math.round(x + nx * k), Y = Math.round(y + ny * k); if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1) continue;
        const m = mag[Y * w + X]; if (!m) continue;
        if (Math.abs(Math.cos(ang[Y * w + X] - face)) < 0.9) continue;
        got = Math.max(got, (Math.abs(k) <= 2 ? 1 : 0.7) * Math.min(1, 0.5 + m / 60));
      }
      hit += got;
    }
    return hit / n;
  };
}

/** How many sides have another colour outside than inside. */
function steps(d: Uint8ClampedArray, w: number, h: number, q: Pt[]) {
  let n = 0;
  for (let k = 0; k < 4; k++) {
    const p = q[k], r = q[(k + 1) % 4], len = Math.hypot(r.x - p.x, r.y - p.y) || 1, nx = (r.y - p.y) / len, ny = -(r.x - p.x) / len; let there = 0, off = 0, all = 0;
    for (let i = 1; i < 24; i++) {
      const x = p.x + (r.x - p.x) * i / 24, y = p.y + (r.y - p.y) * i / 24, at = (o: number) => { const X = Math.round(x + nx * o), Y = Math.round(y + ny * o); return X < 0 || Y < 0 || X >= w || Y >= h ? -1 : (Y * w + X) * 4; };
      const a = at(6), b = at(-6); if (b < 0) continue; all++;
      if (a < 0) { off++; continue; }
      if (Math.max(Math.abs(d[a] - d[b]), Math.abs(d[a + 1] - d[b + 1]), Math.abs(d[a + 2] - d[b + 2])) > 9) there++;
    }
    /* (a side at the picture's border: nothing outside to compare) */
    if (all && (there + off) / all > 0.5) n++;
  }
  return n;
}

const areaOf = (q: Pt[]) => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % q.length]; return s + p.x * n.y - n.x * p.y; }, 0)) / 2;
function clockwise(q: Pt[]): Pt[] {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4, cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  const c = [...q].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let s = 0; c.forEach((p, i) => { if (p.x + p.y < c[s].x + c[s].y) s = i; });
  return [...c.slice(s), ...c.slice(0, s)];
}

/** A side as it really runs: how far it leaves the straight line, at STEPS + 1 even places from corner to corner. */
export type Bend = Pt[];
export const STEPS = 16;
export interface Sheet { quad: Pt[]; bends: Bend[] | null }

/** Follows each side of a found page (top, right, bottom, left, each running clockwise) where a folded or curled sheet
 *  bows away from the straight line, and moves the corners onto the sheet's own. Picture about 480 on its long side. */
export function follow(d: Uint8ClampedArray, w: number, h: number, quad: Pt[]): Sheet {
  const { mag, ang } = edges(d, w, h), R = Math.round(Math.min(w, h) * 0.05), K = 2 * R + 1, N = 40;
  const off: (Float32Array | null)[] = [], nrm: Pt[] = [];
  for (let k = 0; k < 4; k++) {
    const p = quad[k], q = quad[(k + 1) % 4], len = Math.hypot(q.x - p.x, q.y - p.y) || 1, n = { x: (q.y - p.y) / len, y: -(q.x - p.x) / len }, face = Math.atan2(n.y, n.x);
    nrm.push(n);
    // the best smooth path beside the line: each place prefers a strong edge facing the right way, and little change
    const gain = (i: number, o: number) => {
      const t = i / (N - 1), X = Math.round(p.x + (q.x - p.x) * t + n.x * o), Y = Math.round(p.y + (q.y - p.y) * t + n.y * o);
      if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1) return 0;
      let g = 0;
      for (const j of [0, -1, 1, -w, w]) { const m = mag[Y * w + X + j]; if (m && Math.abs(Math.cos(ang[Y * w + X + j] - face)) > 0.85) g = Math.max(g, Math.min(1, 0.45 + m / 70) * (j ? 0.85 : 1)); }
      return g;
    };
    let score = new Float32Array(K); const from: Int16Array[] = [];
    for (let o = 0; o < K; o++) score[o] = gain(0, o - R);
    for (let i = 1; i < N; i++) {
      const next = new Float32Array(K), was = new Int16Array(K);
      for (let o = 0; o < K; o++) {
        let b = -1e9, at = o;
        for (let j = -2; j <= 2; j++) { const f = o + j; if (f < 0 || f >= K) continue; const v = score[f] - Math.abs(j) * 0.22; if (v > b) { b = v; at = f; } }
        /* (a little outward is better than a little inward: nothing of the page is cut off) */
        next[o] = b + gain(i, o - R) + (o - R) / R * 0.03; was[o] = at;
      }
      from.push(was); score = next;
    }
    let o = 0; for (let j = 1; j < K; j++) if (score[j] > score[o]) o = j;
    const path = new Float32Array(N); let hit = 0;
    for (let i = N - 1; i >= 0; i--) { path[i] = o - R; if (gain(i, o - R) > 0) hit++; if (i) o = from[i - 1][o]; }
    off.push(hit / N > 0.72 ? even(path) : null);
  }
  if (off.every(o => !o)) return { quad, bends: null };
  const corners = quad.map((p, k) => { const a = off[k]?.[0] ?? 0, b = off[(k + 3) % 4]?.[N - 1] ?? 0, m = nrm[(k + 3) % 4]; return { x: p.x + nrm[k].x * a + m.x * b, y: p.y + nrm[k].y * a + m.y * b }; });
  const bends = off.map((o, k) => Array.from({ length: STEPS + 1 }, (_, i) => {
    if (!o || !i || i === STEPS) return { x: 0, y: 0 };
    /* (measured from the straight line between the corners as they are now) */
    const t = i / STEPS, f = t * (N - 1), j = Math.min(N - 2, Math.floor(f)), v = o[j] + (o[j + 1] - o[j]) * (f - j) - (o[0] * (1 - t) + o[N - 1] * t);
    return { x: nrm[k].x * v, y: nrm[k].y * v };
  }));
  return { quad: corners, bends };
}
/** Smoothed along its length, its ends kept. */
function even(p: Float32Array): Float32Array {
  let a = p;
  for (let r = 0; r < 3; r++) { const b = new Float32Array(a.length); for (let i = 0; i < a.length; i++) { const l = a[Math.max(0, i - 1)], n = a[Math.min(a.length - 1, i + 1)]; b[i] = (l + a[i] * 2 + n) / 4; } a = b; }
  return a;
}
