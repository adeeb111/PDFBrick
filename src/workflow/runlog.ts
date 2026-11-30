// The run log: one line per file a workflow handled (by hand or from a watched folder), kept on this computer.
export interface RunEntry { at: number; flow: string; file: string; ok: boolean; result: string; outputs: string[]; ms: number; source: 'manual' | 'watch' }

const KEY = 'pdfbrick.runlog', MAX = 1000;
// read once, kept in memory, and written back a moment after the last run (and when the page goes away),
// so a busy watched folder does not parse and rewrite up to 1000 entries for every file
let cache: RunEntry[] | null = null, pending = 0;
export function runLog(): RunEntry[] {
  if (cache) return cache;
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); cache = Array.isArray(v) ? v : []; } catch { cache = []; }
  return cache;
}
const flush = () => { if (pending) { clearTimeout(pending); pending = 0; } if (!cache) return; try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* full: the log is a convenience, the run still happened */ } };
if (typeof addEventListener === 'function') { addEventListener('pagehide', flush); addEventListener('beforeunload', flush); }
export function logRun(e: RunEntry) {
  cache = [e, ...runLog()].slice(0, MAX);
  if (!pending) pending = setTimeout(flush, 1500) as unknown as number;
  document.dispatchEvent(new CustomEvent('pdfbrick-runlog'));
}
export function clearRunLog() { cache = []; if (pending) { clearTimeout(pending); pending = 0; } try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } document.dispatchEvent(new CustomEvent('pdfbrick-runlog')); }

/** The log as CSV, for a spreadsheet or an audit folder. */
export function runLogCsv(list = runLog()): string {
  const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  return ['When,Workflow,File,Result,Details,Made,Seconds,Started by',
    ...list.map(e => [new Date(e.at).toISOString(), e.flow, e.file, e.ok ? 'Done' : 'Problem', e.result, e.outputs.join('; '), (e.ms / 1000).toFixed(1), e.source === 'watch' ? 'Watched folder' : 'By hand'].map(q).join(','))].join('\r\n');
}
