// How wide a line of text is drawn. The widths are those of Helvetica and Helvetica Bold, the fonts the PDF draws box
// text in, kept here as numbers so that measuring needs no PDF library and no window. Another host may measure with a
// font of its own (useMeasure).

/** Helvetica's letters: from a character code (base 36), how many more share it, and the width in thousandths of the
 *  size, plain and bold (once when they are the same). */
const WIDTHS = 'w:278 x:278,333 y:355,474 z-1:556 11:889 12:667,722 13:191,238 14-1:333 16:389 17:584 18:278 19:333 1a-1:278 1c-9:556 1m-1:278,333 1o-2:584 1r:556,611 1s:1015,975 1t-1:667,722 1v-1:722 1x:667 1y:611 1z:778 20:722 21:278 22:500,556 23:667,722 24:556,611 25:833 26:722 27:778 28:667 29:778 2a:722 2b:667 2c:611 2d:722 2e:667 2f:944 2g-1:667 2i:611 2j:278,333 2k:278 2l:278,333 2m:469,584 2n:556 2o:333 2p:556 2q:556,611 2r:500,556 2s:556,611 2t:556 2u:278,333 2v-1:556,611 2x-1:222,278 2z:500,556 30:222,278 31:833,889 32-3:556,611 36:333,389 37:500,556 38:278,333 39:556,611 3a:500,556 3b:722,778 3c-1:500,556 3e:500 3f:334,389 3g:260,280 3h:334,389 3i:584 4g:278 4h:333 4i-3:556 4m:260,280 4n:556 4o:333 4p:737 4q:370 4r:556 4s:584 4t:333 4u:737 4v:333 4w:400 4x:584 4y-2:333 51:556,611 52:537,556 53:278 54-1:333 56:365 57:556 58-2:834 5b:611 5c-5:667,722 5i:1000 5j:722 5k-3:667 5o-3:278 5s-1:722 5u-4:778 5z:584 60:778 61-3:722 65-1:667 67:611 68-5:556 6e:889 6f:500,556 6g-3:556 6k-3:278 6o-6:556,611 6v:584 6w:611 6x-3:556,611 71:500,556 72:556,611 73:500,556 9e:1000 9f:944 9s:667 9t:500,556 ag:500,556 al:611 am:500 b6:556 jq:333 kc:333 6c3:556 6c4:1000 6c8-2:222,278 6cc-2:333,500 6cg-1:556 6ci:350 6cm:1000 6cw:1000 6d5-1:333 6gc:556 6jm:1000';
let table: Map<number, [number, number]> | null = null;
const widths = () => table ??= new Map(WIDTHS.split(' ').flatMap(s => {
  const [at, w] = s.split(':'), [from, more = '0'] = at.split('-'), [a, b = a] = w.split(',').map(Number), c = parseInt(from, 36);
  return Array.from({ length: parseInt(more, 36) + 1 }, (_, i): [number, [number, number]] => [c + i, [a, b]]);
}));
const WIDE = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFF60\u{20000}-\u{3FFFF}]/u;
/** Whether a letter is a wide one. */
export const isWide = (ch: string) => WIDE.test(ch);
/** The letters that take room of their own: not the marks set over or under another (accents, vowel signs, points), nor what
 *  is joined to the emoji before it. */
export const spaced = (s: string) => (/^[\0-\u02ff]*$/.test(s) ? s : s.replace(/\u200d\p{Extended_Pictographic}/gu, '').replace(/[\p{Mn}\p{Me}\u200b-\u200f\u2060\u2066-\u2069\u{1f3fb}-\u{1f3ff}]/gu, ''));

export type Measure = (text: string, size: number, bold: boolean) => number;
/** Letter by letter as the PDF places them; a letter the font lacks counts as 0.6 em, a wide letter (Chinese, Japanese,
 *  Korean) as 1 em, a mark on another letter as nothing. */
export const helvetica: Measure = (text, size, bold) => {
  let n = 0; const W = widths();
  for (const ch of spaced(text)) { const w = W.get(ch.codePointAt(0)!); n += w ? w[bold ? 1 : 0] : WIDE.test(ch) ? 1000 : 600; }
  return n * size / 1000;
};
let measure: Measure = helvetica;
/** Measures with another font from here on; with nothing given, Helvetica again. */
export function useMeasure(m?: Measure) { measure = m ?? helvetica; }
/** Does one thing (not one that waits) with another font's widths, then measures as before. */
export function measuredBy<T>(m: Measure | undefined, f: () => T): T { const was = measure; if (m) measure = m; try { return f(); } finally { measure = was; } }
export const textWidth = (text: string, size: number, bold = true): number => measure(text, size, bold);
