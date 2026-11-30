// What a scanned or photographed picture holds: where the page is (its four corners, for straightening), where
// several separate items are (receipts or photos laid on one scanner glass), and whether two pages are the same
// (scanned twice). Worked out on a small copy of the picture, so it is quick on large photos.

export type Pt = { x: number; y: number };
const SIZE = 360;

/** A small copy of the picture and its scale (picture pixels per small pixel). */
function small(img: ImageBitmap | HTMLCanvasElement | OffscreenCanvas) {
  const k = Math.max(img.width, img.height) / SIZE, w = Math.max(8, Math.round(img.width / k)), h = Math.max(8, Math.round(img.height / k));
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img as CanvasImageSource, 0, 0, w, h);
  return { d: g.getImageData(0, 0, w, h).data, w, h, k: img.width / w };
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
  const seen = new Uint8Array(w * h), out: { n: number; x0: number; y0: number; x1: number; y1: number; tl: Pt; tr: Pt; br: Pt; bl: Pt }[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || seen[s]) continue;
    const r = { n: 0, x0: w, y0: h, x1: 0, y1: 0, tl: { x: 0, y: 0 }, tr: { x: 0, y: 0 }, br: { x: 0, y: 0 }, bl: { x: 0, y: 0 } };
    let a = Infinity, b = -Infinity, c = -Infinity, e = Infinity;
    const stack = [s]; seen[s] = 1;
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w;
      r.n++; r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x); r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y);
      // corners: the pixels furthest along each diagonal
      if (x + y < a) { a = x + y; r.tl = { x, y }; } if (x + y > b) { b = x + y; r.br = { x, y }; }
      if (x - y > c) { c = x - y; r.tr = { x, y }; } if (x - y < e) { e = x - y; r.bl = { x, y }; }
      for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && m[j] && Math.abs((j % w) - x) <= 1) { seen[j] = 1; stack.push(j); }
    }
    out.push(r);
  }
  return out.sort((p, q) => q.n - p.n);
}

/** The page's four corners (top-left, top-right, bottom-right, bottom-left) in picture pixels, or null when no page
 *  stands out from the background (a page filling the whole picture, or a busy background). */
export function findPage(img: ImageBitmap): Pt[] | null {
  const { d, w, h, k } = small(img), m = foreground(d, w, h), [r] = regions(m, w, h);
  if (!r || r.n < w * h * 0.15 || r.n > w * h * 0.97) return null;
  // a little inside the edge found, so none of the background is kept as a dark rim
  const cx = (r.tl.x + r.tr.x + r.br.x + r.bl.x) / 4, cy = (r.tl.y + r.tr.y + r.br.y + r.bl.y) / 4;
  return [r.tl, r.tr, r.br, r.bl].map(p => { const d = Math.hypot(p.x - cx, p.y - cy) || 1, step = Math.min(1.5, d * 0.02); return { x: (p.x + ((cx - p.x) / d) * step) * k, y: (p.y + ((cy - p.y) / d) * step) * k }; });
}

/** Separate items on one picture (receipts, photos, cards on a scanner glass), each as its own rectangle, in reading
 *  order. Fewer than two found: an empty list. */
export function findItems(img: ImageBitmap): Pt[][] {
  const { d, w, h, k } = small(img), m = foreground(d, w, h);
  const items = regions(m, w, h).filter(r => r.n > w * h * 0.012 && (r.x1 - r.x0) > 8 && (r.y1 - r.y0) > 8);
  if (items.length < 2) return [];
  const pad = -1; /* just inside each item's edge, for the same reason */
  return items.sort((a, b) => (Math.abs(a.y0 - b.y0) < h * 0.08 ? a.x0 - b.x0 : a.y0 - b.y0)).map(r => {
    const x0 = Math.max(0, r.x0 - pad) * k, y0 = Math.max(0, r.y0 - pad) * k, x1 = Math.min(w - 1, r.x1 + pad) * k, y1 = Math.min(h - 1, r.y1 + pad) * k;
    return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  });
}

/** A fingerprint of how a page looks (difference hash, 256 bits, and its shape): two scans of one page are almost the
 *  same; two different pages of one form are not, because the hash is fine enough to see their different words. */
export interface Print { bits: bigint; aspect: number }
export function fingerprint(img: ImageData | { data: Uint8ClampedArray; width: number; height: number }): Print {
  const c = new OffscreenCanvas(img.width, img.height); c.getContext('2d')!.putImageData(img instanceof ImageData ? img : new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const t = new OffscreenCanvas(17, 16), g = t.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(c, 0, 0, 17, 16);
  const d = g.getImageData(0, 0, 17, 16).data, lum = (x: number, y: number) => { const i = (y * 17 + x) * 4; return d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; };
  let h = 0n;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) h = (h << 1n) | (lum(x, y) > lum(x + 1, y) + 2 ? 1n : 0n);
  return { bits: h, aspect: img.width / img.height };
}
/** The same page scanned twice: the same shape and at most 8 of 256 bits different. */
export function same(a: Print, b: Print) {
  if (Math.abs(a.aspect - b.aspect) > Math.max(a.aspect, b.aspect) * 0.03) return false;
  let x = a.bits ^ b.bits, n = 0; while (x) { n += Number(x & 1n); x >>= 1n; }
  return n <= 8;
}
