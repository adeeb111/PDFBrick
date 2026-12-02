// Watched folders (desktop app): new files in an "in" folder run through a workflow, results go to an "out" folder.
// A file is taken only once its size and time stop changing and no other program has it open. Taking it moves it
// into In\Processing first; after the results are written it moves to In\Done (or In\Problems). A small journal
// records how far each file got, so after a crash a file is finished, not run twice.
import type { Workflow } from './steps';
import { t } from '../i18n/i18n';

export interface Watch { flowId: string; inDir: string; outDir: string }
interface Seen { size: number; modified: number }
/** How far a taken file got: being run, or its results already written (then it only needs filing away). */
interface Step { inDir: string; name: string; stage: 'processing' | 'written'; outputs: string[] }
const JOURNAL = 'pdfbrick.watch.journal';
// Changes are kept in memory and written together at the end of each pass over the folders, not read and written whole
// three times per file. Only a change that a restart acts on is written at once: a file's results being written (it is
// then only filed away, not run again), and a file of the same name taken again over such an entry. Any other change
// lost in a crash leaves a journal that a restart reads the same way: a file in Processing with no "written" entry is
// run again, and an entry for a file already filed away is not looked at.
let pending: Step[] | null = null;
const journal = (): Step[] => { if (pending) return pending; try { const v = JSON.parse(localStorage.getItem(JOURNAL) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const flush = () => { if (!pending) return; const j = pending; pending = null; try { localStorage.setItem(JOURNAL, JSON.stringify(j)); } catch { /* best effort */ } };
const record = (st: Step | null, inDir: string, name: string) => {
  const j = journal(), was = j.find(x => x.inDir === inDir && x.name === name);
  pending = [...j.filter(x => x !== was), ...(st ? [st] : [])];
  if (st?.stage === 'written' || (st && was?.stage === 'written')) flush();
};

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

/** After a restart: files left in Processing are finished (filed away if their results were written, run again if
 *  not), and anything else there goes to Problems. */
async function resume() {
  if (busy) return;
  busy = true;
  try {
    const [{ loadFlows, runSteps }, { logRun }] = await Promise.all([import('./studio'), import('./runlog')]);
    const flows = loadFlows(), j = journal();
    for (const w of watches()) {
      let left: { name: string }[];
      try { left = await invoke('list_watch_folder', { path: w.inDir, sub: 'Processing' }); } catch { continue; }
      for (const x of left) {
        const st = j.find(s => s.inDir === w.inDir && s.name === x.name), f = flows.find(fl => fl.id === w.flowId);
        if (st?.stage === 'written') {
          await invoke('file_away', { path: w.inDir, name: x.name, into: 'Done', from: 'Processing' }).catch(() => undefined);
          record(null, w.inDir, x.name);
          logRun({ at: Date.now(), flow: f?.name ?? '?', file: x.name, ok: true, result: t('Finished after PDFBrick restarted (results were already written)'), outputs: st.outputs, ms: 0, source: 'watch' });
        } else if (f) await handle(w, f, x.name, runSteps, logRun, true);
        else { await invoke('file_away', { path: w.inDir, name: x.name, into: 'Problems', from: 'Processing' }).catch(() => undefined); record(null, w.inDir, x.name); }
      }
    }
  } finally { busy = false; flush(); }
}
export function stop() { clearTimeout(timer); timer = 0; }

/** True when a watched folder has files in it (something is arriving or waiting). */
async function tick(): Promise<boolean> {
  if (busy) return true;
  busy = true;
  let any = false;
  try {
    const [{ loadFlows, runSteps }, { logRun }] = await Promise.all([import('./studio'), import('./runlog')]);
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
      for (const x of files) {
        if (x.name.startsWith('~$')) continue; /* Office's lock files */
        any = true;
        const key = `${w.inDir}\u0000${x.name}`, before = last.get(key);
        last.set(key, { size: x.size, modified: x.modified });
        if (!before || before.size !== x.size || before.modified !== x.modified || x.busy) continue; /* still arriving */
        await handle(w, f, x.name, runSteps, logRun);
        last.delete(key);
      }
    }
  } finally { busy = false; flush(); }

  return any;
}

async function handle(w: Watch, f: Workflow, name: string, runSteps: (f: Workflow, i: { name: string; bytes: Uint8Array }[], log: (s: string) => void, failed?: Map<number, string>) => Promise<{ name: string; bytes: Uint8Array }[]>, logRun: (e: import('./runlog').RunEntry) => void, already = false) {
  const t0 = Date.now(), notes: string[] = [];
  // take it: once in Processing it is not picked up again, whatever happens next
  let taken = name;
  if (!already) {
    try { taken = await invoke<string>('file_away', { path: w.inDir, name, into: 'Processing' }); }
    catch { return; } /* could not be moved (still open somewhere): try again later */
  }
  record({ inDir: w.inDir, name: taken, stage: 'processing', outputs: [] }, w.inDir, taken);
  try {
    const bytes = new Uint8Array(await invoke<ArrayBuffer>('read_watch_file', { path: w.inDir, name: taken, sub: 'Processing' }));
    const failed = new Map<number, string>();
    const out = await runSteps(f, [{ name: taken, bytes }], s => notes.push(s), failed);
    // one file per run: if it stopped anywhere it goes to Problems, whatever else came out
    if (failed.size || !out.length) throw new Error([...failed.values()][0] ?? notes.slice(-1)[0] ?? t('Nothing came out of the steps'));
    const made: string[] = [];
    for (const o of out) made.push(await invoke<string>('write_watch_file', undefined, o.bytes, { 'x-folder': encodeURIComponent(w.outDir), 'x-name': encodeURIComponent(o.name.replace(/(\.pdf)?$/i, '.pdf')) }));
    record({ inDir: w.inDir, name: taken, stage: 'written', outputs: made }, w.inDir, taken);
    await invoke('file_away', { path: w.inDir, name: taken, into: 'Done', from: 'Processing' }).catch(() => notes.push(t('the original could not be moved to Done (is it open?)')));
    record(null, w.inDir, taken);
    logRun({ at: Date.now(), flow: f.name, file: taken, ok: true, result: already ? t('Finished after PDFBrick restarted') : notes.slice(-1)[0] ?? t('Done'), outputs: made, ms: Date.now() - t0, source: 'watch' });
  } catch (e) {
    await invoke('file_away', { path: w.inDir, name: taken, into: 'Problems', from: 'Processing' }).catch(() => undefined);
    record(null, w.inDir, taken);
    logRun({ at: Date.now(), flow: f.name, file: taken, ok: false, result: String((e as Error)?.message ?? e), outputs: [], ms: Date.now() - t0, source: 'watch' });
  }
}
