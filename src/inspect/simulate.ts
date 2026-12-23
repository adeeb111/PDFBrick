// The Document Simulator: "what if this line were different?" for any table in a document. It reads how the table
// works: which rows are totals and what each adds up (the lines since the last total, every line, or the section
// totals before it), and which columns are worked out on each line (an amount that is the quantity times the price).
// A change to a line is then carried through: its worked-out cells, then every total that counts it, each written the
// way the table writes its numbers. Nothing here touches the document; the result is a simulation, said to be one.
import { readNumber, sameUnit, ZEROS, type Read } from './amount';
import { TOTAL, takesOff } from './consistency';

const SUB = /^\s*(?:sub-?\s?total|subtotal|sous-total|المجموع\s+الفرعي|উপমোট|小计)/iu;
const GRAND = /^\s*(?:grand\s+total|total\s+général|الإجمالي|সর্বমোট|总计)/iu;
/* what is owed in the end, under a total: a total too when it adds up as one */
const DUE = /^\s*(?:(?:balance|amount|net)\s+(?:due|payable|owing|to\s+pay)|solde(?:\s+(?:dû|à\s+payer))?|net\s+à\s+payer|reste\s+à\s+payer|saldo(?:\s+(?:pendiente|a\s+pagar))?|importe\s+a\s+pagar|المبلغ\s+المستحق|الرصيد\s+المستحق|বাকি|প্রদেয়|应付|余款|尾款)/iu;
/** What a total adds up; -less: with the discounts and payments written without a minus taken off. */
export type Group = 'since' | 'every' | 'totals' | 'since-less' | 'every-less';
export interface Model {
  /** the first line of numbers (1 when the first row is a header) */
  start: number;
  /** total rows: the row, and for each column it has a number in, what it adds up */
  totals: { r: number; label: string; cols: Map<number, Group> }[];
  /** total rows whose own number the lines do not add up to in any of these ways: left as written, and said */
  unsure: { r: number; label: string }[];
  /** columns worked out on each line: column = a × b */
  products: { c: number; a: number; b: number }[];
}
/* (each text read once: a table's cells are looked at many times) */
let read = new Map<string, Read | null>();
const num = (s: string | undefined): Read | null => {
  if (s == null) return null;
  let n = read.get(s);
  if (n === undefined) {
    if (read.size > 50_000) read = new Map();
    n = readNumber(s);
    /* ("HST 13%" and "SKU 123" are words and a number, not an amount in a currency called HST) */
    if (n && /^[A-Z]{3}$/.test(n.unit) && (s.includes('%') || !known(n.unit))) n = null;
    read.set(s, n);
  }
  return n;
};
let names: Intl.DisplayNames | undefined;
const known = (code: string) => (names ??= new Intl.DisplayNames('en', { type: 'currency' })).of(code) !== code;
/** Whether a cell is a number that can be typed over. */
export const isNumber = (s: string) => !!num(s);
/* what a column of amounts, and the two it may be worked out from, are called */
const AMOUNT = /amount|total|cost|value|extended|sum|montant|importe|coste|valor|المبلغ|الإجمالي|القيمة|পরিমাণ|মোট|মূল্য|金额|总价|合计|小计/iu;
const FACTOR = /qty|quantit|units?|count|hours?|days?|price|rate|each|per\b|number|no\.|prix|taux|heures|jours|precio|tarifa|horas|días|cantidad|الكمية|السعر|عدد|ساعات|পরিমাণ|দর|দাম|সংখ্যা|ঘণ্টা|数量|单价|价格|小时/iu;
const close = (x: number, y: number, tol: number) => Math.abs(x - y) <= tol + 1e-9;
/** half the last digit a number is written with: how far off its own rounding lets it be */
const half = (s: string) => { const n = num(s); return n ? 0.5 * Math.pow(10, -n.decimals) * n.scale : 0.5; };

/** How the table works. */
export function model(rows: string[][]): Model {
  const head = rows[0] ?? [];
  const start = rows.length >= 3 && !head.some(c => TOTAL.test(c)) && head.every(c => { const n = num(c); return !n || (Number.isInteger(n.value) && n.value >= 1900 && n.value <= 2100); }) ? 1 : 0;
  const due = dueRows(rows, start), isTotalRow = (r: number) => isTotal(rows[r]) || due.has(r);
  const lines = rows.map((_, r) => r).filter(r => r >= start && !isTotalRow(r));
  const cols = Math.max(0, ...rows.map(r => r.length));
  /* worked-out columns: on every line that has all three, column c is a × b (within c's rounding) */
  const products: Model['products'] = [];
  const numbers = Array.from({ length: cols }, (_, c) => lines.reduce((n, r) => n + (num(rows[r][c]) ? 1 : 0), 0));
  for (let c = 0; c < cols; c++) for (let a = 0; a < cols; a++) for (let b = a + 1; b < cols; b++) {
    if (a === c || b === c || products.some(p => p.c === c)) continue;
    if (numbers[a] < 2 || numbers[b] < 2 || numbers[c] < 2) continue;
    /* a line tells something when neither side is 0 or 1 (2 × 1 = 2 says nothing). Where the header names the columns
       (Qty, Price, Amount) one such line is enough; else it takes three, so columns that happen to multiply are not
       taken for a formula */
    let all = 0, telling = 0, holds = true;
    for (const r of lines) {
      const x = num(rows[r][a]), y = num(rows[r][b]), z = num(rows[r][c]); if (!x || !y || !z) continue;
      if (!close(x.value * y.value, z.value, half(rows[r][c]))) { holds = false; break; }
      all++; if (Math.abs(x.value) !== 1 && Math.abs(y.value) !== 1 && x.value && y.value) telling++;
    }
    const named = start === 1 && AMOUNT.test(head[c] ?? '') && (FACTOR.test(head[a] ?? '') || FACTOR.test(head[b] ?? ''));
    if (holds && all >= 2 && telling >= (named ? 1 : 3)) products.push({ c, a, b });
  }
  /* totals: what each adds up, by trying each in turn as the table is read */
  const totals: Model['totals'] = [], unsure: Model['unsure'] = [];
  const g = groups(rows, start, cols, isTotalRow);
  const units = mixedUnits(rows, start, cols);
  for (const { r, sums } of g) {
    const label = rows[r].find(c => num(c) === null && (TOTAL.test(c) || (due.has(r) && DUE.test(c))))?.trim() ?? '';
    const map = new Map<number, Group>();
    for (let c = 0; c < cols; c++) {
      const v = num(rows[r][c]); if (!v) continue;
      /* amounts in more than one currency or unit are not added: that total is left as written */
      if (units[c]) continue;
      const tol = half(rows[r][c]) * 6;
      const order: Group[] = SUB.test(label) ? ['since', 'since-less'] : GRAND.test(label) ? ['every', 'totals', 'every-less'] : ['since', 'every', 'totals', 'since-less', 'every-less'];
      /* the closest of them, not the first near enough: 100 less a discount of 2 is a total of 98, though 100 is near it */
      let hit: Group | undefined, off = Infinity;
      for (const k of order) { const by = Math.abs(sums[k][c].sum - v.value); if (sums[k][c].n >= 1 && close(sums[k][c].sum, v.value, tol) && by < off - 1e-6) { hit = k; off = by; } }
      /* a total that adds up in none of these ways is left as written, and the window says so: any number put there
         would be a guess */
      if (hit) map.set(c, hit); else if (order.some(k => sums[k][c].n >= 1) && !unsure.some(x => x.r === r)) unsure.push({ r, label });
    }
    totals.push({ r, label, cols: map });
  }
  return { start, totals, unsure, products };
}
const isTotal = (row: string[]) => row.some(c => num(c) === null && TOTAL.test(c));
/** The rows under a total that say what is still owed (Balance due), where their numbers are the lines' less what was paid. */
function dueRows(rows: string[][], start: number): Set<number> {
  const out = new Set<number>(), cols = Math.max(0, ...rows.map(r => r.length)); let total = false;
  for (let r = start; r < rows.length; r++) {
    if (isTotal(rows[r])) { total = true; continue; }
    if (!total || !rows[r].some(c => num(c) === null && DUE.test(c))) continue;
    const at = groups(rows, start, cols, x => isTotal(rows[x]) || out.has(x) || x === r).find(x => x.r === r)!, has = rows[r].map((c, i) => ({ v: num(c), i })).filter(x => x.v);
    if (has.length && has.every(({ v, i }) => [at.sums.every[i], at.sums['every-less'][i]].some(s => s.n && close(s.sum, v!.value, half(rows[r][i]) * 6)))) out.add(r);
  }
  return out;
}

/** Which columns hold amounts in more than one currency or unit ($ and €, % and £). */
export function mixedUnits(rows: string[][], start: number, cols: number): boolean[] {
  return Array.from({ length: cols }, (_, c) => { const seen = new Set<string>(); for (let r = start; r < rows.length; r++) { const u = num(rows[r][c])?.unit; if (u) seen.add(u); } const l = [...seen]; return l.some((u, i) => l.slice(i + 1).some(v => !sameUnit(u, v))); });
}

/** The running sums as the table is read, at each total row. */
function groups(rows: string[][], start: number, cols: number, isTotal: (r: number) => boolean) {
  const zero = () => Array.from({ length: cols }, () => ({ sum: 0, n: 0 }));
  let since = zero(), totals = zero(), less = zero();
  const every = zero(), everyLess = zero(), out: { r: number; sums: Record<Group, { sum: number; n: number }[]> }[] = [];
  for (let r = start; r < rows.length; r++) {
    if (isTotal(r)) {
      out.push({ r, sums: { since: since.map(x => ({ ...x })), every: every.map(x => ({ ...x })), totals: totals.map(x => ({ ...x })), 'since-less': less.map(x => ({ ...x })), 'every-less': everyLess.map(x => ({ ...x })) } });
      const grand = GRAND.test(rows[r].find(c => TOTAL.test(c)) ?? '');
      rows[r].forEach((c, i) => { const v = num(c); if (v && i < cols) { totals[i].sum += v.value; totals[i].n++; } });
      since = zero(); less = zero(); if (grand) totals = zero();
      continue;
    }
    const off = takesOff(rows[r]);
    rows[r].forEach((c, i) => { const v = num(c); if (v && i < cols) { const x = off && v.value > 0 ? -v.value : v.value; less[i].sum += x; less[i].n++; everyLess[i].sum += x; everyLess[i].n++; since[i].sum += v.value; since[i].n++; every[i].sum += v.value; every[i].n++; } });
  }
  return out;
}

/** A number written the way `like` is written: its currency or unit, its separators, its decimals, its sign, its
 *  digits (Arabic, Bengali…) and its grouping (1,23,456 the South Asian way). */
export function formatLike(value: number, like: string): string {
  const n = num(like);
  const m = /\p{Nd}(?:[\p{Nd}.,\u00a0\u202f '’\u066b\u066c]*\p{Nd})?/u.exec(like);
  if (!n || !m) return String(Math.round(value * 100) / 100);
  /* (the sign is written again below, before, after or round it as `like` has it) */
  const pre = like.slice(0, m.index).replace(/[-−(]/g, ''), post = like.slice(m.index + m[0].length).replace(/^\s*[-−]|[-−]\s*$|[)]/g, '');
  const arabic = /[\u066b\u066c]/.test(m[0]);
  const body = m[0].replace(/\u066b/g, '.').replace(/\u066c/g, ','), comma = n.comma && !arabic, dec = comma ? ',' : '.';
  const intPart = body.replace(new RegExp(`\\${dec}\\d+$`), '');
  const group = /[.,\u00a0\u202f '’]/.exec(intPart)?.[0] ?? (/\d{4}/.test(body) ? '' : (comma ? '.' : ','));
  /* grouped the South Asian way when `like` is (1,23,45,678) */
  const lakh = /\d,\d\d,\d{3}$/.test(intPart.replace(/[^\d,]/g, ''));
  const v = Math.abs(value) / n.scale;
  let [int, frac] = v.toFixed(n.decimals).split('.');
  if (group) int = lakh && group === ',' ? int.replace(/(\d)(?=(\d\d)*\d{3}$)/g, '$1,') : int.replace(/\B(?=(\d{3})+(?!\d))/g, () => group);
  let digits = `${int}${frac ? dec + frac : ''}`;
  if (arabic) digits = digits.replace(/[.,]/g, c => (c === '.' ? '\u066b' : '\u066c'));
  /* in the digits `like` uses */
  const c0 = m[0].codePointAt(0)!, zero = ZEROS.find(z => c0 >= z && c0 <= z + 9);
  if (zero !== undefined) digits = digits.replace(/\d/g, d => String.fromCodePoint(zero + Number(d)));
  const out = `${pre}${digits}${post}`;
  /* (a value that rounds to nothing has no sign: not "-$0.00") */
  if (!(value < 0 && /[1-9]/.test(`${int}${frac ?? ''}`))) return out;
  /* "(1,234)", "1,234-" (accounts write the minus after the number too), else "-1,234" */
  const minus = like.includes('−') ? '−' : '-';
  return /^\s*\(/.test(like) ? `(${out})` : /[-−]\s*$/.test(like) ? `${out}${minus}` : `${minus}${out}`;
}

export interface Changed { r: number; c: number; was: string; now: string; why: 'edit' | 'line' | 'total' }
/** The table with the edits (by "row,column") carried through; each cell that changed, and why. */
export function simulate(rows: string[][], edits: Map<string, string>, m: Model = model(rows)): { rows: string[][]; changed: Changed[] } {
  const out = rows.map(r => [...r]), changed: Changed[] = [];
  const set = (r: number, c: number, now: string, why: Changed['why']) => { if (out[r][c] !== now) { if (rows[r][c] !== now) { const was = changed.findIndex(x => x.r === r && x.c === c); if (was >= 0) changed.splice(was, 1); changed.push({ r, c, was: rows[r][c], now, why }); } out[r][c] = now; } };
  for (const [k, v] of edits) { const [r, c] = k.split(',').map(Number); if (out[r] && c < out[r].length) set(r, c, v, 'edit'); }
  const totalRows = new Set(m.totals.map(x => x.r));
  /* worked-out cells of each line whose inputs changed (a cell typed over keeps what was typed) */
  for (let r = m.start; r < out.length; r++) {
    if (totalRows.has(r)) continue;
    for (const p of m.products) {
      if (edits.has(`${r},${p.c}`)) continue;
      const a = num(out[r][p.a]), b = num(out[r][p.b]);
      if (!a || !b || (out[r][p.a] === rows[r][p.a] && out[r][p.b] === rows[r][p.b])) continue;
      set(r, p.c, formatLike(a.value * b.value, rows[r][p.c] || rows[r][p.a]), 'line');
    }
  }
  /* the totals, in order (a grand total counts the section totals worked out before it) */
  const cols = Math.max(0, ...out.map(r => r.length));
  const g = groups(out, m.start, cols, r => totalRows.has(r)), mixed = mixedUnits(out, m.start, cols);
  for (const t of m.totals) {
    const at = g.find(x => x.r === t.r); if (!at) continue;
    for (const [c, k] of t.cols) {
      if (edits.has(`${t.r},${c}`)) continue;
      const s = at.sums[k][c]; if (!s.n || mixed[c]) continue;
      set(t.r, c, formatLike(s.sum, rows[t.r][c]), 'total');
    }
    /* (the rows after it are summed from what this total now says) */
    const again = groups(out, m.start, cols, r => totalRows.has(r));
    g.splice(0, g.length, ...again);
  }
  return { rows: out, changed };
}

/** Where else the document says a number that changed (a summary line "Total due: $1,234.00"), page by page. */
export function mentions(pages: { paras: { text: string }[] }[], changed: Changed[]): { page: number; was: string; now: string; text: string }[] {
  const out: { page: number; was: string; now: string; text: string }[] = [];
  const seen = new Set<string>();
  for (const ch of changed.filter(x => x.why === 'total' && x.was.trim().length >= 2)) {
    const was = ch.was.trim();
    pages.forEach((p, i) => p.paras.forEach(q => {
      /* the whole number, not a part of a longer one (1,234 is not said in 1,234.00 or 11,234) */
      const whole = (at: number) => !/[\d.,]/.test(q.text[at - 1] ?? '') && !/\d/.test(q.text[at + was.length] ?? '') && !/^[.,]\d/.test(q.text.slice(at + was.length, at + was.length + 2));
      let at = q.text.indexOf(was);
      while (at >= 0 && !whole(at)) at = q.text.indexOf(was, at + 1);
      if (at < 0) return;
      const k = `${i}|${q.text}|${was}`; if (seen.has(k)) return; seen.add(k);
      out.push({ page: i + 1, was, now: ch.now.trim(), text: q.text.length > 120 ? `${q.text.slice(0, 117)}…` : q.text });
    }));
  }
  return out;
}

/** The table as spreadsheet cells, with the totals and worked-out columns as formulas, so it keeps working in Sheets. */
export function asFormulas(rows: string[][], m: Model = model(rows)): string[][] {
  const col = (c: number) => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  /* (amounts in several currencies stay as written: as plain numbers they would look as if they could be added) */
  const mixed = mixedUnits(rows, m.start, Math.max(0, ...rows.map(r => r.length)));
  /* a code with zeros in front, and digits past what a number keeps, stay as written; a percentage stays one (but in a
     column that is multiplied, where the table itself counts 5% as 5) */
  const times = new Set(m.products.flatMap(p => [p.a, p.b, p.c]));
  const out = rows.map((r, ri) => r.map((c, i) => { const n = num(c); if (!n || mixed[i]) return c; if (ri >= m.start && (/^0\d+$/.test(c.trim()) || c.replace(/\D/g, '').length > 15)) return `'${c.trim()}`; return `${n.value}${n.unit === '%' && !times.has(i) && !String(n.value).includes('e') ? '%' : ''}`; }));
  const totalRows = m.totals.map(t => t.r);
  for (let r = m.start; r < rows.length; r++) if (!totalRows.includes(r)) for (const p of m.products) if (num(rows[r][p.c]) && num(rows[r][p.a]) && num(rows[r][p.b])) out[r][p.c] = `=${col(p.a)}${r + 1}*${col(p.b)}${r + 1}`;
  /* the lines from..to added up; with -less, those that take something off with a minus */
  const sum = (L: string, c: number, spans: [number, number][], less: boolean) => {
    const plus: string[] = [], minus: string[] = [];
    for (const [a, z] of spans) { let from = a; for (let r = a; r <= z; r++) { if (!(less && takesOff(rows[r]) && (num(rows[r][c])?.value ?? 0) > 0)) continue; if (r > from) plus.push(`${L}${from + 1}:${L}${r}`); minus.push(`${L}${r + 1}`); from = r + 1; } if (z >= from) plus.push(`${L}${from + 1}:${L}${z + 1}`); }
    return plus.length || minus.length ? `=${plus.length ? `SUM(${plus.join(',')})` : ''}${minus.map(x => `-${x}`).join('')}` : '';
  };
  m.totals.forEach((t, i) => {
    const prev = i ? m.totals[i - 1].r : m.start - 1;
    const lastGrand = [...m.totals.slice(0, i)].reverse().find(x => GRAND.test(x.label))?.r ?? m.start - 1;
    for (const [c, k] of t.cols) {
      const L = col(c);
      if (k === 'since' || k === 'since-less') out[t.r][c] = (prev + 2 <= t.r && sum(L, c, [[prev + 1, t.r - 1]], k === 'since-less')) || out[t.r][c];
      else if (k === 'totals') { const sec = m.totals.slice(0, i).filter(x => x.r > lastGrand).map(x => `${L}${x.r + 1}`); if (sec.length) out[t.r][c] = `=${sec.join('+')}`; }
      else { const parts: [number, number][] = []; let from = m.start; for (const x of m.totals.slice(0, i)) { if (x.r > from) parts.push([from, x.r - 1]); from = x.r + 1; } if (t.r > from) parts.push([from, t.r - 1]); out[t.r][c] = sum(L, c, parts, k === 'every-less') || out[t.r][c]; }
    }
  });
  return out;
}

const CURRENCY: Record<string, string | undefined> = { '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR', '৳': 'BDT', Tk: 'BDT', '₩': 'KRW', '₽': 'RUB', '₺': 'TRY', 'US$': 'USD', 'CA$': 'CAD', 'C$': 'CAD', 'A$': 'AUD', 'AU$': 'AUD', $: undefined };
/** How a cell of asFormulas is shown: the amount in its currency, a percentage as one (its total too). */
export function lookOf(rows: string[][], m: Model, r: number, c: number): { fmt: 'currency' | 'percent'; cur?: string } | undefined {
  const cols = Math.max(0, ...rows.map(x => x.length)), u = r >= m.start ? num(rows[r][c])?.unit : '';
  if (!u || mixedUnits(rows, m.start, cols)[c]) return undefined;
  if (u === '%') return m.products.some(p => [p.a, p.b, p.c].includes(c)) ? undefined : { fmt: 'percent' };
  if (Object.hasOwn(CURRENCY, u)) return { fmt: 'currency', ...(CURRENCY[u] ? { cur: CURRENCY[u] } : {}) };
  return /^[A-Z]{3}$/.test(u) ? { fmt: 'currency', cur: u } : undefined;
}

const TAX = /(?<![\p{L}])(?:tax(?:es)?|vat|gst|hst|pst|qst|tva|tps|tvq|iva|mwst|ust|btw)(?![\p{L}])(?![\s-]*(?:free|exempt))|ضريبة|ভ্যাট|增值税|税/iu;
/** Whether the table has a line of tax with its own number: its rate is not worked out, so it stays as printed. */
export const hasTaxLine = (rows: string[][], m: Model): boolean => { const totals = new Set(m.totals.map(x => x.r)); return totals.size > 0 && rows.some((r, i) => i >= m.start && !totals.has(i) && r.some(c => num(c) === null && TAX.test(c)) && r.some(c => num(c))); };
