// Watched folders (desktop app; the tray runner keeps them going while the window is closed): new files in an "in"
// folder run through a workflow, results go to an "out" folder. A file is taken only once its size and time stop
// changing and no other program has it open. The bricks engine does the rest (bricks/folder.ts): the files are taken
// into In\Processing, the results and the moves of the originals (into Done, or Review with the reason) are committed
// together, and a run PDFBrick stopped part way is finished or taken back on the next start, never run twice.
import type { Workflow } from './steps';
import { t } from '../i18n/i18n';

export interface Watch { flowId: string; inDir: string; outDir: string }
interface Seen { size: number; modified: number }

// every 4 s while files are arriving; quiet folders are looked at less often, up to every 20 s
const KEY = 'pdfbrick.watches', EVERY = 4000, QUIET = 20_000;
export const watches = (): Watch[] => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const store = (w: Watch[]) => { try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* kept for this session only */ } };

const invoke = async <T>(cmd: string, args?: Record<string, unknown>, body?: Uint8Array, headers?: Record<string, string>) => {
  const { invoke } = await import('@tauri-apps/api/core');
  return body ? invoke<T>(cmd, body, { headers: headers ?? {} }) : invoke<T>(cmd, args);
};
export const pickFolder = () => invoke<string | null>('pick_watch_folder');

let timer = 0, busy = false;
const last = new Map<string, Seen>();

const norm = (p: string) => p.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
const inside = (child: string, parent: string) => norm(child).startsWith(`${norm(parent)}/`);

/** Why a new watch would make files run in circles (its results feeding back into a watched folder), or ''. */
export function loopProblem(w: Watch, others: Watch[]): string {
  if (norm(w.outDir) === norm(w.inDir)) return t('The results folder is the folder being watched, so results would be run again.');
  if (inside(w.outDir, w.inDir)) return t('The results folder is inside the folder being watched. Pick a folder outside it.');
  if (inside(w.inDir, w.outDir)) return t('The watched folder is inside the results folder. Pick folders side by side.');
  // follow results into other watches: in -> out -> (a watch on that out) -> its out ...
  const all = [...others.filter(o => o.flowId !== w.flowId), w];
  // a watch on the results folder, on a folder inside it or around it counts: folders that overlap are one place
  const next = (dir: string) => all.filter(o => norm(o.inDir) === norm(dir) || inside(o.inDir, dir) || inside(dir, o.inDir)).map(o => o.outDir);
  const seen = new Set<string>(), todo = [w.outDir];
  while (todo.length) {
    const d = todo.pop()!;
    if (norm(d) === norm(w.inDir) || inside(d, w.inDir) || inside(w.inDir, d)) return t('Another watched folder\u2019s results lead back into this one, so files would run in circles.');
    if (seen.has(norm(d))) continue;
    seen.add(norm(d)); todo.push(...next(d));
  }
  return '';
}

export function addWatch(w: Watch) {
  const why = loopProblem(w, watches());
  if (why) throw new Error(why);
  store([...watches().filter(x => x.flowId !== w.flowId), w]); start();
}
export function removeWatch(flowId: string) {
  const gone = watches().find(x => x.flowId === flowId), rest = watches().filter(x => x.flowId !== flowId);
  store(rest);
  if (!rest.length) stop();
  // the desktop app forgets folders no other watch uses, so they can no longer be read or written
  // (nor one the Terminal has mounted: terminal/mounts.ts)
  if (gone) void import('../terminal/mounts').then(({ mountedPath }) => {
    for (const d of [gone.inDir, gone.outDir]) if (!rest.some(r => norm(r.inDir) === norm(d) || norm(r.outDir) === norm(d)) && !mountedPath(d)) void invoke('forget_watch_folder', { path: d }).catch(() => undefined);
  });
}

export function start() {
  if (timer || !watches().length) return;
  let wait = EVERY;
  const next = () => { timer = window.setTimeout(async () => { const busyFolder = await tick(); wait = busyFolder ? EVERY : Math.min(QUIET, wait * 1.5); if (timer) next(); }, wait); };
  next();
  void resume();
}

/** After a restart: what a stopped run committed is finished, and what it had taken goes back to be run again. */
async function resume() {
  if (busy) return;
  busy = true;
  try {
    const { loadFlows } = await import('./studio'), flows = loadFlows();
    for (const w of watches()) { const f = flows.find(x => x.id === w.flowId); if (f) await runWatch(w, f, []); }
  } finally { busy = false; }
}
export function stop() { clearTimeout(timer); timer = 0; }

// ---- the tray runner (desktop app, off unless turned on): watched folders keep running while the window is closed
const TRAY = 'pdfbrick.tray', AUTO = 'pdfbrick.tray.autostart';
export const trayOn = () => localStorage.getItem(TRAY) === '1';
export const trayAsked = () => localStorage.getItem(TRAY) !== null;
export const autostartOn = () => localStorage.getItem(AUTO) === '1';
export async function setTray(on: boolean, autostart = autostartOn()) {
  localStorage.setItem(TRAY, on ? '1' : '0');
  await invoke('set_tray', { on }).catch(() => undefined);
  if (autostart !== autostartOn() || (!on && autostartOn())) {
    const want = on && autostart;
    await invoke('set_autostart', { on: want }).then(() => localStorage.setItem(AUTO, want ? '1' : '0')).catch(() => undefined);
  }
}
/** On start: the tray icon if it was turned on, and Pause / Resume from its menu. */
export async function wireTray() {
  if (trayOn()) await invoke('set_tray', { on: true }).catch(() => undefined);
  const { listen } = await import('@tauri-apps/api/event');
  await listen<boolean>('tray-pause', e => { if (e.payload) stop(); else start(); });
}

/** True when a watched folder has files in it (something is arriving or waiting). */
async function tick(): Promise<boolean> {
  if (busy) return true;
  busy = true;
  let any = false;
  try {
    const { loadFlows } = await import('./studio');
    const flows: Workflow[] = loadFlows();
    for (const w of watches()) {
      const f = flows.find(x => x.id === w.flowId);
      // its workflow was deleted (before deleting stopped the watch): the watch stops, and says so, rather than
      // leaving files in the folder that no one runs
      if (!f) { removeWatch(w.flowId); void import('../app/dom').then(({ toast }) => toast(t('Stopped watching {folder}: its workflow was deleted.', { folder: w.inDir }))); continue; }
      let files: { name: string; size: number; modified: number; busy?: boolean }[];
      try { files = await invoke('list_watch_folder', { path: w.inDir }); } catch { continue; }
      // files no longer in the folder are forgotten (the list of what was seen does not grow forever)
      const here = new Set(files.map(x => `${w.inDir}\u0000${x.name}`));
      for (const k of [...last.keys()]) if (k.startsWith(`${w.inDir}\u0000`) && !here.has(k)) last.delete(k);
      const ready: string[] = [];
      for (const x of files) {
        if (x.name.startsWith('~$') || x.name.endsWith('.reason.txt')) continue; /* Office's lock files; reasons in Review */
        any = true;
        const key = `${w.inDir}\u0000${x.name}`, before = last.get(key);
        last.set(key, { size: x.size, modified: x.modified });
        if (!before || before.size !== x.size || before.modified !== x.modified || x.busy) continue; /* still arriving */
        ready.push(x.name);
        last.delete(key);
      }
      // the files that stopped changing run together, so a Combine into brick gets them all
      if (ready.length) await runWatch(w, f, ready);
    }
  } finally { busy = false; }

  return any;
}

/** Runs a watch's workflow on the files that are ready (none: only finish or take back a stopped run). */
async function runWatch(w: Watch, f: Workflow, names: string[]) {
  const t0 = Date.now();
  const [{ runFolder }, { appDisk }, { studioFlow, moduleSource }, { appProbe }, { logRun }, { renderer }] = await Promise.all([
    import('../bricks/folder'), import('../bricks/app-disk'), import('../bricks/studio-flow'), import('../bricks/probe'), import('./runlog'), import('../app/state'), import('../bricks/builders')]);
  let seq = 0;
  try {
    const r = await runFolder(appDisk(), { inDir: w.inDir, outDir: w.outDir, flow: studioFlow(f), modules: moduleSource, names, allOrNothing: f.allOrNothing, probe: appProbe,
      ctx: { log: () => {}, renderer, flowId: f.id, stop: { now: false }, id: () => `w${seq++}` } });
    for (const n of r.taken) {
      const rv = r.review.find(x => x.files.includes(n));
      logRun({ at: Date.now(), flow: f.name, file: n, ok: !rv, result: rv ? rv.why : r.stopped ?? t('Done'), outputs: rv ? [] : r.wrote, ms: Date.now() - t0, source: 'watch' });
    }
    if (r.recovered.length) logRun({ at: Date.now(), flow: f.name, file: r.recovered.join(', '), ok: true, result: t('Finished after PDFBrick restarted (results were already written)'), outputs: r.recovered, ms: 0, source: 'watch' });
  } catch (e) {
    for (const n of names) logRun({ at: Date.now(), flow: f.name, file: n, ok: false, result: String((e as Error)?.message ?? e), outputs: [], ms: Date.now() - t0, source: 'watch' });
  }
}
