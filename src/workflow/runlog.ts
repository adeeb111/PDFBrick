// The run log: one line per file a workflow handled (by hand or from a watched folder), kept on this computer.
export interface RunEntry { at: number; flow: string; file: string; ok: boolean; result: string; outputs: string[]; ms: number; source: 'manual' | 'watch' }

const KEY = 'pdfbrick.runlog', MAX = 1000;
export function runLog(): RunEntry[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function logRun(e: RunEntry) {
  const all = [e, ...runLog()].slice(0, MAX);
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* full: the log is a convenience, the run still happened */ }
  document.dispatchEvent(new CustomEvent('pdfbrick-runlog'));
}
export function clearRunLog() { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } document.dispatchEvent(new CustomEvent('pdfbrick-runlog')); }

/** The log as CSV, for a spreadsheet or an audit folder. */
export function runLogCsv(list = runLog()): string {
  const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  return ['When,Workflow,File,Result,Details,Made,Seconds,Started by',
    ...list.map(e => [new Date(e.at).toISOString(), e.flow, e.file, e.ok ? 'Done' : 'Problem', e.result, e.outputs.join('; '), (e.ms / 1000).toFixed(1), e.source === 'watch' ? 'Watched folder' : 'By hand'].map(q).join(','))].join('\r\n');
}
