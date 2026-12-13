// Search across folders: an index on this PC of the folders you add (PDF, Word, PowerPoint,
// Excel and text files), searched by words or a pattern, opening the file at the right page.
import { esc, toast } from '../app/dom';
import { isTauri, readPaths } from '../app/native';
import { state, renderer, refresh, controller } from '../app/state';
import { textUnits, whereLabel, type Unit } from './extract';
import { t, tn, locale } from '../i18n/i18n';
import { joinSplitWords } from './split-words';
import { pageTextRead } from '../text/page-text';
import { fold } from './fold';
import { isHeld } from '../secure/redact-hold';

interface Entry { path: string; name: string; folder: string; modified: number; size: number; units: Unit[]; /** the file as it was before each change the index saw (the Vault's version history), oldest first */ seen?: { modified: number; size: number }[]; /** its words were read from the page's picture (OCR) */ ocr?: boolean; /** it took too long to read: listed by name only, until it changes */ slow?: boolean }
interface Found { path: string; size: number; modified: number }
/** The most files listed in one folder (MAX_FILES, src-tauri/src/index.rs). */
const MOST = 20_000;

const DB = 'pdfbrick-index', STORE = 'files', META = 'pdfbrick.index.updated';
// One connection, opened when first needed and kept: reading a folder of many changed files wrote each through a newly
// opened database. It is closed when the index is forgotten (an open one would hold the delete back) or when another
// window upgrades the database.
let conn: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  conn ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'path' });
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); conn = null; }; d.onclose = () => { conn = null; }; res(d); };
    r.onerror = () => { conn = null; rej(r.error); };
  });
  return conn;
}
/** Counts the times the index was forgotten: an update started before the last one stops writing. */
let forgotten = 0;
// the index is read from storage once and kept while the window is open; adding or dropping a file updates both, so a
// search does not read the whole index again on every key pressed
let cache: Promise<Entry[]> | null = null;
async function all(): Promise<Entry[]> {
  cache ??= db().then(d => new Promise<Entry[]>(res => { const q = d.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => res(q.result as Entry[]); q.onerror = () => res([]); })).catch(() => { cache = null; return []; });
  return cache;
}
/** Forgets the whole index (Settings ▸ Privacy): the words read from the files go; the folders chosen stay. */
export async function forgetIndex() {
  /* an update reading the folders now stops, and writes nothing more (it would put back the words just forgotten) */
  forgotten++;
  cache = null;
  try { localStorage.removeItem(META); } catch { /* not kept */ }
  const open = conn; conn = null;
  if (open) try { (await open).close(); } catch { /* it never opened */ }
  await new Promise<void>(res => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => res(); });
}
async function keep(e: Entry, still: () => boolean = () => true) { const d = await db(); if (!still()) return; d.transaction(STORE, 'readwrite').objectStore(STORE).put(e); if (cache) { const l = await cache; const i = l.findIndex(x => x.path === e.path); if (i >= 0) l[i] = e; else l.push(e); } }
/** Folders removed while the app runs: their words are dropped at once, and an update already reading one stops
 *  adding to it (it checks before each file), so a removed folder's words never stay searchable. */
const removedFolders = new Set<string>();
async function dropFolder(folder: string) {
  removedFolders.add(folder);
  for (const e of await all()) if (e.folder === folder) await drop(e.path);
}
async function drop(path: string) { const d = await db(); d.transaction(STORE, 'readwrite').objectStore(STORE).delete(path); if (cache) { const l = await cache; const i = l.findIndex(x => x.path === path); if (i >= 0) l.splice(i, 1); } }

/** Forgets one file's words (after it is redacted): they are read again from the file as it is when the folders are
 *  next checked. Throws when they could not be deleted (the database could not be opened or written), so that is said. */
export async function forgetIndexedFile(path: string) {
  const same = (p: string) => p.replace(/\\/g, '/').toLowerCase(), d = await db();
  const gone = (await all()).filter(e => same(e.path) === same(path));
  if (!gone.length) return;
  await new Promise<void>((res, rej) => {
    try {
      const tx = d.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE);
      tx.oncomplete = () => res();
      tx.onerror = tx.onabort = () => rej(tx.error ?? new Error('not deleted'));
      for (const e of gone) st.delete(e.path);
    } catch (e) { rej(e); }
  });
  if (cache) { const l = await cache; for (const e of gone) { const i = l.findIndex(x => x.path === e.path); if (i >= 0) l.splice(i, 1); } }
  indexChanged();
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>) { const { invoke } = await import('@tauri-apps/api/core'); return invoke<T>(cmd, args); }
const baseName = (p: string) => p.split(/[\\/]/).pop() || p;

class Stopped extends Error {}
/** A file that takes longer than this to read is listed by its name and left: tried again only once it changes. */
export const FILE_LIMIT = 20_000;
class TooLong extends Error {}

/* A file's words read in a worker of their own when it is large (not HTML, whose words are read with the page's own
   HTML reader, which a worker has not): the window keeps drawing, and a file over its time is really stopped, not only
   left behind. Where there is no worker (or it cannot start), on the window's thread as before. */
const OFF_THREAD_FROM = 256 * 1024;
let reader: Worker | null = null, readerBroken = false, readerSeq = 0, readerIdle: ReturnType<typeof setTimeout> | undefined;
const readerWaiting = new Map<number, { ok: (u: Unit[]) => void; no: (e: Error) => void }>();
function stopReader(why: Error) { reader?.terminate(); reader = null; for (const w of readerWaiting.values()) w.no(why); readerWaiting.clear(); }
function unitsOf(name: string, bytes: Uint8Array, ms: number): Promise<Unit[]> {
  if (typeof Worker === 'undefined' || readerBroken || bytes.length < OFF_THREAD_FROM || /\.x?html?$/i.test(name)) return Promise.resolve(textUnits(name, bytes));
  clearTimeout(readerIdle);
  if (!reader) {
    reader = new Worker(new URL('./extract.worker.ts', import.meta.url), { type: 'module' });
    reader.onmessage = (e: MessageEvent<{ id: number; units?: Unit[]; error?: string }>) => {
      const w = readerWaiting.get(e.data.id); readerWaiting.delete(e.data.id);
      if (e.data.error !== undefined) w?.no(new Error(e.data.error)); else w?.ok(e.data.units ?? []);
      /* (let go when nothing has been asked for half a minute) */
      if (!readerWaiting.size) readerIdle = setTimeout(() => { if (!readerWaiting.size) stopReader(new Error('stopped')); }, 30_000);
    };
    /* (a worker that cannot start at all: the window's thread, as before, from now on) */
    reader.onerror = () => { readerBroken = true; stopReader(new Error('worker failed')); };
  }
  const id = ++readerSeq, copy = bytes.slice();
  return new Promise<Unit[]>((ok, no) => {
    const timer = setTimeout(() => { if (readerWaiting.has(id)) stopReader(new TooLong()); }, Math.max(1, ms));
    readerWaiting.set(id, { ok: u => { clearTimeout(timer); ok(u); }, no: e => { clearTimeout(timer); no(e); } });
    reader!.postMessage({ id, name, bytes: copy }, [copy.buffer]);
  }).catch(e => { if (e instanceof TooLong) throw e; if (readerBroken) return textUnits(name, bytes); throw e; });
}
const OCR_KEY = 'pdfbrick.files.ocr';
/** Read scanned pages (Your files ▸ Folders): slower, so off until chosen. */
export const ocrOn = () => { try { return localStorage.getItem(OCR_KEY) === '1'; } catch { return false; } };
export const setOcr = (on: boolean) => { try { localStorage.setItem(OCR_KEY, on ? '1' : '0'); } catch { /* not kept */ } };
/** The first two pages of a scanned PDF read from their pictures (Tesseract, on this PC), in the language of the app
 *  as well as English. */
async function ocrUnits(bytes: Uint8Array, stop: () => boolean, status: (s: string) => void, name: string): Promise<Unit[]> {
  if (stop()) return [];
  status(t('Reading the scanned pages of {name}…', { name }));
  try {
    const { recognise } = await import('../tools/optimize/ocr');
    const lang = (await import('../tools/optimize/ocr-langs')).ownLangs();
    /* (a one-page scan has no second page to read) */
    const words = await recognise(renderer, bytes, lang, [0, 1], false).catch(() => recognise(renderer, bytes, lang, [0], false));
    return [...words].filter(([i]) => i < 2).sort((a, b) => a[0] - b[0]).map(([i, ws]) => ({ where: `Page ${i + 1}`, page: i + 1, text: ws.map(w => w.s).join(' ').slice(0, 20_000) })).filter(u => u.text.trim());
  } catch { return []; }
}
/** A PDF's words with its first two pages as read from their pictures: the words of its later pages are kept
 *  (a near-empty cover page is no reason to lose the rest of the file; round 3, H9-4). */
export const withOcr = (units: Unit[], got: Unit[]): Unit[] => [...got, ...units.filter(u => !(u.page && u.page <= 2))];
const NAMED_ONLY = /\.(png|jpe?g|webp|epub)$/i;
let changeListeners: ((reading: boolean) => void)[] = [];
/** Called after the index changes (an update, a folder added or removed) and, with `reading`, now and then while a long
 *  update goes on: Your files draws again. */
export const onIndexChange = (f: (reading: boolean) => void) => { changeListeners.push(f); return () => { changeListeners = changeListeners.filter(x => x !== f); }; };
const indexChanged = (reading = false) => changeListeners.forEach(f => { try { f(reading); } catch { /* one listener never stops the others */ } });

/** Every file in the index (folders removed this session left out, and a file held after words were taken out of it in
 *  an open document, until it is saved: redact-hold.ts). */
export async function indexed(): Promise<Entry[]> { return (await all()).filter(e => !removedFolders.has(e.folder) && !isHeld(e.path)); }
export type { Entry as IndexEntry };
/** The folders being indexed, and when the index was last brought up to date. */
export async function indexFolders(): Promise<{ folders: string[]; when: number }> {
  if (!isTauri()) return { folders: [], when: 0 };
  return { folders: await invoke<string[]>('search_folders').catch(() => [] as string[]), when: Number(localStorage.getItem(META) || 0) };
}
/** Documents, Downloads and Desktop on this PC, and whether each is indexed already. */
export const knownFolders = () => (isTauri() ? invoke<{ key: string; path: string; added: boolean }[]>('known_folders').catch(() => []) : Promise.resolve([]));
/** Adds folders: the usual ones by key, or one picked in the folder dialog ('pick'). Returns those added. */
export async function addFolders(keys: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const k of keys) {
    const p = k === 'pick' ? await invoke<string | null>('add_search_folder') : await invoke<string | null>('add_known_folder', { key: k });
    if (p) { removedFolders.delete(p); out.push(p); }
  }
  return out;
}
export async function removeFolder(path: string) { await invoke('remove_search_folder', { path }); await dropFolder(path); indexChanged(); }
let updating: Promise<void> | null = null;
/* how far a reading of the folders is, for Ask's "still reading" (null when none runs) */
let progress: { done: number; total: number } | null = null;
/** How far the reading of your folders is now, or null when the index is ready. */
export const indexProgress = () => (updating ? progress ?? { done: 0, total: 0 } : null);
/** When the folders were last checked for new or changed files (0: never). */
export const lastChecked = () => Number(localStorage.getItem(META) || 0);
/* the reading gives way to you: it pauses while you type, click or scroll, and lets the window draw between files */
let lastInput = 0, wired = false, slice = 0, gentle = false;
async function calm() {
  if (!wired && typeof addEventListener === 'function') { wired = true; for (const ev of ['keydown', 'pointerdown', 'wheel']) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true }); }
  /* (a check the app starts by itself is gentle: it waits 5 s after your last key or click, and a moment between files) */
  const after = gentle ? 5000 : 1500;
  for (let waited = 0; Date.now() - lastInput < after && waited < 60_000; waited += 500) await new Promise(r => setTimeout(r, 500));
  if (gentle) await new Promise(r => setTimeout(r, 150));
  else if (performance.now() - slice > 12) { await new Promise(r => setTimeout(r, 0)); slice = performance.now(); }
}
/** Brings the index up to date (one update at a time; asked again while one runs, the same one is returned). */
export function refreshIndex(status: (s: string) => void = () => {}, stop: () => boolean = () => false, /** in the background, by the app itself: slower, giving way more */ quiet = false, /** every file read again (Read all again) */ full = false): Promise<void> {
  if (!updating) gentle = quiet;
  updating ??= update(s => { status(s); }, stop, full).finally(() => { updating = null; progress = null; indexChanged(); });
  return updating;
}
/** A file in the index read from disk (for Your files' thumbnails and previews). */
export async function readIndexed(path: string): Promise<Uint8Array> { return new Uint8Array(await invoke<ArrayBuffer>('read_search_file', { path })); }
/** Moves a file in the index to the Recycle Bin and forgets it. */
export async function trashIndexed(path: string) { await invoke('trash_search_file', { path }); await drop(path); indexChanged(); }
/** Opens a file found in the index (at a page, for a PDF). */
export const openIndexed = (path: string, page?: number) => openHit(path, page);
/** A long PDF says how far it has got, and Stop works between its pages (a half-read file is not kept, so it is read again next time). */
export async function pdfUnits(path: string, bytes: Uint8Array, stop: () => boolean = () => false, status: (s: string) => void = () => {}): Promise<Unit[]> {
  const id = `index:${path}`;
  try {
    const l = await renderer.sync(id, 1, bytes), out: Unit[] = [], n = Math.min(l.doc.pages.length, 1000);
    let total = 0;
    for (let i = 0; i < n; i++) {
      if (stop()) throw new Stopped();
      if (n > 50 && i % 25 === 0) status(t('Reading {name}… page {page} of {n}', { name: baseName(path), page: i + 1, n }));
      const text = joinSplitWords(await pageTextRead(id, i));
      if (!text.trim()) continue;
      const kept = text.replace(/\s+/g, ' ').slice(0, 20_000);
      out.push({ where: `Page ${i + 1}`, page: i + 1, text: kept });
      /* (at most 2 million letters a file are kept, as for Word and Excel: memory stays small with many big files) */
      if ((total += kept.length) > 2_000_000) { out.push({ where: 'Note', text: `Only the first ${i + 1} pages are in the index.` }); return out; }
    }
    // a longer PDF is indexed to page 1000, and that is said where it is found
    if (l.doc.pages.length > 1000) out.push({ where: 'Note', text: `Only the first 1,000 of ${l.doc.pages.length} pages are in the index.` });
    return out;
  } finally { await renderer.close(id); }
}

/** Reads files a few ahead, since most of a small file's time is spent waiting (the virus scanner looks at each): at most
 *  eight at once, and only small ones, so little is held in memory. */
export function readAhead<F extends { path: string; size: number }>(files: F[], read: (f: F) => Promise<Uint8Array>, ahead = 8, small = 2_000_000) {
  const under = new Map<string, Promise<Uint8Array>>();
  let next = 0;
  return (f: F, i: number): Promise<Uint8Array> => {
    next = Math.max(next, i + 1);
    const mine = under.get(f.path) ?? read(f); under.delete(f.path);
    for (; next < files.length && under.size < ahead - 1; next++) {
      const g = files[next]; if (g.size > small) continue;
      const p = read(g); p.catch(() => { /* said when its turn comes */ }); under.set(g.path, p);
    }
    return mine;
  };
}

/** Brings the index up to date. Unchanged files are skipped, so later updates are quick. */
async function update(status: (s: string) => void, asked: () => boolean, full = false) {
  /* (the index forgotten while this runs: it stops, and nothing it read is written) */
  const mine = forgotten, stop = () => asked() || forgotten !== mine, put = (e: Entry) => keep(e, () => forgotten === mine && !isHeld(e.path));
  const folders = await invoke<string[]>('search_folders');
  const have = new Map((await all()).map(e => [e.path, e]));
  let read = 0, shown = performance.now(), wait = 2500;
  const away: string[] = [], cut: string[] = [];
  for (const folder of folders) {
    /* a folder that cannot be reached now (a drive not plugged in, a network away) keeps what is known of it */
    const files = await invoke<Found[]>('list_search_files', { folder }).catch(() => null);
    if (!files) { away.push(baseName(folder)); continue; }
    if (files.length >= MOST) cut.push(baseName(folder));
    const seen = new Set(files.map(f => f.path));
    for (const e of have.values()) if (e.folder === folder && !seen.has(e.path)) await drop(e.path);
    /* (what a held file still has in the index goes: its words were to be forgotten when it was held) */
    for (const f of files) if (isHeld(f.path) && have.has(f.path)) { await drop(f.path); have.delete(f.path); }
    // times are to the millisecond; Read all again also catches an edit that kept the size and the time
    const same = (f: Found) => { const o = have.get(f.path); return !full && !!o && o.modified === f.modified && o.size === f.size; };
    /* pictures and eBooks are listed by name (Your files sorts them); their contents are not read for words */
    const isNamed = (f: Found) => NAMED_ONLY.test(f.path) || (!/\.pdf$/i.test(f.path) && f.size > 25 * 1024 * 1024);
    /* the newest files first (the ones most likely asked about); Word, Excel and text files over 25 MB by their name
       only, so one huge file never holds the window */
    const todo = files.filter(f => !same(f)).sort((a, b) => b.modified - a.modified), bytesOf = readAhead(todo, async f => (isNamed(f) ? new Uint8Array() : new Uint8Array(await invoke<ArrayBuffer>('read_search_file', { path: f.path }))));
    let done = files.length - todo.length;
    for (const [i, f] of todo.entries()) {
      if (stop()) return;
      progress = { done: i, total: todo.length };
      await calm();
      if (removedFolders.has(folder)) break;
      done++;
      /* a file held after words were taken out of it in an open document is not read until that is saved */
      if (isHeld(f.path)) continue;
      const old = have.get(f.path);
      /* each file has 20 seconds: one that takes longer is listed by its name, and the reading moves on */
      const until = Date.now() + FILE_LIMIT, late = () => Date.now() > until;
      const inTime = <T>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new TooLong()), Math.max(0, until - Date.now())))]);
      try {
        const named = isNamed(f), buf = await inTime(bytesOf(f, i));
        const units = named ? [] : /\.pdf$/i.test(f.path) ? await inTime(pdfUnits(f.path, buf, () => stop() || late(), status)) : await unitsOf(f.path, buf, until - Date.now());
        if (late() && !stop()) throw new TooLong();
        if (removedFolders.has(folder)) break;
        /* a scanned PDF (no words on its first pages) is read from its pictures when Read scanned pages is on */
        let ocr = false;
        if (!named && /\.pdf$/i.test(f.path) && ocrOn() && units.slice(0, 2).reduce((n, u) => n + u.text.trim().length, 0) < 80) {
          const got = await ocrUnits(buf, stop, status, baseName(f.path)); if (got.length) { units.splice(0, units.length, ...withOcr(units, got)); ocr = true; }
        }
        const seen = old ? [...(old.seen ?? []), { modified: old.modified, size: old.size }].slice(-12) : undefined;
        /* (held while it was being read: what was read is not kept, here or in put) */
        if (isHeld(f.path)) continue;
        await put({ path: f.path, name: baseName(f.path), folder, modified: f.modified, size: f.size, units, ...(seen ? { seen } : {}), ...(ocr ? { ocr } : {}) });
        read++;
      } catch (e) {
        if (stop()) return;
        /* (too long: kept by its name, its size and time, so it is not read again until it changes) */
        if (e instanceof TooLong || (e instanceof Stopped && late())) { await put({ path: f.path, name: baseName(f.path), folder, modified: f.modified, size: f.size, units: [], slow: true }); read++; }
        else if (e instanceof Stopped) return;
        /* damaged or locked file: skipped, tried again next time */
      }
      if (done % 5 === 0) status(t('Reading files… {done} of {n} in {folder}', { done, n: files.length, folder: baseName(folder) }));
      /* what is read so far is shown now and then, less often as it grows */
      if (performance.now() - shown > wait) { indexChanged(true); shown = performance.now(); wait = Math.min(20_000, wait * 2); }
    }
  }
  if (stop()) return;
  for (const e of have.values()) if (!folders.includes(e.folder)) await drop(e.path);
  try { localStorage.setItem(META, String(Date.now())); } catch { /* not fatal */ }
  if (away.length) { status(t('Not reached now: {names}. What was read from there before is kept.', { names: away.join(', ') })); return; }
  if (cut.length) { status(t('Only the first {n} files are read in: {names}. Add the folders inside it one by one to read the rest.', { n: MOST.toLocaleString(locale()), names: cut.join(', ') })); return; }
  status(read ? tn(read, '{n} new or changed file read. Index up to date.', '{n} new or changed files read. Index up to date.') : t('Index up to date.'));
}

async function find(q: string, regex: boolean, matchCase: boolean) {
  return findIn((await all()).filter(e => !removedFolders.has(e.folder) && !isHeld(e.path)), q, regex, matchCase);
}

/** Places counted beyond the ones shown stop at this many: past it the count says "over". */
export const MORE_CAP = 1000;

/** The search itself, over the index in memory. The pattern is made once per search, not once per page of every file;
 *  each page's matches are counted one by one, not gathered into a list, and once the count of places not shown passes
 *  MORE_CAP, pages are searched only for a first place to show. */
export function findIn<E extends Pick<Entry, 'name' | 'units'>>(entries: E[], q: string, regex: boolean, matchCase: boolean) {
  let re: RegExp;
  /* words are compared in one form (an accent written apart, a shaped Arabic letter, a soft hyphen: see fold), and a
     space typed matches any run of spaces, a tab or a no-break space in the file */
  const literal = () => fold(q).trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  /* with the u flag, so \p{L} or \p{Script=Bengali} match letters and a letter outside the BMP is one character; a
     pattern only valid without it (an escaped - or a lone { in older habits) is still read the old way */
  const flags = matchCase ? 'g' : 'gi';
  try { re = new RegExp(regex ? q : literal(), `${flags}u`); }
  catch {
    try { re = new RegExp(regex ? q : literal(), flags); }
    catch { throw new Error(t('That pattern is not valid.')); }
  }
  /* (text all in ASCII is already in that form: most files are not copied again) */
  const folded = (s: string) => (/[^\x00-\x7F]/.test(s) ? fold(s) : s);
  /** The first non-empty match at or after `from`, or null. */
  const next = (text: string, from: number) => {
    re.lastIndex = from;
    for (let m = re.exec(text); m; m = re.exec(text)) { if (m[0]) return m; re.lastIndex = m.index + 1; }
    return null;
  };
  const out: { e: E; hits: { u: Unit; at: number; len: number }[] }[] = [];
  let total = 0, more = 0, stopped = false;
  for (const e of entries) {
    const hits: { u: Unit; at: number; len: number }[] = [];
    // up to 5 places per file are shown; the rest are counted (several on one page count as more)
    for (const unit of e.units) {
      /* (the index's own note on a long PDF is for reading, not for finding: round 3, T1-6) */
      if (unit.where === 'Note') continue;
      const text = folded(unit.text), u = text === unit.text ? unit : { ...unit, text };
      const first = next(u.text, 0);
      if (!first) continue;
      if (hits.length < 5) hits.push({ u, at: first.index, len: first[0].length }); else more++;
      while (more <= MORE_CAP && next(u.text, re.lastIndex)) more++;
    }
    const name = folded(e.name), inName = next(name, 0);
    if (inName) hits.length || hits.push({ u: { where: 'File name', text: name }, at: inName.index, len: inName[0].length });
    if (hits.length) { out.push({ e, hits }); total += hits.length; if (total > 400) { stopped = true; break; } }
  }
  return Object.assign(out, { more: Math.min(more, MORE_CAP + 1), stopped });
}

const snippet = (t: string, at: number, len: number) => {
  const s = Math.max(0, at - 50), e = Math.min(t.length, at + len + 70);
  return `${s ? '…' : ''}${esc(t.slice(s, at))}<mark>${esc(t.slice(at, at + len))}</mark>${esc(t.slice(at + len, e))}${e < t.length ? '…' : ''}`;
};

async function openHit(path: string, page?: number) {
  if (!/\.(pdf|docx|pptx|xlsx|xlsm|csv|tsv|png|jpe?g|webp|epub|md|json|html?)$/i.test(path)) {
    try { await navigator.clipboard.writeText(path); toast(t('PDFBrick does not open {name}. Its location is copied, to paste in File Explorer.', { name: baseName(path) })); } catch { toast(path); }
    return;
  }
  const files = await readPaths([path]); if (!files.length) return;
  const { openFiles } = await import('../app/actions'); await openFiles(files);
  if (page && /\.pdf$/i.test(path) && state.activeDoc) {
    state.currentPage = Math.min(page - 1, controller.current(state.activeDoc).pageCount - 1); state.workspace = 'home';
    refresh('chrome', 'workspace', 'doc', 'status');
    setTimeout(() => void import('../workspaces/home').then(m => m.scrollToPage(state.currentPage)), 300);
  }
}

let panel: HTMLElement | null = null;
export async function openFolderSearch() {
  if (panel) { panel.querySelector('input')!.focus(); return; }
  panel = document.createElement('div');
  panel.className = 'dialog-wrap'; panel.innerHTML = `<div class="dialog wide fsearch" role="dialog" aria-modal="true" aria-label="${esc(t('Search folders'))}">
    <div class="fs-head"><h2>${esc(t('Search folders'))}</h2><div class="spacer"></div><button class="iconbtn press" data-x aria-label="${esc(t('Close (Esc)'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="fs-row"><input class="fs-q" placeholder="${esc(t('Words, a name or a number to find'))}" aria-label="${esc(t('Find'))}"><label class="chk"><input type="checkbox" data-o="regex"> ${esc(t('Pattern'))}</label><label class="chk"><input type="checkbox" data-o="case"> ${esc(t('Match case'))}</label></div>
    <div class="fs-folders"></div>
    <p class="hint fs-status" aria-live="polite"></p>
    <div class="fs-results" role="list"></div></div>`;
  document.body.append(panel);
  const p = panel, q = p.querySelector<HTMLInputElement>('.fs-q')!, status = (s: string) => { p.querySelector('.fs-status')!.textContent = s; };
  let stop = false, busy = false;
  const close = () => { stop = true; p.remove(); panel = null; };
  p.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  p.querySelector('[data-x]')!.addEventListener('click', close);
  if (!isTauri()) { p.querySelector('.fs-folders')!.innerHTML = `<p class="hint">${esc(t('Folder search works in the desktop app: it reads the folders you choose on your PC.'))}</p>`; q.disabled = true; return; }

  const folders = async () => {
    const list = await invoke<string[]>('search_folders'), when = Number(localStorage.getItem(META) || 0);
    p.querySelector('.fs-folders')!.innerHTML = `${list.map(f => `<span class="fs-chip" title="${esc(f)}">${esc(baseName(f))}<button class="iconbtn" data-rm="${esc(f)}" aria-label="${esc(t('Stop searching {name}', { name: baseName(f) }))}">×</button></span>`).join('')}
      <button class="secondary press" data-add>${esc(t('Add folder'))}</button>${list.length ? `<button class="secondary press" data-up>${esc(t('Update index'))}</button><button class="secondary press" data-all title="${esc(t('Reads every file again, even ones that look unchanged'))}">${esc(t('Read all again'))}</button>` : ''}`;
    if (!list.length) status(t('Add a folder to search the files in it. Its text is kept on this PC only.'));
    else if (!busy) status(when ? t('Indexed {when}.', { when: new Date(when).toLocaleString(locale()) }) : t('Not indexed yet.'));
    return list;
  };
  /* (through the one update at a time, so this and Your files never write the index at once: round 3, H9-5) */
  const reindex = async (all = false) => { if (busy) return; busy = true; try { if (all) await updating?.catch(() => {}); await refreshIndex(status, () => stop, false, all); } finally { busy = false; } };
  p.querySelector('.fs-folders')!.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-add]')) { const added = await invoke<string | null>('add_search_folder'); if (added) { removedFolders.delete(added); await folders(); await reindex(); } }
    if (el.closest('[data-up]')) await reindex();
    if (el.closest('[data-all]')) await reindex(true);
    const rm = el.closest<HTMLElement>('[data-rm]')?.dataset.rm; if (rm) { await invoke('remove_search_folder', { path: rm }); await dropFolder(rm); await folders(); await reindex(); }
  });
  const run = async () => {
    const box = p.querySelector('.fs-results')!;
    if (!q.value.trim()) { box.innerHTML = ''; return; }
    try {
      const res = await find(q.value, p.querySelector<HTMLInputElement>('[data-o="regex"]')!.checked, p.querySelector<HTMLInputElement>('[data-o="case"]')!.checked);
      // what is not shown is said: more places in the files listed, or the search stopping at 400
      // each case is one whole sentence, so every language can word it as its own (a search stops at 400 places
      // only after 80 files or more, so a stopped search always lists several files)
      const files = res.length, more = res.more, stopped = res.stopped;
      const vars = { files, cap: MORE_CAP.toLocaleString(locale()) };
      status(!files ? t('Not found in the indexed folders.')
        : !more ? (stopped
          ? tn(files, '{n} file; stopped at 400 places, so some files are not listed: search for something narrower', '{n} files; stopped at 400 places, so some files are not listed: search for something narrower')
          : tn(files, '{n} file', '{n} files'))
        : more > MORE_CAP ? (stopped
          ? tn(files, '{n} file; over {cap} more places in them not shown (open a file to see all); stopped at 400 places, so some files are not listed: search for something narrower', '{n} files; over {cap} more places in them not shown (open a file to see all); stopped at 400 places, so some files are not listed: search for something narrower', vars)
          : tn(files, '{n} file; over {cap} more places in them not shown (open a file to see all)', '{n} files; over {cap} more places in them not shown (open a file to see all)', vars))
        : stopped
          ? tn(more, '{files} files; {n} more place in them not shown (open a file to see all); stopped at 400 places, so some files are not listed: search for something narrower', '{files} files; {n} more places in them not shown (open a file to see all); stopped at 400 places, so some files are not listed: search for something narrower', vars)
          : files === 1 ? tn(more, '1 file; {n} more place in them not shown (open a file to see all)', '1 file; {n} more places in them not shown (open a file to see all)')
          : tn(more, '{files} files; {n} more place in them not shown (open a file to see all)', '{files} files; {n} more places in them not shown (open a file to see all)', vars));
      box.innerHTML = res.map(({ e, hits }) => `<div class="fs-file" role="listitem"><b title="${esc(e.path)}">${esc(e.name)}</b>${hits.map(h => `<button class="fs-hit" data-path="${esc(e.path)}" data-page="${h.u.page ?? ''}"><span class="fs-where">${esc(whereLabel(h.u.where))}</span><span>${snippet(h.u.text, h.at, h.len)}</span></button>`).join('')}</div>`).join('');
    } catch (err) { status((err as Error).message); }
  };
  let timer = 0;
  q.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(() => void run(), 200); });
  p.querySelectorAll('[data-o]').forEach(c => c.addEventListener('change', () => void run()));
  p.querySelector('.fs-results')!.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-path]'); if (!b) return;
    close(); void openHit(b.dataset.path!, Number(b.dataset.page) || undefined);
  });
  q.focus();
  if ((await folders()).length) void reindex();
}
