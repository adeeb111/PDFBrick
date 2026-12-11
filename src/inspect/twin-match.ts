// Side by side: which paragraph of one document goes with which of the other (a translation and its original, two
// versions of a contract). Read without knowing either language: the numbers in a paragraph, its length against the
// document's usual length, and whether it is a heading. Paragraphs with no partner are kept, paired with nothing.
// Plain code: no page, no DOM.

export interface TwinBlock { text: string; heading: boolean }
/** One row of the two columns: a paragraph's index on each side, or -1 where that side has no match. */
export type TwinPair = [number, number];

/* digits of every script read as 0-9 (a Bengali or Arabic translation keeps the numbers, written its own way) */
const ZEROS = [0x30, 0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xf20, 0x1040, 0x17e0, 0xff10];
const ascii = (s: string) => s.replace(/\p{Nd}/gu, ch => { const c = ch.codePointAt(0)!; const z = ZEROS.find(z => c >= z && c <= z + 9); return z === undefined ? ch : String(c - z); });
/* a number written the same in either language: thousands marks dropped (groups of three after a mark), a decimal mark
   written as a dot, so 1,000 and 1.000 are both 1000, 1.5 and 1,5 are both 1.5, and 1.5 is never 15 */
const oneWay = (n: string) => {
  const g = n.split(/[.,\u066b\u066c]/);
  if (g.length === 1 || g.slice(1).every(x => x.length === 3)) return g.join('');
  return `${g.slice(0, -1).join('')}.${g[g.length - 1]}`;
};
const numbers = (s: string) => new Set((ascii(s).match(/\d+(?:[.,\u066b\u066c]\d+)*/g) ?? []).map(oneWay));
/* how long a paragraph is, in letters (spaces and marks left out, so scripts compare fairly) */
const size = (s: string) => Math.max(1, s.replace(/[\s\p{M}\p{P}]/gu, '').length);

interface Shape { len: number; nums: Set<string>; heading: boolean }
const shapes = (bs: TwinBlock[]): Shape[] => {
  const raw = bs.map(b => size(b.text)), mean = raw.reduce((a, b) => a + b, 0) / Math.max(1, raw.length);
  return bs.map((b, i) => ({ len: raw[i] / mean, nums: numbers(b.text), heading: b.heading }));
};
/** How alike two paragraphs are, 0 to 1. */
function alike(a: Shape, b: Shape): number {
  const len = Math.min(a.len, b.len) / Math.max(a.len, b.len);
  let num = 0.5;
  if (a.nums.size || b.nums.size) { let same = 0; for (const n of a.nums) if (b.nums.has(n)) same++; num = same / (a.nums.size + b.nums.size - same); }
  return 0.5 * len + 0.3 * num + 0.2 * (a.heading === b.heading ? 1 : 0);
}

/* a paragraph left without a partner scores this much: two weak partners (each under it) are better kept apart */
const ALONE = 0.25;
/** The order-keeping alignment that scores best (a paragraph may be left without a partner). Past `cap` cells (two
 *  documents of 2000 paragraphs each) they are paired in order, so the work and memory stay small (20 MB at most). */
function align(A: Shape[], B: Shape[], cap = 4e6): TwinPair[] {
  const n = A.length, m = B.length;
  if ((n + 1) * (m + 1) > cap) return Array.from({ length: Math.max(n, m) }, (_, i) => [i < n ? i : -1, i < m ? i : -1]);
  const W = m + 1, score = new Float32Array((n + 1) * W), move = new Uint8Array((n + 1) * W);
  for (let i = 1; i <= n; i++) { score[i * W] = i * ALONE; move[i * W] = 1; }
  for (let j = 1; j <= m; j++) { score[j] = j * ALONE; move[j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const both = score[(i - 1) * W + j - 1] + alike(A[i - 1], B[j - 1]), up = score[(i - 1) * W + j] + ALONE, left = score[i * W + j - 1] + ALONE;
    const k = i * W + j;
    if (both >= up && both >= left) { score[k] = both; move[k] = 0; } else if (up >= left) { score[k] = up; move[k] = 1; } else { score[k] = left; move[k] = 2; }
  }
  const out: TwinPair[] = [];
  for (let i = n, j = m; i > 0 || j > 0;) {
    const mv = move[i * W + j];
    if (mv === 0) out.push([--i, --j]); else if (mv === 1) out.push([--i, -1]); else out.push([-1, --j]);
  }
  return out.reverse();
}

/** Pairs the paragraphs of two documents. By paragraph: the whole of each in order. By heading: the headings first,
 *  then the paragraphs under each pair of headings (so a missing paragraph cannot pull the next section out of step). */
export function matchTwin(a: TwinBlock[], b: TwinBlock[], by: 'paragraph' | 'heading' = 'paragraph'): TwinPair[] {
  const A = shapes(a), B = shapes(b);
  if (by === 'paragraph') return align(A, B);
  const ha = a.flatMap((x, i) => (x.heading ? [i] : [])), hb = b.flatMap((x, i) => (x.heading ? [i] : []));
  if (!ha.length || !hb.length) return align(A, B);
  /* the headings, paired; then each stretch between paired headings on its own */
  const heads = align(ha.map(i => A[i]), hb.map(i => B[i])).filter(([x, y]) => x >= 0 && y >= 0).map(([x, y]) => [ha[x], hb[y]] as TwinPair);
  const out: TwinPair[] = [];
  let i = 0, j = 0;
  const stretch = (i2: number, j2: number) => {
    for (const [x, y] of align(A.slice(i, i2), B.slice(j, j2))) out.push([x < 0 ? -1 : x + i, y < 0 ? -1 : y + j]);
  };
  for (const [x, y] of heads) { stretch(x, y); out.push([x, y]); i = x + 1; j = y + 1; }
  stretch(a.length, b.length);
  return out;
}
