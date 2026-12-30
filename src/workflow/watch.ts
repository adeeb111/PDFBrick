// Watched folders (desktop app; the tray runner keeps them going while the window is closed): new files in an "in"
// folder run through a workflow, results go to an "out" folder. A file is taken only once its size and time stop
// changing and no other program has it open. The bricks engine does the rest (bricks/folder.ts): the files are taken
// into In\Processing, the results and the moves of the originals (into Done, or Review with the reason) are committed
// together, and a run PDFBrick stopped part way is finished or taken back later, never run twice.
// Each watch is looked at on its own, so a slow network folder or a long run does not hold up the others. What goes
// wrong is kept for the watch's row in Studio, and tried again after a pause that grows.
import { pathKey, plainPath } from '../core/paths';
import { lacking, type Workflow } from './steps';
import type { Entry } from '../bricks/safe';
import { during } from './active';
import { t } from '../i18n/i18n';

export interface Watch { flowId: string; inDir: string; outDir: string }
type Dirs = Pick<Watch, 'inDir' | 'outDir'>;

// every 4 s while files are arriving; quiet folders are looked at less often, up to every 20 s; runs that stopped part
// way are looked for every minute (a run counts as stopped only after two looks a minute apart: safe.ts)
const KEY = 'pdfbrick.watches', OPEN = 'pdfbrick.runs.open', EVERY = 4000, QUIET = 20_000, MINUTE = 60_000;
const kept = <T extends Dirs>(key: string): T[] => { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v.filter(w => w && typeof w.inDir === 'string' && typeof w.outDir === 'string') : []; } catch { return []; } };
/* (false when it could not be kept) */
const put = (key: string, v: Dirs[]): boolean => { try { if (v.length) localStorage.setItem(key, JSON.stringify(v)); else localStorage.removeItem(key); return true; } catch { return false; } };
/* watches stopped whose taking away could not be kept: they stay stopped until PDFBrick starts again */
const ended = new Set<string>();
export const watches = (): Watch[] => kept<Watch>(KEY).filter(w => typeof w.flowId === 'string' && !ended.has(w.flowId));

const invoke = async <T>(cmd: string, args?: Record<string, unknown>) => (await import('@tauri-apps/api/core')).invoke<T>(cmd, args);
export const pickFolder = () => invoke<string | null>('pick_watch_folder');

/** A path to compare: without Windows' \\?\ in front (its folder window gives that), slashes and case aside. */
export const norm = (p: string) => pathKey(p.replace(/[\\/]+$/, ''));
/** A folder as it is shown. */
export const shown = plainPath;
const inside = (child: string, parent: string) => norm(child).startsWith(`${norm(parent)}/`);
const overlap = (a: string, b: string) => norm(a) === norm(b) || inside(a, b) || inside(b, a);

/** Why a new watch would make files run in circles (its results feeding back into a watched folder), or ''. */
export function loopProblem(w: Watch, others: Watch[]): string {
  if (norm(w.outDir) === norm(w.inDir)) return t('The results folder is the folder being watched, so results would be run again.');
  if (inside(w.outDir, w.inDir)) return t('The results folder is inside the folder being watched. Pick a folder outside it.');
  if (inside(w.inDir, w.outDir)) return t('The watched folder is inside the results folder. Pick folders side by side.');
  // follow results into other watches: in -> out -> (a watch on that out) -> its out ...
  const all = [...others.filter(o => o.flowId !== w.flowId), w];
  // a watch on the results folder, on a folder inside it or around it counts: folders that overlap are one place
  const next = (dir: string) => all.filter(o => overlap(o.inDir, dir)).map(o => o.outDir);
  const seen = new Set<string>(), todo = [w.outDir];
  while (todo.length) {
    const d = todo.pop()!;
    if (overlap(d, w.inDir)) return t('Another watched folder\u2019s results lead back into this one, so files would run in circles.');
    if (seen.has(norm(d))) continue;
    seen.add(norm(d)); todo.push(...next(d));
  }
  return '';
}
/** A folder another workflow watches: both would want its files, and only one would get them. */
export const watchedBy = (inDir: string, flowId: string) => watches().find(o => o.flowId !== flowId && norm(o.inDir) === norm(inDir));

// ---- what each watch is doing
interface Seen { size: number; modified: number; tries: number; next: number }
export interface Live {
  looking: Promise<void> | null; stop: { now: boolean }; files: Map<string, Seen>; arriving: boolean;
  /** Runs that stopped part way: when they were last looked for. */
  tidied: number;
  fails: number; until: number;
  /** For the row in Studio: what is wrong now, what was left and why, and the last run. */
  problem: string; note: string; last?: { at: number; done: number; bad: number }; working: boolean;
}
const lives = new Map<string, Live>();
const live = (id: string) => { let l = lives.get(id); if (!l) lives.set(id, l = { looking: null, stop: { now: false }, files: new Map(), arriving: false, tidied: 0, fails: 0, until: 0, problem: '', note: '', working: false }); return l; };
export const watchState = (flowId: string): Readonly<Live> | undefined => lives.get(flowId);
const told = () => document.dispatchEvent(new CustomEvent('pdfbrick-watch'));

let timer = 0, round = 0, paused = false;
export const isPaused = () => paused;

/** The files open in PDFBrick's own tabs (main.ts): a run would work on what was last saved, and move the file away. */
let openPaths: () => string[] = () => [];
export const useOpenFiles = (f: () => string[]) => { openPaths = f; };
export const heldHere = (path: string) => { const p = norm(path); return openPaths().some(x => norm(x) === p) ? t('open in PDFBrick: it runs once its tab is closed') : ''; };

export function addWatch(w: Watch) {
  const why = loopProblem(w, watches()) || (watchedBy(w.inDir, w.flowId) ? t('Another workflow already watches this folder.') : '');
  if (why) throw new Error(why);
  if (!put(KEY, [...watches().filter(x => x.flowId !== w.flowId), w])) throw new Error(t('This watch could not be kept on this computer, so it was not started. Free some space and try again.'));
  ended.delete(w.flowId); lives.delete(w.flowId); start();
}

/** Stops a watch. A run of it that is going stops after the file it is on; what it had not done goes back. */
export function removeWatch(flowId: string) {
  const gone = watches().find(x => x.flowId === flowId), l = lives.get(flowId);
  if (!put(KEY, watches().filter(x => x.flowId !== flowId)) && gone) {
    ended.add(flowId);
    void import('../app/dom').then(({ toast }) => toast(t('The watch is stopped, but that could not be kept on this computer: it is back when PDFBrick starts again.'), 'bad'));
  }
  /* (with the last one goes what kept PDFBrick in the tray and started it at sign-in: only a watch's row turns that off.
     The next watch asks again) */
  if (gone && !watches().length && wanted()) void setTray(false).then(() => { try { localStorage.removeItem(TRAY); } catch { /* asked for this session only */ } }, async e => (await import('../app/dom')).toast(String((e as Error)?.message ?? e), 'bad'));
  lives.delete(flowId);
  if (l) l.stop.now = true;
  if (!gone) return;
  // files of a run that stopped part way are still brought back, with no watch left to do it
  put(OPEN, [...kept(OPEN).filter(x => !same(x, gone)), gone]);
  void (l?.looking ?? Promise.resolve()).then(() => settleOpen(true));
  start();
}
const same = (a: Dirs, b: Dirs) => norm(a.inDir) === norm(b.inDir) && norm(a.outDir) === norm(b.outDir);

/** The desktop app forgets folders no longer used, so they can no longer be read or written (not one another watch, the
 *  Terminal, or a run still to be finished uses). */
export async function release(...dirs: string[]) {
  const { mountedPath } = await import('../terminal/mounts');
  const used = [...watches(), ...kept(OPEN)].flatMap(w => [norm(w.inDir), norm(w.outDir)]);
  for (const d of new Set(dirs)) if (!used.includes(norm(d)) && !mountedPath(d)) await invoke('forget_watch_folder', { path: d }).catch(() => undefined);
}

export function start() {
  if (timer || paused || (!watches().length && !kept(OPEN).length)) return;
  const mine = ++round;
  let wait = EVERY;
  const next = () => { timer = window.setTimeout(async () => {
    const arriving = await tick();
    wait = arriving ? EVERY : Math.min(QUIET, wait * 1.5);
    if (mine !== round || !timer) return;
    if (watches().length || kept(OPEN).length) next(); else timer = 0;
  }, wait); };
  next();
  void tick(true);
}
/** No more looks; a run that is going stops after the file it is on, and what it had not done goes back. */
export function stop() { clearTimeout(timer); timer = 0; round++; for (const l of lives.values()) l.stop.now = true; }
/** For Settings ▸ Clear: every watch, and the runs still to be looked after. */
export function clearWatches() { for (const w of watches()) removeWatch(w.flowId); }

// ---- the tray runner (desktop app, off unless turned on): watched folders keep running while the window is closed
const TRAY = 'pdfbrick.tray', AUTO = 'pdfbrick.tray.autostart';
const wanted = () => localStorage.getItem(TRAY) === '1';
/* what the start could not bring back: on, but with no icon there, so closing the window ends PDFBrick */
let lost = false;
export const trayOn = () => wanted() && !lost;
export const trayAsked = () => localStorage.getItem(TRAY) !== null;
const autostartOn = () => localStorage.getItem(AUTO) === '1';
/** The tray menu's words, in the person's language. */
const words = () => ({ words: [t('Open PDFBrick'), t('Pause watching'), t('Resume watching'), t('Quit PDFBrick'), t('paused')] });
/** Kept only when Windows did it; throws with the reason when it did not. */
export async function setTray(on: boolean, autostart = autostartOn()) {
  const { fromDesktop } = await import('../app/native'), fail = (e: unknown) => { throw new Error(fromDesktop(e)); };
  await invoke('set_tray', { on, ...words() }).catch(fail);
  lost = false;
  localStorage.setItem(TRAY, on ? '1' : '0');
  /* (Pause and Resume went with the icon: paused, the folders could not be started again) */
  if (!on && paused) { paused = false; start(); }
  const want = on && autostart;
  if (want !== autostartOn()) { await invoke('set_autostart', { on: want }).catch(fail); localStorage.setItem(AUTO, want ? '1' : '0'); }
}
/** The start at sign-in, set again at each start: PDFBrick may have been installed in another folder since. When it cannot
 *  be, it is off, and that is said with the reason. */
async function keepAutostart() {
  if (!wanted() || !autostartOn()) return;
  try { await invoke('set_autostart', { on: true }); }
  catch (e) {
    localStorage.setItem(AUTO, '0');
    const [{ toast }, { fromDesktop }] = await Promise.all([import('../app/dom'), import('../app/native')]);
    toast(t('PDFBrick does not start by itself any more: {why}', { why: fromDesktop(e) }), 'bad');
  }
}
/** On start: the tray icon if it was turned on, and Pause / Resume from its menu. */
export async function wireTray() {
  void keepAutostart();
  /* (another language chosen: the menu says its words again) */
  document.addEventListener('pdfbrick-lang', () => { if (trayOn()) void invoke('set_tray', { on: true, ...words() }).catch(() => undefined); });
  if (wanted()) {
    const show = () => invoke('set_tray', { on: true, ...words() }).then(() => { lost = false; told(); return true; }, () => false);
    /* (at sign-in the desktop's tray can come after PDFBrick: tried for half a minute, then said) */
    if (!await show()) {
      lost = true;
      const again = (left: number) => window.setTimeout(async () => {
        if (!lost || !wanted() || await show()) return;
        if (left) { again(left - 1); return; }
        told();
        if (watches().length) void import('../app/dom').then(({ toast }) => toast(t('The tray icon is not there, so watched folders stop when you close the window.'), 'bad'));
      }, 5000);
      again(5);
    }
  }
  const { listen } = await import('@tauri-apps/api/event');
  await listen<boolean>('tray-pause', e => { paused = e.payload; if (paused) stop(); else start(); told(); });
}

/** One look at every watch that is not busy. True when files are arriving or waiting somewhere. `first`: only finish or
 *  take back runs that had stopped. */
async function tick(first = false): Promise<boolean> {
  const list = watches(), looks = list.map(w => {
    const l = live(w.flowId);
    l.looking ??= look(w, l, first).catch(e => { l.problem = String((e as Error)?.message ?? e); }).finally(() => { l.looking = null; told(); });
    return l.looking;
  });
  // a folder that does not answer is not waited for: the others go on
  let limit = 0;
  await Promise.race([Promise.all([...looks, settleOpen()]), new Promise(r => { limit = window.setTimeout(r, EVERY); })]);
  clearTimeout(limit);
  return list.some(w => { const l = lives.get(w.flowId); return !!l && (l.arriving || !!l.looking); });
}

async function look(w: Watch, l: Live, first: boolean) {
  const { loadFlows } = await import('./store'), f = loadFlows().find(x => x.id === w.flowId);
  // its workflow was deleted (before deleting stopped the watch): the watch stops, and says so, rather than leaving
  // files in the folder that no one runs
  if (!f) { removeWatch(w.flowId); void import('../app/dom').then(({ toast }) => toast(t('Stopped watching {folder}: its workflow was deleted.', { folder: shown(w.inDir) }))); return; }
  if (Date.now() - l.tidied >= MINUTE) {
    l.tidied = Date.now();
    await tidy(w, f.name).catch(() => undefined); /* (a folder that cannot be reached is said below) */
  }
  if (first || Date.now() < l.until) return;
  let files: Entry[];
  try { files = await invoke<Entry[]>('list_watch_folder', { path: w.inDir }); }
  catch (e) { l.arriving = false; trouble(l, f, w, t('the folder cannot be read now: {why}', { why: String((e as Error)?.message ?? e) }), false); return; }
  const loop = loopProblem(w, watches());
  if (loop) { trouble(l, f, w, loop); return; }
  if (!l.fails) l.problem = '';
  const { isInput } = await import('../bricks/folder'), now = Date.now(), ready: string[] = [], held: string[] = [];
  files = files.filter(x => isInput(x.name));
  // files no longer in the folder are forgotten (the list of what was seen does not grow forever)
  const here = new Set(files.map(x => x.name));
  for (const n of [...l.files.keys()]) if (!here.has(n)) l.files.delete(n);
  l.arriving = false;
  for (const x of files) {
    const was = l.files.get(x.name);
    if (!was || was.size !== x.size || was.modified !== x.modified) { l.files.set(x.name, { size: x.size, modified: x.modified, tries: 0, next: 0 }); l.arriving = true; continue; }
    const why = heldHere(`${w.inDir}/${x.name}`);
    if (why) { held.push(`${x.name}: ${why}`); continue; }
    /* a file that was left last time (another program keeps it) is tried again after a pause that grows */
    if (now < was.next) continue;
    /* (one this person may not read never becomes ready: it is said, and the folder is not looked at faster for it) */
    if (x.refused) { held.push(t('{name}: PDFBrick is not allowed to read it', { name: x.name })); continue; }
    l.arriving = true;
    if (!x.busy) ready.push(x.name);
  }
  if (held.length || !files.length) l.note = held.join('; ');
  // an Add password step has no password after a restart, nor a signing step its certificate: the files wait for it, they do not go to Review
  const lacks = ready.length ? lacking(f) : null;
  if (lacks) { trouble(l, f, w, lacks); return; }
  // the files that stopped changing run together, so a Combine into brick gets them all
  if (!ready.length || paused || lives.get(w.flowId) !== l) return;
  for (const n of ready) { const s = l.files.get(n)!; s.tries++; s.next = now + Math.min(10 * MINUTE, 15_000 * 2 ** (s.tries - 1)); }
  await runWatch(w, f, l, ready);
}

/** Something is wrong with a watch: on its row, once in the run log, and tried again after a pause that grows. */
function trouble(l: Live, f: Workflow, w: Watch, why: string, log = true) {
  l.until = Date.now() + Math.min(10 * MINUTE, 15_000 * 2 ** l.fails++);
  if (l.problem === why) return;
  l.problem = why;
  if (log || l.fails > 2) void import('./runlog').then(({ logRun }) => logRun({ at: Date.now(), flow: f.name, file: '', ok: false, result: why, outputs: [], ms: 0, source: 'watch', from: shown(w.inDir), to: shown(w.outDir) }));
}

/** Runs a watch's workflow on the files that are ready. */
async function runWatch(w: Watch, f: Workflow, l: Live, names: string[]) {
  const [{ runFolder }, { appDisk }, { studioFlow, moduleSource }, { appProbe }, { logFolder }, { renderer }] = await Promise.all([
    import('../bricks/folder'), import('../bricks/app-disk'), import('../bricks/studio-flow'), import('../bricks/probe'), import('./runlog'), import('../app/state')]);
  let seq = 0;
  l.stop = { now: false }; l.working = true; told();
  try {
    const r = await during(f.name, l.stop, () => runFolder(appDisk(), { inDir: w.inDir, outDir: w.outDir, flow: studioFlow(f), modules: moduleSource, names, allOrNothing: f.allOrNothing, probe: appProbe, held: heldHere,
      ctx: { log: () => {}, renderer, flowId: f.id, stop: l.stop, id: () => `w${seq++}` } }));
    logFolder(r, { flow: f.name, source: 'watch', from: shown(w.inDir), to: shown(w.outDir) });
    for (const n of [...r.taken, ...r.back]) l.files.delete(n);
    l.fails = 0; l.until = 0; l.problem = '';
    if (r.taken.length) { const bad = new Set(r.review.flatMap(x => x.files)).size; l.last = { at: Date.now(), done: r.taken.length - bad, bad }; }
    l.note = r.taken.length ? '' : r.notes.join('; ');
  } catch (e) { trouble(l, f, w, String((e as Error)?.message ?? e)); }
  finally { l.working = false; }
}

// ---- runs that stopped part way (a crash, the power, Quit)
/** Finishes what a stopped run had committed and takes back what it had not. True when nothing is left of any run. */
async function tidy(w: Dirs, flow: string): Promise<boolean> {
  const [{ runFolder }, { appDisk }, S] = await Promise.all([import('../bricks/folder'), import('../bricks/app-disk'), import('../bricks/safe')]);
  const d = appDisk(), left = async () => await d.exists(S.join(d, w.inDir, S.PROCESSING)) || await d.exists(S.join(d, w.outDir, S.RUNS));
  if (!await left()) return true;
  const r = await runFolder(d, { ...w, flow: { kind: 'brickflow', schema: 1, name: flow, steps: [] }, names: [], ctx: { log: () => {}, stop: { now: false }, id: () => '' } });
  (await import('./runlog')).logFolder(r, { flow, source: 'watch', from: shown(w.inDir), to: shown(w.outDir) });
  return !await left();
}

let settling: Promise<void> | null = null, settled = 0;
/** Folders with a run to look after and no watch: "Run on a folder" in Studio, and watches that were stopped. */
function settleOpen(now = false): Promise<void> {
  if (!kept(OPEN).length || (!now && !settling && Date.now() - settled < MINUTE)) return Promise.resolve();
  return settling ??= (async () => {
    settled = Date.now();
    for (const w of kept(OPEN)) {
      if (busyDirs.some(b => same(b, w))) continue;
      const clean = await tidy(w, '').catch(() => false);
      if (!clean) continue;
      put(OPEN, kept(OPEN).filter(x => !same(x, w)));
      if (!studioDirs.some(b => same(b, w))) await release(w.inDir, w.outDir);
    }
  })().finally(() => { settling = null; });
}
const busyDirs: Dirs[] = [];
/** The folders of Studio's own runs: kept until it closes, for Run them again. */
const studioDirs: Dirs[] = [];

/** A run on a folder that is not watched: noted first, so a crash half way is put right at the next start. */
export async function oneRun<T>(w: Dirs, run: () => Promise<T>): Promise<T> {
  const mine = { inDir: w.inDir, outDir: w.outDir };
  put(OPEN, [...kept(OPEN).filter(x => !same(x, mine)), mine]);
  busyDirs.push(mine); if (!studioDirs.some(b => same(b, mine))) studioDirs.push(mine);
  try { return await run(); }
  finally { busyDirs.splice(busyDirs.indexOf(mine), 1); await settleOpen(true); start(); }
}
/** Studio closed: the folders picked for its runs are let go. */
export const studioClosed = () => { const dirs = studioDirs.splice(0); return release(...dirs.flatMap(d => [d.inDir, d.outDir])); };

/** Looks at a watch now (Retry Review put files back). */
export const lookSoon = (flowId: string) => { const l = lives.get(flowId); if (l) { l.until = 0; l.fails = 0; l.files.clear(); } if (timer) { clearTimeout(timer); timer = 0; start(); } };
