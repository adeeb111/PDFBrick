// Word meanings learned from your own files, on this PC, while the app is open: no model downloaded, nothing sent.
//   - acronyms, as your files spell them out: "Purchase Order (PO)", "TEC (Technical Escalation Centre)";
//   - related words, from the words that keep coming together in your files (pointwise mutual information over a few
//     words' window): "invoice" near "bill", "lease" near "tenancy", your project's name near its code.
// A question is searched with them too, a related word counting for less than the word you used. Learned again only
// when the index changes; small (a few thousand words, a handful of neighbours each), within its budget.
import { kvGet, kvSet } from './askdb';
import { terms } from './find';

export interface Vocab { acronyms: Record<string, string>; near: Record<string, [string, number][]>; files: number; at: number }
let learned: Vocab = { acronyms: {}, near: {}, files: 0, at: 0 };
/** What has been learned so far. */
export const vocab = () => learned;
/** Puts back what was learned before (from storage), or sets it (tests). */
export const useVocab = (v: Vocab) => { learned = v; };

const KEY = 'pdfbrick.ask.vocab';
/* (kept in IndexedDB, askdb.ts; an older copy in localStorage is read once and moved there) */
let read: Promise<void> | null = null;
/** Reads what was learned into memory (once a session; the warm-up after indexing and Ask call it). */
export const loadVocab = () => read ??= kvGet<Vocab>(KEY).then(v => { if (v?.near && !learned.at) learned = v; }).catch(() => undefined);
const keep = () => { void kvSet(KEY, learned, 300_000); };

/* "Purchase Order (PO)" and "PO (Purchase Order)": the capitals of the words are the letters of the acronym */
const LONG_SHORT = /\b((?:[A-Z][a-z]+[\s-]+(?:(?:of|and|for|the|&)[\s-]+)?){1,5}[A-Z][a-z]+)\s*\(\s*([A-Z][A-Z0-9&]{1,7})\s*\)/g;
const SHORT_LONG = /\b([A-Z][A-Z0-9&]{1,7})\s*\(\s*((?:[A-Z][a-z]+[\s-]+(?:(?:of|and|for|the|&)[\s-]+)?){1,5}[A-Z][a-z]+)\s*\)/g;
const initials = (long: string) => long.split(/[\s-]+/).filter(w => !/^(of|and|for|the|&)$/i.test(w)).map(w => w[0]).join('').toUpperCase();

/** Learns from the files' text, a little at a time (`pause` gives way to you between steps). */
export async function learnVocab(docs: { units: { text: string }[] }[], pause: () => Promise<unknown> = async () => {}): Promise<Vocab> {
  const acr = new Map<string, Map<string, number>>();
  const count = new Map<string, number>(), pair = new Map<string, Map<string, number>>();
  let steps = 0;
  const WINDOW = 4, MOST_TOKENS = 4_000_000, WORDS = 8000, ROW = 100;
  const texts = function* () { let tokens = 0; for (const d of docs) for (const u of d.units) { if (tokens > MOST_TOKENS) return; const t = u.text.slice(0, 100_000); tokens += t.length / 6; yield t; } };
  /* first: acronyms, and how often each word is used */
  for (const text of texts()) {
    for (const re of [LONG_SHORT, SHORT_LONG]) for (const m of text.matchAll(re)) {
      const [whole, short] = re === LONG_SHORT ? [m[1], m[2]] : [m[2], m[1]];
      /* (the words that make the acronym: as many of the last ones as it has letters, "All Purchase Order (PO)" is
         "Purchase Order") */
      const ws = whole.split(/[\s-]+/), letters = short.replace(/&/g, '');
      let long = '';
      for (let k = ws.length - 1; k >= 0; k--) { const cand = ws.slice(k).join(' '); if (initials(cand) === letters) { long = cand; break; } if (initials(cand).length > letters.length) break; }
      if (!long) continue;
      const k = short.toLowerCase(), l = acr.get(k) ?? new Map(); l.set(long.toLowerCase(), (l.get(long.toLowerCase()) ?? 0) + 1); acr.set(k, l);
    }
    for (const w of terms(text)) if (w.length >= 4 && !/^\d/.test(w)) count.set(w, (count.get(w) ?? 0) + 1);
    if (++steps % 50 === 0) await pause();
  }
  /* then: which of the 8,000 most used words come together (each word's 100 most frequent partners kept) */
  const kept = new Set([...count].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, WORDS).map(([w]) => w));
  for (const text of texts()) {
    const ws = terms(text).filter(w => kept.has(w));
    for (let i = 0; i < ws.length; i++) for (let j = i + 1; j <= i + WINDOW && j < ws.length; j++) {
      if (ws[i] === ws[j]) continue;
      const [a, b] = ws[i] < ws[j] ? [ws[i], ws[j]] : [ws[j], ws[i]];
      const row = pair.get(a) ?? new Map<string, number>(); row.set(b, (row.get(b) ?? 0) + 1); pair.set(a, row);
      if (row.size > ROW * 2) pair.set(a, new Map([...row].sort((x, y) => y[1] - x[1]).slice(0, ROW)));
    }
    if (++steps % 50 === 0) await pause();
  }
  /* related words: pointwise mutual information, seen together at least 5 times, both words used in 3 files' worth */
  const total = [...count.values()].reduce((a, b) => a + b, 0) || 1, near = new Map<string, [string, number][]>();
  const add = (a: string, b: string, s: number) => { const l = near.get(a) ?? []; l.push([b, s]); near.set(a, l); };
  for (const [a, row] of pair) for (const [b, n] of row) {
    if (n < 5) continue;
    const pmi = Math.log((n * total) / ((count.get(a) ?? 1) * (count.get(b) ?? 1) * WINDOW));
    if (pmi < 1.5) continue;
    add(a, b, pmi); add(b, a, pmi);
  }
  const out: Vocab = { acronyms: {}, near: {}, files: docs.length, at: Date.now() };
  for (const [k, l] of acr) { const best = [...l].sort((x, y) => y[1] - x[1])[0]; if (best) out.acronyms[k] = best[0]; }
  /* a word's five strongest neighbours, scored 0 to 1; at most 8,000 words kept */
  const words = [...near].sort((x, y) => (count.get(y[0]) ?? 0) - (count.get(x[0]) ?? 0)).slice(0, 8000);
  for (const [w, l] of words) { const top = l.sort((x, y) => y[1] - x[1]).slice(0, 5); const max = top[0][1]; out.near[w] = top.map(([b, s]) => [b, Math.round((s / Math.max(max, 1)) * 100) / 100]); }
  learned = out;
  keep();
  return out;
}

/** The acronyms of a question spelled out, as your files spell them: "PO total" also searches "purchase order". */
export function spelledFromFiles(text: string): string {
  const add = Object.entries(learned.acronyms).filter(([k, long]) => new RegExp(`(^|[^\\p{L}\\p{N}])${k}($|[^\\p{L}\\p{N}])`, 'iu').test(text) && !text.toLowerCase().includes(long)).map(([, long]) => long);
  return add.length ? `${text} ${add.join(' ')}` : text;
}
/** Words related to a search word in your files, each with how much it counts (0.5 for the strongest). */
export function related(stem: string): [string, number][] {
  return (learned.near[stem] ?? []).map(([w, s]) => [w, Math.round(s * 50) / 100]);
}
