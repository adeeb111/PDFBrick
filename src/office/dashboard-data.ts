// The thinking behind "Dashboard from your data" (dashboard.ts), with no window needed so it can be tested: read a
// table, find the column that holds the main amount, a date column and a column of categories, and work out the
// headline numbers, the amount by month, the amount by category and the five biggest rows. Excel makes people build
// this by hand with pivot tables and charts; here it is one click, and the person changes what they like after.
import { t, locale } from '../i18n/i18n';
import { numberIn } from './formula';
import { TOTAL } from '../inspect/consistency';
import { amount } from '../database/model';

export interface Series { name: string; labels: string[]; values: number[] }
export interface Dash {
  rows: number;
  /** the total row at the end of the table was left out of all of it */
  noTotal?: boolean;
  amount: string;                                   /* the main amount's column name */
  money: boolean;                                   /* its values carried a currency sign */
  cur: string;                                      /* that sign ($, €, £…), or '' */
  kpis: { label: string; value: number; money?: string | boolean; count?: boolean }[];
  noDate?: number;                                  /* rows with an amount but no date, so not in byMonth */
  byMonth?: Series; byCat?: Series; byCat2?: Series;
  catName?: string; cat2Name?: string;
  /** the currencies the amount is written in, when there are several: a total for each, and no average or chart */
  mixed?: string[];
  top: { label: string; value: number; money?: string }[];
  topBy: string;                                    /* the column the top rows are named by */
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A date as year and month, from 2026-03-14, 2026/03, 14/03/2026, 3/14/2026, Mar 2026 or an Excel day number.
 *  dayFirst: the column writes the day before the month (decided once for the whole column, see dayFirstIn). */
function month(v: string, excelHeader: boolean, dayFirst = false): [number, number] | null {
  const t = v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?(?:[ T].*)?$/.exec(t);
  /* (a month past 12, or 0, is not a date) */
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? [+m[1], +m[2]] : null;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (m) { const a = +m[1], b = +m[2], mo = a > 12 || (dayFirst && b <= 12) ? b : a; return mo >= 1 && mo <= 12 ? [+m[3], mo] : null; }
  m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{4})$/.exec(t);
  if (m) { const k = MONTHS.findIndex(x => x.toLowerCase() === m![1].toLowerCase()); return k >= 0 ? [+m[2], k + 1] : null; }
  if (excelHeader && /^\d{5}(\.\d+)?$/.test(t)) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 86400000); return [d.getUTCFullYear(), d.getUTCMonth() + 1]; }
  return null;
}

/** Whether a column of dates like 03/04/2026 is day first: any date whose first number is over 12 (14/03/2026) says
 *  so for all of them, and any whose second is (3/14/2026) says month first. Left open, month first is kept. */
function dayFirstIn(vals: string[]): boolean {
  let day = 0, mon = 0;
  for (const v of vals) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}$/.exec(v.trim()); if (m) { if (+m[1] > 12) day++; else if (+m[2] > 12) mon++; } }
  return day > mon;
}

/** Whether the last of these rows (without the heading row) is their total and not one more record: its first words say
 *  so, and each of its numbers is the sum of the numbers above it. A category called "Total Sales" is a record. */
export function endsInTotal(rows: string[][], num: (r: string[], c: number) => number | null | undefined): boolean {
  const last = rows[rows.length - 1], at = last?.findIndex(v => v.trim()) ?? -1;
  if (rows.length < 3 || at < 0 || !TOTAL.test(last[at]) || typeof num(last, at) === 'number') return false;
  let sums = 0;
  for (let c = 0; c < last.length; c++) {
    const v = num(last, c); if (typeof v !== 'number') continue;
    let sum = 0; for (let r = 0; r < rows.length - 1; r++) sum += num(rows[r], c) ?? 0;
    if (Math.abs(sum - v) > Math.max(0.0051, Math.abs(v) * 1e-9)) return false;
    if (v) sums++;
  }
  return sums > 0;
}

/** `num`: a cell's own number where it has one (what is shown may be read as another: 0.125 where the comma is the decimal
 *  mark). `comma`: the values are written with a decimal comma (they are shown as the person's language writes numbers). */
const SIGN: Record<string, string> = { EUR: '€', GBP: '£', JPY: '¥', CNY: '¥', INR: '₹', BDT: '৳', KRW: '₩', RUB: '₽' };
/** A currency as it stands before an amount: €, $, or its code (CHF ). Codes that share a sign keep the code. */
export const signFor = (unit: string, all: string[] = [unit]): string => { const s = SIGN[unit]; return s && !all.some(u => u !== unit && (SIGN[u] ?? u) === s) ? s : /^[A-Z]{3}$/.test(unit) ? `${unit} ` : unit; };
/** The currencies among these units. A bare $ is the one dollar named beside it (USD and $ in one column). */
export function currencies(units: string[]): { all: string[]; of: (u: string) => string } {
  const all = [...new Set(units.filter(u => u && u !== '%'))], dollars = all.filter(u => /^(USD|CAD|AUD|NZD|HKD|SGD|MXN)$/.test(u));
  const one = all.includes('$') && dollars.length === 1 ? dollars[0] : '';
  return { all: one ? all.filter(u => u !== '$') : all, of: u => (one && u === '$' ? one : u) };
}

/** `cur`: the currency of each cell, where its format says one. */
export function analyse(shown: string[][], comma = (1.5).toLocaleString(locale()).includes(','), num?: (number | undefined)[][], cur?: (string | undefined)[][]): Dash | { error: string } {
  /* (a percentage is added up as the figure shown: 12% counts 12) */
  const toNum = (v: string) => numberIn(v.replace(/%\s*$/, ''), comma);
  const own = new Map<string[], (number | undefined)[] | undefined>(), said = new Map<string[], (string | undefined)[] | undefined>();
  const rows = shown.map((r, i) => { const row = r.map(c => (c ?? '').toString()); own.set(row, num?.[i]); said.set(row, cur?.[i]); return row; }).filter(r => r.some(c => c.trim()));
  if (rows.length < 3) return { error: t('There need to be a heading row and at least two rows of data.') };
  const head = rows[0].map((h, i) => h.trim() || t('Column {n}', { n: i + 1 })), data = rows.slice(1);
  const numAt = (r: string[], c: number) => (/%\s*$/.test(r[c] ?? '') ? undefined : own.get(r)?.[c]) ?? toNum(r[c] ?? '');
  const noTotal = endsInTotal(data, numAt); if (noTotal) data.pop();
  const col = (i: number) => data.map(r => r[i] ?? '');
  const filled = (i: number) => col(i).filter(v => v.trim());
  const share = (i: number, ok: (v: string) => boolean) => { const f = filled(i); return f.length ? f.filter(ok).length / f.length : 0; };
  const idLike = (h: string) => /(^|\s|_)(id|no|number|#|code|zip|postal|phone|year)$/i.test(h.trim());
  const dateHead = (h: string) => /date|month|day|period|time|when/i.test(h);

  const dateCol = head.findIndex((h, i) => share(i, v => !!month(v, dateHead(h))) >= 0.7 && (dateHead(h) || share(i, v => toNum(v) === null) > 0.5));
  const nums = head.map((_h, i) => i).filter(i => i !== dateCol && !idLike(head[i]) && share(i, v => toNum(v) !== null) >= 0.7 && filled(i).length >= 2);
  if (!nums.length) return { error: t('No column of numbers was found to add up.') };
  const prefer = /amount|total|revenue|sales|income|cost|spend|expense|price|value|profit|paid|balance|qty|quantity|hours/i;
  const main = nums.find(i => prefer.test(head[i])) ?? nums[0];
  const texts = head.map((_h, i) => i).filter(i => i !== dateCol && !nums.includes(i) && filled(i).length >= 2);
  const distinct = (i: number) => new Set(filled(i).map(v => v.trim().toLowerCase())).size;
  // a category repeats: fewer kinds than rows, more than one kind
  const cats = texts.filter(i => { const d = distinct(i); return d >= 2 && d <= Math.max(2, Math.min(40, filled(i).length * 0.8)); }).sort((a, b) => distinct(a) - distinct(b));
  const val = (r: string[], i: number) => numAt(r, i) ?? 0;
  // the currencies a column is in (a column in euros shows €, never $)
  const unitAt = (r: string[], i: number) => said.get(r)?.[i] ?? amount(r[i] ?? '')?.unit ?? '';
  const moneyIn = (i: number) => currencies(data.map(r => unitAt(r, i))), signOf = (i: number) => { const { all } = moneyIn(i); return all.length === 1 ? signFor(all[0]) : ''; };
  const inMain = moneyIn(main), sign = signOf(main), money = inMain.all.length > 0;

  const sum = (i: number) => data.reduce((t, r) => t + val(r, i), 0);
  const kpis: Dash['kpis'] = [{ label: t('Total {column}', { column: head[main].toLowerCase() }), value: sum(main), money: sign }, { label: t('Rows'), value: data.length, count: true }];
  kpis.push({ label: t('Average {column}', { column: head[main].toLowerCase() }), value: sum(main) / Math.max(1, data.filter(r => own.get(r)?.[main] !== undefined || toNum(r[main] ?? '') !== null).length), money: sign });
  if (inMain.all.length > 1) {
    /* several currencies: they are never added together, so a total for each, and nothing made from all of them */
    const each = new Map<string, number>(); for (const r of data) if (typeof numAt(r, main) === 'number') { const u = inMain.of(unitAt(r, main)); each.set(u, (each.get(u) ?? 0) + val(r, main)); }
    const units = [...each.keys()].filter(Boolean), names = units.map(u => signFor(u, units).trim()), list = [...units, ...(each.has('') ? [''] : [])];
    const top = list.map(u => ({ label: u ? signFor(u, units).trim() : t('(blank)'), value: each.get(u)!, money: u ? signFor(u, units) : '' }));
    return { rows: data.length, ...(noTotal ? { noTotal } : {}), amount: head[main], money, cur: '', mixed: names, top, topBy: t('Currency'),
      kpis: [...top.slice(0, 3).map(x => ({ label: `${t('Total {column}', { column: head[main].toLowerCase() })} (${x.label.replace(/^\((.*)\)$/, '$1')})`, value: x.value, money: x.money })), kpis[1]] };
  }
  const other = nums.find(i => i !== main);
  if (other !== undefined && moneyIn(other).all.length < 2) kpis.push({ label: t('Total {column}', { column: head[other].toLowerCase() }), value: sum(other), money: signOf(other) });
  else if (cats[0] !== undefined) kpis.push({ label: t('{column} (kinds)', { column: head[cats[0]] }), value: distinct(cats[0]), count: true });

  const group = (i: number, limit = 8): Series => {
    const m = new Map<string, { label: string; v: number }>();
    for (const r of data) { const k = (r[i] ?? '').trim() || t('(blank)'); if (!(r[i] ?? '').trim() && !val(r, main)) continue; const e = m.get(k.toLowerCase()) ?? { label: k, v: 0 }; e.v += val(r, main); m.set(k.toLowerCase(), e); }
    const all = [...m.values()].sort((a, b) => b.v - a.v);
    const keep = all.slice(0, limit), rest = all.slice(limit).reduce((t, e) => t + e.v, 0);
    if (all.length > limit) keep.push({ label: t('Other'), v: rest });
    return { name: head[main], labels: keep.map(e => e.label), values: keep.map(e => Math.round(e.v * 100) / 100) };
  };

  let byMonth: Series | undefined, noDate = 0;
  if (dateCol >= 0) {
    const m = new Map<string, number>(), dayFirst = dayFirstIn(col(dateCol));
    for (const r of data) { const ym = month(r[dateCol] ?? '', dateHead(head[dateCol]), dayFirst); if (ym) { const k = `${ym[0]}-${String(ym[1]).padStart(2, '0')}`; m.set(k, (m.get(k) ?? 0) + val(r, main)); } else if (val(r, main)) noDate++; }
    // every month is charted (the line chart thins its labels), so the chart covers the same rows as the totals
    const keys = [...m.keys()].sort();
    if (keys.length >= 2) byMonth = { name: head[main], labels: keys.map(k => `${MONTHS[+k.slice(5) - 1]} ${k.slice(2, 4)}`), values: keys.map(k => Math.round(m.get(k)! * 100) / 100) };
  }
  const byCat = cats[0] !== undefined ? group(cats[0]) : undefined;
  const byCat2 = cats[1] !== undefined ? group(cats[1], 6) : undefined;

  const nameCol = texts.find(i => !cats.includes(i)) ?? cats[cats.length - 1] ?? texts[0];
  const top = [...data].sort((a, b) => val(b, main) - val(a, main)).slice(0, 5)
    .map(r => ({ label: (nameCol !== undefined ? r[nameCol] : '')?.trim() || (dateCol >= 0 ? r[dateCol] : '') || '—', value: val(r, main) }));
  return { rows: data.length, ...(noTotal ? { noTotal } : {}), amount: head[main], money, cur: sign, kpis, byMonth, ...(noDate ? { noDate } : {}), byCat, byCat2, catName: cats[0] !== undefined ? head[cats[0]] : undefined, cat2Name: cats[1] !== undefined ? head[cats[1]] : undefined, top, topBy: nameCol !== undefined ? head[nameCol] : '' };
}

/** 1234567.8 as "1.23M", 12345 as "12,345", with the currency sign when the column had one (money: that sign, or
 *  true for $). */
export function compact(v: number, money: string | boolean = false, count = false): string {
  const sign = v < 0 ? '-' : '', a = Math.abs(v), cur = typeof money === 'string' ? money : money ? '$' : '';
  /* digits and separators as the chosen language writes them (12,345 in English, 12 345 in French) */
  const loc = locale();
  /* millions and thousands shortened the language's way too (1.23M, 1,23 M, 1.23 مليون, 123.46万), not with a Latin M */
  const short = (d: number) => new Intl.NumberFormat(loc, { notation: 'compact', minimumFractionDigits: d, maximumFractionDigits: d }).format(a);
  if (count) return `${sign}${Math.round(a).toLocaleString(loc)}`;
  if (a >= 1e6) return `${sign}${cur}${short(a >= 1e7 ? 1 : 2)}`;
  if (a >= 1e5) return `${sign}${cur}${short(0)}`;
  return `${sign}${cur}${a.toLocaleString(loc, { maximumFractionDigits: a < 100 ? 2 : 0 })}`;
}
