// What two lists have in common, in order: the paragraphs of two versions, the words of two sentences.
/** Pairs [i, j] of the entries that are the same in both, in order. */
export function same(a: string[], b: string[]): [number, number][] {
  const out: [number, number][] = []; let s = 0, e = 0; while (s < a.length && s < b.length && a[s] === b[s]) { out.push([s, s]); s++; }
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const A = a.slice(s, a.length - e), B = b.slice(s, b.length - e);
  if (A.length * B.length <= 9_000_000) {
    const w = B.length + 1, t = new Uint32Array((A.length + 1) * w); for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) t[i * w + j] = A[i] === B[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    for (let i = 0, j = 0; i < A.length && j < B.length;) if (A[i] === B[j]) { out.push([s + i++, s + j++]); } else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++; else j++;
  } else { /* (very long ones: by the entries that stand once in each, in order) */
    const at = new Map<string, number>(), many = new Set<string>(); B.forEach((x, j) => { if (at.has(x)) many.add(x); at.set(x, j); }); let last = -1; A.forEach((x, i) => { const j = at.get(x); if (j !== undefined && !many.has(x) && j > last) { out.push([s + i, s + j]); last = j; } });
  }
  for (let k = e; k > 0; k--) out.push([a.length - k, b.length - k]); return out;
}
