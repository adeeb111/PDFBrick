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
  /** only a part of it was read (a very long file; a scan past its second page) */ partly?: boolean;
  /** it took too long to read: listed by name only, until it changes */ slow?: boolean;
  /** only in the cloud when it was listed: by name only, read once it is on this PC (never downloaded to be read) */ cloud?: boolean;
  /** listed by its name before its words are read (names first: Your files shows every file at once) */ unread?: boolean;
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

const DB = 'pdfbrick-index', FILES = 'files', LIST = 'list', BLOCKS = 'blocks', META = 'meta';
/* (version 1 had the files' words in memory; version 2 added the list and a word list of a record a word; version 3
   keeps the word list in blocks of words: version 2's was far too slow to write on a busy PC, PC test 2026-12-14) */
const VERSION = 3;

let conn: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  conn ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = ev => {
      const d = r.result;
      /* (version 2's word list goes; it is made again in blocks from the words kept with each file: loaded) */
      if ((ev as IDBVersionChangeEvent).oldVersion === 2) for (const old of ['words', 'vocab']) if (d.objectStoreNames.contains(old)) d.deleteObjectStore(old);
      for (const [name, key] of [[FILES, 'path'], [LIST, 'path'], [BLOCKS, null], [META, null]] as const) {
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
  for (const u of e.units) if (u.where !== 'Note') for (let i = 0; i < u.text.length; i++) { const c = u.text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = (Math.imul(h2, 31) + c) | 0; n++; }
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
/* (the files listed, as soon as they are read in loaded: a merge started while loaded is still adding late files uses
   these, never waiting for loaded, which waits for the writing the merge holds up) */
let opened: { byPath: Map<string, Listed>; byId: Map<number, Listed> } | null = null;
/** One batch of the word list on disk: its number, and how many file numbers it holds (its size, for merging). */
interface Seg { s: number; n: number }
/* next: the next file number; seg: the last batch number given; dead: entries left over from files read again or
   gone; below: every file numbered below this has its words in the word list; segs: the batches of the word list, oldest
   first; drop: batches merged into another, whose blocks are deleted at the next writing; fmt: the word list's form */
const fresh = () => ({ next: 1, seg: 0, dead: 0, below: 1, segs: [] as Seg[], drop: [] as number[], fmt: 4, rebuild: false });
let meta = fresh();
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
    /* (a word list of an older form is made again from the words kept with each file: every file is "late") */
    if (m) meta = (m as Partial<typeof meta>).fmt === 4 ? { ...fresh(), ...(m as Partial<typeof meta>) } : { ...fresh(), next: (m as Partial<typeof meta>).next ?? 1 };
    const c = { byPath: new Map((list as Listed[]).map(l => [l.path, l])), byId: new Map((list as Listed[]).map(l => [l.id, l])) };
    opened = c;
    /* (numbers given just before the app closed, and not yet written down: never given twice) */
    for (const l of c.byId.keys()) if (l >= meta.next) meta.next = l + 1;
    /* an index kept by an older version holds the words but not the list: it is listed now, once */
    if (nFiles > nList) await migrate(c);
    /* (a rebuild the app closed half way through (compact): its batches are dropped and the whole list is made again) */
    if (meta.rebuild) {
      const t2 = d.transaction([BLOCKS, META], 'readwrite');
      t2.objectStore(BLOCKS).clear();
      Object.assign(meta, { dead: 0, segs: [], drop: [], below: 1, rebuild: false });
      t2.objectStore(META).put(meta, 'm');
      await done(t2);
    }
    /* files read just before the app closed, whose words had not reached the word list yet: added from disk */
    const late = new Set([...c.byPath.values()].filter(l => l.id >= meta.below).map(l => l.path));
    if (late.size) {
      await eachEntry(async b => { for (const e of b) { const l = c.byPath.get(e.path); if (l) addWords(l.id, e); } if (pendingFiles >= FLUSH_FILES || pendingPostings >= FLUSH_POSTINGS) await flushWords(); }, 40, late);
      await flushWords();
    }
    /* (blocks of a batch the app closed while writing, or merged away and not yet deleted) */
    await tidyBlocks();
    return c;
  })().catch(e => { cache = null; opened = null; throw e; });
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

/* Each batch of the word list (the files read since the last writing) is kept as blocks: its words in order, cut into
   blocks of a few hundred, each one record under [batch, its last word]. A batch of 100,000 words is a few hundred
   writes, not the 300,000 a record a word took (on 2 busy cores that was minutes a batch, and reading and Ask waited:
   PC test 2026-12-14). A word is found in a batch by one read: the first block whose last word is not before it.
   Batches are merged as they pile up (mergeSegs), so a word is a few reads however many files there are. */

/** Part of one batch: its words in order, where each one's file numbers are in `ids` (from o[i] to o[i+1]). */
interface Block { w: string[]; o: Uint32Array; ids: Uint32Array }
/** A block holds at most this many words, or file numbers (a word in more files than that has a block of its own). */
const BLOCK_WORDS = 512, BLOCK_IDS = 32_768;
/** Blocks written in one go: what a read can wait for behind the writing. */
const BLOCKS_A_TX = 16;
/** Batches kept before the newest are merged whatever their sizes (a word is one read a batch). */
const MOST_SEGS = 12;

const pending = new Map<string, number[]>();
let pendingFiles = 0, pendingPostings = 0;
const FLUSH_FILES = 300, FLUSH_POSTINGS = 400_000;
function addWords(id: number, e: Entry) {
  for (const w of wordsOf(e)) { const l = pending.get(w); if (l) l.push(id); else pending.set(w, [id]); pendingPostings++; }
  pendingFiles++;
}
const byWord = (a: [string, unknown], b: [string, unknown]) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
/** Cuts words in order (each with its file numbers) into blocks. */
function blocksOf(list: Iterable<[string, ArrayLike<number>]>): Block[] {
  const out: Block[] = [];
  let w: string[] = [], o: number[] = [0], ids: number[] = [];
  const cut = () => { if (w.length) out.push({ w, o: Uint32Array.from(o), ids: Uint32Array.from(ids) }); w = []; o = [0]; ids = []; };
  for (const [word, l] of list) {
    if (w.length >= BLOCK_WORDS || (w.length && ids.length + l.length > BLOCK_IDS)) cut();
    w.push(word); for (let i = 0; i < l.length; i++) ids.push(l[i]); o.push(ids.length);
  }
  cut();
  return out;
}
const segRange = (s: number) => IDBKeyRange.bound([s], [s + 1], false, true);
/** Writes blocks of one batch, a few at a time, giving the thread back between. */
async function putBlocks(s: number, blocks: Block[]) {
  for (let i = 0; i < blocks.length; i += BLOCKS_A_TX) {
    const d = await db(), tx = d.transaction(BLOCKS, 'readwrite'), st = tx.objectStore(BLOCKS);
    for (const b of blocks.slice(i, i + BLOCKS_A_TX)) st.put(b, [s, b.w[b.w.length - 1]]);
    await done(tx);
    await new Promise(r => setTimeout(r, 0));
  }
}
/** Deletes the blocks of batches merged away, and of a batch the app closed while writing (numbered after the last
 *  batch written down). */
async function tidyBlocks() {
  const d = await db(), tx = d.transaction([BLOCKS, META], 'readwrite'), st = tx.objectStore(BLOCKS);
  for (const s of meta.drop) st.delete(segRange(s));
  st.delete(IDBKeyRange.lowerBound([meta.seg + 1]));
  if (meta.drop.length) { meta.drop = []; tx.objectStore(META).put(meta, 'm'); }
  await done(tx);
}

/** Blocks read lately (a batch's blocks only change when it is merged away or a redaction takes words out). */
const blockCache = new Map<string, Block>();
function cached(k: string, b?: Block): Block | undefined {
  if (b) { blockCache.set(k, b); if (blockCache.size > 256) blockCache.delete(blockCache.keys().next().value!); return b; }
  const got = blockCache.get(k);
  if (got) { blockCache.delete(k); blockCache.set(k, got); }
  return got;
}
/** Where a word is in a block (-1 when it is not there). */
function at(b: Block, w: string): number {
  let lo = 0, hi = b.w.length - 1;
  while (lo <= hi) { const mid = (lo + hi) >> 1, x = b.w[mid]; if (x === w) return mid; if (x < w) lo = mid + 1; else hi = mid - 1; }
  return -1;
}
/** For each word, its file numbers in each batch on disk (the batches as they are when asked). */
async function onDisk(words: string[]): Promise<Map<string, Uint32Array[]>> {
  const out = new Map<string, Uint32Array[]>(words.map(w => [w, []]));
  const segs = meta.segs.map(x => x.s);
  if (!words.length || !segs.length) return out;
  const d = await db(), st = d.transaction(BLOCKS).objectStore(BLOCKS);
  /* (first which block each word is in, then each block once) */
  const where = new Map<string, [number, string]>();
  await Promise.all(segs.flatMap(s => words.map(async w => {
    const k = (await req(st.getAllKeys(IDBKeyRange.bound([s, w], [s + 1], false, true), 1)) as [number, string][])[0];
    if (k) where.set(`${s}\u0000${w}`, k);
  })));
  const blocks = new Map<string, Block>();
  await Promise.all([...new Set([...where.values()].map(k => `${k[0]}\u0000${k[1]}`))].map(async key => {
    const have = cached(key);
    if (have) { blocks.set(key, have); return; }
    const [s, last] = key.split('\u0000');
    const b = await req(st.get([Number(s), last])) as Block | undefined;
    if (b) blocks.set(key, cached(key, b)!);
  }));
  for (const [sw, k] of where) {
    const w = sw.slice(sw.indexOf('\u0000') + 1), b = blocks.get(`${k[0]}\u0000${k[1]}`);
    if (!b) continue;
    const i = at(b, w);
    if (i >= 0) out.get(w)!.push(b.ids.subarray(b.o[i], b.o[i + 1]));
  }
  return out;
}

let flushing: Promise<void> = Promise.resolve();
/* The batch being written. Reads take what is still in memory (pending and this) with what is on disk, so a search
   never waits for the writing; a batch is read from disk only once it is written whole and listed in meta.segs, and
   it leaves memory then, so nothing is counted twice or missed. */
const inflight = new Map<string, number[]>();
/* (files given a number whose words are not added yet: a batch written meanwhile does not count them as written) */
const saving = new Set<number>();
/** Writes the words of the files read since the last time as one batch of the word list. Merging batches that piled
 *  up comes after (the next writing waits for it; reading files does not). */
export function flushWords(): Promise<void> {
  flushing = flushing.then(async () => {
    if (!pending.size) return;
    const mine = forgotten, below = Math.min(meta.next, ...saving), batch = [...pending].sort(byWord);
    for (const [w, ids] of batch) inflight.set(w, ids);
    const n = pendingPostings;
    pending.clear(); pendingFiles = pendingPostings = 0;
    try {
      if (meta.drop.length) await tidyBlocks();
      const s = ++meta.seg;
      await putBlocks(s, blocksOf(batch));
      if (mine !== forgotten) return;
      meta.segs = [...meta.segs, { s, n }];
      /* (the files whose words are all on disk: only now, so a batch cut short is read again) */
      meta.below = below;
      await saveMeta();
    } finally { inflight.clear(); }
  }).catch(() => { /* a batch not written is written again when the files are next read */ });
  const written = flushing;
  flushing = flushing.then(() => mergeSegs()).catch(() => { /* merged at the next writing */ });
  return written;
}
/** The words still in memory (not yet on disk), for reads. */
function unwritten(): [string, number[]][] { return [...pending, ...inflight]; }

/** Merges the newest batches while the newest is not much smaller than the one before (so sizes go up by halves and
 *  there are few batches), or while there are too many. */
async function mergeSegs() {
  for (;;) {
    const ss = meta.segs;
    if (ss.length < 2) return;
    const a = ss[ss.length - 2], b = ss[ss.length - 1];
    if (b.n * 2 < a.n && ss.length <= MOST_SEGS) return;
    if (!(await merge(a, b))) return;
  }
}
/** The blocks of one batch in order, a few at a time. */
async function* blocksIn(s: number): AsyncGenerator<Block> {
  let after: string | undefined;
  for (;;) {
    const d = await db();
    const range = after === undefined ? segRange(s) : IDBKeyRange.bound([s, after], [s + 1], true, true);
    const got = await req(d.transaction(BLOCKS).objectStore(BLOCKS).getAll(range, 8)) as Block[];
    if (!got.length) return;
    for (const b of got) yield b;
    const last = got[got.length - 1];
    after = last.w[last.w.length - 1];
  }
}
/** Each word of a batch with its file numbers, in order. */
async function* wordsIn(s: number): AsyncGenerator<[string, Uint32Array]> {
  for await (const b of blocksIn(s)) for (let i = 0; i < b.w.length; i++) yield [b.w[i], b.ids.subarray(b.o[i], b.o[i + 1])];
}
/** Merges two batches into a new one, a few blocks in memory at a time; file numbers of files no longer in the index
 *  are left out. The new batch replaces the two once it is written whole. */
async function merge(a: Seg, b: Seg): Promise<boolean> {
  const c = opened ?? await loaded(), mine = forgotten, s = ++meta.seg;
  const A = wordsIn(a.s), B = wordsIn(b.s);
  let x = await A.next(), y = await B.next(), n = 0;
  let out: [string, Uint32Array][] = [];
  const live = (l: Uint32Array) => { const k = l.filter(id => c.byId.has(id)); n += k.length; return k; };
  const write = async (all = false) => {
    if (!all && out.length < BLOCK_WORDS * BLOCKS_A_TX) return;
    await putBlocks(s, blocksOf(out)); out = [];
  };
  while (!x.done || !y.done) {
    if (mine !== forgotten) return false;
    let w: string, l: Uint32Array;
    if (y.done || (!x.done && x.value[0] < y.value[0])) { [w, l] = x.value!; x = await A.next(); }
    else if (x.done || y.value[0] < x.value[0]) { [w, l] = y.value!; y = await B.next(); }
    else { w = x.value[0]; const m = new Uint32Array(x.value[1].length + y.value[1].length); m.set(x.value[1]); m.set(y.value[1], x.value[1].length); l = m; x = await A.next(); y = await B.next(); }
    const k = live(l);
    if (k.length) out.push([w, k]);
    await write();
  }
  await write(true);
  if (mine !== forgotten) return false;
  meta.segs = meta.segs.flatMap(g => (g.s === a.s ? [{ s, n }] : g.s === b.s ? [] : [g]));
  meta.drop = [...meta.drop, a.s, b.s];
  await saveMeta();
  return true;
}

/** Keeps a file just read: its words on disk, what it is in memory, its words in the word list. */
export async function save(e: Entry, sum?: Record<string, Sum>, still: () => boolean = () => true): Promise<Listed | null> {
  const c = await loaded(), mine = forgotten;
  if (!still() || mine !== forgotten) return null;
  const old = c.byPath.get(e.path), l = listedOf(e, meta.next++, sum ?? old?.sum);
  saving.add(l.id);
  try {
    /* (a summary made from the old words is not kept with new ones: the part that made it makes it again) */
    if (old && (old.modified !== e.modified || old.size !== e.size) && !sum) delete l.sum;
    /* (looked at again just before the writing: a file forgotten meanwhile is not put back) */
    const d = await db();
    if (!still()) return null;
    const tx = d.transaction([FILES, LIST], 'readwrite');
    tx.objectStore(FILES).put(e); tx.objectStore(LIST).put(l);
    await done(tx);
    if (mine !== forgotten) return null;
    if (old) { c.byId.delete(old.id); meta.dead++; }
    c.byPath.set(l.path, l); c.byId.set(l.id, l);
    if (e.units.length) addWords(l.id, e); else pendingFiles++;
  } finally { saving.delete(l.id); }
  if (pendingFiles >= FLUSH_FILES || pendingPostings >= FLUSH_POSTINGS) await flushWords();
  return l;
}
/** Keeps files by their names only, many in one writing (names first: a drive's files are listed in seconds, their
 *  words read after). A file already in the index is left as it is. */
export async function saveNames(es: Entry[], sums: (e: Entry) => Promise<Record<string, Sum> | undefined>, still: () => boolean = () => true): Promise<number> {
  const c = await loaded(), mine = forgotten;
  const fresh = es.filter(e => !c.byPath.has(e.path));
  if (!fresh.length || !still()) return 0;
  const ls = await Promise.all(fresh.map(async e => listedOf({ ...e, units: [], unread: true }, meta.next++, await sums(e))));
  if (!still() || mine !== forgotten) return 0;
  const d = await db(), tx = d.transaction([FILES, LIST], 'readwrite');
  fresh.forEach((e, i) => { tx.objectStore(FILES).put({ ...e, units: [], unread: true }); tx.objectStore(LIST).put(ls[i]); });
  await done(tx);
  if (mine !== forgotten) return 0;
  for (const l of ls) { c.byPath.set(l.path, l); c.byId.set(l.id, l); }
  return ls.length;
}
/** Keeps the same kind of summary with several files at once. */
export async function setSums(key: string, items: [string, Sum][]) {
  if (!items.length) return;
  const c = await loaded(), d = await db(), tx = d.transaction(LIST, 'readwrite');
  for (const [path, s] of items) { const l = c.byPath.get(path); if (!l) continue; l.sum = { ...l.sum, [key]: s }; tx.objectStore(LIST).put(l); }
  await done(tx).catch(() => undefined);
}
/** Files now counted to another folder that holds them too (theirs was taken off the list): nothing is read again. */
export async function refolder(moves: [path: string, folder: string][]) {
  const c = await loaded();
  for (let i = 0; i < moves.length; i += 200) {
    const d = await db(), tx = d.transaction([FILES, LIST], 'readwrite'), files = tx.objectStore(FILES), did: [Listed, string][] = [];
    for (const [path, folder] of moves.slice(i, i + 200)) {
      const l = c.byPath.get(path); if (!l) continue;
      const g = files.get(path) as IDBRequest<Entry | undefined>; g.onsuccess = () => { if (g.result) files.put({ ...g.result, folder }); };
      tx.objectStore(LIST).put({ ...l, folder }); did.push([l, folder]);
    }
    await done(tx);
    for (const [l, folder] of did) l.folder = folder;
  }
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
  /* (and from the batch being written; then each block on disk that has one of their words, written again without
     them: a word only they had leaves the list) */
  for (const [w, ids] of inflight) inflight.set(w, ids.filter(id => !gone.has(id)));
  await flushing;
  const live = (id: number) => c.byId.has(id), words = [...drop];
  for (const { s } of meta.segs) {
    const d = await db(), keys = new Map<string, [number, string]>();
    { const st = d.transaction(BLOCKS).objectStore(BLOCKS);
      await Promise.all(words.map(async w => { const k = (await req(st.getAllKeys(IDBKeyRange.bound([s, w], [s + 1], false, true), 1)) as [number, string][])[0]; if (k) keys.set(k[1], k); })); }
    for (const k of keys.values()) {
      const tx = d.transaction(BLOCKS, 'readwrite'), st = tx.objectStore(BLOCKS);
      const b = await req(st.get(k)) as Block | undefined;
      if (b) {
        const kept: [string, Uint32Array][] = [];
        for (let i = 0; i < b.w.length; i++) { let l = b.ids.subarray(b.o[i], b.o[i + 1]); if (drop.has(b.w[i])) l = l.filter(live); if (l.length) kept.push([b.w[i], l]); }
        st.delete(k);
        for (const nb of blocksOf(kept)) st.put(nb, [s, nb.w[nb.w.length - 1]]);
      }
      await done(tx);
    }
  }
  blockCache.clear();
}
/** Forgets the whole index: the words read from the files go, on disk and in memory. */
export async function forget() {
  forgotten++;
  cache = null; opened = null; pending.clear(); inflight.clear(); blockCache.clear(); pendingFiles = pendingPostings = 0; meta = fresh();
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

/** How many files have each word (as the word list counts them: a file read again counts until batches are merged). */
export async function counts(words: string[]): Promise<Map<string, number>> {
  /* (the index opened first: right after a start meta is not read yet, and a rebuild cut short is repaired there) */
  await loaded();
  const want = new Set(words), out = new Map<string, number>();
  const mem = unwritten().filter(([w]) => want.has(w));
  for (const [w, lists] of await onDisk([...want])) { const n = lists.reduce((t, l) => t + l.length, 0); if (n) out.set(w, n); }
  for (const [w, ids] of mem) out.set(w, (out.get(w) ?? 0) + ids.length);
  return out;
}
/** The most words wordsFrom gives. As many back means there can be more: a search does not narrow its files by such a word
 *  (a file with one of the others would be passed over, and not said). */
export const MOST_WORDS = 2000;
/** The words the word list has that begin with this (a typed word's beginning, or a word and its other endings). */
export async function wordsFrom(prefix: string, most = MOST_WORDS): Promise<string[]> {
  if (!prefix) return [];
  await loaded();
  const found = new Set(unwritten().map(([w]) => w).filter(w => w.startsWith(prefix)));
  const end = `${prefix}\uffff`;
  for (const { s } of meta.segs) {
    let after = prefix, open = false;
    for (let mine = 0; mine < most;) {
      const d = await db();
      const got = await req(d.transaction(BLOCKS).objectStore(BLOCKS).getAll(IDBKeyRange.bound([s, after], [s + 1], open, true), 4)) as Block[];
      let past = !got.length;
      for (const b of got) {
        for (const w of b.w) if (w.startsWith(prefix)) { found.add(w); mine++; }
        if (b.w[b.w.length - 1] > end) { past = true; break; }
      }
      if (past) break;
      after = got[got.length - 1].w[got[got.length - 1].w.length - 1]; open = true;
    }
  }
  /* (in the word list's own order) */
  return [...found].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).slice(0, most);
}
/** The files that have the words asked for, best first: each group is one word of the question with the words that
 *  can stand for it (other spellings, other words for it); a file counts each group once, by its rarest word there.
 *  At most `most` files. */
export async function filesWith(groups: string[][], most = 400, /** only files with every group */ every = false): Promise<{ l: Listed; score: number }[]> {
  const c = await loaded();
  const all = [...new Set(groups.flat())], want = new Set(all);
  const mem = unwritten().filter(([w]) => want.has(w));
  const hits = new Map<string, Set<number>>();
  for (const [w, lists] of await onDisk(all)) {
    const ids = new Set<number>();
    for (const l of lists) for (const id of l) if (c.byId.has(id)) ids.add(id);
    hits.set(w, ids);
  }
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
  await flushing;
  /* (the emptied list is written down with the blocks cleared, marked as being made again: an app closed half way
     starts the rebuild over at its next start, never keeping a part of it, loaded) */
  { const d = await db(), tx = d.transaction([BLOCKS, META], 'readwrite');
    tx.objectStore(BLOCKS).clear();
    Object.assign(meta, { dead: 0, segs: [], drop: [], below: 1, rebuild: true }); blockCache.clear();
    tx.objectStore(META).put(meta, 'm');
    await done(tx); }
  await eachEntry(async batch => {
    if (mine !== forgotten) return false;
    for (const e of batch) { const l = c.byPath.get(e.path); if (l) addWords(l.id, e); }
    if (pendingFiles >= FLUSH_FILES || pendingPostings >= FLUSH_POSTINGS) await flushWords();
    await pause();
    return true;
  });
  await flushWords();
  if (mine === forgotten) { meta.rebuild = false; await saveMeta(); }
  return true;
}
