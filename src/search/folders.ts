// Search across folders: an index on this PC of the folders you add (PDF, Word, PowerPoint,
// Excel and text files), searched by words or a pattern, opening the file at the right page.
import { onLinux } from '../core/system';
import { pathKey, plainPath } from '../core/paths';
import { esc, toast } from '../app/dom';
import { isTauri, readPaths } from '../app/native';
import { state, refresh, controller } from '../app/state';
import { whereLabel, type Unit } from './extract';
import { t, tn, locale } from '../i18n/i18n';
import { joinSplitWords } from './split-words';
import { kit } from '../core/kit';
import { fold } from './fold';
import { isHeld } from '../secure/redact-hold';
import * as store from './store';
import { Renderer } from '../engine/pdfium';
import { terms } from './terms';
import { PatternRun, TooSlow, type Found as Places } from './pattern';
import { pdfMarks, marksOld, MARKS_V, DRM, LOCKED, NOCOPY, byNameOnly, NAMED_ONLY, READ_MAX } from './marks';

type Entry = store.Entry;
type Listed = store.Listed;
/** A file a folder has (index.rs list_search_files). `cloud`: only in the cloud, so listed by its name, never read. */
/** A larger file is listed by its name alone (index.rs reads none above it). */
interface Found { path: string; size: number; modified: number; cloud?: boolean }
/** The most files listed in one folder (MAX_FILES, src-tauri/src/index.rs). */
const MOST = 20_000;

const META = 'pdfbrick.index.updated';
/** Forgets the whole index (Settings ▸ Privacy): the words read from the files go; the folders chosen stay. An update
 *  reading the folders now stops, and writes nothing more (it would put back the words just forgotten). */
export async function forgetIndex() {
  try { localStorage.removeItem(META); } catch { /* not kept */ }
  await store.forget();
}
/** Folders removed while the app runs: their words are dropped at once, and an update already reading one stops
 *  adding to it (it checks before each file), so a removed folder's words never stay searchable. */
const removedFolders = new Set<string>();
async function dropFolder(folder: string) {
  removedFolders.add(folder);
  /* (a file another folder on the list holds too stays, counted to that one: H7-3) */
  const rest = (await invoke<string[]>('search_folders').catch(() => [] as string[])).filter(f => !removedFolders.has(f));
  const its = [...(await store.listed()).values()].filter(e => e.folder === folder), stay: [string, string][] = [], go: string[] = [];
  for (const e of its) { const to = rest.find(f => holds(f, e.path)); if (to) stay.push([e.path, to]); else go.push(e.path); }
  await store.refolder(stay);
  await store.remove(go);
}
/** Whether a file is in this folder, or in one inside it. */
const holds = (folder: string, path: string) => { const f = pathKey(folder).replace(/[\\/]+$/, ''), p = pathKey(path); return p.startsWith(f) && /[\\/]/.test(p[f.length] ?? ''); };
async function drop(path: string) { await store.remove([path]); }
/* Each file whose words were forgotten while the app runs (redacted, recycled) counts up here: a reading of it begun
   before then is not kept, even once the file is free again (GPT check 2026-12-14: a read that began before a
   redaction put the redacted words back after Save). */
const forgot = new Map<string, number>();
const forgetReads = (p: string) => { const k = pathKey(p); forgot.set(k, (forgot.get(k) ?? 0) + 1); };
const readNo = (p: string) => forgot.get(pathKey(p)) ?? 0;

/** A file's path as the index writes it (MindBot knows the files by it), also once the file was forgotten here. */
const spelt = new Map<string, string>();
export async function asIndexed(path: string): Promise<string> {
  const k = pathKey(path);
  return spelt.get(k) ?? [...(await store.listed()).keys()].find(p => pathKey(p) === k) ?? path;
}
/** Reads one file again now, as it is on the disk (its version without the words taken out was saved, or it was closed
 *  without that): the file is back in Your files and the search at once. What a reading begun before this got is not
 *  kept. A file not in the folders is left; one that cannot be read now is listed by its name until the next look. */
export async function readAgain(path: string): Promise<void> {
  forgetReads(path);
  const gen = store.generation(), no = readNo(path);
  const at = await invoke<{ folder: string; file: Found } | null>('look_search_file', { path }).catch(() => null);
  if (!at) return;
  const { folder, file: f } = at, still = () => store.generation() === gen && !isHeld(f.path) && !removedFolders.has(folder) && readNo(f.path) === no;
  const base = { path: f.path, name: baseName(f.path), folder, modified: f.modified, size: f.size };
  const put = async (e: Entry) => { await store.save(e, await sumsOf(e), still); };
  await summariesReady();
  let marks: number | undefined;
  const keepMarks = async () => { if (marks !== undefined && still()) await store.setSums('marks', [[f.path, { v: MARKS_V, x: marks }]]); };
  try {
    if (f.cloud || f.size > READ_MAX || NAMED_ONLY.test(f.path)) { await put({ ...base, units: [], ...(f.cloud ? { cloud: true } : {}) }); return; }
    const pdf = /\.pdf$/i.test(f.path), buf = new Uint8Array(await invoke<ArrayBuffer>('read_search_file', { path: f.path }));
    marks = pdf ? pdfMarks(buf) : undefined; const until = Date.now() + FILE_LIMIT;
    /* (words its author does not allow to be taken out are not kept: it is found by its name) */
    const units = (marks ?? 0) & NOCOPY ? [] : pdf ? await pdfUnits(f.path, buf, () => !still() || Date.now() > until) : await unitsOf(f.path, buf, FILE_LIMIT), pages = (units as { pages?: number }).pages;
    await put({ ...base, units: [...units], ...(pages ? { pages } : {}) });
    await keepMarks();
  } catch { await put({ ...base, units: [], unread: true }); await keepMarks(); }
  finally { indexChanged(); }
}

/** Forgets one file's words (after it is redacted): they are read again from the file as it is when the folders are
 *  next checked. Throws when they could not be deleted (the database could not be opened or written), so that is said. */
export async function forgetIndexedFile(path: string) {
  /* (a reading of it under way now is not kept either, also when it was not in the index yet) */
  forgetReads(path);
  const gone = [...(await store.listed()).values()].filter(e => pathKey(e.path) === pathKey(path)).map(e => e.path);
  if (!gone.length) return;
  spelt.set(pathKey(path), gone[0]);
  /* (its words leave the word list now too: store.purge) */
  await store.purge(gone);
  indexChanged();
}

/* ---------------------------------------------------------------- summaries kept with each file */
/** A summary made from a file's words while they are in hand (Your files' category, Ask's facts), so nothing has to
 *  read the file again for it. Null: none for this file. */
export type Summarizer = (e: Entry) => store.Sum | null | Promise<store.Sum | null>;
const summarizers = new Map<string, Summarizer>();
/** Asks for a summary of every file read from now on (the key names it; its v says how it was made). */
export function summarizeWith(key: string, make: Summarizer) { summarizers.set(key, make); }
async function sumsOf(e: Entry, only?: string): Promise<Record<string, store.Sum> | undefined> {
  if (!summarizers.size) return undefined;
  const out: Record<string, store.Sum> = {};
  for (const [k, make] of summarizers) { if (only && k !== only) continue; try { const x = await make(e); if (x) out[k] = x; } catch { /* that summary is made later */ } }
  return out;
}
/** Makes a summary for the files that have none, or one made another way (`v`): their words read from disk a few at a
 *  time, between pauses. Returns how many were made. */
export async function fillSums(key: string, v: string, make: Summarizer, pause: () => Promise<unknown> = () => new Promise(r => setTimeout(r, 0))): Promise<number> {
  const need = new Set([...(await store.listed()).values()].filter(l => l.sum?.[key]?.v !== v).map(l => l.path));
  if (!need.size) return 0;
  let n = 0;
  await store.eachEntry(async batch => {
    const made: [string, store.Sum][] = [];
    for (const e of batch) { try { const x = await make(e); if (x) made.push([e.path, x]); } catch { /* left for next time */ } n++; }
    await store.setSums(key, made);
    await pause();
  }, 25, need);
  return n;
}
/** A file's words, read from disk (they are not kept in memory). */
export const wordsOfFile = (path: string) => store.unitsOf(path);
/** Several files' words, read from disk in one go. */
export const filesWords = (paths: string[]) => store.entriesOf(paths);
/** The files that have the words asked for, best first (see store.filesWith). */
export const filesWith = (groups: string[][], most?: number, every?: boolean) => store.filesWith(groups, most, every);
/** The words the index has that begin with this. */
export const wordsFrom = (prefix: string, most?: number) => store.wordsFrom(prefix, most);

async function invoke<T>(cmd: string, args?: Record<string, unknown>) { const { invoke } = await import('@tauri-apps/api/core'); return invoke<T>(cmd, args); }
const baseName = (p: string) => p.split(/[\\/]/).pop() || p;

class Stopped extends Error {}
/** Files up to this size are read before the larger ones (names first, then small files, then large). */
const SMALL_FIRST = 5 * 1024 * 1024;
/** A file that takes longer than this to read is listed by its name and left: tried again only once it changes. */
export const FILE_LIMIT = 20_000;
class TooLong extends Error {}

/* A file's words, read by the kit in a worker of its own (src/core/kit.ts): the window keeps drawing, and a file over its
   time is really stopped, not only left behind. A worker that cannot start, or runs out of memory on a file, fails that
   file only (it is tried again at the next look). */
/* that a file was read only in part is kept with its words (what it holds besides, as pictures, is not said: it is all read) */
const PARTLY = /very long|cut short|missing from|too large|Only |lists no chapters|could not be read|very many/;
const withCut = (parts: Unit[], notes: string[]): Unit[] => { const said = notes.filter(n => PARTLY.test(n)); return said.length ? [...parts, { where: 'Note', text: said.join(' ') }] : parts; };
async function unitsOf(name: string, bytes: Uint8Array, ms: number): Promise<Unit[]> {
  const r = await kit.readText(name, bytes, { timeoutMs: ms });
  if (r.ok) return withCut(r.parts, r.notes);
  if (r.error.code === 'timeout') throw new TooLong(r.error.message);
  /* (an empty text file, or one named as text that is something else, has no words: read, and not tried again) */
  if ((r.error.code === 'empty' || r.error.code === 'unsupported') && !/\.(docx|pptx|xls[xm])$/i.test(name)) return [];
  throw new Error(r.error.message);
}
const OCR_KEY = 'pdfbrick.files.ocr';
/** Read scanned pages (Your files ▸ Folders): slower, so off until chosen. */
export const ocrOn = () => { try { return localStorage.getItem(OCR_KEY) === '1'; } catch { return false; } };
export const setOcr = (on: boolean) => { try { localStorage.setItem(OCR_KEY, on ? '1' : '0'); } catch { /* not kept */ } };
const CLOUD_KEY = 'pdfbrick.files.cloud', CLOUD_DAY_KEY = 'pdfbrick.files.cloudday';
/** Read files kept in the cloud (Your files ▸ Folders): each is downloaded once to read its words, one at a time, then
 *  freed up again; its words are kept until it changes. Off until chosen (another app reading a whole cloud folder at
 *  once downloaded all of it and the PC fell over). */
export const cloudOn = () => { try { return localStorage.getItem(CLOUD_KEY) === '1'; } catch { return false; } };
export const setCloud = (on: boolean) => { try { localStorage.setItem(CLOUD_KEY, on ? '1' : '0'); } catch { /* not kept */ } };
/** A file kept in the cloud is read only up to this size; at most CLOUD_DAY of them a day; each may take CLOUD_TIME. */
const CLOUD_MAX = 25 * 1024 * 1024, CLOUD_DAY = 2 * 1024 ** 3, CLOUD_TIME = 120_000;
/* (counted here as well, so the day's share holds when the count cannot be kept) */
let cloudDay = { day: '', n: 0 };
/** What was downloaded today. */
function cloudSpent(): number {
  const day = new Date().toDateString();
  let had = cloudDay.day === day ? cloudDay.n : 0;
  try { const got = JSON.parse(localStorage.getItem(CLOUD_DAY_KEY) ?? 'null') as typeof cloudDay | null; if (got?.day === day && got.n > had) had = got.n; } catch { /* a new count */ }
  return had;
}
/** Counts a file once it was downloaded (one that failed, or was never fetched, takes nothing of the day's share). */
function cloudSpend(bytes: number) {
  cloudDay = { day: new Date().toDateString(), n: cloudSpent() + bytes };
  try { localStorage.setItem(CLOUD_DAY_KEY, JSON.stringify(cloudDay)); } catch { /* not kept */ }
}
/* (one download at a time, however many files are read ahead) */
let cloudChain: Promise<unknown> = Promise.resolve();
const oneAtATime = <T>(f: () => Promise<T>): Promise<T> => { const p = cloudChain.then(f); cloudChain = p.catch(() => undefined); return p; };
/** The first two pages of a scanned PDF read from their pictures (Tesseract, on this PC), in the language of the app
 *  as well as English. */
async function ocrUnits(bytes: Uint8Array, stop: () => boolean, status: (s: string) => void, name: string): Promise<Unit[]> {
  if (stop()) return [];
  status(t('Reading the scanned pages of {name}…', { name }));
  /* (a renderer of its own, let go after the file: its memory grows to the largest file and never shrinks) */
  const own = new Renderer();
  try {
    const { recognise } = await import('../tools/optimize/ocr');
    const lang = (await import('../tools/optimize/ocr-langs')).ownLangs();
    /* (a one-page scan has no second page to read) */
    const words = await recognise(own, bytes, lang, [0, 1], false, undefined, 30, undefined, true).catch(() => recognise(own, bytes, lang, [0], false, undefined, 30, undefined, true));
    return [...words].filter(([i]) => i < 2).sort((a, b) => a[0] - b[0]).map(([i, ws]) => ({ where: `Page ${i + 1}`, page: i + 1, text: ws.map(w => w.s).join(' ').slice(0, 20_000) })).filter(u => u.text.trim());
  } catch { return []; }
  finally { own.dispose(); }
}
/** A PDF's words with its first two pages as read from their pictures: the words of its later pages are kept
 *  (a near-empty cover page is no reason to lose the rest of the file; round 3, H9-4). */
export const withOcr = (units: Unit[], got: Unit[]): Unit[] => [...got, ...units.filter(u => !(u.page && u.page <= 2) || u.where.includes(','))];
let changeListeners: ((reading: boolean) => void)[] = [];
/** Called after the index changes (an update, a folder added or removed) and, with `reading`, now and then while a long
 *  update goes on: Your files draws again. */
export const onIndexChange = (f: (reading: boolean) => void) => { changeListeners.push(f); return () => { changeListeners = changeListeners.filter(x => x !== f); }; };
const indexChanged = (reading = false) => changeListeners.forEach(f => { try { f(reading); } catch { /* one listener never stops the others */ } });

/** Every file in the index (folders removed this session left out, and a file held after words were taken out of it in
 *  an open document, until it is saved: redact-hold.ts). */
export async function indexed(): Promise<Listed[]> { return [...(await store.listed()).values()].filter(e => !removedFolders.has(e.folder) && !isHeld(e.path)); }
export type { Listed as IndexEntry, Entry as IndexWords };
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
    if (p) { removedFolders.delete(p); folderAdded(); out.push(p); }
  }
  return out;
}
export async function removeFolder(path: string) { await invoke('remove_search_folder', { path }); await dropFolder(path); indexChanged(); }
let updating: Promise<void> | null = null;
/* a folder added while a reading goes on is not in that reading's list: it goes over the folders once more before it ends */
let more = false;
const folderAdded = () => { if (updating) more = true; };
/* how far a reading of the folders is, for Ask's "still reading" (null when none runs) */
let progress: { done: number; total: number } | null = null;
/** How far the reading of your folders is now, or null when the index is ready. */
export const indexProgress = () => (updating ? progress ?? { done: 0, total: 0 } : null);
/** A day: what recheckMs counts in. One reading serves everyone: Your files, the search and Ask all join the reading
 *  already going on, and what it reads is there for each of them (Recheck, or adding a folder, looks at once). */
const RECHECK = 24 * 60 * 60_000;
const EVERY_KEY = 'pdfbrick.files.every';
/** How often the app looks for new or changed files by itself (Your files ▸ Folders): every 3 days unless every week
 *  is chosen (the owner's rule, 2026-12-14: looking every day kept a small PC busy only to show files); Recheck looks
 *  at once whenever asked. */
export const recheckEvery = (): '3days' | 'week' => { try { return localStorage.getItem(EVERY_KEY) === 'week' ? 'week' : '3days'; } catch { return '3days'; } };
export const setRecheckEvery = (v: '3days' | 'week') => { try { localStorage.setItem(EVERY_KEY, v); } catch { /* not kept */ } };
/** How long the folders are trusted as they were last read, as chosen. */
export const recheckMs = () => (recheckEvery() === 'week' ? 7 : 3) * RECHECK;
/** Brings the index up to date when it is due (see recheckMs), or joins the reading already going on. */
export function refreshIfDue(status: (s: string) => void = () => {}, stop: () => boolean = () => false): Promise<void> {
  if (updating) return refreshIndex(status, stop);
  return Date.now() - lastChecked() >= recheckMs() ? refreshIndex(status, stop, true) : Promise.resolve();
}
/** When the folders were last checked for new or changed files (0: never). */
export const lastChecked = () => Number(localStorage.getItem(META) || 0);
/* the reading gives way to you: it pauses while you type, click or scroll, and lets the window draw between files */
let lastInput = 0, wired = false, slice = 0, gentle = false, working = 0;
/** The part of the time the reading may work, resting the rest: a check the app starts by itself at most a quarter,
 *  one you start (Recheck, adding a folder) at most half, so neither ever takes the PC (the owner's rule, 2026-12-14). */
export const SHARE = { quiet: 0.25, asked: 0.5 };
async function calm() {
  if (!wired && typeof addEventListener === 'function') { wired = true; for (const ev of ['keydown', 'pointerdown', 'wheel']) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true }); }
  /* (it rests in proportion to the work since the last rest: a file that took 400 ms is followed by 1.2 s of rest in
     the background, 400 ms when you asked; at most 5 s at a time) */
  const now = performance.now(), share = gentle ? SHARE.quiet : SHARE.asked;
  if (working && now - working > 12) await new Promise(r => setTimeout(r, Math.min(5000, (now - working) * (1 - share) / share)));
  /* (a check the app starts by itself waits 5 s after your last key or click; one you asked for, 1.5 s) */
  const after = gentle ? 5000 : 1500;
  for (let waited = 0; Date.now() - lastInput < after && waited < 60_000; waited += 500) await new Promise(r => setTimeout(r, 500));
  if (gentle) await new Promise(r => setTimeout(r, 150));
  else if (performance.now() - slice > 12) { await new Promise(r => setTimeout(r, 0)); slice = performance.now(); }
  working = performance.now();
}
/** Brings the index up to date (one update at a time; asked again while one runs, the same one is returned). */
export function refreshIndex(status: (s: string) => void = () => {}, stop: () => boolean = () => false, /** in the background, by the app itself: slower, giving way more */ quiet = false, /** every file read again (Read all again) */ full = false): Promise<void> {
  if (!updating) gentle = quiet;
  /* one reading serves everyone: whoever asks while it goes on joins it and is told how far it has got (Your files, the
     search, Ask and Recheck alike); Stop is any one of them asking */
  else if (!quiet) gentle = false;
  watchers.add(status); stops.add(stop);
  if (lastSaid) status(lastSaid);
  /* (the index's generation is taken now: one forgotten while the summaries load stops it before it starts) */
  const gen = store.generation();
  const say = (s: string) => { lastSaid = s; for (const w of watchers) w(s); }, stopped = () => [...stops].some(x => x());
  updating ??= summariesReady().then(async () => {
    more = false; await update(say, stopped, full, gen);
    while (more && !stopped() && store.generation() === gen) { more = false; await update(say, stopped, false, gen); }
  }).finally(() => {
    /* (stopped before the added folder was read: looked at again when next asked, not in three days) */
    if (more) try { localStorage.removeItem(META); } catch { /* not kept */ }
    more = false; updating = null; progress = null; lastSaid = ''; watchers.clear(); stops.clear(); indexChanged();
  });
  return updating;
}
/* Ask's summaries and MindBot's facts are made as each file is read, whoever starts the reading: one reading serves Your
   files, the search and Ask (owner, 2026-12-13). Made only later, the first question would make them for every file
   read before, and on a small PC that question ran past MindBot's 30 s (PC test 2026-12-14). */
let summaries: Promise<void> | null = null;
const summariesReady = () => (summaries ??= Promise.all([
  import('../agent/ask-docs').then(m => m.summarizeForAsk()),
  import('../mindbot/facts').then(m => m.saveFacts()),
]).then(() => undefined, () => { summaries = null; }));
const watchers = new Set<(s: string) => void>(), stops = new Set<() => boolean>();
let lastSaid = '';
/** A file of the index, read (Your files' thumbnails and previews). A file only in the cloud is read (downloaded) only when `asked`: the person opened a
 *  preview or runs a flow on it; never for a thumbnail or for Ask. */
export async function readIndexed(path: string, o: { asked?: boolean } = {}): Promise<Uint8Array> { return new Uint8Array(await invoke<ArrayBuffer>('read_search_file', { path, cloud: !!o.asked })); }
/** Moves a file in the index to the Recycle Bin and forgets it. */
export async function trashIndexed(path: string) { await invoke('trash_search_file', { path }); forgetReads(path); await drop(path); indexChanged(); }
/** Renames a file in the index (in its own folder, keeping its kind) and moves what the index knows of it to the new
 *  name: its words, category and marks go with it, so nothing is read again. Returns the new path. */
export async function renameIndexed(path: string, name: string): Promise<string> {
  const to = await invoke<string>('rename_search_file', { path, name });
  forgetReads(path);
  const e = (await store.entriesOf([path])).get(path), l = (await store.listed()).get(path);
  if (e) await store.save({ ...e, path: to, name: baseName(to) }, l?.sum);
  await drop(path);
  indexChanged();
  return to;
}
/** Marks for PDFs read before marks were kept: their bytes read again a few at a time, between pauses (cloud-only,
 *  too slow and very large files are left). Calls `got` after each batch; returns how many were looked at. */
export async function fillMarks(stop: () => boolean, got: () => void = () => {}): Promise<number> {
  /* (at most 60 MB a file: the file is held whole while it is looked at) */
  const need = (await indexed()).filter(l => /\.pdf$/i.test(l.path) && marksOld(l.sum?.marks) && !l.cloud && !l.slow && l.size <= 60 * 1024 * 1024);
  let n = 0;
  for (let i = 0; i < need.length && !stop(); i += 10) {
    const made: [string, store.Sum][] = [];
    for (const l of need.slice(i, i + 10)) {
      if (stop()) break;
      try { made.push([l.path, { v: MARKS_V, x: pdfMarks(await readIndexed(l.path)) }]); } catch { /* gone or busy: next time */ }
      n++;
      await new Promise(r => setTimeout(r, 30));
    }
    await store.setSums('marks', made);
    got();
  }
  return n;
}
/** A file's words from its bytes (a file kept elsewhere: one attached to a notebook), read the way the index reads
 *  files, off the window's thread; 20 seconds at most for one that is not a PDF. */
export async function wordsOfBytes(name: string, bytes: Uint8Array): Promise<Unit[]> {
  return /\.pdf$/i.test(name) ? pdfUnits(`bytes:${name}`, bytes) : unitsOf(name, bytes, FILE_LIMIT);
}
/** The same for a search that has other files to look at: `ms` for this one. A long PDF gives the pages read by then,
 *  with a note; a page that takes longer than all of it ends the reader, and the file is said to be too slow. */
export async function wordsWithin(name: string, bytes: Uint8Array, ms: number): Promise<Unit[]> {
  /* (a book too long to read whole, or with chapters missing, says so in a note of its own) */
  if (/\.epub$/i.test(name)) { const r = await kit.readText(name, bytes, { timeoutMs: ms }); if (!r.ok) throw new Error(r.error.message); return r.notes.length ? [...r.parts, { where: 'Note', text: 'Not all of the book was read.' }] : r.parts; }
  if (!/\.pdf$/i.test(name)) return unitsOf(name, bytes, ms);
  const over = new AbortController(), timer = setTimeout(() => over.abort(), ms);
  try { return await pdfUnits(`bytes:${name}`, bytes, undefined, undefined, ms * 0.8, over.signal); }
  catch (e) { throw over.signal.aborted ? new Error(`it took longer than ${Math.round(ms / 1000)} seconds, so it was left out`) : e; } finally { clearTimeout(timer); }
}
/** Opens a file found in the index (at a page, for a PDF). */
export const openIndexed = (path: string, page?: number) => openHit(path, page);
/** Pages asked of the kit in one go: between two goes a long PDF says how far it has got. */
const AT_ONCE = 50;
/* (each go hands the whole file over: a large one is asked for in fewer goes, so that never more than about 100 MB, or the
   file once, is copied) */
const pagesAtOnce = (size: number) => Math.min(1000, Math.max(AT_ONCE, Math.ceil(size / 100_000)));
/** A PDF's words, page by page, read by the kit in a worker of its own (its memory goes back to the PC when it is let go:
 *  kit/src/client.ts). Stop works at once; a half-read file is not kept, so it is read again next time. The units come
 *  with how many pages the file has (`pages`), words or not. */
export async function pdfUnits(path: string, bytes: Uint8Array, stop: () => boolean = () => false, status: (s: string) => void = () => {}, /** after about this long (ms) the pages read so far are enough */ ms = Infinity, signal?: AbortSignal): Promise<Unit[] & { pages?: number }> {
  const out: Unit[] & { pages?: number } = Object.assign([] as Unit[], { pages: 0 }), end = Date.now() + ms, halt = new AbortController(), reader = kit.pdfReader(), atOnce = pagesAtOnce(bytes.length), notes = new Set<string>();
  const lostNote = (lost: number) => { for (const n of lost ? [...notes, `${lost} of its pages could not be read.`] : notes) out.push({ where: 'Note', text: n }); };
  const off = () => halt.abort(), watch = setInterval(() => { if (stop()) off(); }, 200);
  if (signal?.aborted) off(); else signal?.addEventListener('abort', off);
  try {
    let lost = 0;
    for (let from = 1, n = 1, total = 0; from <= n;) {
      if (stop()) throw new Stopped();
      /* (however little time there is, the first pages are read) */
      if (from > 1 && Date.now() > end) { out.push({ where: 'Note', text: `Only the first ${from - 1} pages were read in the time there was.` }); lostNote(lost); return out; }
      if (n > atOnce) status(t('Reading {name}… page {page} of {n}', { name: baseName(path), page: from, n }));
      const got = await reader.read(bytes, { from, maxPages: Math.min(atOnce, 1001 - from), signal: halt.signal, ...(Number.isFinite(ms) ? { ms: Math.max(1, end - Date.now()) } : {}) });
      out.pages = got.total; lost += got.unread?.length ?? 0; for (const x of got.notes ?? []) if (PARTLY.test(x)) notes.add(x); n = Math.min(got.total, 1000);
      for (const p of got.pages) {
        /* (what is written beside a page is found too, each apart: its notes, and what is ticked in its form) */
        for (const [where, words] of [['', joinSplitWords(p.lines.join('\n'))], [', form', p.form?.join('\n') ?? ''], [', comments', p.comments?.join('\n') ?? '']]) {
          if (!words.trim()) continue;
          const text = words.replace(/\s+/g, ' ').slice(0, 2_000_001 - total);
          out.push({ where: `Page ${p.page}${where}`, page: p.page, text }); if ((total += text.length) > 2_000_000) break;
        }
        /* (at most 2 million letters a file are kept, as for Word and Excel: memory stays small with many big files) */
        if (total > 2_000_000) { out.push({ where: 'Note', text: `Only the first ${p.page} pages are in the index.` }); return out; }
      }
      from += got.pages.length || atOnce;
    }
    // a longer PDF is indexed to page 1000, and that is said where it is found
    if (out.pages! > 1000) out.push({ where: 'Note', text: `Only the first 1,000 of ${out.pages} pages are in the index.` });
    lostNote(lost);
    return out;
  } catch (e) { if ((e as { code?: string }).code === 'cancelled' && !signal?.aborted) throw new Stopped(); throw e; }
  finally { clearInterval(watch); signal?.removeEventListener('abort', off); }
}

/** Reads files a few ahead, since most of a small file's time is spent waiting (the virus scanner looks at each): at most
 *  eight at once, and only small ones, so little is held in memory. */
export function readAhead<F extends { path: string; size: number }, T = Uint8Array>(files: F[], read: (f: F) => Promise<T>, ahead = 8, small = 2_000_000) {
  const under = new Map<string, Promise<T>>();
  let next = 0;
  return (f: F, i: number): Promise<T> => {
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
async function update(status: (s: string) => void, asked: () => boolean, full = false, mine = store.generation()) {
  /* (the index forgotten while this runs: it stops, and nothing it read is written) */
  const stop = () => asked() || store.generation() !== mine;
  /* (written only if, once its summaries are made, the index, the file and its folder are all still as when its
     reading began: `no`) */
  const kept = (e: Entry, no: number) => store.generation() === mine && !isHeld(e.path) && !removedFolders.has(e.folder) && readNo(e.path) === no;
  const put = async (e: Entry, no: number) => { await store.save(e, await sumsOf(e), () => kept(e, no)); };
  const folders = await invoke<string[]>('search_folders');
  /* (a copy: what is dropped from the index below is dropped from it as well, and the list itself is never changed here) */
  const have = new Map(await store.listed());
  try { await readFolders(); } finally { await store.flushWords(); }
  if (stop()) return;
  /* the word list is built again when much of it is left from files since read again or gone (quietly, a batch at a time) */
  void store.compact(calm).catch(() => undefined);
  async function readFolders() {
    let read = 0, shown = performance.now(), wait = 2500;
    /* names first: every folder is listed and each file new to the index kept by its name before any is read, so Your
       files shows them all at once; their words are read after, a folder at a time (PC test 2026-12-14: on C: and D:,
       hours before the files of a drive showed at all) */
    const listings = new Map<string, Found[] | null>(), missed: string[] = [];
    /* under a folder that could not be looked into now: what is known of it is kept */
    const unseen = (path: string) => missed.some(m => path === m || (path.startsWith(m) && /[\\/]/.test(m.at(-1)! + path[m.length])));
    for (const folder of folders) {
      if (stop()) return;
      const got = await invoke<Found[] | { files: Found[]; missed: string[] }>('list_search_files', { folder }).catch(() => null);
      const files = Array.isArray(got) ? got : got?.files ?? null;
      if (got && !Array.isArray(got)) missed.push(...got.missed);
      listings.set(folder, files);
      if (!files) continue;
      const fresh = files.filter(f => !have.has(f.path) && !isHeld(f.path)).map((f): Entry => ({ path: f.path, name: baseName(f.path), folder, modified: f.modified, size: f.size, units: [], ...(f.cloud ? { cloud: true } : {}) }));
      for (let i = 0; i < fresh.length; i += 500) {
        if (stop()) return;
        /* (a file known by its name is sorted into Your files' categories now; Ask's and MindBot's summaries need its
           words, and are made when it is read) */
        await store.saveNames(fresh.slice(i, i + 500), e => sumsOf(e, 'sort'), () => store.generation() === mine && !removedFolders.has(folder));
        await calm();
      }
      if (fresh.length) indexChanged(true);
    }
    /* (the share of the time is counted from this reading's start) */
    working = 0;
    /* why files kept in the cloud wait this time ('battery', 'disk', 'day'), once one had to */
    let cloudWaits = '';
    const fetching = new Map<string, boolean>();
    /* bytes of the files chosen to be downloaded and not here yet */
    let toFetch = 0;
    /** Whether this file kept in the cloud is downloaded to be read now (decided once a file). */
    const fromCloud = (f: Found) => {
      let r = fetching.get(f.path);
      if (r === undefined) {
        r = cloudOn() && !cloudWaits && f.size <= CLOUD_MAX && !NAMED_ONLY.test(f.path);
        /* (one past the day's share waits for tomorrow) */
        if (r && cloudSpent() + toFetch + f.size > CLOUD_DAY) { r = false; cloudWaits = 'day'; }
        if (r) toFetch += f.size;
        fetching.set(f.path, r);
      }
      return r;
    };
    const away: string[] = [], cut: string[] = [];
    /* files that could not be read this time (open in another program, damaged): said at the end, tried again next time */
    let failed = 0;
    for (const folder of folders) {
      /* a folder that cannot be reached now (a drive not plugged in, a network away) keeps what is known of it */
      const files = listings.get(folder) ?? null;
      if (!files) { away.push(baseName(folder)); continue; }
      if (files.length >= MOST) cut.push(baseName(folder));
      const seen = new Set(files.map(f => f.path));
      { const gone = [...have.values()].filter(e => e.folder === folder && !seen.has(e.path) && !unseen(e.path)).map(e => e.path); await store.remove(gone); for (const p of gone) have.delete(p); }
      /* (what a held file still has in the index goes: its words were to be forgotten when it was held) */
      { const held = files.filter(f => isHeld(f.path) && have.has(f.path)).map(f => f.path); await store.remove(held); for (const p of held) have.delete(p); }
      // times are to the millisecond; Read all again also catches an edit that kept the size and the time
      /* (a file listed while only in the cloud is read once it is on this PC, with the same size and time; one read
         here and then freed up to the cloud keeps the words it had: nothing to download) */
      /* (one listed by name while in the cloud is read once Read files kept in the cloud is on) */
      /* (words kept before a file's author was asked about copying go: it is read again, or known not to allow it) */
      const mustGo = (o: store.Listed, cloud?: boolean) => { const m = o.sum?.marks; return !!m && !!o.words && !!(Number(m.x) & NOCOPY || (!cloud && Number(m.x) & LOCKED && marksOld(m))); };
      const same = (f: Found) => { const o = have.get(f.path); return !!o && !o.unread && !mustGo(o, f.cloud) && o.modified === f.modified && o.size === f.size && !(o.cloud && (!f.cloud || (cloudOn() && f.size <= CLOUD_MAX && !NAMED_ONLY.test(f.path)))) && (!full || !!f.cloud); };
      /* pictures and eBooks are listed by name (Your files sorts them); their contents are not read for words */
      const isNamed = (f: Found) => (f.cloud ? NAMED_ONLY.test(f.path) || f.size > READ_MAX || !fromCloud(f) : byNameOnly(f.path, f.size));
      /* the newest files first (the ones most likely asked about); Word, Excel and text files over 25 MB by their name
         only, so one huge file never holds the window */
      /* (small files first, newest first among them, then the large ones: on a slow PC one 1,000-page book took minutes
         while hundreds of letters waited; in a real Downloads 91% of the files are under 5 MB, a third of the bytes) */
      const big = (f: Found) => f.size > SMALL_FIRST;
      const todo = files.filter(f => !same(f)).sort((a, b) => Number(big(a)) - Number(big(b)) || b.modified - a.modified), bytesOf = readAhead(todo, async f => {
        /* (the file's count is taken as its reading begins, read ahead or not; a held one is not read, nor any once
           the reading stops, also a file kept in the cloud waiting its turn) */
        const no = readNo(f.path);
        if (isHeld(f.path)) return { buf: new Uint8Array(), no, held: true };
        if (isNamed(f)) return { buf: new Uint8Array(), no };
        const read = () => { if (stop()) throw new Stopped(); return invoke<ArrayBuffer>('read_search_file', f.cloud ? { path: f.path, cloud: true, free: true } : { path: f.path }); };
        const fetch = async () => { try { const b = await read(); cloudSpend(f.size); return b; } finally { toFetch -= f.size; } };
        return { buf: new Uint8Array(await (f.cloud ? oneAtATime(fetch) : read())), no };
      });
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
        /* (a file downloaded from the cloud has longer: the download is part of it) */
        const until = Date.now() + (f.cloud && !isNamed(f) ? CLOUD_TIME : FILE_LIMIT), late = () => Date.now() > until;
        const inTime = <T>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new TooLong()), Math.max(0, until - Date.now())))]);
        /* (its count as the reading begins, before it is read: what was read is kept only if it is still the same) */
        let no = readNo(f.path);
        /* what the PDF has (a password, a signature, forms, attachments), seen from the bytes in hand */
        let marks: number | undefined;
        const keepMarks = async () => { if (marks !== undefined) await store.setSums('marks', [[f.path, { v: MARKS_V, x: marks }]]); };
        try {
          const named = isNamed(f), got = await inTime(bytesOf(f, i)), buf = got.buf;
          no = got.no;
          if (got.held) continue;
          if (!named && /\.pdf$/i.test(f.path)) marks = pdfMarks(buf);
          /* (words its author does not allow to be taken out are not kept: it is found by its name) */
          const limited = !!((marks ?? 0) & NOCOPY), units = named || limited ? [] : /\.pdf$/i.test(f.path) ? await inTime(pdfUnits(f.path, buf, () => stop() || late(), status)) : await unitsOf(f.path, buf, until - Date.now());
          if (late() && !stop()) throw new TooLong();
          if (removedFolders.has(folder)) break;
          /* a scanned PDF (no words on its first pages) is read from its pictures when Read scanned pages is on */
          let ocr = false;
          if (!named && !limited && /\.pdf$/i.test(f.path) && ocrOn() && units.filter(u => !u.where.includes(',')).slice(0, 2).reduce((n, u) => n + u.text.trim().length, 0) < 80) {
            const got = await ocrUnits(buf, stop, status, baseName(f.path)); if (got.length) { units.splice(0, units.length, ...withOcr(units, got)); ocr = true; }
          }
          const seen = old ? [...(old.seen ?? []), { modified: old.modified, size: old.size }].slice(-12) : undefined;
          /* (held while it was being read: what was read is not kept, here or in put) */
          if (isHeld(f.path)) continue;
          const pages = (units as { pages?: number }).pages;
          /* (what was left out of it is not "searched": said where a search says what it covered) */
          const partly = units.some(u => u.where === 'Note' && PARTLY.test(u.text)) || (ocr && (pages ?? 0) > 2 && !units.some(u => (u.page ?? 0) > 2));
          await put({ path: f.path, name: baseName(f.path), folder, modified: f.modified, size: f.size, units: [...units], ...(pages ? { pages } : {}), ...(seen ? { seen } : {}), ...(ocr ? { ocr } : {}), ...(partly ? { partly } : {}), ...(f.cloud && named ? { cloud: true } : {}) }, no);
          await keepMarks();
          read++;
        } catch (e) {
          if (stop()) return;
          /* (too long: kept by its name, its size and time, so it is not read again until it changes) */
          if (e instanceof TooLong || (e instanceof Stopped && late())) { await put({ path: f.path, name: baseName(f.path), folder, modified: f.modified, size: f.size, units: [], slow: true }, no); read++; }
          else if (e instanceof Stopped) return;
          /* files kept in the cloud wait (on battery, short of room): the rest of them this time too; one new to the
             index is listed by its name meanwhile, one known keeps what it had */
          else if (f.cloud && /PAUSE:/.test(String(e))) { cloudWaits = String(e).replace(/^.*PAUSE:/, ''); if (!old) await put({ path: f.path, name: baseName(f.path), folder, modified: f.modified, size: f.size, units: [], cloud: true }, no); }
          /* damaged or locked file: tried again next time, and said; one that changed since it was read keeps only its
             name meanwhile, so its old words are not found as if they were its words now (GPT check 2026-12-14) */
          else {
            if (!((marks ?? 0) & DRM)) failed++;
            /* (one that cannot be read is listed by its name all the same, with its lock shown: left out, it looked as if
               the file were not there) */
            await put({ path: f.path, name: baseName(f.path), folder, modified: f.modified, size: f.size, units: [], unread: true }, no); await keepMarks();
          }
        }
        if (done % 5 === 0) status(t('Reading files… {done} of {n} in {folder}', { done, n: files.length, folder: baseName(folder) }));
        /* what is read so far is shown now and then, less often as it grows */
        if (performance.now() - shown > wait) { indexChanged(true); shown = performance.now(); wait = Math.min(20_000, wait * 2); }
      }
    }
    if (stop()) return;
    /* files of a folder no longer on the list go, but for those another folder listed now holds too */
    const left = [...have.values()].filter(e => !folders.includes(e.folder));
    if (left.length) {
      const now = new Map<string, string>(); for (const [folder, files] of listings) if (!removedFolders.has(folder)) for (const f of files ?? []) now.set(f.path, folder);
      await store.refolder(left.flatMap(e => { const to = now.get(e.path); return to ? [[e.path, to] as [string, string]] : []; }));
      await store.remove(left.filter(e => !now.has(e.path)).map(e => e.path));
    }
    try { localStorage.setItem(META, String(Date.now())); } catch { /* not fatal */ }
    away.push(...new Set(missed.map(baseName)));
    if (away.length > 5) away.splice(5, Infinity, '…');
    if (away.length) { status(t('Not reached now: {names}. What was read from there before is kept.', { names: away.join(', ') })); return; }
    if (cut.length) { status(t('Only the first {n} files are read in: {names}. Add the folders inside it one by one to read the rest.', { n: MOST.toLocaleString(locale()), names: cut.join(', ') })); return; }
    if (cloudWaits) {
      status(cloudWaits === 'battery' ? t('Files kept in the cloud are read when this PC is plugged in.')
        : cloudWaits === 'disk' ? t('Files kept in the cloud wait: this PC has less than 5 GB free.')
        : t('Files kept in the cloud: 2 GB were read today, the rest tomorrow.'));
      return;
    }
    if (failed) { status(tn(failed, '{n} file could not be read now (open in another program, or damaged). It is tried again next time.', '{n} files could not be read now (open in another program, or damaged). They are tried again next time.')); return; }
    status(read ? tn(read, '{n} new or changed file read. Index up to date.', '{n} new or changed files read. Index up to date.') : t('Index up to date.'));
  }
}

/** The search, over the words on disk: a few files at a time, so only those are in memory. Words typed (not a pattern)
 *  are looked up in the word list first, and only the files that have them all are read. */
async function find(q: string, regex: boolean, matchCase: boolean) {
  findIn([], q, regex, matchCase);
  const live = await store.listed(), ok = (p: string) => { const l = live.get(p); return !!l && !removedFolders.has(l.folder) && !isHeld(p); };
  let only: Set<string> | undefined;
  if (!regex) {
    /* each word by its beginning, so "invo" finds "invoice" and "invoices" (a word the list leaves out, "the", is not looked up) */
    const groups: string[][] = [];
    for (const w of fold(q).toLowerCase().split(/\s+/)) {
      const ts = terms(w); if (!ts.length) continue;
      const begin = ts[0].length > 3 ? ts[0].slice(0, ts[0].length - 1) : ts[0];
      const all = await store.wordsFrom(begin); if (all.length < store.MOST_WORDS) groups.push(all);
    }
    if (groups.length) only = new Set((await store.filesWith(groups, Infinity, true)).map(x => x.l.path));
  }
  const out: ReturnType<typeof findIn<Entry>>[number][] = [];
  let total = 0, more = 0, stopped = false;
  if (only && !only.size) return Object.assign(out, { more: 0, stopped: false });
  /* (a pattern runs off the window's thread, and has so long for each few files) */
  const run = regex ? new PatternRun(patternOf(q, true, matchCase)) : null;
  try { await store.eachEntry(async batch => {
    const es = batch.filter(e => ok(e.path));
    let places: Map<string, Places> | undefined;
    if (run) { const texts = es.flatMap(e => [folded(e.name), ...e.units.filter(u => u.where !== 'Note').map(u => folded(u.text))]), got = await run.find(texts, MORE_CAP + 6, PATTERN_MS); places = new Map(texts.map((s, i) => [s, got[i]])); }
    const r = findIn(es, q, regex, matchCase, places);
    more += r.more;
    for (const x of r) { out.push(x); total += x.hits.length; if (total > 400) { stopped = true; return false; } }
    return !r.stopped;
  }, 60, only); }
  catch (e) { throw e instanceof TooSlow ? new Error(t('The regex search took too long and was stopped. Try a narrower pattern.')) : e; }
  finally { run?.end(); }
  return Object.assign(out, { more: Math.min(more, MORE_CAP + 1), stopped });
}

/** Places counted beyond the ones shown stop at this many: past it the count says "over". */
export const MORE_CAP = 1000;

/** How long a pattern may take over a few files. */
const PATTERN_MS = 10_000;
/* (text all in ASCII is already in the form words are compared in: most files are not copied again) */
const folded = (s: string) => (/[^\x00-\x7F]/.test(s) ? fold(s) : s);
/** What is looked for, as a pattern. */
function patternOf(q: string, regex: boolean, matchCase: boolean): RegExp {
  /* words are compared in one form (an accent written apart, a shaped Arabic letter, a soft hyphen: see fold), and a
     space typed matches any run of spaces, a tab or a no-break space in the file */
  const literal = () => fold(q).trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  /* with the u flag, so \p{L} or \p{Script=Bengali} match letters and a letter outside the BMP is one character; a
     pattern only valid without it (an escaped - or a lone { in older habits) is still read the old way */
  const flags = matchCase ? 'g' : 'gi';
  try { return new RegExp(regex ? q : literal(), `${flags}u`); }
  catch {
    try { return new RegExp(regex ? q : literal(), flags); }
    catch { throw new Error(t('That pattern is not valid.')); }
  }
}
/** The search itself, over the index in memory. The pattern is made once per search, not once per page of every file;
 *  each page's matches are counted one by one, not gathered into a list, and once the count of places not shown passes
 *  MORE_CAP, pages are searched only for a first place to show. `places`: where the pattern matches in each text, when it
 *  was run already (find). */
export function findIn<E extends Pick<Entry, 'name' | 'units'>>(entries: E[], q: string, regex: boolean, matchCase: boolean, places?: Map<string, Places>) {
  const re = patternOf(q, regex, matchCase);
  /** The first non-empty match at or after `from`, or null. */
  const next = (text: string, from: number): { index: number; len: number; end: number } | null => {
    if (places) { const p = places.get(text)?.find(([at]) => at >= from); return p ? { index: p[0], len: p[1], end: p[0] + p[1] } : null; }
    re.lastIndex = from;
    for (let m = re.exec(text); m; m = re.exec(text)) { if (m[0]) return { index: m.index, len: m[0].length, end: re.lastIndex }; re.lastIndex = m.index + 1; }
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
      if (hits.length < 5) hits.push({ u, at: first.index, len: first.len }); else more++;
      for (let m: typeof first | null = first; more <= MORE_CAP && (m = next(u.text, m.end));) more++;
    }
    const name = folded(e.name), inName = next(name, 0);
    if (inName) hits.length || hits.push({ u: { where: 'File name', text: name }, at: inName.index, len: inName.len });
    if (hits.length) { out.push({ e, hits }); total += hits.length; if (total > 400) { stopped = true; break; } }
  }
  return Object.assign(out, { more: Math.min(more, MORE_CAP + 1), stopped });
}

const snippet = (t: string, at: number, len: number) => {
  const s = Math.max(0, at - 50), e = Math.min(t.length, at + len + 70);
  return `${s ? '…' : ''}${esc(t.slice(s, at))}<mark>${esc(t.slice(at, at + len))}</mark>${esc(t.slice(at + len, e))}${e < t.length ? '…' : ''}`;
};

async function openHit(path: string, page?: number) {
  if (!/\.(pdf|docx|pptx|xlsx|xlsm|csv|tsv|png|jpe?g|webp|hei[cf]|hif|epub|md|json|html?)$/i.test(path)) {
    try { await navigator.clipboard.writeText(path); toast(onLinux() ? t('PDFBrick does not open {name}. Its location is copied, to paste in your file manager.', { name: baseName(path) }) : t('PDFBrick does not open {name}. Its location is copied, to paste in File Explorer.', { name: baseName(path) })); } catch { toast(path); }
    return;
  }
  const files = await readPaths([path]); if (!files.length) return;
  await openAtPage(files[0], page);
}
/** Opens a file read already and, for a PDF, goes to the page (one that did not open leaves the page of whatever is
 *  open alone). */
export async function openAtPage(file: { name: string; bytes: Uint8Array; path?: string; stamp?: string }, page?: number) {
  const shown: string[] = [];
  const { openFiles } = await import('../app/actions'); await openFiles([file], false, shown);
  if (page && /\.pdf$/i.test(file.name) && shown.length && state.activeDoc === shown.at(-1)) {
    state.currentPage = Math.min(page - 1, controller.current(state.activeDoc!).pageCount - 1); state.workspace = 'home';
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
    p.querySelector('.fs-folders')!.innerHTML = `${list.map(f => `<span class="fs-chip" title="${esc(plainPath(f))}">${esc(baseName(f))}<button class="iconbtn" data-rm="${esc(f)}" aria-label="${esc(t('Stop searching {name}', { name: baseName(f) }))}">×</button></span>`).join('')}
      <button class="secondary press" data-add>${esc(t('Add folder'))}</button>${list.length ? `<button class="secondary press" data-up>${esc(t('Update index'))}</button><button class="secondary press" data-all title="${esc(t('Reads every file again, even ones that look unchanged'))}">${esc(t('Read all again'))}</button>` : ''}`;
    if (!list.length) status(t('Add a folder to search the files in it. Its text is kept on this PC only.'));
    else if (!busy) status(when ? t('Indexed {when}.', { when: new Date(when).toLocaleString(locale()) }) : t('Not indexed yet.'));
    return list;
  };
  /* (through the one update at a time, so this and Your files never write the index at once: round 3, H9-5) */
  const reindex = async (all = false) => { if (busy) return; busy = true; try { if (all) await updating?.catch(() => {}); await refreshIndex(status, () => stop, false, all); } finally { busy = false; } };
  p.querySelector('.fs-folders')!.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-add]')) { const added = await invoke<string | null>('add_search_folder'); if (added) { removedFolders.delete(added); folderAdded(); await folders(); await reindex(); } }
    if (el.closest('[data-up]')) await reindex();
    if (el.closest('[data-all]')) await reindex(true);
    const rm = el.closest<HTMLElement>('[data-rm]')?.dataset.rm; if (rm) { await invoke('remove_search_folder', { path: rm }); await dropFolder(rm); await folders(); await reindex(); }
  });
  let asking = 0;
  const run = async () => {
    const box = p.querySelector('.fs-results')!;
    const mine = ++asking;
    if (!q.value.trim()) { box.innerHTML = ''; return; }
    try {
      const res = await find(q.value, p.querySelector<HTMLInputElement>('[data-o="regex"]')!.checked, p.querySelector<HTMLInputElement>('[data-o="case"]')!.checked);
      if (mine !== asking) return; /* something else was typed meanwhile */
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
      box.innerHTML = res.map(({ e, hits }) => `<div class="fs-file" role="listitem"><b title="${esc(plainPath(e.path))}">${esc(e.name)}</b>${hits.map(h => `<button class="fs-hit" data-path="${esc(e.path)}" data-page="${h.u.page ?? ''}"><span class="fs-where">${esc(whereLabel(h.u.where))}</span><span>${snippet(h.u.text, h.at, h.len)}</span></button>`).join('')}</div>`).join('');
    } catch (err) { if (mine === asking) status((err as Error).message); }
  };
  let timer = 0;
  q.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(() => void run(), 200); });
  p.querySelectorAll('[data-o]').forEach(c => c.addEventListener('change', () => void run()));
  p.querySelector('.fs-results')!.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-path]'); if (!b) return;
    close(); void openHit(b.dataset.path!, Number(b.dataset.page) || undefined);
  });
  q.focus();
  /* (opening the search does not read the folders again: only when they are due, as for Your files: recheckMs) */
  if ((await folders()).length && (updating || Date.now() - lastChecked() >= recheckMs())) void reindex();
}
