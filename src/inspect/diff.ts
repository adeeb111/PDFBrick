// Word-level difference (Myers' algorithm) for Smart compare.
import { joinSplitWords } from '../search/split-words';

export type Part ={ k: 'same' | 'add' | 'del'; s: string };

export function words(t: string): string[] {
  // joins words split by a line-end hyphen (PDFium gives that hyphen as U+FFFE), and ignores layout-only spacing
  return joinSplitWords(t).replace(/-\s*\n\s*/g, '').split(/\s+/).filter(Boolean);
}

export function diffWords(a: string[], b: string[]): Part[] {
  if (a.length + b.length > 40000) return [{ k: 'del', s: a.join(' ') }, { k: 'add', s: b.join(' ') }]; /* too long to compare word by word */
  // merge neighbours of the same kind
  const merged: Part[] = [];
  for (const p of myers(a, b)) { const l = merged[merged.length - 1]; if (l && l.k === p.k) l.s += ' ' + p.s; else merged.push({ ...p }); }
  return merged;
}

const MOST_STEPS = 5000;
/* and at most this many numbers kept for the walk back (32 MB): two long texts with little in common reach it first */
const MOST_KEPT = 8_000_000;
/** The shortest edit between two lists, one part per item (Myers' algorithm). */
export function myers(a: string[], b: string[]): Part[] {
  const n = a.length, m = b.length, max = n + m;
  if (!n) return b.map(s => ({ k: 'add', s }));
  if (!m) return a.map(s => ({ k: 'del', s }));
  const v = new Int32Array(2 * max + 2), trace: Int32Array[] = [];
  let kept = 0;
  outer: for (let d = 0; d <= max; d++) {
    /* two texts this far apart are shown as one taken out and one put in: following every step would take hundreds of MB */
    if (d > MOST_STEPS || kept > MOST_KEPT) return [...a.map(s => ({ k: 'del' as const, s })), ...b.map(s => ({ k: 'add' as const, s }))];
    /* only what the walk back reads is kept: the diagonals the step before wrote (k from 1 - d to d - 1, every other one) */
    const snap = new Int32Array(d);
    for (let j = 0; j < d; j++) snap[j] = v[max - d + 1 + 2 * j];
    trace.push(snap); kept += d;
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[max + k - 1] < v[max + k + 1]) ? v[max + k + 1] : v[max + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[max + k] = x;
      if (x >= n && y >= m) break outer;
    }
  }
  // walk back
  const out: Part[] = [];
  let x = n, y = m;
  for (let d = trace.length - 1; d > 0; d--) {
    const vv = trace[d], k = x - y, at = (q: number) => vv[(q + d - 1) >> 1];
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const px = at(prevK), py = px - prevK;
    while (x > px && y > py) { out.push({ k: 'same', s: a[x - 1] }); x--; y--; }
    if (x === px) out.push({ k: 'add', s: b[y - 1] }); else out.push({ k: 'del', s: a[x - 1] });
    x = px; y = py;
  }
  while (x > 0 && y > 0) { out.push({ k: 'same', s: a[x - 1] }); x--; y--; }
  return out.reverse();
}

/** Words counted once per page, so pairing pages does not count a page's words again for every page it is tried with. */
const counts = (a: string[]) => { const m = new Map<string, number>(); for (const w of a) m.set(w, (m.get(w) ?? 0) + 1); return m; };
function similarityOf(a: Map<string, number>, la: number, b: Map<string, number>, lb: number): number {
  if (!la && !lb) return 1;
  if (2 * Math.min(la, lb) / (la + lb) <= 0.35) return 0; /* too different in length to be the same page */
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  let common = 0; for (const [w, c] of small) { const d = big.get(w); if (d) common += Math.min(c, d); }
  return (2 * common) / (la + lb);
}

/** Pages compared with every page on the other side up to this many pairs; past it only pages at most as far apart as
 *  the page counts differ, and BAND more, are tried, so long documents pair in about linear time (600 pages each side
 *  took 20 s when every page was tried with every page). */
const FULL_PAIRS = 40_000, BAND = 30;

/** Pairs pages of two documents in order, allowing inserted and removed pages. */
export function alignPages(A: string[][], B: string[][]): [number, number][] {
  const n = A.length, m = B.length;
  const ca = A.map(counts), cb = B.map(counts);
  const width = n * m <= FULL_PAIRS ? Infinity : Math.abs(n - m) + BAND;
  /* the scores are kept only in the band tried (two 10,000-page files would need 0.75 GB for every pair); a score
     outside it is 0, as before */
  const band = 2 * width + 3 < m + 1, wide = band ? 2 * width + 3 : m + 1;
  const rows = Array.from({ length: n + 1 }, () => new Float64Array(wide));
  const place = (i: number, j: number) => (band ? j - i + width + 1 : j);
  const S = (i: number, j: number) => { const k = place(i, j); return k >= 0 && k < wide ? rows[i][k] : 0; };
  // a pair outside the band is not tried; the best from there is taken as 0 (the rest of the pages unpaired), which is
  // always possible, so the result is still a valid pairing
  const sim = (i: number, j: number) => Math.abs(i - j) > width ? 0 : similarityOf(ca[i], A[i].length, cb[j], B[j].length);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    if (Math.abs(i - j) > width) continue;
    const s = sim(i, j);
    rows[i][place(i, j)] = Math.max(S(i + 1, j), S(i, j + 1), s > 0.35 ? S(i + 1, j + 1) + s : -1);
  }
  const out: [number, number][] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    const s = i < n && j < m ? sim(i, j) : 0;
    if (i < n && j < m && s > 0.35 && Math.abs(S(i, j) - (S(i + 1, j + 1) + s)) < 1e-6) { out.push([i, j]); i++; j++; }
    else if (j < m && (i >= n || Math.abs(S(i, j) - S(i, j + 1)) < 1e-6)) { out.push([-1, j]); j++; }
    else { out.push([i, -1]); i++; }
  }
  return out;
}
