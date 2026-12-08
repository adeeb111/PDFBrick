// The run log: one line per file a workflow handled in the app (by hand or from a watched folder), kept on this
// computer. A command-line run has its own report (--json): it keeps nothing here.
import type { FolderResult } from '../bricks/folder';
import { t } from '../i18n/i18n';

export interface RunEntry {
  at: number; flow: string; file: string; ok: boolean; result: string; outputs: string[]; ms: number; source: 'manual' | 'watch';
  /** Which run it was part of; the folders, when it ran on a folder; and what the run had to say (on its first file). */
  run?: string; from?: string; to?: string; notes?: string;
}

const KEY = 'pdfbrick.runlog';
export const MAX = 1000;
// read once, kept in memory, and written back a moment after the last run (and when the page goes away),
// so a busy watched folder does not parse and rewrite up to 1000 entries for every file
let cache: RunEntry[] | null = null, pending = 0;
const isEntry = (e: RunEntry) => !!e && typeof e.at === 'number' && typeof e.flow === 'string' && typeof e.file === 'string' && Array.isArray(e.outputs);
export function runLog(): RunEntry[] {
  if (cache) return cache;
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); cache = Array.isArray(v) ? v.filter(isEntry) : []; } catch { cache = []; }
  return cache;
}
function flush() {
  if (pending) { clearTimeout(pending); pending = 0; }
  // no room left: the oldest entries go first
  for (let list = cache ?? []; list.length; list = list.slice(0, list.length >> 1)) try { localStorage.setItem(KEY, JSON.stringify(list)); return; } catch { /* fewer */ }
}
if (typeof addEventListener === 'function') { addEventListener('pagehide', flush); addEventListener('beforeunload', flush); }
export function logRun(...e: RunEntry[]) {
  if (!e.length) return;
  cache = [...e.reverse(), ...runLog()].slice(0, MAX);
  if (!pending) pending = setTimeout(flush, 1500) as unknown as number;
  document.dispatchEvent(new CustomEvent('pdfbrick-runlog'));
}
export function clearRunLog() { cache = []; if (pending) { clearTimeout(pending); pending = 0; } try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } document.dispatchEvent(new CustomEvent('pdfbrick-runlog')); }

/** What a run on a folder did, file by file: what each file made, and how long the bricks worked on it. */
export function logFolder(r: FolderResult, o: Pick<RunEntry, 'flow' | 'source' | 'from' | 'to'>) {
  const at = Date.now(), why = new Map(r.review.flatMap(x => x.files.map(f => [f, x.why] as const))), list: RunEntry[] = [];
  // runs that had stopped part way, finished now, under the workflow that made them
  for (const c of r.recovered) for (const [name, from] of Object.entries(c.from)) list.push({ ...o, at, run: r.run, flow: c.flow || o.flow, file: from.join(', ') || name, ok: true, result: t('Finished after PDFBrick restarted (results were already written)'), outputs: [name], ms: 0 });
  for (const n of r.taken) list.push({ ...o, at, run: r.run, file: n, ok: !why.has(n), result: why.get(n) ?? t('Done'), outputs: r.made[n] ?? [], ms: Math.round(r.ms[n] ?? 0) });
  const notes = [...r.stopped ? [t('Stopped: {why}', { why: r.stopped })] : [], ...r.notes].join('\n');
  if (notes && list.length) list[list.length - 1].notes = notes;
  logRun(...list);
}

/** The log as CSV, for a spreadsheet or an audit folder. */
export function runLogCsv(list = runLog()): string {
  /* (a file named =… or @… is text, not a formula, when a spreadsheet opens it) */
  const q = (s: string | number) => `"${String(s).replace(/^(?=[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`;
  // the column names and words are a report for the person, in the chosen language; times stay ISO for spreadsheets
  return [[t('When'), t('Workflow'), t('File'), t('Result'), t('Details'), t('Made'), t('Seconds'), t('Started by'), t('Folder'), t('Results folder'), t('Run'), t('Notes')].map(h => (/[",]/.test(h) ? q(h) : h)).join(','),
    ...list.map(e => [new Date(e.at).toISOString(), e.flow, e.file, e.ok ? t('Done') : t('Problem'), e.result, e.outputs.join('; '), (e.ms / 1000).toFixed(1), e.source === 'watch' ? t('Watched folder') : t('By hand'), e.from ?? '', e.to ?? '', e.run ?? '', e.notes ?? ''].map(q).join(','))].join('\r\n');
}
