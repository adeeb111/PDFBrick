// What a scanned or photographed picture holds: where the page is (its four corners, for straightening), where
// several separate items are (receipts or photos laid on one scanner glass), and whether two pages are the same
// (scanned twice). Worked out on a small copy of the picture, so it is quick on large photos.

import { findSheet, follow, type Sheet } from './edges';

export type Pt = { x: number; y: number };
const SIZE = 360;

/** A small copy of the picture and its scale each way (picture pixels per small pixel): a very wide or tall picture
 *  keeps at least 8 pixels on its short side, so the two scales then differ. */
export function small(img: ImageBitmap | HTMLCanvasElement | OffscreenCanvas, size = SIZE, iw = img.width, ih = img.height) {
  const k = Math.max(iw, ih) / size, w = Math.max(8, Math.round(iw / k)), h = Math.max(8, Math.round(ih / k));
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img as CanvasImageSource, 0, 0, w, h);
  return { d: g.getImageData(0, 0, w, h).data, w, h, kx: iw / w, ky: ih / h };
}

/** Which small pixels differ from the background (the colour round the picture's edge), by Otsu's threshold on how far
 *  each pixel's colour is from it. */
function foreground(d: Uint8ClampedArray, w: number, h: number) {
  const edge: number[][] = [];
  for (let x = 0; x < w; x++) for (const y of [0, 1, h - 2, h - 1]) { const i = (y * w + x) * 4; edge.push([d[i], d[i + 1], d[i + 2]]); }
  for (let y = 0; y < h; y++) for (const x of [0, 1, w - 2, w - 1]) { const i = (y * w + x) * 4; edge.push([d[i], d[i + 1], d[i + 2]]); }
  const med = [0, 1, 2].map(c => edge.map(p => p[c]).sort((a, b) => a - b)[edge.length >> 1]);
  const dist = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) dist[i] = Math.hypot(d[i * 4] - med[0], d[i * 4 + 1] - med[1], d[i * 4 + 2] - med[2]);
  // Otsu: the cut between "background" and "something" that keeps each side most alike
  const hist = new Array(443).fill(0); for (const v of dist) hist[Math.min(442, Math.round(v))]++;
  const total = w * h; let sum = 0; hist.forEach((n, v) => { sum += n * v; });
  let best = 30, bestVar = -1, wB = 0, sB = 0;
  for (let t = 0; t < 443; t++) {
    wB += hist[t]; if (!wB) continue; const wF = total - wB; if (!wF) break;
    sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2;
    if (v > bestVar) { bestVar = v; best = t; }
  }
  const cut = Math.max(18, best);
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = dist[i] > cut ? 1 : 0;
  return close(mask, w, h);
}

/** Fills small gaps (text on a page is not a hole in it): grow then shrink by two pixels. */
function close(m: Uint8Array, w: number, h: number) {
  const grow = (src: Uint8Array, v: number) => {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let hit = false;
      for (let dy = -2; dy <= 2 && !hit; dy++) for (let dx = -2; dx <= 2 && !hit; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && src[Y * w + X] === v) hit = true; }
      out[y * w + x] = hit ? v : 1 - v;
    }
    return out;
  };
  return grow(grow(m, 1), 0);
}

/** The connected areas of the mask, largest first, with their pixels' extreme points. */
function regions(m: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(w * h), out: { n: number; x0: number; y0: number; x1: number; y1: number; lo: Int32Array; hi: Int32Array }[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || seen[s]) continue;
    // lo and hi: the leftmost and rightmost pixel on each row, which hold every point of the area's outline
    const r = { n: 0, x0: w, y0: h, x1: 0, y1: 0, lo: new Int32Array(h).fill(w), hi: new Int32Array(h).fill(-1) };
    const stack = [s]; seen[s] = 1;
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w;
      r.n++; r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x); r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y);
      if (x < r.lo[y]) r.lo[y] = x;
      if (x > r.hi[y]) r.hi[y] = x;
      for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && m[j] && Math.abs((j % w) - x) <= 1) { seen[j] = 1; stack.push(j); }
    }
    out.push(r);
  }
  return out.sort((p, q) => q.n - p.n);
}

/** The page's four corners (top-left, top-right, bottom-right, bottom-left) in picture pixels, with how its sides bow
 *  (a folded or curled sheet), or null when no page stands out (a page filling the whole picture). */
export function findPage(img: ImageBitmap): Sheet | null {
  // by its straight edges first: that works among other papers and on a table of any colour
  const s = small(img, 240), f = findSheet(s.d, s.w, s.h);
  if (f) {
    const m = small(img, 480), up = (p: Pt) => ({ x: p.x * s.kx / m.kx, y: p.y * s.ky / m.ky }), out = follow(m.d, m.w, m.h, f.quad.map(up)), full = (p: Pt) => ({ x: p.x * m.kx, y: p.y * m.ky });
    return { quad: out.quad.map(full).map(p => ({ x: Math.max(0, Math.min(img.width, p.x)), y: Math.max(0, Math.min(img.height, p.y)) })), bends: out.bends?.map(b => b.map(full)) ?? null };
  }
  // else by colour: one sheet on a plain background, even with a torn or rounded edge
  const { d, w, h, kx, ky } = small(img), q = pageCorners(d, w, h);
  return q && { quad: q.map(p => ({ x: p.x * kx, y: p.y * ky })), bends: null };
}

/** findPage on the small picture's pixels (RGBA, w x h): the corners in its own pixels. */
export function pageCorners(d: Uint8ClampedArray, w: number, h: number): Pt[] | null {
  const m = foreground(d, w, h), [r] = regions(m, w, h);
  if (!r || r.n < w * h * 0.15 || r.n > w * h * 0.97) return null;
  const q = quad(r.lo, r.hi);
  if (!q) return null;
  // a little inside the edge found, so none of the background is kept as a dark rim
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4, cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  return q.map(p => { const d = Math.hypot(p.x - cx, p.y - cy) || 1, step = Math.min(1.5, d * 0.02); return { x: p.x + ((cx - p.x) / d) * step, y: p.y + ((cy - p.y) / d) * step }; });
}

/** The four-sided shape that best fits an area (given by its leftmost and rightmost pixel on each row): its convex
 *  hull, cut down to four corners by dropping, one at a time, the corner whose loss changes the area least. Unlike
 *  taking the pixels furthest along each diagonal, this works whatever way the page is turned (at 45 degrees two
 *  diagonal extremes fall on the same corner). Returned clockwise from the corner nearest the top left. */
function quad(lo: Int32Array, hi: Int32Array): Pt[] | null {
  // each pixel's outer corners, so the hull is the area's outline and not the line through its pixel centres
  const pts: Pt[] = [];
  for (let y = 0; y < lo.length; y++) if (hi[y] >= 0) pts.push({ x: lo[y], y }, { x: hi[y] + 1, y }, { x: lo[y], y: y + 1 }, { x: hi[y] + 1, y: y + 1 });
  // Andrew's monotone chain
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Pt[]) => { const out: Pt[] = []; for (const p of list) { while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p); } out.pop(); return out; };
  const hull = [...half(pts), ...half([...pts].reverse())];
  if (hull.length < 4) return null;
  // first fewer corners, then the four of them that hold the largest area (dropping corners all the way down to four
  // cuts the page's own corners off at an angle)
  while (hull.length > 40) {
    let best = 0, loss = Infinity;
    for (let i = 0; i < hull.length; i++) {
      const l = Math.abs(cross(hull[(i + hull.length - 1) % hull.length], hull[i], hull[(i + 1) % hull.length]));
      if (l < loss) { loss = l; best = i; }
    }
    hull.splice(best, 1);
  }
  const n = hull.length, area = (q: Pt[]) => Math.abs(cross(q[0], q[1], q[2]) + cross(q[0], q[2], q[3]));
  let four = hull.slice(0, 4), most = -1;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) {
    const q = [hull[a], hull[b], hull[c], hull[d]], s = area(q);
    if (s > most) { most = s; four = q; }
  }
  // clockwise on screen (y runs down), starting at the top-left corner
  const cx = four.reduce((s, p) => s + p.x, 0) / 4, cy = four.reduce((s, p) => s + p.y, 0) / 4;
  four.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let start = 0; four.forEach((p, i) => { if (p.x + p.y < four[start].x + four[start].y) start = i; });
  return [...four.slice(start), ...four.slice(0, start)];
}

/** Separate items on one picture (receipts, photos, cards on a scanner glass), each as its own rectangle, in reading
 *  order. Fewer than two found: an empty list. */
export function findItems(img: ImageBitmap): Pt[][] {
  const { d, w, h, kx, ky } = small(img), m = foreground(d, w, h);
  const items = regions(m, w, h).filter(r => r.n > w * h * 0.012 && (r.x1 - r.x0) > 8 && (r.y1 - r.y0) > 8);
  if (items.length < 2) return [];
  const pad = -1; /* just inside each item's edge, for the same reason */
  return readingOrder(items, h * 0.08).map(r => {
    const x0 = Math.max(0, r.x0 - pad) * kx, y0 = Math.max(0, r.y0 - pad) * ky, x1 = Math.min(w, r.x1 + 1 + pad) * kx, y1 = Math.min(h, r.y1 + 1 + pad) * ky;
    return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  });
}

/** Items in reading order: in rows (an item starting within `near` of the top of a row's first item joins that row),
 *  rows top to bottom and each row left to right. The same whatever order the items come in. */
export function readingOrder<T extends { x0: number; y0: number }>(items: T[], near: number): T[] {
  const rows: T[][] = [];
  for (const it of [...items].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) {
    const row = rows[rows.length - 1];
    if (row && it.y0 - row[0].y0 < near) row.push(it); else rows.push([it]);
  }
  return rows.flatMap(r => r.sort((a, b) => a.x0 - b.x0));
}

/** A fingerprint of how a page looks: a difference hash (256 bits) of its overall look, and a map of where its ink is.
 *  Two scans of one page match on both. The hash alone is not enough: every mostly white page hashes to nearly the same
 *  bits, so a page with one line at the top and a page with one line in the middle looked like the same page. */
export interface Print { bits: bigint; aspect: number; ink: Float32Array }
const GX = 24, GY = 32;
export function fingerprint(img: { data: Uint8ClampedArray; width: number; height: number }): Print {
  const { data: d, width: w, height: h } = img, lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  // the difference hash, on a 17 x 16 average of the page
  const t = shrink(lum, w, h, 17, 16);
  let bits = 0n;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) bits = (bits << 1n) | (t[y * 17 + x] > t[y * 17 + x + 1] + 2 ? 1n : 0n);
  // the ink map: how much of each cell is clearly darker than the paper (its 90th percentile of brightness)
  const hist = new Uint32Array(256); for (let i = 0; i < lum.length; i += 3) hist[Math.min(255, lum[i] | 0)]++;
  let seen = 0, paper = 255; const want = Math.ceil(lum.length / 3) * 0.1;
  for (let v = 255; v >= 0; v--) { seen += hist[v]; if (seen >= want) { paper = v; break; } }
  const cut = paper * 0.6, dark = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) dark[i] = lum[i] < cut ? 1 : 0;
  const grid = shrink(dark, w, h, GX, GY), ink = new Float32Array(GX * GY);
  // blurred a cell each way, so the same page scanned a little shifted still lines up
  for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = Math.min(GX - 1, Math.max(0, x + dx)), Y = Math.min(GY - 1, Math.max(0, y + dy)); s += grid[Y * GX + X]; }
    ink[y * GX + x] = s / 9;
  }
  return { bits, aspect: w / h, ink };
}

/** The average of each cell when a w x h grid of values is cut into W x H cells. */
function shrink(v: Float32Array, w: number, h: number, W: number, H: number) {
  const sum = new Float64Array(W * H), n = new Float64Array(W * H);
  for (let y = 0; y < h; y++) {
    const Y = Math.min(H - 1, Math.floor((y * H) / h));
    for (let x = 0; x < w; x++) { const k = Y * W + Math.min(W - 1, Math.floor((x * W) / w)); sum[k] += v[y * w + x]; n[k]++; }
  }
  const out = new Float32Array(W * H); for (let i = 0; i < W * H; i++) out[i] = n[i] ? sum[i] / n[i] : 0;
  return out;
}

/** The same page scanned twice: the same shape, at most 8 of 256 bits different, and ink in the same places. */
export function same(a: Print, b: Print) {
  if (Math.abs(a.aspect - b.aspect) > Math.max(a.aspect, b.aspect) * 0.03) return false;
  let x = a.bits ^ b.bits, n = 0; while (x) { n += Number(x & 1n); x >>= 1n; }
  if (n > 8) return false;
  let diff = 0, tot = 0;
  for (let i = 0; i < a.ink.length; i++) { diff += Math.abs(a.ink[i] - b.ink[i]); tot += a.ink[i] + b.ink[i]; }
  /* two blank pages are the same; a blank page and one with something on it are not */
  if (tot < 1e-3) return true;
  return diff / tot <= 0.35;
}