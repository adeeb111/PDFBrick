// Word-level difference (Myers' algorithm) for Smart compare.
export type Part = { k: 'same' | 'add' | 'del'; s: string };

export function words(t: string): string[] {
  // joins words split by a line-end hyphen, and ignores layout-only spacing
  return t.replace(/-\s*\n\s*/g, '').split(/\s+/).filter(Boolean);
}

export function diffWords(a: string[], b: string[]): Part[] {
  if (a.length + b.length > 40000) return [{ k: 'del', s: a.join(' ') }, { k: 'add', s: b.join(' ') }]; /* too long to compare word by word */
  // merge neighbours of the same kind
  const merged: Part[] = [];
  for (const p of myers(a, b)) { const l = merged[merged.length - 1]; if (l && l.k === p.k) l.s += ' ' + p.s; else merged.push({ ...p }); }
  return merged;
}

/** The shortest edit between two lists, one part per item (Myers' algorithm). */
export function myers(a: string[], b: string[]): Part[] {
  const n = a.length, m = b.length, max = n + m;
  if (!n) return b.map(s => ({ k: 'add', s }));
  if (!m) return a.map(s => ({ k: 'del', s }));
  const v = new Int32Array(2 * max + 2), trace: Int32Array[] = [];
  outer: for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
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
    const vv = trace[d], k = x - y;
    const prevK = k === -d || (k !== d && vv[max + k - 1] < vv[max + k + 1]) ? k + 1 : k - 1;
    const px = vv[max + prevK], py = px - prevK;
    while (x > px && y > py) { out.push({ k: 'same', s: a[x - 1] }); x--; y--; }
    if (x === px) out.push({ k: 'add', s: b[y - 1] }); else out.push({ k: 'del', s: a[x - 1] });
    x = px; y = py;
  }
  while (x > 0 && y > 0) { out.push({ k: 'same', s: a[x - 1] }); x--; y--; }
  return out.reverse();
}

/** How alike two texts are, 0..1 (for matching pages when pages were added or removed). */
export function similarity(a: string[], b: string[]): number {
  if (!a.length && !b.length) return 1;
  const sa = new Map<string, number>(); a.forEach(w => sa.set(w, (sa.get(w) ?? 0) + 1));
  let common = 0; for (const w of b) { const c = sa.get(w); if (c) { common++; sa.set(w, c - 1); } }
  return (2 * common) / (a.length + b.length);
}

/** Pairs pages of two documents in order, allowing inserted and removed pages. */
export function alignPages(A: string[][], B: string[][]): [number, number][] {
  const n = A.length, m = B.length, S = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    const s = similarity(A[i], B[j]);
    S[i][j] = Math.max(S[i + 1][j], S[i][j + 1], s > 0.35 ? S[i + 1][j + 1] + s : -1);
  }
  const out: [number, number][] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    const s = i < n && j < m ? similarity(A[i], B[j]) : 0;
    if (i < n && j < m && s > 0.35 && Math.abs(S[i][j] - (S[i + 1][j + 1] + s)) < 1e-4) { out.push([i, j]); i++; j++; }
    else if (j < m && (i >= n || Math.abs(S[i][j] - S[i][j + 1]) < 1e-4)) { out.push([-1, j]); j++; }
    else { out.push([i, -1]); i++; }
  }
  return out;
}
