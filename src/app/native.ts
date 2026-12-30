// The desktop app's file plumbing: the native open dialog (it gives paths, so Recent can reopen
// files), files handed over by Explorer's right-click menu, and the Recent list. In the browser
// preview none of this exists and the app falls back to the browser's file picker.
import { onLinux } from '../core/system';
import { pathCase, pathKey, plainPath, realPath } from '../core/paths';
import { nextTurn } from '../core/save-turn';
import { saving, toast } from './dom';
import { t } from '../i18n/i18n';

export const isTauri = () => '__TAURI_INTERNALS__' in window;

/** `stamp`: the file as it was read (its size and time, from the app), kept by the tab so Save can tell when the file
 *  was saved since by another tab or program. */
export type Picked = { name: string; bytes: Uint8Array; path?: string; stamp?: string };

/** A one-time name for the app to file a read's or Save as's stamp under (read_stamp hands it back). */
const ticket = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
async function takeStamp(t: string): Promise<string | undefined> {
  try { return (await invoke<string | null>('read_stamp', { ticket: t })) ?? undefined; } catch { return undefined; }
}

const baseName = (p: string) => p.split(/[\\/]/).pop() || p;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

/** The app reads only files the person chose (the open dialog, Explorer, a drop, Save as), and keeps that list.
 *  On the first start of a version that keeps it, the files opened before (Recent, pinned tabs, the reading library)
 *  are handed over once, so they still open; the app refuses this at any later time. */
let imported: Promise<void> | null = null;
function importRecent(): Promise<void> {
  return imported ??= (async () => {
    try {
      await invoke('import_recent', { paths: await remembered() });
    } catch { /* an older app without the command, or nothing to hand over */ }
  })();
}

/** How long a file may take to read or write before the folder is said not to answer: generous, for a slow PC and a
 *  large file on a slow network. */
const READ_LIMIT_MS = 5 * 60_000, SAVE_LIMIT_MS = 10 * 60_000;
const notAnswering = () => t('The folder is not answering. It may be a network or cloud folder that is offline.');
/** Reads files by path. Files that are missing or unreadable are reported and skipped (one that is gone leaves Recent too; one that is only in use or out of reach stays);
 *  `quiet`: only skipped, for a caller that says it itself; 'look': nobody opened them (many read for the library, two to
 *  compare), so nothing is asked either, and a damaged one is skipped. */
export async function readPaths(paths: string[], quiet: boolean | 'look' = false): Promise<Picked[]> {
  await importRecent();
  const out: Picked[] = [];
  for (const path of paths) {
    try {
      if (onLinux()) { const kept = await afterCutSave(path, quiet === 'look'); if (kept) out.push(...await readPaths([kept], quiet)); }
      /* (a website in one file can be larger than memory: it is read a piece at a time once it is opened) */
      if (/\.brickweb$/i.test(path)) { out.push({ name: baseName(path), bytes: new Uint8Array(), path }); continue; }
      const t = ticket();
      /* (a network or cloud folder that stopped answering: said after 5 minutes, never a tab that waits for ever) */
      const { within, TimeLimit } = await import('../core/time-limit');
      const buf = await within(invoke<ArrayBuffer>('read_file', { path, ticket: t }), READ_LIMIT_MS, 'Reading the file', 'dropped').catch(e => { throw e instanceof TimeLimit ? new Error(notAnswering()) : e; });
      out.push({ name: baseName(path), bytes: new Uint8Array(buf), path, stamp: await takeStamp(t) });
    } catch (e) { if (!quiet) { toast(`${baseName(path)}: ${fromDesktop(e)}`, 'bad'); if (/was not found/.test(String((e as Error)?.message ?? e))) forgetRecent(path); } }
  }
  return out;
}

/** A file whose last save here was cut short half way (Linux, a file written in place: files.rs cut_save): said, and the
 *  version kept from before put back into it, or given a name beside it. Returns that one's path, to open it too. Throws when a save
 *  of it is still going on, or what was asked could not be done: a file known to be damaged is not opened as if it were whole. */
async function afterCutSave(path: string, look: boolean): Promise<string | null> {
  const cut = await invoke<'mine' | 'theirs' | null>('cut_save', { path });
  if (cut && look) throw new Error('damaged');
  if (cut === 'theirs') toast(t('Another person\'s last save of {name} was cut short, so the file may be damaged. They can put back the version from before by opening it.', { name: baseName(path) }), 'bad');
  if (cut !== 'mine') return null;
  const { askForm } = await import('./form');
  const v = await askForm(t('The last save of {name} was cut short, so the file may be damaged.', { name: baseName(path) }), [], t('Put it back'), t('PDFBrick kept the version from before that save.'), { also: t('Open it beside') });
  if (!v) return null;
  const at = await invoke<string>('cut_save_end', { path, beside: !!v.also });
  return v.also ? at : null;
}

/** The native open dialog. Returns null outside the desktop app (use the browser picker). */
export async function pickNative(multiple: boolean): Promise<Picked[] | null> {
  if (!isTauri()) return null;
  // the app opens the dialog itself, so it knows these files were chosen and lets them be read
  const chosen = await invoke<string[]>('pick_files', { multiple });
  return chosen.length ? readPaths(chosen) : [];
}

// ---------------------------------------------------------------- saving
const enc = (s: string) => encodeURIComponent(s);

/** Writes back to a PDF opened from that path. The app writes beside it, reads it back, then swaps it in. `stamp`:
 *  the file as this tab last read or wrote it; when the file is no longer that, nothing is written (CHANGED). Returns
 *  the stamp of the file now written. */
export async function saveToPath(path: string, bytes: Uint8Array, overwrite = false, stamp?: string, previous?: string, /** words were taken out of the file: no earlier version is kept */ clearing = false, turn = nextTurn()): Promise<string | undefined> {
  const { invoke } = await import('@tauri-apps/api/core');
  const { within, TimeLimit } = await import('../core/time-limit');
  /* (the save is not stopped, it cannot be: the person is told it has not finished, and may save again or elsewhere.
     One that still ends well is whole, and only over the version it was made from: files.rs write_over) */
  const now = await within(invoke<string | null>('save_to', bytes, { headers: { 'x-path': enc(path), 'x-turn': turn, ...(overwrite ? { 'x-force': '1' } : {}), ...(stamp ? { 'x-stamp': stamp } : {}), ...(previous ? { 'x-previous': enc(previous) } : {}), ...(clearing ? { 'x-clearing': '1' } : {}) } }), SAVE_LIMIT_MS, 'Saving', 'dropped')
    .catch(e => { throw e instanceof TimeLimit ? new Error(t('The save has not finished after 10 minutes: {reason} Save as to keep the work somewhere else.', { reason: notAnswering() })) : e; });
  return now ?? undefined;
}
/** A file the person chose before (opened or saved with Save as), made writable again (Rebuild writes the same files):
 *  its stamp now, or null when it may not be written (not chosen by the person, gone, or a type not saved in place). */
export async function allowAgain(path: string): Promise<string | null> {
  if (!isTauri()) return null;
  try { const t = ticket(); return (await invoke<boolean>('allow_again', { path, ticket: t })) ? (await takeStamp(t)) ?? '' : null; } catch { return null; }
}
/** The error Save gives when another program changed the file after PDFBrick opened it. */
export const changedElsewhere = (e: unknown) => String((e as Error)?.message ?? e).startsWith('CHANGED:');
/** The error Save gives when the file is no longer where it was opened from (moved, renamed or deleted). */
export const missingFile = (e: unknown) => String((e as Error)?.message ?? e).startsWith('MISSING:');

/** The native Save as dialog, opening in `dir` when given. Returns the chosen path, or null when the person cancelled.
 *  `kind` 'brick' saves a project file instead of a PDF. */
/* (`turn`, here and below: which save it is, core/save-turn.ts; taken with the content, when that was before the call) */
export type SaveKind = 'pdf' | 'brick' | 'docx' | 'pptx' | 'xlsx' | 'csv' | 'zip' | 'file';
export async function saveAsPath(name: string, bytes: Uint8Array, dir?: string, kind: SaveKind = 'pdf', got?: { stamp?: string }, turn = nextTurn()): Promise<string | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  const tk = got ? ticket() : '';
  const chosen = await invoke<string | null>('save_as', bytes, { headers: { 'x-name': enc(name), 'x-turn': turn, ...(tk ? { 'x-ticket': tk } : {}), ...(dir ? { 'x-dir': enc(dir) } : {}), ...(kind !== 'pdf' ? { 'x-kind': kind } : {}) } });
  if (chosen && got) got.stamp = await takeStamp(tk);
  return chosen;
}

/** A place and type picked in a Save as dialog that offered more than one type (pickSave): the file is made after. */
export type Place = { token: string; kind: SaveKind; path: string };
/** Save as with every type this work can be saved as, the suggested one first: the person picks the place and the type
 *  in one dialog, as Word does. Null when they cancelled. Nothing is written until writePlace. */
export async function pickSave(name: string, kinds: SaveKind[], dir?: string): Promise<Place | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<Place | null>('pick_save', new Uint8Array(), { headers: { 'x-name': enc(name), 'x-kinds': kinds.join(','), ...(dir ? { 'x-dir': enc(dir) } : {}) } });
}
/** A place from pickSave that will not be filled (the person stopped, or the file could not be made). */
export async function forgetPlace(place: Place): Promise<void> {
  try { const { invoke } = await import('@tauri-apps/api/core'); await invoke('forget_pick', { token: place.token }); } catch { /* it expires anyway */ }
}
/** Writes the file for a place from pickSave (each place is used once). Returns the path written. */
export async function writePlace(place: Place, bytes: Uint8Array, got?: { stamp?: string }, turn = nextTurn()): Promise<string> {
  const { invoke } = await import('@tauri-apps/api/core');
  const tk = got ? ticket() : '';
  const path = await invoke<string>('save_picked', bytes, { headers: { 'x-pick': place.token, 'x-turn': turn, ...(tk ? { 'x-ticket': tk } : {}) } });
  if (got) got.stamp = await takeStamp(tk);
  return path;
}
/** A file made here (Save as Word, PowerPoint, Excel or CSV, a converted copy): in the desktop app the person picks where
 *  it goes, as for a PDF; in a browser it is downloaded. These once went quietly to Downloads with no word (PB-R1-004).
 *  Returns the path written, 'download', or null when the person cancelled. */
export async function keepFile(name: string, bytes: Uint8Array, mime: string, failed?: () => void): Promise<string | 'download' | null> {
  if (!isTauri()) { (await import('./dom')).download(name, bytes, mime); return 'download'; }
  const ext = (name.split('.').pop() ?? '').toLowerCase();
  /* a picture, Markdown, text or an attachment taken out of a PDF keeps its own ending ('file') */
  const kind: SaveKind = (['pdf', 'docx', 'pptx', 'xlsx', 'csv', 'zip'] as const).find(k => k === ext) ?? 'file';
  // a failure (no right to that folder, the name taken) is said here, never left silent
  try { return await saveAsPath(name, bytes, undefined, kind); }
  catch (e) { toast(t('Not saved: {reason}', { reason: fromDesktop(e) }), 'bad'); failed?.(); return null; }
}

/* what is given to dom.ts's download() in the Linux app: the same window, and where the file went */
saving.ask = async (name, bytes, type) => {
  const at = await keepFile(name, bytes, type); if (!at) return false;
  toast(t('Saved to {path}.', { path: plainPath(at) }), 'ok', { label: t('Show in folder'), run: () => void showInFolder(at) });
  return true;
};

// ---------------------------------------------------------------- shared through a cloud folder
/** The file's stamp on disk now (only for a file opened here); undefined outside the desktop app or when unknown. */
export async function fileStamp(path: string): Promise<string | undefined> {
  if (!isTauri()) return undefined;
  try { return (await invoke<string | null>('file_stamp', { path })) ?? undefined; } catch { return undefined; }
}
/** Who has the file open in Word, Excel or PowerPoint (their owner file beside it), if anyone. */
export async function fileOwner(path: string): Promise<string | undefined> {
  if (!isTauri()) return undefined;
  try { return (await invoke<string | null>('file_owner', { path })) ?? undefined; } catch { return undefined; }
}
/** Leaves PDFBrick's own owner file beside it (so Office users see who has it open), and takes it away again. */
export async function claimFile(path: string, who: string): Promise<boolean> { if (!isTauri()) return false; try { return await invoke<boolean>('claim_file', { path, who }); } catch { return false; } }
export async function releaseFile(path: string, who: string): Promise<void> { if (!isTauri()) return; try { await invoke('release_file', { path, who }); } catch { /* nothing to take away */ } }
/** Writes the work beside the file, under `name` (made unique); returns the path written and its stamp. */
export async function saveBeside(path: string, name: string, bytes: Uint8Array): Promise<{ path: string; stamp: string }> {
  const { invoke } = await import('@tauri-apps/api/core');
  const got = await invoke<string>('save_beside', bytes, { headers: { 'x-path': enc(path), 'x-name': enc(name) } });
  const [p, st] = got.split('\n');
  return { path: p, stamp: st };
}
/** A file's real full path (links, .. and mapped drives worked out), lower case on Windows, so two spellings of one file are
 *  known as one (a file the page may not read gets its spelled-out full path instead); null outside the desktop app. */
export async function fileKey(path: string): Promise<string | null> {
  if (!isTauri()) return null;
  try { const k = await invoke<string | null>('file_key', { path }); if (k) realPath(path, k); return k ? pathCase(k) : null; } catch { return null; }
}
export { baseName };

// ---------------------------------------------------------------- Recent
export interface RecentFile { name: string; path: string; at: number }
const RKEY = 'pdfbrick.recent.v1';

export function recentFiles(): RecentFile[] {
  /* (a damaged entry, whose path or name is not text, is skipped: comparing paths would throw on it) */
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RKEY) || '[]');
    return Array.isArray(list) ? list.filter((r): r is RecentFile => !!r && typeof r === 'object' && typeof r.path === 'string' && !!r.path && typeof r.name === 'string' && !!r.name).map(r => ({ name: r.name, path: r.path, at: Number.isFinite(r.at) ? r.at : 0 })) : [];
  } catch { return []; }
}
/** Windows paths are one file whatever the case of their letters and the way of their slashes. */
const samePath = pathKey;
function storeRecent(list: RecentFile[]) { try { localStorage.setItem(RKEY, JSON.stringify(list.slice(0, 8))); } catch { /* not fatal */ } }
export function rememberRecent(files: Picked[]) {
  const withPath = files.filter(f => f.path);
  if (!withPath.length) return;
  const paths = new Set(withPath.map(f => samePath(f.path!))), newest = new Map<string, RecentFile>();
  for (const f of [...withPath].reverse()) { const k = samePath(f.path!); if (!newest.has(k)) newest.set(k, { name: f.name, path: f.path!, at: Date.now() }); }
  storeRecent([...newest.values(), ...recentFiles().filter(r => !paths.has(samePath(r.path)))]);
}
export function forgetRecent(path: string) { storeRecent(recentFiles().filter(r => samePath(r.path) !== samePath(path))); }
/** Clears Recent; the app's own list of files it may open again (see importRecent) goes with it. */
export function clearRecent(): Promise<void> { storeRecent([]); return forgetOpened(); }
/** The files the page still remembers: Recent, pinned tabs, the reading library. */
async function remembered(): Promise<string[]> {
  const { pins } = await import('./pins'), books = await import('../reader/library').then(m => m.books()).catch(() => []);
  return [...new Set([...recentFiles().map(r => r.path), ...pins().map(p => p.path), ...books.map(b => b.path ?? '')].filter(Boolean))];
}
/** After one of those lists was cleared: the app's list keeps only what the others still name. What is open now can be
 *  read and saved until PDFBrick closes. */
export async function forgetOpened(): Promise<void> { if (isTauri()) await invoke('forget_opened', { keep: await remembered() }); }
/** A file renamed in Your files: Recent, its pinned tab and the reading library know it by its new name. */
export async function fileRenamed(from: string, to: string): Promise<void> {
  const name = baseName(to);
  if (recentFiles().some(r => samePath(r.path) === samePath(from))) storeRecent(recentFiles().map(r => (samePath(r.path) === samePath(from) ? { ...r, name, path: to } : r)));
  (await import('./pins')).repin(from, to, name);
  await import('../reader/library').then(m => m.bookRenamed(from, to)).catch(() => { /* no library here: nothing to follow */ });
}

// ---------------------------------------------------------------- right-click menu
type Mode = 'open' | 'combine' | 'convert' | 'markdown' | 'studio';
let batch: { mode: Mode; paths: string[]; timer: number } | null = null;

/** Explorer starts one PDFBrick per selected file; each hands its file to the open window. Files
 *  arriving within a moment of each other are treated as one selection. */
function gather(args: string[], handle: (mode: Mode, paths: string[]) => void) {
  const mode: Mode = args.includes('--combine') ? 'combine' : args.includes('--convert') ? 'convert' : args.includes('--markdown') ? 'markdown' : args.includes('--studio') ? 'studio' : 'open';
  const paths = args.filter(a => !a.startsWith('--'));
  if (!paths.length) return;
  if (batch && batch.mode !== mode) { clearTimeout(batch.timer); const b = batch; batch = null; handle(b.mode, b.paths); }
  if (!batch) batch = { mode, paths: [], timer: 0 };
  batch.paths.push(...paths.filter(p => !batch!.paths.includes(p)));
  clearTimeout(batch.timer);
  batch.timer = window.setTimeout(() => { const b = batch!; batch = null; handle(b.mode, b.paths); }, 700);
}

export async function listenForFiles(handle: (mode: Mode, paths: string[]) => void) {
  if (!isTauri()) return;
  const { listen } = await import('@tauri-apps/api/event');
  await listen<string[]>('open-args', e => gather(e.payload, handle));
  // asked only once the listener is in place: the app keeps files a second launch handed over before now, and sends
  // them when this is asked, so none are lost during start-up
  const first = await invoke<string[]>('startup_paths');
  // a file the app was started with opens at once; more from the same selection arrive as further tabs
  if (first.length && !first.some(a => a.startsWith('--'))) handle('open', first);
  else gather(first, handle);
}

/** Adds or removes "Open with PDFBrick" and friends in Explorer. False when there is no Explorer. */
export async function setContextMenu(enable: boolean): Promise<boolean> {
  if (!isTauri()) return false;
  try { return await invoke<boolean>('context_menu', { enable }); }
  catch (e) { toast(t('The right-click menu could not be changed: {reason}', { reason: String(e) }), 'bad'); return false; }
}

/** Lists PDFBrick as a PDF reader in Windows (Open with, Default apps); `settings` also opens Default apps at it. On Linux
 *  `settings` makes it the default there and then, for PDFs or (`documents`) Word, Excel and PowerPoint files. */
export async function pdfReader(settings: boolean, documents = false): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const done = await invoke<boolean>('pdf_reader', { settings, documents });
    if (done && settings && onLinux()) toast(documents ? t('Word, Excel and PowerPoint files now open in PDFBrick.') : t('PDFs now open in PDFBrick.'));
    return done;
  } catch (e) { if (settings && onLinux()) toast(t(String(e)), 'bad'); else if (settings) toast(t('Windows settings could not be opened: {reason}', { reason: String(e) }), 'bad'); return false; }
}

/** Shows a saved file picked out in its folder (Explorer, Finder or the file manager). */
export async function showInFolder(path: string) {
  if (!isTauri()) return;
  try { await invoke('show_in_folder', { path }); } catch (e) { toast(String(e), 'bad'); }
}

/** Opens a web or mail link from a PDF in the browser (asked first by the caller). */
export async function openPdfLink(url: string) {
  if (!isTauri()) { window.open(url, '_blank', 'noopener,noreferrer'); return; }
  try { await invoke('open_pdf_link', { url }); } catch (e) { toast(String(e), 'bad'); }
}

/** The sentences the desktop side (Rust) says to a person, in English: listed through t() so they are translated, and
 *  shown in the chosen language by fromDesktop (round 1, CODE-4). */
export const DESKTOP_SAYS = () => [
  t('The file was not found. It may have been moved or deleted.'),
  t('PDFBrick does not open this type of file.'),
  t('What would be written is not a complete file, so nothing was saved.'),
  t('What would be written is not a complete PDF, so nothing was saved.'),
  t('PDFBrick opens only files you choose. Open it with Open, or drag it onto the window.'),
  t('A newer save of this file is already in its place, so this older one was not written over it.'),
  t('Another program saved this file while this save was being made, so it was not written over. Save again.'),
  t('This desktop did not take PDFBrick as the default app. Choose it in the desktop\'s own settings, or with Open with.'),
  t('This file is already being saved. Try again in a moment.'),
  t('PDFBrick is closing, so nothing was saved.'),
  t('The folder is not answering. It may be a network or cloud folder that is offline.'),
  t('The name of this file has letters that cannot be read. Rename the file, then open it again.'),
  t('The entry pdfbrick.desktop in your own settings was not made by PDFBrick, so it was left as it is. Change it there, or in the desktop\'s settings.'),
  t('This desktop shows no tray icons, so PDFBrick cannot stay in the tray.'),
  t('There is no settings folder on this computer.'),
  t('The file is no longer there.'),
  t('Acrobat was not found on this PC.'),
  t('Sent to the printer.'),
  t('The printer is stopped: the job waits in its queue.'),
  t('The printer does not answer, so nothing was sent. Check that it is switched on.'),
  t('This printer prints on one side only, so nothing was sent. Turn two-sided off, or choose another printer.'),
  t('This job is someone else\'s. The person who manages the printer can cancel it.'),
  t('That is not a printer on this computer.'),
  t('The printer did not take the job.'),
  t('The printer is not answering.'),
  t('CUPS is not answering.'),
  t('CUPS is not installed.'),
  t('The key could not be removed: the password store stayed locked.'),
  t('The password store does not answer, so PDFBrick cannot tell whether the key is gone. Try again when it is open.'),
  t('The file is read-only. Use Save as to keep your changes in a new file.'),
  t('You can\'t save in this folder (no permission). Use Save as to put it somewhere else.'),
  t('The copy of the last version could not be kept beside the file, so nothing was saved.'),
  t('The copy of the last version kept beside the file is read-only, so nothing was saved.'),
  t('The file is larger than 512 MB.'),
  t('The folder is not answering.'),
  t('The folder was not found.'),
  t('The kept version is no longer there.'),
  t('The saved copy did not read back the same, so the file was not replaced.'),
  t('That file was not opened in PDFBrick, so it is not written to. Use Save as.'),
  t('That place was already used or has expired. Use Save as again.'),
  t('That name cannot be used.'),
  t('That printer is not available. Check it is on and connected.'),
  t('The print job stopped unexpectedly.'),
  t('The print file could not be opened for printing.'),
  t('The printer took too long to accept the job.'),
  t('The printers are not answering. Try again in a moment.'),
  t('Windows did not let this job be cancelled. It may belong to someone else; the printer\'s manager can cancel it.'),
  t('PDFBrick is switched off in Windows Settings > Apps > Startup. Switch it on there.'),
  t('Windows did not switch on Start with Windows.'),
  t('Your organisation does not let apps start with Windows on this PC.'),
  t('No key is saved for this provider. Add it in Settings ▸ Intelligence.'),
  t('The list of models took too long to come. Try again.'),
  t('The model sent back something PDFBrick could not read.'),
  t('Your password store stayed locked, so the key could not be read. Nothing was sent.'),
  t('The password store does not answer.'),
  t('That folder is no longer there.'),
  t('That folder is not one of your workspaces.'),
  t('The folder of versions could not be made.'),
  t('This workspace has more records of versions than PDFBrick reads, so none is shown. Its files are all in the folder.'),
];

/** A desktop error in plain words, in the chosen language when it is one of the listed sentences. */
export function fromDesktop(e: unknown): string {
  return t(plainPath(String((e as Error)?.message ?? e)).replace(/\s*\(os error \d+\)/gi, '').trim());
}
