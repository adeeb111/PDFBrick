// The folder index on this PC. What each file is (its name, folder, size, dates, pages, how many words it has, a
// fingerprint, and the short summaries other parts keep with it) is held in memory: a few hundred bytes a file. Its words
// stay on disk (IndexedDB) and are read only when they are needed: a search, a question, a preview. A word list on disk
// says which files have each word, so a search or a question reads only the files that can hold what it looks for.
// Memory stays about the same however many files the folders hold.
//
// The word list is written in batches ("segments"): a batch of files read adds one small record per word, and nothing
// already written is changed. A file read again gets a new number; the old number's entries stay behind and are ignored,
// and once there are many of them the list is built again from the words on disk (compact).
import type { Unit } from './extract';
import { terms } from './terms';

export interface Entry {
  path: string; name: string; folder: string; modified: number; size: number; units: Unit[];
  /** the file as it was before each change the index saw (the Vault's version history), oldest first */ seen?: { modified: number; size: number }[];
  /** its words were read from the page's picture (OCR) */ ocr?: boolean;
  /** it took too long to read: listed by name only, until it changes */ slow?: boolean;
  /** only in the cloud when it was listed: by name only, read once it is on this PC (never downloaded to be read) */ cloud?: boolean;
  /** every page a PDF has (its words may be on fewer) */ pages?: number;
}
/** A summary another part keeps with a file (Your files' category, Ask's facts), with what it was made by. */
export interface Sum { v: string; x: unknown }
/** A file as it is held in memory: everything but its words. */
export interface Listed extends Omit<Entry, 'units'> {
  /** its number in the word list (a new one each time it is read) */ id: number;
  pages: number;
  /** how many words it has (for "5 min read") */ words: number;
  /** a short fingerprint of its words: two files with the same size and fingerprint are copies */ fp: string;
  sum?: Record<string, Sum>;
}

const DB = 'pdfbrick-index', FILES = 'files', LIST = 'list', WORDS = 'words', VOCAB = 'vocab', META = 'meta';
/* (version 1 had the files' words in memory; version 2 adds the list, the word list and its vocabulary) */
const VERSION = 2;

let conn: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  conn ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const [name, key] of [[FILES, 'path'], [LIST, 'path'], [WORDS, null], [VOCAB, null], [META, null]] as const) {
        if (!d.objectStoreNames.contains(name)) d.createObjectStore(name, key ? { keyPath: key } : undefined);
      }
    };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); conn = null; }; d.onclose = () => { conn = null; }; res(d); };
    r.onerror = () => { conn = null; rej(r.error); };
  });
  return conn;
}
const req = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error ?? new Error('not written')); });

/* ---------------------------------------------------------------- what each file is */

/** The words a text has, counted the way a reader would (for the reading time). */
export function wordCount(units: Unit[]): number {
  let n = 0;
  for (const u of units) {
    if (u.where === 'Note' || u.where === 'File name') continue;
    let inWord = false;
    for (let i = 0; i < u.text.length; i++) { const c = u.text.charCodeAt(i), space = c <= 32 || c === 160; if (!space && !inWord) n++; inWord = !space; }
  }
  return n;
}
/** What two copies of a file share: every word the index read; a file whose words are not read, by its name. */
export function fingerprint(e: Pick<Entry, 'units' | 'name'>): string {
  if (!e.units.length) return `name|${e.name.toLowerCase()}`;
  /* (a short fingerprint of the words in place of the words, so a long file's key stays small) */
  let h1 = 0x811c9dc5, h2 = 0, n = 0;
  for (const u of e.units) for (let i = 0; i < u.text.length; i++) { const c = u.text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = (Math.imul(h2, 31) + c) | 0; n++; }
  return `words|${n}|${(h1 >>> 0).toString(36)}|${(h2 >>> 0).toString(36)}`;
}
function listedOf(e: Entry, id: number, sum?: Record<string, Sum>): Listed {
  const { units, ...rest } = e;
  return { ...rest, id, pages: e.pages ?? units.reduce((n, u) => Math.max(n, u.page ?? 0), 0), words: wordCount(units), fp: fingerprint(e), ...(sum && Object.keys(sum).length ? { sum } : {}) };
}
/** The words of a file as the word list keeps them: each once, the file's name among them. */
function wordsOf(e: Entry): Set<string> {
  const out = new Set<string>(terms(e.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ')));
  for (const u of e.units) { if (u.where === 'Note') continue; for (const w of terms(u.text)) out.add(w); }
  return out;
}

/* ---------------------------------------------------------------- the list, in memory */

let cache: Promise<{ byPath: Map<string, Listed>; byId: Map<number, Listed> }> | null = null;
/* next: the next file number; seg: the last batch of the word list; dead: entries left over from files read again or
   gone; below: every file numbered below this has its words in the word list */
let meta = { next: 1, seg: 0, dead: 0, below: 1 };
/** Counts the times the index was forgotten: work started before the last one writes nothing. */
let forgotten = 0;
export const generation = () => forgotten;

/** Every file in the index, by its path (read from disk once, then kept: a few hundred bytes a file). */
export function listed(): Promise<Map<string, Listed>> { return loaded().then(c => c.byPath); }
function loaded() {
  cache ??= (async () => {
    const d = await db();
    const tx = d.transaction([LIST, META, FILES]);
    const [list, m, nList, nFiles] = await Promise.all([req(tx.objectStore(LIST).getAll()), req(tx.objectStore(META).get('m')), req(tx.objectStore(LIST).count()), req(tx.objectStore(FILES).count())]);
    if (m) meta = { below: 1, ...(m as Partial<typeof meta>) } as typeof meta;
    const c = { byPath: new Map((list as Listed[]).map(l => [l.path, l])), byId: new Map((list as Listed[]).map(l => [l.id, l])) };
    /* (numbers given just before the app closed, and not yet written down: never given twice) */
    for (const l of c.byId.keys()) if (l >= meta.next) meta.next = l + 1;
    /* an index kept by an older version holds the words but not the list: it is listed now, once */
    if (nFiles > nList) await migrate(c);
    /* files read just before the app closed, whose words had not reached the word list yet: added from disk */
    const late = new Set([...c.byPath.values()].filter(l => l.id >= meta.below).map(l => l.path));
    if (late.size) { await eachEntry(b => { for (const e of b) { const l = c.byPath.get(e.path); if (l) addWords(l.id, e); } }, 40, late); await flushWords(); }
    return c;
  })().catch(e => { cache = null; throw e; });
  return cache;
}
async function saveMeta() { const d = await db(); const tx = d.transaction(META, 'readwrite'); tx.objectStore(META).put(meta, 'm'); await done(tx); }

/** Lists the files an older version kept (their words are on disk already), a batch at a time. */
async function migrate(c: { byPath: Map<string, Listed>; byId: Map<number, Listed> }) {
  let after: string | undefined;
  for (;;) {
    const d = await db();
    const batch = await req(d.transaction(FILES).objectStore(FILES).getAll(after === undefined ? null : IDBKeyRange.lowerBound(after, true), 40)) as Entry[];
    if (!batch.length) break;
    after = batch[batch.length - 1].path;
    const tx = d.transaction(LIST, 'readwrite');
    for (const e of batch) {
      if (c.byPath.has(e.path)) continue;
      const l = listedOf(e, meta.next++);
      tx.objectStore(LIST).put(l); c.byPath.set(l.path, l); c.byId.set(l.id, l); addWords(l.id, e);
    }
    await done(tx);
    if (pendingFiles >= FLUSH_FILES) await flushWords();
    await new Promise(r => setTimeout(r, 0));
  }
  await flushWords();
  await saveMeta();
}

/* ---------------------------------------------------------------- the word list, on disk */

const pending = new Map<string, number[]>();
let pendingFiles = 0, pendingPostings = 0;
const FLUSH_FILES = 300, FLUSH_POSTINGS = 400_000;
function addWords(id: number, e: Entry) {
  for (const w of wordsOf(e)) { const l = pending.get(w); if (l) l.push(id); else pending.set(w, [id]); pendingPostings++; }
  pendingFiles++;
}
let flushing: Promise<void> = Promise.resolve();
/* The batch being written: each piece leaves it once it is on disk. Reads take what is still in memory (pending and
   this) with what is on disk, so a search never waits for the writing (PC test 2026-12-14: on 2 busy cores, one batch
   of 400,000 words from big textbooks was minutes of writing, and every search and Ask question waited for all of it). */
const inflight = new Map<string, number[]>();
/** Words written to disk in one go: a read waits at most for one such piece. */
const PIECE = 2000;
/** Writes the words of the files read since the last time as one batch of the word list, a piece at a time. */
export function flushWords(): Promise<void> {
  flushing = flushing.then(async () => {
    if (!pending.size) return;
    const mine = forgotten, seg = ++meta.seg, below = meta.next, batch = [...pending];
    for (const [w, ids] of batch) inflight.set(w, ids);
    pending.clear(); pendingFiles = pendingPostings = 0;
    try {
      for (let i = 0; i < batch.length; i += PIECE) {
        const piece = batch.slice(i, i + PIECE), last = i + PIECE >= batch.length;
        const d = await db(), tx = d.transaction(last ? [WORDS, VOCAB, META] : [WORDS, VOCAB], 'readwrite'), words = tx.objectStore(WORDS), vocab = tx.objectStore(VOCAB);
        for (const [w, ids] of piece) {
          words.put(Uint32Array.from(ids), [w, seg]);
          const g = vocab.get(w); g.onsuccess = () => vocab.put(((g.result as number | undefined) ?? 0) + ids.length, w);
        }
        /* (the files whose words are all on disk: only once the last piece is, so a batch cut short is read again) */
        if (last) tx.objectStore(META).put({ ...meta, below }, 'm');
        await done(tx);
        for (const [w] of piece) inflight.delete(w);
        if (!last) await new Promise(r => setTimeout(r, 0));
      }
      if (mine === forgotten) meta.below = below;
    } finally { inflight.clear(); }
  }).catch(() => { /* a batch not written is written again when the files are next read */ });
  return flushing;
}
/** The words still in memory (not yet on disk), for reads: a copy taken before the disk is read, so a piece written
 *  meanwhile is counted twice at worst (file numbers are a set; a count is a little high for a moment), never missed. */
function unwritten(): [string, number[]][] { return [...pending, ...inflight]; }

/** Keeps a file just read: its words on disk, what it is in memory, its words in the word list. */
export async function save(e: Entry, sum?: Record<string, Sum>, still: () => boolean = () => true): Promise<Listed | null> {
  const c = await loaded(), mine = forgotten;
  if (!still() || mine !== forgotten) return null;
  const old = c.byPath.get(e.path), l = listedOf(e, meta.next++, sum ?? old?.sum);
  /* (a summary made from the old words is not kept with new ones: the part that made it makes it again) */
  if (old && (old.modified !== e.modified || old.size !== e.size) && !sum) delete l.sum;
  const d = await db(), tx = d.transaction([FILES, LIST], 'readwrite');
  tx.objectStore(FILES).put(e); tx.objectStore(LIST).put(l);
  await done(tx);
  if (mine !== forgotten) return null;
  if (old) { c.byId.delete(old.id); meta.dead++; }
  c.byPath.set(l.path, l); c.byId.set(l.id, l);
  if (e.units.length) addWords(l.id, e); else pendingFiles++;
  if (pendingFiles >= FLUSH_FILES || pendingPostings >= FLUSH_POSTINGS) await flushWords();
  return l;
}
/** Keeps a summary with a file (only while the file is the version it was made from). */
export async function setSum(path: string, key: string, s: Sum) {
  const c = await loaded(), l = c.byPath.get(path);
  if (!l) return;
  l.sum = { ...l.sum, [key]: s };
  const d = await db(), tx = d.transaction(LIST, 'readwrite'); tx.objectStore(LIST).put(l); await done(tx).catch(() => undefined);
}
/** Keeps the same kind of summary with several files at once. */
export async function setSums(key: string, items: [string, Sum][]) {
  if (!items.length) return;
  const c = await loaded(), d = await db(), tx = d.transaction(LIST, 'readwrite');
  for (const [path, s] of items) { const l = c.byPath.get(path); if (!l) continue; l.sum = { ...l.sum, [key]: s }; tx.objectStore(LIST).put(l); }
  await done(tx).catch(() => undefined);
}
/** Forgets files (gone from their folder, their folder removed, or their words taken out). */
export async function remove(paths: string[]) {
  if (!paths.length) return;
  const c = await loaded(), d = await db(), tx = d.transaction([FILES, LIST], 'readwrite');
  for (const p of paths) { tx.objectStore(FILES).delete(p); tx.objectStore(LIST).delete(p); }
  await done(tx);
  for (const p of paths) { const l = c.byPath.get(p); if (!l) continue; c.byPath.delete(p); c.byId.delete(l.id); meta.dead++; }
}
/** Forgets files and every trace of their words at once (after a redaction): their entries go, and each of their words
 *  is taken out of the word list now, not at the next tidy (a word only they had leaves the list altogether). */
export async function purge(paths: string[]) {
  if (!paths.length) return;
  const d = await db(), drop = new Set<string>();
  for (const p of paths) {
    const e = await req(d.transaction(FILES).objectStore(FILES).get(p)) as Entry | undefined;
    if (e) for (const w of wordsOf(e)) drop.add(w);
  }
  /* (words of these files still waiting to be written go too) */
  const c = await loaded(), gone = new Set(paths.map(p => c.byPath.get(p)?.id).filter((x): x is number => x !== undefined));
  for (const [w, ids] of pending) { const left = ids.filter(id => !gone.has(id)); if (left.length) pending.set(w, left); else pending.delete(w); }
  await remove(paths);
  const live = (id: number) => c.byId.has(id);
  for (const w of drop) {
    const tx = d.transaction([WORDS, VOCAB], 'readwrite'), st = tx.objectStore(WORDS);
    const range = IDBKeyRange.bound([w, 0], [w, Infinity]);
    const [keys, lists] = await Promise.all([req(st.getAllKeys(range)), req(st.getAll(range))]) as [IDBValidKey[], Uint32Array[]];
    let n = 0;
    keys.forEach((k, i) => { const kept = Uint32Array.from([...lists[i]].filter(live)); n += kept.length; if (kept.length) st.put(kept, k); else st.delete(k); });
    if (n) tx.objectStore(VOCAB).put(n, w); else tx.objectStore(VOCAB).delete(w);
    await done(tx);
  }
}
/** Forgets the whole index: the words read from the files go, on disk and in memory. */
export async function forget() {
  forgotten++;
  cache = null; pending.clear(); pendingFiles = pendingPostings = 0; meta = { next: 1, seg: 0, dead: 0, below: 1 };
  const open = conn; conn = null;
  if (open) try { (await open).close(); } catch { /* it never opened */ }
  await new Promise<void>(res => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => res(); });
}

/* ---------------------------------------------------------------- reading the words back */

/** The words of one file, from disk ([] when it is not in the index). */
export async function unitsOf(path: string): Promise<Unit[]> {
  const d = await db(), e = await req(d.transaction(FILES).objectStore(FILES).get(path)) as Entry | undefined;
  return e?.units ?? [];
}
/** The words of several files, from disk, in one go. */
export async function entriesOf(paths: string[]): Promise<Map<string, Entry>> {
  const out = new Map<string, Entry>();
  if (!paths.length) return out;
  const d = await db(), st = d.transaction(FILES).objectStore(FILES);
  const got = await Promise.all(paths.map(p => req(st.get(p)) as Promise<Entry | undefined>));
  for (const e of got) if (e) out.set(e.path, e);
  return out;
}
/** Goes through every file's words on disk a few files at a time, so only those few are in memory. `each` returns
 *  false to stop. The files listed in `only` are the ones read, when it is given. */
export async function eachEntry(each: (batch: Entry[]) => Promise<boolean | void> | boolean | void, size = 40, only?: Set<string>) {
  let after: string | undefined;
  for (;;) {
    const d = await db();
    const batch = await req(d.transaction(FILES).objectStore(FILES).getAll(after === undefined ? null : IDBKeyRange.lowerBound(after, true), size)) as Entry[];
    if (!batch.length) return;
    after = batch[batch.length - 1].path;
    const mine = only ? batch.filter(e => only.has(e.path)) : batch;
    if (mine.length && (await each(mine)) === false) return;
  }
}

/** The words the word list has that begin with this (a typed word's beginning, or a word and its other endings). */
/** How many files have each word (as the word list counts them: a file read again counts until the next tidy). */
export async function counts(words: string[]): Promise<Map<string, number>> {
  const want = new Set(words), mem = new Map<string, number>();
  for (const [w, ids] of unwritten()) if (want.has(w)) mem.set(w, (mem.get(w) ?? 0) + ids.length);
  const d = await db(), st = d.transaction(VOCAB).objectStore(VOCAB), out = new Map<string, number>();
  const got = await Promise.all(words.map(w => req(st.get(w)) as Promise<number | undefined>));
  words.forEach((w, i) => { const n = (got[i] ?? 0) + (mem.get(w) ?? 0); if (n) out.set(w, n); });
  return out;
}
export async function wordsFrom(prefix: string, most = 2000): Promise<string[]> {
  if (!prefix) return [];
  const mem = unwritten().map(([w]) => w).filter(w => w.startsWith(prefix));
  const d = await db();
  const disk = await req(d.transaction(VOCAB).objectStore(VOCAB).getAllKeys(IDBKeyRange.bound(prefix, `${prefix}￿`), most)) as string[];
  if (!mem.length) return disk;
  /* (in the word list's own order, as the disk gives it) */
  return [...new Set([...disk, ...mem])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).slice(0, most);
}
/** The files that have the words asked for, best first: each group is one word of the question with the words that
 *  can stand for it (other spellings, other words for it); a file counts each group once, by its rarest word there.
 *  At most `most` files. */
export async function filesWith(groups: string[][], most = 400, /** only files with every group */ every = false): Promise<{ l: Listed; score: number }[]> {
  const c = await loaded();
  const all = [...new Set(groups.flat())], want = new Set(all);
  const mem = unwritten().filter(([w]) => want.has(w));
  const d = await db(), st = d.transaction(WORDS).objectStore(WORDS);
  const hits = new Map<string, Set<number>>();
  await Promise.all(all.map(async w => {
    const lists = await req(st.getAll(IDBKeyRange.bound([w, 0], [w, Infinity]))) as Uint32Array[];
    const ids = new Set<number>();
    for (const l of lists) for (const id of l) if (c.byId.has(id)) ids.add(id);
    hits.set(w, ids);
  }));
  for (const [w, ids] of mem) { const h = hits.get(w)!; for (const id of ids) if (c.byId.has(id)) h.add(id); }
  const N = c.byId.size || 1, idf = (w: string) => Math.log(1 + (N - (hits.get(w)?.size ?? 0) + 0.5) / ((hits.get(w)?.size ?? 0) + 0.5));
  const score = new Map<number, number>(), had = new Map<number, number>();
  for (const g of groups) {
    const best = new Map<number, number>();
    for (const w of g) { const v = idf(w); for (const id of hits.get(w) ?? []) if (v >= (best.get(id) ?? 0)) best.set(id, v); }
    for (const [id, v] of best) { score.set(id, (score.get(id) ?? 0) + v); had.set(id, (had.get(id) ?? 0) + 1); }
  }
  if (every) for (const id of [...score.keys()]) if (had.get(id) !== groups.length) score.delete(id);
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, most).map(([id, s]) => ({ l: c.byId.get(id)!, score: s }));
}

/** Builds the word list again from the words on disk, when much of it is left over from files since read again or
 *  removed. Runs a batch at a time. */
export async function compact(pause: () => Promise<unknown> = () => new Promise(r => setTimeout(r, 0))) {
  const c = await loaded();
  if (meta.dead < Math.max(2000, c.byId.size * 0.5)) return false;
  const mine = forgotten;
  await flushWords();
  { const d = await db(), tx = d.transaction([WORDS, VOCAB], 'readwrite'); tx.objectStore(WORDS).clear(); tx.objectStore(VOCAB).clear(); await done(tx); }
  meta.dead = 0;
  await eachEntry(async batch => {
    if (mine !== forgotten) return false;
    for (const e of batch) { const l = c.byPath.get(e.path); if (l) addWords(l.id, e); }
    if (pendingFiles >= FLUSH_FILES || pendingPostings >= FLUSH_POSTINGS) await flushWords();
    await pause();
    return true;
  });
  await flushWords();
  return true;
}
