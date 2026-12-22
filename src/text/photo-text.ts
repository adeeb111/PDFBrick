/* A photograph among scanned pages: whether a page is paper with print on it or a photo, and where in a photo there may be
   words (a sign, a label, a receipt on a table). The reader tries every leaf and pebble of a photo as a letter: minutes of
   work, and words that are not there. Here a small grey copy of the page is looked at first, and only pieces where
   letter-like shapes stand in a row are read. Plain arithmetic on the picture, on this computer. */
import { quality, turned, putBack, SURE, type OcrBox, type Pixels } from './ocr-turn';

/** A small grey copy: `k` pixels of the page's picture to one of its own. */
export interface Grey { g: Uint8Array; w: number; h: number; k: number }
export function greyOf(px: Pixels, side = 1100): Grey {
  const k = Math.max(1, Math.ceil(Math.max(px.width, px.height) / side)), w = Math.floor(px.width / k) || 1, h = Math.floor(px.height / k) || 1;
  const d = px.data, W = px.width, g = new Uint8Array(w * h), row = new Uint32Array(w);
  for (let y = 0; y < h; y++) {
    row.fill(0);
    for (let j = 0; j < k; j++) {
      let i = ((y * k + j) * W) * 4;
      for (let x = 0; x < w; x++) for (let n = 0; n < k; n++, i += 4) row[x] += d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29;
    }
    for (let x = 0; x < w; x++) g[y * w + x] = row[x] / (256 * k * k);
  }
  return { g, w, h, k };
}
/** Half the size again (for large letters). */
export function halved(a: Grey, by = 3): Grey {
  const w = Math.max(1, Math.floor(a.w / by)), h = Math.max(1, Math.floor(a.h / by)), g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) s += a.g[(y * by + j) * a.w + x * by + i]; g[y * w + x] = s / (by * by); }
  return { g, w, h, k: a.k * by };
}

/** How much of the page is one even paper: the share of small squares whose light part is the page's own and fills most
 *  of the square. */
export function paperShare(a: Grey, sq = 24): number {
  const tops: number[] = [], even: number[] = [], hist = new Uint32Array(256);
  for (let y = 0; y + sq <= a.h; y += sq) for (let x = 0; x + sq <= a.w; x += sq) {
    hist.fill(0);
    for (let j = 0; j < sq; j++) for (let i = 0; i < sq; i++) hist[a.g[(y + j) * a.w + x + i]]++;
    let left = sq * sq * 0.15, p = 255; for (; p > 0 && (left -= hist[p]) > 0; p--);
    let near = 0; for (let v = Math.max(0, p - 28); v <= Math.min(255, p + 28); v++) near += hist[v];
    tops.push(p); even.push(near / (sq * sq));
  }
  if (!tops.length) return 1;
  const mid = [...tops].sort((x, y) => x - y)[tops.length >> 1];
  return mid < 90 ? 0 : tops.filter((p, i) => Math.abs(p - mid) <= 30 && even[i] >= 0.5).length / tops.length;
}
/** Above this a page is paper, and is read whole as it always was (scans, faint ones and forms measured 1.0; photos 0 to 0.8). */
export const PAPER = 0.9;

/** Letter-like shapes: joined pixels lighter or darker than what is round them. */
interface Blob { x: number; y: number; w: number; h: number; n: number; v: number }
function blobs(a: Grey, dark: boolean): Blob[] {
  const { g, w, h } = a, R = 14, sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + s; } }
  const on = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
      const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0)), d = g[y * w + x] - mean;
      if (dark ? d < -16 : d > 16) on[y * w + x] = 1;
    }
  }
  const out: Blob[] = [], stack = new Int32Array(w * h);
  for (let p = 0; p < on.length; p++) {
    if (on[p] !== 1) continue;
    let top = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0, v = 0; stack[top++] = p; on[p] = 2;
    while (top) {
      const q = stack[--top], x = q % w, y = (q - x) / w; n++; v += g[q];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let j = y ? -1 : 0; j <= (y < h - 1 ? 1 : 0); j++) for (let i = x ? -1 : 0; i <= (x < w - 1 ? 1 : 0); i++) { const r = q + j * w + i; if (on[r] === 1) { on[r] = 2; stack[top++] = r; } }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, full = n / (bw * bh);
    if (Math.max(bw, bh) >= 5 && Math.max(bw, bh) <= 160 && Math.min(bw, bh) <= 60 && full > 0.12 && n >= 8) out.push({ x: x0, y: y0, w: bw, h: bh, n, v: v / n });
  }
  return out;
}

/** A piece of the page that may hold words, in the page picture's own pixels. `up`: its rows run up and down. */
export interface Piece { x: number; y: number; w: number; h: number; up: boolean; marks: number }

/** Whether what is round and between the shapes of a row is one even shade, clearly apart from them: a label, a sign, a
 *  receipt, a caption on a plain part of the photo. Between leaves or stones there are more leaves and stones. */
function plain(a: Grey, b: Blob, dark: boolean): boolean {
  const hist = new Uint32Array(256); let n = 0;
  for (let y = Math.max(0, b.y - 2); y < Math.min(a.h, b.y + b.h + 2); y++) for (let x = Math.max(0, b.x - 2); x < Math.min(a.w, b.x + b.w + 2); x++) { hist[a.g[y * a.w + x]]++; n++; }
  let left = n * 0.15, p = dark ? 255 : 0; for (; p >= 0 && p < 256 && (left -= hist[p]) > 0; p += dark ? -1 : 1);
  let near = 0; for (let v = Math.max(0, p - 22); v <= Math.min(255, p + 22); v++) near += hist[v];
  return near >= n * 0.45 && Math.abs(p - b.v) >= 32;
}

/** A longer row over a shade that changes slowly from one end to the other (a sky, a slide's background): even in most of
 *  its stretches of five letters. */
function stretches(a: Grey, r: { b: Blob; members: Blob[] }, dark: boolean): boolean {
  const m = r.members; if (m.length < 10) return false;
  let even = 0, all = 0;
  for (let i = 0; i + 5 <= m.length; i += 5, all++) {
    const s = m.slice(i, i + 5), x = Math.min(...s.map(q => q.x)), y = Math.min(...s.map(q => q.y));
    if (plain(a, { ...r.b, x, y, w: Math.max(...s.map(q => q.x + q.w)) - x, h: Math.max(...s.map(q => q.y + q.h)) - y, v: s.reduce((n, q) => n + q.v, 0) / 5 }, dark)) even++;
  }
  return even >= all * 0.7;
}

/** Rows of three or more letter-like shapes of one height, on one line and of one shade, near each other. */
function rows(list: Blob[], up: boolean): { b: Blob; members: Blob[] }[] {
  const l = list.map(b => ({ b, x: up ? b.y : b.x, y: up ? b.x : b.y, w: up ? b.h : b.w, h: up ? b.w : b.h })).filter(q => q.h >= 5 && q.h <= 60 && q.w <= q.h * 9).sort((p, q) => p.x - q.x);
  const used = new Uint8Array(l.length), out: { b: Blob; members: Blob[] }[] = [];
  for (let s = 0; s < l.length; s++) {
    if (used[s]) continue;
    const row = [s]; let last = s;
    for (let j = s + 1; j < l.length; j++) {
      const p = l[last], q = l[j], big = Math.max(p.h, q.h);
      if (q.x > p.x + p.w + big * 1.6) break;
      if (used[j] || q.x < p.x + p.w - big * 0.4 || Math.min(p.h, q.h) < big * 0.5) continue;
      const foot = Math.abs(p.y + p.h - q.y - q.h), mid = Math.abs(p.y + p.h / 2 - q.y - q.h / 2);
      if (Math.min(foot, mid) > big * 0.28 || Math.abs(p.b.v - q.b.v) > 30) continue;
      row.push(j); last = j;
    }
    if (row.length < 3) continue;
    row.forEach(j => { used[j] = 1; });
    const m = row.map(j => l[j].b), x0 = Math.min(...m.map(q => q.x)), y0 = Math.min(...m.map(q => q.y)), x1 = Math.max(...m.map(q => q.x + q.w)), y1 = Math.max(...m.map(q => q.y + q.h));
    out.push({ b: { x: x0, y: y0, w: x1 - x0, h: y1 - y0, n: m.reduce((a, q) => a + q.n, 0), v: m.reduce((a, q) => a + q.v, 0) / m.length }, members: m });
  }
  return out;
}

/** Rows that look like print: on an even shade; or a caption written straight on the photo, a longer row with every letter
 *  of one shade. A photo with many of those is a texture (grass, noise), and none of them counts. */
function likely(a: Grey, list: { b: Blob; members: Blob[] }[], dark: boolean) {
  const even = list.filter(r => plain(a, r.b, dark) || stretches(a, r, dark)), shades = (m: Blob[]) => Math.max(...m.map(q => q.v)) - Math.min(...m.map(q => q.v));
  const bare = list.filter(r => r.members.length >= 7 && shades(r.members) <= 22 && (dark ? r.b.v <= 60 : r.b.v >= 200) && !even.includes(r));
  return bare.length <= 6 ? [...even, ...bare] : even;
}

/** The pieces of a photo that may hold words, the likeliest first: rows near each other are one piece. */
export function piecesOf(page: Grey, most = 8): Piece[] {
  const found: (Piece & { score: number })[] = [];
  for (const a of [page, halved(page)]) for (const dark of [true, false]) {
    const all = blobs(a, dark);
    for (const up of [false, true]) {
      const groups: { x: number; y: number; x1: number; y1: number; hs: number[]; marks: number; score: number }[] = [];
      for (const { b, members } of likely(a, rows(all, up), dark).sort((p, q) => p.b.y - q.b.y)) {
        const th = up ? b.w : b.h, long = up ? b.h : b.w;
        /* (letters differ in width and stand tight; leaves and stones do not keep a line for long) */
        const score = members.length * Math.min(1, long / (th * 3));
        const near = groups.find(q => { const H = q.hs[q.hs.length - 1]; return Math.max(H, th) < Math.min(H, th) * 2.2 && b.x < q.x1 + th * 2.5 && b.x + b.w > q.x - th * 2.5 && b.y < q.y1 + th * 2.5 && b.y + b.h > q.y - th * 2.5; });
        if (near) { near.x = Math.min(near.x, b.x); near.y = Math.min(near.y, b.y); near.x1 = Math.max(near.x1, b.x + b.w); near.y1 = Math.max(near.y1, b.y + b.h); near.hs.push(th); near.marks += members.length; near.score += score; }
        else groups.push({ x: b.x, y: b.y, x1: b.x + b.w, y1: b.y + b.h, hs: [th], marks: members.length, score });
      }
      for (const q of groups) {
        const th = q.hs.sort((p, r) => p - r)[q.hs.length >> 1], pad = Math.round(th * 0.9), x = Math.max(0, q.x - pad), y = Math.max(0, q.y - pad), x1 = Math.min(a.w, q.x1 + pad), y1 = Math.min(a.h, q.y1 + pad);
        /* how much of the piece its rows fill: print fills it, a scatter of leaves does not */
        found.push({ x: x * a.k, y: y * a.k, w: (x1 - x) * a.k, h: (y1 - y) * a.k, up, marks: q.marks, score: q.score * Math.min(1, (q.hs.reduce((s, h) => s + h, 0) * 2.2) / Math.max(1, up ? x1 - x : y1 - y)) });
      }
    }
  }
  const out: Piece[] = [];
  for (const p of found.sort((q, r) => r.score - q.score)) {
    const inside = (q: Piece) => Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x)) * Math.max(0, Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y)) > p.w * p.h * 0.5;
    if (out.some(q => inside(q) && q.up === p.up)) continue;
    out.push({ x: p.x, y: p.y, w: p.w, h: p.h, up: p.up, marks: Math.round(p.score) });
    if (out.length >= most) break;
  }
  return out;
}

/** From this many marks in rows a piece is taken to hold a line of print (most stray shapes in a photo measured up to 7). */
const PRINT = 10;
const shared = (a: Piece, b: Piece) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** The words in a photo, on the page: [] when there are none, null when nearly all of it is print (then it is read whole).
 *  `read`: the reader, given a picture and its pixels to a point. `rest`: a moment for the window, and for Stop. */
export async function photoWords(px: Pixels, scale: number, grey: Grey, read: (px: Pixels, scale: number) => Promise<OcrBox[]>, rest: () => Promise<void>): Promise<OcrBox[] | null> {
  await rest();
  const pieces = piecesOf(grey), until = Date.now() + 8000;
  await rest();
  const real = (q: { mean: number; good: number }) => q.good >= 3 && q.mean >= SURE;
  /** A piece read at one turn, its words put back on the page. */
  const at = async (p: { x: number; y: number; w: number; h: number }, d: number) => {
    const cut = { x: Math.round(p.x), y: Math.round(p.y), w: Math.min(px.width - Math.round(p.x), Math.round(p.w)), h: Math.min(px.height - Math.round(p.y), Math.round(p.h)) };
    const pic = turned(px, d, cut), words = await read(pic, scale);
    return words.map(w => { const b = d ? putBack(w, d, cut.w / scale, cut.h / scale) : w; return { ...b, x: b.x + cut.x / scale, y: b.y + cut.y / scale }; });
  };
  const got: { p: Piece; d: number; words: OcrBox[]; good: number }[] = [];
  for (const p of pieces) {
    /* (a time limit for guesses only: where words were found, every other piece with a line of print in it is read too,
       however slow the PC, or its words were lost without a word: the second column under a photo) */
    if (Date.now() > until && !(got.length && p.marks >= PRINT)) continue;
    /* (print read already, taken for rows running the other way: its letters stand in line up and down too) */
    if (got.reduce((n, g) => n + shared(g.p, p), 0) > p.w * p.h * 0.5) continue;
    for (const d of p.up ? [1, 3] : [0, 2]) {
      const words = await at(p, d), q = quality(words);
      if (real(q)) { got.push({ p, d, words, good: q.good }); break; }
      if (!words.length) break;
    }
  }
  if (!got.length) return [];
  /* the way most of them read; the pieces that read that way are parts of one thing (a receipt's lines), so what is round
     them is read once as a whole: a column or a line the pieces missed comes with it */
  const by = [0, 1, 2, 3].map(d => got.filter(g => g.d === d).reduce((n, g) => n + g.good, 0)), d = by.indexOf(Math.max(...by)), same = got.filter(g => g.d === d);
  const x0 = Math.min(...same.map(g => g.p.x)), y0 = Math.min(...same.map(g => g.p.y)), x1 = Math.max(...same.map(g => g.p.x + g.p.w)), y1 = Math.max(...same.map(g => g.p.y + g.p.h));
  if ((x1 - x0) * (y1 - y0) > px.width * px.height * 0.6) return null;
  const mx = Math.max(60, (x1 - x0) * 0.3), my = Math.max(60, (y1 - y0) * 0.3), left = Math.max(0, x0 - mx), top = Math.max(0, y0 - my);
  const whole = await at({ x: left, y: top, w: Math.min(px.width, x1 + mx) - left, h: Math.min(px.height, y1 + my) - top }, d);
  const clear = (l: OcrBox[]) => l.filter(w => (w.c ?? 0) >= SURE && (/[\p{L}\p{N}].*[\p{L}\p{N}]/u.test(w.s) || (/^[\p{L}\p{N}]$/u.test(w.s) && (w.c ?? 0) >= 85)));
  const over = (a: OcrBox, b: OcrBox) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > Math.min(a.w, b.w) * 0.4 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > Math.min(a.h, b.h) * 0.4;
  const out = clear(whole);
  for (const g of got) for (const w of clear(g.words)) if (!out.some(o => over(o, w))) out.push(w);
  return out;
}
