/* Choosing cells of a project workbook to link to: a live value or chart in Write, or the data a research finding
   rests on. One form: the sheet (workbook › sheet), the cells, and for Write whether it goes in as a value or a chart. */
import type { LiveRef } from '../draw/model';
import { toast } from '../app/dom';
import { t } from '../i18n/i18n';
import { currentProject, liveWhere } from './project';
import { liveAttr, type ChartKind } from './live-text';
import { chartName } from '../office/chart';

export interface Picked { ref: LiveRef; attr: string; where: string }
const KINDS: ChartKind[] = ['bar', 'line', 'hbar', 'stacked', 'area', 'scatter', 'pie'];

/** Reads "B4" or "A1:C6" (null: not cells). */
export function readCells(s: string): LiveRef['range'] | null {
  const m = /^\s*\$?([A-Za-z]{1,3})\$?(\d{1,7})\s*(?::\s*\$?([A-Za-z]{1,3})\$?(\d{1,7}))?\s*$/.exec(s);
  if (!m) return null;
  const col = (x: string) => [...x.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const r = Number(m[2]) - 1, c = col(m[1]), r2 = m[4] ? Number(m[4]) - 1 : r, c2 = m[3] ? col(m[3]) : c;
  if (r < 0 || r2 < 0 || c > 16_383 || c2 > 16_383 || r > 1_048_575 || r2 > 1_048_575) return null;
  return { r: Math.min(r, r2), c: Math.min(c, c2), r2: Math.max(r, r2), c2: Math.max(c, c2) };
}

/** Asks which cells; `charts`: the form also offers a chart of them. Null when cancelled or nothing to link to (said). */
export async function pickCells(title: string, charts: boolean): Promise<(Picked & { chart: boolean }) | null> {
  const p = currentProject(), sheets = (p?.books ?? []).flatMap(b => b.book.filter(s => s.id).map(s => ({ b, s })));
  if (!sheets.length) { toast(t('Keep a workbook in a project first: in Sheets, Save as › Keep in project. Then its cells can be linked here.')); return null; }
  const { askForm } = await import('../app/form');
  const v = await askForm(title, [
    { k: 'select', id: 'sheet', label: t('Sheet'), value: '0', raw: true, options: sheets.map((x, i) => [String(i), `${x.b.name} › ${x.s.name}`]) },
    { k: 'text', id: 'cells', label: t('Cells'), value: 'A1', placeholder: 'B4 or A1:C6', required: true, raw: true },
    ...(charts ? [{ k: 'select' as const, id: 'as', label: t('Put in'), value: 'value', raw: true, options: [['value', t('The value (one cell)')], ...KINDS.map(k => [k, t('Chart: {kind}', { kind: chartName(k) })] as [string, string])] as [string, string][] }] : []),
  ], t('Link'));
  if (!v) return null;
  const x = sheets[Number(v.sheet)] ?? sheets[0], range = readCells(String(v.cells ?? ''));
  if (!range) { toast(t('Type cells like B4, or A1:C6 for a chart.'), 'bad'); return null; }
  const kind = charts && v.as !== 'value' ? KINDS.find(k => k === v.as) : undefined;
  const one = range.r === range.r2 && range.c === range.c2;
  if (kind && one) { toast(t('A chart needs more than one cell: type a range like A1:C6.'), 'bad'); return null; }
  // the value is one cell: a typed range is not cut down to its first cell without a word
  if (charts && !kind && !one) { toast(t('Type cells like B4, or A1:C6 for a chart.'), 'bad'); return null; }
  const ref: LiveRef = { book: x.b.id, sheet: x.s.name, sheetId: x.s.id, range,
    ...(kind ? { chart: { type: kind, title: '', w: 480, h: 280 } } : {}) };
  const attr = liveAttr(ref);
  if (!attr) { toast(t('That sheet cannot be linked to yet. Keep the workbook in the project again, then try.'), 'bad'); return null; }
  return { ref, attr, where: liveWhere(ref), chart: !!kind };
}
