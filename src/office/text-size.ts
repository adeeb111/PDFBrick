// How much room words take on a slide, worked out from how wide their letters are, without a screen: for a deck that is
// laid out (make-file.ts) and one that is looked over (changes.ts).
/* how wide the letters from space to ~ are, in hundredths of their size: the widest of the fonts the looks use, bold included */
const ASCII = '26 38 51 65 57 91 80 29 40 40 55 57 29 32 29 42 57 57 57 57 57 57 57 57 57 57 30 30 57 57 57 55 92 75 67 67 77 65 62 77 82 40 40 73 65 95 81 79 64 79 71 58 65 76 70 107 73 69 67 42 42 42 57 46 36 60 65 53 65 60 41 63 67 35 34 64 35 99 67 62 64 65 52 50 43 67 61 86 65 58 53 44 56 44 57'.split(' ').map(n => Number(n) / 100);
const CJK = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u{20000}-\u{3ffff}]/u, widths = new Map<string, number>();
function em(c: string): number {
  let w = widths.get(c); if (w !== undefined) return w;
  const n = c.codePointAt(0)!, base = c.normalize('NFD').charCodeAt(0) - 32;
  w = n < 32 || /[\p{Mn}\p{Me}\u200b-\u200f\u2060\ufe00-\ufe0f]/u.test(c) ? 0 : ASCII[base] ?? (CJK.test(c) ? 1 : /[\p{Extended_Pictographic}\u{1f1e6}-\u{1f1ff}]/u.test(c) ? 1.4 : /\p{Mc}/u.test(c) ? 0.5 : /[\u0b80-\u0bff\u0d00-\u0d7f]/.test(c) ? 1.1 : /\p{Script=Arabic}/u.test(c) ? 0.62 : 0.75);
  widths.set(c, w); return w;
}
/** About how wide a text is, in letters of half its size (Chinese, Japanese and Korean ones count twice). */
export const letters = (s: string) => { let n = 0; for (const c of s) n += em(c) * 2; return n; };
/** Where each line of a text ends when it wraps between words in a width (a word longer than the line is broken, as the
 *  editor and PowerPoint do). */
export function breaks(s: string, size: number, w: number): number[] {
  const out: number[] = [], room = Math.max(size * 1.5, w - 2) / size; let i = 0, x = 0, from = 0, at = 0, kept = 0, was = '';
  for (const c of s) {
    if (c === '\n') { i++; out.push(i); from = at = i; x = 0; was = ''; continue; }
    const k = was === '\u200d' ? 0 : em(c);
    if (c === ' ') { x += k; at = i + 1; kept = x; }
    else {
      if (at < i && (CJK.test(c) || CJK.test(was)) && !/[、。，．：；！？）」』】》”’]/.test(c)) { at = i; kept = x; }
      if (x + k > room && i > from) { if (at > from) { out.push(at); x -= kept; from = at; } if (x + k > room && i > from) { out.push(i); from = i; x = 0; } at = from; }
      x += k;
    }
    was = c; i += c.length;
  }
  out.push(s.length); return out;
}
/** How many lines a text takes in a width. */
export const linesOf = (s: string, size: number, w: number) => breaks(s, size, w).length;
