/* A scan lying on its side or upside down: how sure the reader is tells it apart (about 96 for a clean page read upright,
   under 55 for one that is not), and a small piece of the page read in the other three directions finds the right one.
   Offline, with the reader and the language model already in use. */

/** A word as read: where it is on the page as shown (points from the top left), and how far the page's text is turned:
 *  the quarter turns clockwise that set it upright. */
export interface OcrBox { s: string; x: number; y: number; w: number; h: number; c?: number; turn?: number }
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').length;
/** How well a page was read: the reader's own sureness, each word weighed by its letters, and the letters of the words
 *  of three letters or more it is sure of. */
export function quality(words: { s: string; c?: number }[]): { letters: number; mean: number; good: number } {
  let n = 0, sum = 0, good = 0;
  for (const w of words) { const l = letters(w.s), c = w.c ?? 0; n += l; sum += l * c; if (l >= 3 && c >= SURE) good += l; }
  return { letters: n, mean: n ? sum / n : 0, good };
}
export const SURE = 60;
/** The words to keep of a page: those read with some certainty, and plain ones among them on their line. The engine
 *  gives a word it read right no certainty at all now and then ("Pump valve" before its price): it went without a word. */
export function kept<T extends { s: string; x: number; y: number; w: number; h: number; c?: number }>(all: T[], minConf: number): T[] {
  const sure = all.filter(w => (w.c ?? 0) >= SURE && w.h > 0);
  const plain = (w: T) => /^[("“]?[\p{L}\p{N}][\p{L}\p{N}\p{M}.'’&/-]*[)"”.,:;]?$/u.test(w.s) && (w.s.match(/[\p{L}\p{N}]/gu) ?? []).length >= 3;
  /* (as high as a sure word on the same line, and not over it) */
  const beside = (w: T) => sure.some(o => Math.abs(o.y + o.h - w.y - w.h) < o.h * 0.5 && w.h > o.h * 0.6 && w.h < o.h * 1.7 && Math.min(o.x + o.w, w.x + w.w) - Math.max(o.x, w.x) < Math.min(o.w, w.w) * 0.3);
  return all.filter(w => (w.c ?? 0) >= minConf || (plain(w) && beside(w)));
}
/** Under this a page is junk: a sideways scan and a photograph are read as 17 to 53, and only its sure words are kept. */
export const JUNK = 40;
/** Whether a page read like this may be lying on its side (a page with nothing read is empty, not turned). */
export const unsure = (q: { letters: number; mean: number }) => q.letters > 0 && q.mean < SURE;
/** Whether a turned reading is clearly the better one. */
export const better = (now: { mean: number; good: number }, was: { mean: number; good: number }) => now.mean >= SURE + 5 && now.mean >= was.mean + 15 && now.good > was.good;

/** A piece of a picture (`cut`, in its pixels) turned clockwise by quarter turns. */
export function turned(px: Pixels, turn: number, cut = { x: 0, y: 0, w: px.width, h: px.height }): Pixels {
  const from = new Uint32Array(px.data.buffer, px.data.byteOffset, px.width * px.height), { w, h } = cut, odd = turn % 2 === 1;
  const W = odd ? h : w, H = odd ? w : h, to = new Uint32Array(W * H);
  for (let y = 0; y < h; y++) {
    const row = (cut.y + y) * px.width + cut.x;
    for (let x = 0; x < w; x++) to[turn === 1 ? x * W + (h - 1 - y) : turn === 2 ? (h - 1 - y) * W + (w - 1 - x) : turn === 3 ? (w - 1 - x) * W + y : y * W + x] = from[row + x];
  }
  return { data: new Uint8ClampedArray(to.buffer), width: W, height: H };
}

/** The piece of the page worth trying: at most `side` pixels each way, round the middle of what was read. */
export function pieceOf(words: OcrBox[], px: Pixels, scale: number, side = 900): { x: number; y: number; w: number; h: number } {
  const mid = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1] ?? 0;
  const at = (c: number, all: number) => { const w = Math.min(side, all); return [Math.round(Math.max(0, Math.min(all - w, c * scale - w / 2))), w]; };
  const [x, w] = at(mid(words.map(q => q.x + q.w / 2)), px.width), [y, h] = at(mid(words.map(q => q.y + q.h / 2)), px.height);
  return { x, y, w, h };
}

/** A word read on the page turned by `turn`, put back where it shows on the page (W by H points, as shown). */
export function putBack(b: OcrBox, turn: number, W: number, H: number): OcrBox {
  const o = { ...b, turn };
  if (turn === 1) return { ...o, x: b.y, y: H - b.x - b.w, w: b.h, h: b.w };
  if (turn === 2) return { ...o, x: W - b.x - b.w, y: H - b.y - b.h };
  if (turn === 3) return { ...o, x: W - b.y - b.h, y: b.x, w: b.h, h: b.w };
  return b;
}
