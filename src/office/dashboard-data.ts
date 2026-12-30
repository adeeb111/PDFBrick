// The thinking behind "Dashboard from your data" (dashboard.ts), with no window needed so it can be tested: read a
// table, find the column that holds the main amount, a date column and a column of categories, and work out the
// headline numbers, the amount by month, the amount by category and the five biggest rows. Excel makes people build
// this by hand with pivot tables and charts; here it is one click, and the person changes what they like after.
import { t, tn, locale } from '../i18n/i18n';
import { numberIn } from './formula';
import { TOTAL_ROW, plainTotal } from '../inspect/consistency';
import { amount, localOrder } from '../database/model';

export interface Series { name: string; labels: string[]; values: number[] }
export interface Dash {
  rows: number;
  /** the total row at the end of the table was left out of all of it */
  noTotal?: boolean;
  /** rows and values that are in no sum, said in a few words each */
  said?: string[];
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
 *  so for all of them, and any whose second is (3/14/2026) says month first. Left open, it is this PC's own order. */
function dayFirstIn(vals: string[]): boolean {
  let day = 0, mon = 0;
  for (const v of vals) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}$/.exec(v.trim()); if (m) { if (+m[1] > 12) day++; else if (+m[2] > 12) mon++; } }
  return day === mon ? localOrder() === 'dmy' : day > mon;
}

export interface Totals { /** the rows that add up others, and a note under the last of them */ out: Set<number>; /** how many of them are totals */ n: number; /** the only one is the last row */ atEnd: boolean; /** a row called just Total whose numbers add up to nothing here: it stays */ odd?: string; /** left out though its words may name a record (Total care) */ maybe?: string }
/** The rows (without the heading row) that are totals of others and not records of their own: their words say so, and each
 *  of their numbers is the sum of the rows since the last total, of all rows, or of the totals before it. A category
 *  called "Total Sales" is a record. */
export function totalRows(rows: string[][], num: (r: string[], c: number) => number | null | undefined): Totals {
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0), zero = () => Array.from({ length: width }, () => ({ s: 0, n: 0 }));
  let since = zero(), totals = zero(), from = 0, last = -1, odd: string | undefined, maybe: string | undefined;
  const every = zero(), out = new Set<number>(), add = (to: { s: number; n: number }[], r: string[]) => { for (let c = 0; c < r.length; c++) { const v = num(r, c); if (typeof v === 'number') { to[c].s += v; to[c].n++; } } };
  rows.forEach((r, i) => {
    const at = r.findIndex((v, c) => !!v.trim() && TOTAL_ROW.test(v) && typeof num(r, c) !== 'number');
    const vals = at < 0 ? [] : r.map((_, c) => ({ c, v: c === at ? null : num(r, c) })).filter((x): x is { c: number; v: number } => typeof x.v === 'number');
    if (vals.length) {
      const near = (x: { s: number; n: number }, v: number) => Math.abs(x.s - v) <= Math.max(0.0051, Math.abs(v) * 1e-9), fits = [since, every, totals].map(g => vals.every(({ c, v }) => near(g[c], v)));
      const which = vals.every(({ c, v }) => [since, every, totals].some(g => near(g[c], v))) && vals.some(x => x.v) && vals.some(({ c }) => every[c].n);
      /* a total of one row says little, unless it is called just Total, or by a word of that row (Subtotal North) */
      const rest = r[at].replace(TOTAL_ROW, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').toLowerCase(), many = vals.some(({ c, v }) => v && every[c].n > 1);
      const group = rows.slice(from, i).some(x => x.some(v => v.trim().toLowerCase() === rest));
      if (which && (many || !rest || group)) {
        if (rest && !group && !plainTotal(r[at])) maybe ??= r[at].trim();
        out.add(i); last = i;
        if (fits[0] && since.some(x => x.n)) add(totals, r); else totals = zero();
        since = zero(); from = i + 1; return;
      }
      if (!rest) odd ??= r[at].trim();
    }
    add(since, r); add(every, r);
  });
  const n = out.size, atEnd = n === 1 && last === rows.length - 1;
  /* (a line of words under the last total, "Prepared by the office", is no record either) */
  if (n) for (let i = last + 1; i < rows.length; i++) if (rows[i].filter(v => v.trim()).length <= 1 && rows[i].every((_, c) => typeof num(rows[i], c) !== 'number')) out.add(i);
  return { out, n, atEnd, ...(odd ? { odd } : {}), ...(maybe ? { maybe } : {}) };
}
/** What a chart or a number made without some rows or values says of them, in a few words each. */
export function leftOut(x: Totals, unread: string[] = []): string[] {
  return [
    ...(x.maybe && x.n === 1 ? [] : x.atEnd ? [t('The total row at the end is not counted.')] : x.n ? [tn(x.n, '{n} total row is not counted.', '{n} total rows are not counted.')] : []),
    ...(x.maybe ? [t('The row {label} is taken for a total, so it is not counted.', { label: x.maybe })] : []),
    ...(x.odd ? [t('The row {label} adds up to nothing here, so it is counted.', { label: x.odd })] : []),
    ...(unread.length ? [tn(unread.length, '{n} value could not be read, so it is not counted: {value}.', '{n} values could not be read, so they are not counted: {value}…', { value: unread[0].slice(0, 20) })] : []),
  ];
}
/** The filled cells of a column of amounts that hold digits and are no number ("1.5k"): in no sum. */
export const unreadIn = (cells: string[], ok: (i: number) => boolean): string[] => cells.map(v => v.trim()).filter((v, i) => /\d/.test(v) && !ok(i));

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

const BALANCE = /balance|solde|saldo|kontostand|running|cumulat|رصيد|ব্যালেন্স|ব্যালান্স|স্থিতি|余额|結餘|结余|残高/i;
/** `cur`: the currency of each cell, where its format says one. */
export function analyse(shown: string[][], comma = (1.5).toLocaleString(locale()).includes(','), num?: (number | undefined)[][], cur?: (string | undefined)[][]): Dash | { error: string } {
  /* (a percentage is added up as the figure shown: 12% counts 12) */
  const toNum = (v: string) => numberIn(v.replace(/%\s*$/, ''), comma);
  const own = new Map<string[], (number | undefined)[] | undefined>(), said = new Map<string[], (string | undefined)[] | undefined>();
  const rows = shown.map((r, i) => { const row = r.map(c => (c ?? '').toString()); own.set(row, num?.[i]); said.set(row, cur?.[i]); return row; }).filter(r => r.some(c => c.trim()));
  if (rows.length < 3) return { error: t('There need to be a heading row and at least two rows of data.') };
  const head = rows[0].map((h, i) => h.trim() || t('Column {n}', { n: i + 1 })), data = rows.slice(1);
  const numAt = (r: string[], c: number) => (/%\s*$/.test(r[c] ?? '') ? undefined : own.get(r)?.[c]) ?? toNum(r[c] ?? '');
  const sums = totalRows(data, numAt), noTotal = sums.atEnd; for (const i of [...sums.out].reverse()) data.splice(i, 1);
  const col = (i: number) => data.map(r => r[i] ?? '');
  const filled = (i: number) => col(i).filter(v => v.trim());
  const share = (i: number, ok: (v: string) => boolean) => { const f = filled(i); return f.length ? f.filter(ok).length / f.length : 0; };
  const idLike = (h: string) => /(^|\s|_)(id|no|number|#|code|zip|postal|phone|year)$/i.test(h.trim());
  const dateHead = (h: string) => /date|month|day|period|time|when/i.test(h);

  const dateCol = head.findIndex((h, i) => share(i, v => !!month(v, dateHead(h))) >= 0.7 && (dateHead(h) || share(i, v => toNum(v) === null) > 0.5));
  const numbers = head.map((_h, i) => i).filter(i => i !== dateCol && !idLike(head[i]) && share(i, v => toNum(v) !== null) >= 0.7 && filled(i).length >= 2);
  /* a running balance (each line's is the one before it, more or less that line's amount) is no amount to add up. Its
     heading has to say so too: sales beside their change from the month before run the same way */
  const near = (a: number, b: number) => Math.abs(a - b) < 0.0051;
  const runs = (i: number) => {
    const others = numbers.filter(o => o !== i); if (!BALANCE.test(head[i]) || !others.length || data.length < 4) return false;
    const by = (line: 0 | 1) => { let n = 0, ok = 0; for (let k = 1; k < data.length; k++) { const a = numAt(data[k - 1], i), b = numAt(data[k], i); if (typeof a !== 'number' || typeof b !== 'number') continue; n++; if (!near(a, b) && others.some(o => { const v = numAt(data[k - line], o); return typeof v === 'number' && near(Math.abs(v), Math.abs(b - a)); })) ok++; } return n >= 3 && ok >= n * 0.8; };
    return by(0) || by(1);
  };
  const nums = numbers.filter(i => !runs(i));
  if (!nums.length) return { error: t('No column of numbers was found to add up.') };
  /* an amount before a price, and a price before a quantity: with all three, the amount is the one to add up */
  const each = (h: string) => /\bunit\b|\bper\b|\beach\b|\brate\b|price|%|prix unitaire|\btaux\b|precio|einzelpreis/i.test(h);
  const prefer: ((h: string) => boolean)[] = [h => !each(h) && /amount|total|revenue|sales|income|cost|spend|expense|value|profit|paid|balance/i.test(h), h => /^\s*price\b/i.test(h), h => /qty|quantity|hours/i.test(h), h => !each(h)];
  const main = prefer.map(p => nums.find(i => p(head[i]))).find(i => i !== undefined) ?? nums[0];
  const lost = unreadIn(col(main), i => typeof numAt(data[i], main) === 'number'), said0 = leftOut(sums, lost), notes = said0.length ? { said: said0 } : {};
  const texts = head.map((_h, i) => i).filter(i => i !== dateCol && !numbers.includes(i) && filled(i).length >= 2);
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
    return { rows: data.length, ...(noTotal ? { noTotal } : {}), ...notes, amount: head[main], money, cur: '', mixed: names, top, topBy: t('Currency'),
      kpis: [...top.slice(0, 3).map(x => ({ label: `${t('Total {column}', { column: head[main].toLowerCase() })} (${x.label.replace(/^\((.*)\)$/, '$1')})`, value: x.value, money: x.money })), kpis[1]] };
  }
  const other = nums.find(i => i !== main && !each(head[i]));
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
  const top = data.filter(r => typeof numAt(r, main) === 'number').sort((a, b) => val(b, main) - val(a, main)).slice(0, 5)
    .map(r => ({ label: (nameCol !== undefined ? r[nameCol] : '')?.trim() || (dateCol >= 0 ? r[dateCol] : '') || '—', value: val(r, main) }));
  return { rows: data.length, ...(noTotal ? { noTotal } : {}), ...notes, amount: head[main], money, cur: sign, kpis, byMonth, ...(noDate ? { noDate } : {}), byCat, byCat2, catName: cats[0] !== undefined ? head[cats[0]] : undefined, cat2Name: cats[1] !== undefined ? head[cats[1]] : undefined, top, topBy: nameCol !== undefined ? head[nameCol] : '' };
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
