// The indexed files Ask reads: Your files ▸ Folders, without the folders switched off in Ask's settings. Shared by Ask's
// panel and by the learner that reads them while the app is open.
//
// Their words are not in memory (search/store.ts keeps them on disk). Each file comes with what Ask needs to know of it
// without reading it, worked out once when the file is read (its summary: kind, names, dates and totals, whether it is a
// reminder, whether its lines add up); a question reads the words of only the files the word list says can answer it
// (withWords).
import type { Doc } from './find';
import type { Facts } from './ontology';
import type { IndexWords } from '../search/folders';
import type { Sum } from '../search/store';

/** What Ask keeps of each file in the index (made from its words once, while they are read). */
export interface AskSum {
  facts: Facts;
  /** a payment reminder, by its first lines (r6: the first 600 letters; r40: its first two pages) */ r6: boolean; r40: boolean;
  /** its first three pages' lines added up, when they are a bill's */ adds: { ok: boolean; sum: number; stated?: number } | null;
  /** the first place whose lines do not add up, and why */ off: { where: string; page?: number; why: string } | null;
  /** its words, as one fingerprint (the same bill twice is the same text) */ tk: string;
}
/** How the summary is made: a new one is made for every file when this changes. */
export const ASK_V = 'a1';

/** Ask's summary of a file, from its words. */
async function askSum(e: Pick<IndexWords, 'path' | 'name' | 'modified' | 'units'>): Promise<Sum> {
  const [{ factsOf }, { REMIND }, { linesAddUp }] = await Promise.all([import('./ontology'), import('./graph'), import('./facts')]);
  const d: Doc = { path: e.path, name: e.name, modified: e.modified, units: e.units };
  const head = (n: number, k: number) => e.units.slice(0, n).map(u => u.text.slice(0, k)).join(' ');
  const a = linesAddUp(e.units.slice(0, 3).map(u => u.text).join('\n'));
  let off: AskSum['off'] = null;
  for (const u of e.units) { const r = linesAddUp(u.text); if (r) { if (!r.ok && r.why) off = { where: u.where, page: u.page, why: r.why }; break; } }
  let h = 0x811c9dc5, n = 0;
  for (const u of e.units) { const t = `${n ? '\n' : ''}${u.text}`; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193); n += t.length; }
  const x: AskSum = { facts: factsOf(d), r6: REMIND.test(head(1, 600)), r40: REMIND.test(head(2, 4000)), adds: a ? { ok: a.ok, sum: a.sum, stated: a.stated } : null, off, tk: `text:${h >>> 0}:${n}` };
  return { v: ASK_V, x };
}

let hooked = false;
/** From now on, Ask's summary is made of every file as it is read (one reading serves Your files and Ask alike). */
export async function summarizeForAsk() {
  if (hooked) return;
  hooked = true;
  (await import('../search/folders')).summarizeWith('ask', e => askSum(e));
}

let made: { at: number; docs: Doc[] } | null = null, changed = 0, watching = false, askFill: Promise<void> | null = null;
/** How long a question waits for summaries still being made of files read before (ms). */
export const FILL_WAIT = 1500;
/** Between batches of summaries made in the background: room for the window and for the question being answered. */
export const gentle = () => new Promise<void>(r => setTimeout(r, 40));
/** The files Ask reads, without their words (lazy), each with its summary. Files read before Ask kept summaries get one
 *  now, their words read from disk a few at a time (once). */
export async function indexDocs(pause?: () => Promise<unknown>): Promise<Doc[]> {
  if (!('__TAURI_INTERNALS__' in window)) return [];
  const [F, { askSettings }] = await Promise.all([import('../search/folders'), import('./ask-settings')]);
  if (!watching) { watching = true; F.onIndexChange(() => { changed++; }); }
  await summarizeForAsk();
  /* (MindBot's facts of each file are saved as it is read too: src/mindbot/facts.ts) */
  await (await import('../mindbot/facts')).saveFacts();
  /* (files read before summaries were made get them in the background; a question waits for that only a moment and
     reads the rest without one: on a small PC with many files, waiting for all of them ran past MindBot's 30 s) */
  askFill ??= F.fillSums('ask', ASK_V, e => askSum(e), pause ?? gentle).then(n => { if (n) changed++; }, () => undefined).finally(() => { askFill = null; });
  await Promise.race([askFill, new Promise(r => setTimeout(r, FILL_WAIT))]);
  /* (the same list while the index is unchanged, so what is worked out from it once is not worked out again) */
  if (made && made.at === changed) return made.docs;
  /* (folders switched off in Ask's settings are not read here; the search box still has them) */
  const skip = new Set(askSettings().skip);
  const docs = (await F.indexed()).filter(e => !skip.has(e.folder)).map((e): Doc => {
    const a = e.sum?.ask?.v === ASK_V ? e.sum.ask.x as AskSum : undefined;
    return { path: e.path, name: e.name, modified: e.modified, units: [], lazy: true, facts: a?.facts, ask: a };
  });
  made = { at: changed, docs };
  return docs;
}

/** The files with the words of the newest read in, a few at a time, until `budget` letters (the rest as they came). For
 *  what is learned in the background: the same memory with ten files or a million. */
export async function newestWords(docs: Doc[], pause?: () => Promise<unknown>, budget = 12_000_000): Promise<Doc[]> {
  const F = await import('../search/folders');
  const order = docs.filter(d => d.lazy).sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
  const got = new Map<string, Doc['units']>();
  let used = 0;
  for (let i = 0; i < order.length && used < budget; i += 40) {
    const part = await F.filesWords(order.slice(i, i + 40).map(d => d.path));
    for (const [p, e] of part) { if (used >= budget) break; got.set(p, e.units); used += e.units.reduce((n, u) => n + u.text.length, 0); }
    await pause?.();
  }
  return docs.map(d => { const u = got.get(d.path); return u ? { ...d, units: u, lazy: undefined } : d; });
}
/** A file's words, for one that came without them. */
export async function wordsFor(d: Doc): Promise<Doc> {
  if (!d.lazy) return d;
  const units = await (await import('../search/folders')).wordsOfFile(d.path);
  return { ...d, units, lazy: undefined };
}

/** The files with their words, for a question: of the files that came without them, only the `most` the word list
 *  says fit the question best are read (by its words, their other spellings and other words for them). The rest stay
 *  as they came, without words: what is known of them (kind, sender, dates, totals) still answers. */
export async function withWords(docs: Doc[], question: string, most = 300): Promise<Doc[]> {
  if (!docs.some(d => d.lazy)) return docs;
  const [F, { lookupGroups }] = await Promise.all([import('../search/folders'), import('./find')]);
  const groups = await lookupGroups(question, F.wordsFrom);
  const lazy = new Set(docs.filter(d => d.lazy).map(d => d.path));
  const ranked = groups.length ? (await F.filesWith(groups, most)).map(x => x.l.path).filter(p => lazy.has(p)) : [];
  /* best first, a few files at a time; of each only its pages with the most words asked (and its first page), at most
     FILE_TEXT, until MOST_TEXT: a question over a drive of books split every page of 60 of them in the window, frozen
     for seconds, and with one budget for all, a few books with the words here and there left out the bank statement
     asked about (PC test 2026-12-14, 3,716 files) */
  const keys = [...new Set(groups.flat())].filter(k => k.length >= 2);
  const got = new Map<string, Doc['units']>();
  let used = 0;
  for (let i = 0; i < ranked.length && used < MOST_TEXT; i += 8) {
    for (const [p, e] of await F.filesWords(ranked.slice(i, i + 8))) {
      if (used >= MOST_TEXT) break;
      const units = pagesAsked(e.units, keys);
      got.set(p, units); used += units.reduce((n, u) => n + u.text.length, 0);
    }
  }
  return docs.map(d => { const u = d.lazy ? got.get(d.path) : undefined; return u ? { ...d, units: u, lazy: undefined } : d; });
}
/** The most letters of words read from the index for one question, and from one file (withWords). */
const MOST_TEXT = 3_000_000, FILE_TEXT = 40_000;
/** A file's pages that have the most of the words asked, in their order, up to FILE_TEXT; its first page always. */
export function pagesAsked(units: Doc['units'], keys: string[]): Doc['units'] {
  const hits = units.map((u, k) => { const l = u.text.toLowerCase(); return { k, n: k === 0 ? Infinity : keys.filter(x => l.includes(x)).length, len: u.text.length }; });
  const keep = new Set<number>();
  let used = 0;
  for (const h of hits.filter(h => h.n > 0).sort((a, b) => b.n - a.n || a.k - b.k)) {
    if (used + h.len > FILE_TEXT && keep.size) continue;
    keep.add(h.k); used += h.len;
  }
  /* (a first page longer than that, a text file of one piece, is cut to it) */
  return units.filter((_, k) => keep.has(k)).map(u => (u.text.length > FILE_TEXT ? { ...u, text: u.text.slice(0, FILE_TEXT) } : u));
}
