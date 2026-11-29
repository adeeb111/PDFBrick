// Watched folders (desktop app): new files in an "in" folder run through a workflow, results go to an "out" folder,
// and the original moves to In\Done (or In\Problems), so nothing runs twice. Checked every few seconds while
// PDFBrick is open. A file is taken only once its size and time stop changing (so a copy in progress is left alone).
import type { Workflow } from './steps';

export interface Watch { flowId: string; inDir: string; outDir: string }
interface Seen { size: number; modified: number }

const KEY = 'pdfbrick.watches', EVERY = 4000;
export const watches = (): Watch[] => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const store = (w: Watch[]) => { try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* kept for this session only */ } };

const invoke = async <T>(cmd: string, args?: Record<string, unknown>, body?: Uint8Array, headers?: Record<string, string>) => {
  const { invoke } = await import('@tauri-apps/api/core');
  return body ? invoke<T>(cmd, body, { headers: headers ?? {} }) : invoke<T>(cmd, args);
};
export const pickFolder = () => invoke<string | null>('pick_watch_folder');

let timer = 0, busy = false;
const last = new Map<string, Seen>(), stuck = new Map<string, Seen>();

export function addWatch(w: Watch) { store([...watches().filter(x => x.flowId !== w.flowId), w]); start(); }
export function removeWatch(flowId: string) { store(watches().filter(x => x.flowId !== flowId)); if (!watches().length) stop(); }

export function start() { if (!timer && watches().length) timer = window.setInterval(() => void tick(), EVERY); }
export function stop() { clearInterval(timer); timer = 0; }

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const [{ loadFlows, runSteps }, { logRun }] = await Promise.all([import('./studio'), import('./runlog')]);
    const flows: Workflow[] = loadFlows();
    for (const w of watches()) {
      const f = flows.find(x => x.id === w.flowId);
      if (!f) continue;
      let files: { name: string; size: number; modified: number }[];
      try { files = await invoke('list_watch_folder', { path: w.inDir }); } catch { continue; }
      for (const x of files) {
        if (x.name.startsWith('~$')) continue; // Office's lock files
        const key = `${w.inDir}\u0000${x.name}`, before = last.get(key);
        last.set(key, { size: x.size, modified: x.modified });
        if (!before || before.size !== x.size || before.modified !== x.modified) continue; // still arriving
        const s = stuck.get(key);
        if (s && s.size === x.size && s.modified === x.modified) continue; // handled, but could not be moved away
        await handle(w, f, x.name, runSteps, logRun);
        stuck.set(key, { size: x.size, modified: x.modified });
        last.delete(key);
      }
    }
  } finally { busy = false; }
}

async function handle(w: Watch, f: Workflow, name: string, runSteps: (f: Workflow, i: { name: string; bytes: Uint8Array }[], log: (s: string) => void) => Promise<{ name: string; bytes: Uint8Array }[]>, logRun: (e: import('./runlog').RunEntry) => void) {
  const t0 = Date.now(), notes: string[] = [];
  try {
    const bytes = new Uint8Array(await invoke<ArrayBuffer>('read_watch_file', { path: w.inDir, name }));
    const out = await runSteps(f, [{ name, bytes }], s => notes.push(s));
    if (!out.length) throw new Error(notes.filter(n => /stopped|not|could/i.test(n)).pop() ?? 'Nothing came out of the steps');
    const made: string[] = [];
    for (const o of out) made.push(await invoke<string>('write_watch_file', undefined, o.bytes, { 'x-folder': encodeURIComponent(w.outDir), 'x-name': encodeURIComponent(o.name.replace(/(\.pdf)?$/i, '.pdf')) }));
    await invoke('file_away', { path: w.inDir, name, into: 'Done' }).catch(() => notes.push('the original could not be moved to Done (is it open?)'));
    logRun({ at: Date.now(), flow: f.name, file: name, ok: true, result: notes.slice(-1)[0] ?? 'Done', outputs: made, ms: Date.now() - t0, source: 'watch' });
  } catch (e) {
    await invoke('file_away', { path: w.inDir, name, into: 'Problems' }).catch(() => undefined);
    logRun({ at: Date.now(), flow: f.name, file: name, ok: false, result: String((e as Error)?.message ?? e), outputs: [], ms: Date.now() - t0, source: 'watch' });
  }
}
