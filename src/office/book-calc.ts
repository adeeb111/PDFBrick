// A workbook worked out outside its grid, for everything that reads one (PDF and Word output, mail merge, charts,
// dashboards, live values, Collect, Database): one calculator with all that Sheets knows (Excel's tables and names,
// answers that spill, merged cells, formats), and a cell's text as Sheets shows it.
import { locale } from '../i18n/i18n';
import { Calc, cellFmt, dataText, Err, formatText, literal, show, type Val } from './formula';
import { formulaCells, key, tableSheet, unkey, used, type Sheet, type Style } from './sheet-io';
import { boxOf, structured } from './sheet-table';

/** Whether a cell is part of merged cells (a spilled answer cannot fill it). */
const inMerge = (s: Sheet | undefined, r: number, c: number) => !!s?.merges?.some(m => {
  const x = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(m); if (!x) return false;
  const cn = (q: string) => [...q].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  return r >= Number(x[2]) - 1 && r <= Number(x[4]) - 1 && c >= cn(x[1]) && c <= cn(x[3]);
});

/** Whether a row is hidden (all) or filtered out: hidden inside the sheet's filter range or one of its tables. */
const hiddenSets = new WeakMap<number[], Set<number>>();
const isHidden = (s: Sheet | undefined, r: number, all: boolean): boolean => {
  const list = s?.hiddenRows; if (!s || !list?.length) return false;
  let set = hiddenSets.get(list); if (!set) hiddenSets.set(list, (set = new Set(list)));
  if (!set.has(r)) return false;
  if (all) return true;
  return [s.filter?.ref, ...(s.tables ?? []).map(t => t.ref)].some(ref => { const b = ref ? boxOf(ref) : null; return !!b && r > b.r1 && r <= b.r2; });
};

/** The calculator of a workbook. `book` is asked each time, so Sheets can change or replace its sheets. */
export function bookCalc(book: () => Sheet[]): Calc {
  const at = (n: string) => book().find(b => b.name === n), raw = (n: string, r: number, c: number) => at(n)?.cells.get(key(r, c)) ?? '';
  return new Calc({
    raw, sheets: () => book().map(b => b.name), formulas: n => formulaCells(at(n)), names: n => at(n)?.names,
    taken: (n, r, c) => inMerge(at(n), r, c),
    hidden: (n, r, all) => isHidden(at(n), r, all),
    extent: n => { const s = at(n); return s ? used(s) : { rows: 0, cols: 0 }; },
    plain: (f, n, r, c) => structured(f, book().flatMap(b => (b.tables ?? []).map(t => ({ sheet: b.name, t }))), { sheet: n, r, c }, raw),
    text: (n, r, c) => at(n)?.styles.get(key(r, c))?.fmt === 'text', fmt: (n, r, c) => at(n)?.styles.get(key(r, c))?.fmt,
  });
}

/* Excel's own number format, kept from the file while the cell's format was not changed here: a number shown as
   Excel shows it (#,##0 with no decimals, 0.0, 0% whole, accounting brackets). Dates and times of day keep the app's way. */
const BUILTIN: Record<number, string> = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;(#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;(#,##0.00)', 46: '[h]:mm:ss', 48: '##0.0E+0' };
export function xlShow(v: Val, st: Style | undefined, fill = false): string | undefined {
  if (typeof v !== 'number' || !st?.xl || st.xl.fmt !== st.fmt || st.fmt === 'date') return undefined;
  const b = /^builtin:(\d+)$/.exec(st.xl.code), code = b ? BUILTIN[Number(b[1])] : st.xl.code;
  /* hours counted on past a day, a timesheet's total: [h]:mm shows 26:30, where the time of day would be 2:30 */
  if (st.fmt === 'time') return v >= 0 && code && /\[(h+|m+|s+)\]/i.test(code.replace(/"[^"]*"|\\./g, '')) ? formatText(v, code) : undefined;
  /* an amount in a currency with its own number of decimals */
  const money = code && st.fmt === 'currency' && st.cur && /^#,##0(?:\.(0+))? \[\$[A-Z]{3}\]$/.exec(code);
  if (money && money[1]?.length !== 2) { const n = money[1]?.length ?? 0; try { return v.toLocaleString(locale(), { style: 'currency', currency: st.cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: n, maximumFractionDigits: n }); } catch { return undefined; } }
  if (!code || /\[\$/.test(code) || /[dmyhs]/i.test(code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '')) || /\?\/\?|#\/#/.test(code)) return undefined;
  try { return formatText(v, code, fill); } catch { return undefined; }
}

/** A cell's text as Sheets shows it. */
export function shownText(calc: Calc, s: Sheet, r: number, c: number): string {
  if (!s.cells.get(key(r, c)) && !calc.spilled(s.name, r, c)) return '';
  const st = s.styles.get(key(r, c)), v = calc.value(s.name, r, c);
  return xlShow(v, st) ?? show(v, calc.fmtAt(s.name, r, c, st?.fmt), st?.cur);
}

/** How far a sheet's values reach, with the cells its answers spill into (empty cells that only have a format are not
 *  counted: a whole column of them is a million rows). */
export function filled(calc: Calc, s: Sheet): { rows: number; cols: number } {
  let rows = 0, cols = 0;
  const reach = (r: number, c: number) => { if (r >= rows) rows = r + 1; if (c >= cols) cols = c + 1; };
  for (const [k, v] of s.cells) if (v) reach(...unkey(k));
  for (const [r, c] of calc.spillCells(s.name)) reach(r, c);
  return { rows, cols };
}

/** A workbook's sheets, each a table of values to work with: a formula worked out, a date or a percentage as it is
 *  shown, anything typed as it was typed (an invoice number 0042 stays 0042). `all`: a sheet's rows and columns, when
 *  it has more than `max`. `write`: how a worked-out cell is written; dataText for numbers that are worked on. */
export function gridsOf(book: Sheet[], max = { rows: 20_000, cols: 200 }, write: typeof dataText = show): { rows: string[][]; name: string; all?: { rows: number; cols: number } }[] {
  const calc = bookCalc(() => book);
  return book.map(sh => {
    const u = filled(calc, sh), rows = Math.min(u.rows, max.rows), cols = Math.min(u.cols, max.cols), spills = new Set(calc.spillCells(sh.name).map(([r, c]) => key(r, c)));
    const cell = (r: number, c: number) => {
      const k = key(r, c), raw = sh.cells.get(k);
      if (raw === undefined) return spills.has(k) ? write(calc.value(sh.name, r, c), calc.fmtAt(sh.name, r, c, sh.styles.get(k)?.fmt), sh.styles.get(k)?.cur) : '';
      const fmt = sh.styles.get(k)?.fmt;
      if (!raw.startsWith('=') && (!fmt || fmt === 'general' || fmt === 'text' || fmt === 'number')) return raw.replace(/^'/, '');
      const v = calc.value(sh.name, r, c);
      return (fmt === 'time' ? xlShow(v, sh.styles.get(k)) : undefined) ?? write(v, cellFmt(raw, fmt), sh.styles.get(k)?.cur);
    };
    return { name: sh.name, rows: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_x, c) => cell(r, c))), ...(u.rows > rows || u.cols > cols ? { all: u } : {}) };
  });
}

/* a combined cell that needs its format carries it in front, between two of these (no cell's own text has one) */
const MARK = '\u0001';
/** The first sheet of a workbook as rows to put together with other files' (Combine files): formulas worked out with the
 *  whole workbook, an error as its code and not as an empty cell, numbers whole (1/3 stays 0.333…), dates as dates; an
 *  amount keeps its currency, and text that would read as a number (the code 00123) stays text. `head`: the first row
 *  names the columns. */
export function rowsToCombine(book: Sheet[], head: boolean, max = 200_000): { rows: string[][]; cut: boolean } {
  const calc = bookCalc(() => book), sh = book[0], u = filled(calc, sh);
  const cell = (r: number, c: number): string => {
    if (!sh.cells.has(key(r, c)) && !calc.spilled(sh.name, r, c)) return '';
    const v = calc.value(sh.name, r, c), st = sh.styles.get(key(r, c)), fmt = calc.fmtAt(sh.name, r, c, st?.fmt);
    if (v instanceof Err) return v.code;
    if (typeof v === 'string') return v && !(head && r === 0) && (typeof literal(v) !== 'string' || /^['=+\-@]/.test(v)) ? `${MARK}text${MARK}${v}` : v;
    if (typeof v !== 'number') return show(v);
    if (fmt === 'date') return show(v, 'date');
    return !(head && r === 0) && (fmt === 'currency' || fmt === 'percent') ? `${MARK}${fmt}${fmt === 'currency' && st?.cur ? `:${st.cur}` : ''}${MARK}${v}` : String(v);
  };
  return { rows: Array.from({ length: Math.min(u.rows, max) }, (_, r) => Array.from({ length: u.cols }, (_x, c) => cell(r, c))), cut: u.rows > max };
}
/** Combined rows as a sheet: each amount in its currency, codes and text that starts with = as text. */
export function combinedSheet(rows: string[][], name: string): Sheet {
  const looks: [string, string, string][] = [];
  const plain = rows.map((row, r) => row.map((v, c) => { if (!v.startsWith(MARK)) return v; const [, look, own] = v.split(MARK); looks.push([key(r, c), look, own]); return ''; }));
  const s = tableSheet({ rows: plain, text: [] }, name);
  plain.forEach((row, r) => row.forEach((v, c) => { if (/^[+\-@]/.test(v) && typeof literal(v) !== 'number') s.styles.set(key(r, c), { fmt: 'text' }); }));
  for (const [k, look, own] of looks) { const [fmt, cur] = look.split(':'); s.cells.set(k, own); s.styles.set(k, { fmt: fmt as 'text' | 'currency' | 'percent', ...(cur ? { cur } : {}) }); }
  delete s.was;
  return s;
}
