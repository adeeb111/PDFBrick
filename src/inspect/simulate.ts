// The Document Simulator: "what if this line were different?" for any table in a document. It reads how the table
// works: which rows are totals and what each adds up (the lines since the last total, every line, or the section
// totals before it), and which columns are worked out on each line (an amount that is the quantity times the price).
// A change to a line is then carried through: its worked-out cells, then every total that counts it, each written the
// way the table writes its numbers. Nothing here touches the document; the result is a simulation, said to be one.
import { readNumber, sameUnit, type Read } from './amount';
import { TOTAL } from './consistency';

const SUB = /^\s*(?:sub-?\s?total|subtotal|sous-total|المجموع\s+الفرعي|উপমোট|小计)/iu;
const GRAND = /^\s*(?:grand\s+total|total\s+général|الإجمالي|সর্বমোট|总计)/iu;
export type Group = 'since' | 'every' | 'totals';
export interface Model {
  /** the first line of numbers (1 when the first row is a header) */
  start: number;
  /** total rows: the row, and for each column it has a number in, what it adds up */
  totals: { r: number; label: string; cols: Map<number, Group> }[];
  /** columns worked out on each line: column = a × b */
  products: { c: number; a: number; b: number }[];
}
/* (each text read once: a table's cells are looked at many times) */
let read = new Map<string, Read | null>();
const num = (s: string | undefined): Read | null => {
  if (s == null) return null;
  let n = read.get(s);
  if (n === undefined) { if (read.size > 50_000) read = new Map(); n = readNumber(s); read.set(s, n); }
  return n;
};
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
  const isTotalRow = (r: number) => rows[r].some(c => num(c) === null && TOTAL.test(c));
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
  const totals: Model['totals'] = [];
  const g = groups(rows, start, cols, isTotalRow);
  const units = mixedUnits(rows, start, cols);
  for (const { r, sums } of g) {
    const label = rows[r].find(c => num(c) === null && TOTAL.test(c))?.trim() ?? '';
    const map = new Map<number, Group>();
    for (let c = 0; c < cols; c++) {
      const v = num(rows[r][c]); if (!v) continue;
      /* amounts in more than one currency or unit are not added: that total is left as written */
      if (units[c]) continue;
      const tol = half(rows[r][c]) * 6;
      const order: Group[] = SUB.test(label) ? ['since'] : GRAND.test(label) ? ['every', 'totals'] : ['since', 'every', 'totals'];
      const hit = order.find(k => sums[k][c].n >= 1 && close(sums[k][c].sum, v.value, tol));
      /* a total that does not add up now (the document is wrong) is still worked out the way its label says */
      map.set(c, hit ?? (SUB.test(label) ? 'since' : GRAND.test(label) ? 'every' : r === rows.length - 1 ? 'every' : 'since'));
    }
    totals.push({ r, label, cols: map });
  }
  return { start, totals, products };
}

/** Which columns hold amounts in more than one currency or unit ($ and €, % and £). */
export function mixedUnits(rows: string[][], start: number, cols: number): boolean[] {
  return Array.from({ length: cols }, (_, c) => { const seen = new Set<string>(); for (let r = start; r < rows.length; r++) { const u = num(rows[r][c])?.unit; if (u) seen.add(u); } const l = [...seen]; return l.some((u, i) => l.slice(i + 1).some(v => !sameUnit(u, v))); });
}

/** The running sums as the table is read, at each total row. */
function groups(rows: string[][], start: number, cols: number, isTotal: (r: number) => boolean) {
  const zero = () => Array.from({ length: cols }, () => ({ sum: 0, n: 0 }));
  let since = zero(), totals = zero();
  const every = zero(), out: { r: number; sums: Record<Group, { sum: number; n: number }[]> }[] = [];
  for (let r = start; r < rows.length; r++) {
    if (isTotal(r)) {
      out.push({ r, sums: { since: since.map(x => ({ ...x })), every: every.map(x => ({ ...x })), totals: totals.map(x => ({ ...x })) } });
      const grand = GRAND.test(rows[r].find(c => TOTAL.test(c)) ?? '');
      rows[r].forEach((c, i) => { const v = num(c); if (v && i < cols) { totals[i].sum += v.value; totals[i].n++; } });
      since = zero(); if (grand) totals = zero();
      continue;
    }
    rows[r].forEach((c, i) => { const v = num(c); if (v && i < cols) { since[i].sum += v.value; since[i].n++; every[i].sum += v.value; every[i].n++; } });
  }
  return out;
}

/* the zero of each script's digits (as amount.ts reads them) */
const ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xff10];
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
  if (group) int = lakh && group === ',' ? int.replace(/(\d)(?=(\d\d)*\d{3}$)/g, '$1,') : int.replace(/\B(?=(\d{3})+(?!\d))/g, group);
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
  const out = rows.map(r => r.map((c, i) => { const n = num(c); return n && !mixed[i] ? String(n.value) : c; }));
  const totalRows = m.totals.map(t => t.r);
  for (let r = m.start; r < rows.length; r++) if (!totalRows.includes(r)) for (const p of m.products) if (num(rows[r][p.c]) && num(rows[r][p.a]) && num(rows[r][p.b])) out[r][p.c] = `=${col(p.a)}${r + 1}*${col(p.b)}${r + 1}`;
  m.totals.forEach((t, i) => {
    const prev = i ? m.totals[i - 1].r : m.start - 1;
    const lastGrand = [...m.totals.slice(0, i)].reverse().find(x => GRAND.test(x.label))?.r ?? m.start - 1;
    for (const [c, k] of t.cols) {
      const L = col(c);
      if (k === 'since') out[t.r][c] = prev + 2 <= t.r ? `=SUM(${L}${prev + 2}:${L}${t.r})` : out[t.r][c];
      else if (k === 'totals') { const sec = m.totals.slice(0, i).filter(x => x.r > lastGrand).map(x => `${L}${x.r + 1}`); if (sec.length) out[t.r][c] = `=${sec.join('+')}`; }
      else { const parts: string[] = []; let from = m.start; for (const x of m.totals.slice(0, i)) { if (x.r > from) parts.push(`${L}${from + 1}:${L}${x.r}`); from = x.r + 1; } if (t.r > from) parts.push(`${L}${from + 1}:${L}${t.r}`); if (parts.length) out[t.r][c] = `=SUM(${parts.join(',')})`; }
    }
  });
  return out;
}
