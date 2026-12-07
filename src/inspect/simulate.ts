// The Document Simulator: "what if this line were different?" for any table in a document. It reads how the table
// works: which rows are totals and what each adds up (the lines since the last total, every line, or the section
// totals before it), and which columns are worked out on each line (an amount that is the quantity times the price).
// A change to a line is then carried through: its worked-out cells, then every total that counts it, each written the
// way the table writes its numbers. Nothing here touches the document; the result is a simulation, said to be one.
import { readNumber } from './amount';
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
const num = (s: string | undefined) => (s == null ? null : readNumber(s));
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
  for (let c = 0; c < cols; c++) for (let a = 0; a < cols; a++) for (let b = a + 1; b < cols; b++) {
    if (a === c || b === c || products.some(p => p.c === c)) continue;
    const have = lines.filter(r => num(rows[r][a]) && num(rows[r][b]) && num(rows[r][c]));
    if (have.length < 2) continue;
    if (have.every(r => close(num(rows[r][a])!.value * num(rows[r][b])!.value, num(rows[r][c])!.value, half(rows[r][c]))) && have.some(r => num(rows[r][a])!.value !== 1 && num(rows[r][b])!.value !== 1)) products.push({ c, a, b });
  }
  /* totals: what each adds up, by trying each in turn as the table is read */
  const totals: Model['totals'] = [];
  const g = groups(rows, start, cols, isTotalRow);
  for (const { r, sums } of g) {
    const label = rows[r].find(c => num(c) === null && TOTAL.test(c))?.trim() ?? '';
    const map = new Map<number, Group>();
    for (let c = 0; c < cols; c++) {
      const v = num(rows[r][c]); if (!v) continue;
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

/** A number written the way `like` is written: its currency or unit, its separators, its decimals, its sign. */
export function formatLike(value: number, like: string): string {
  const n = num(like);
  const m = /[\d٠-٩۰-۹](?:[\d٠-٩۰-۹.,   '’]*[\d٠-٩۰-۹])?/u.exec(like);
  if (!n || !m) return String(Math.round(value * 100) / 100);
  const pre = like.slice(0, m.index).replace(/[-−(]/g, ''), post = like.slice(m.index + m[0].length).replace(/[)]/g, '');
  const body = m[0], comma = n.comma, dec = comma ? ',' : '.';
  const group = /[.,   '’]/.exec(body.replace(new RegExp(`\\${dec}\\d+$`), ''))?.[0] ?? (/\d{4}/.test(body) ? '' : (comma ? '.' : ','));
  const v = Math.abs(value) / n.scale;
  let [int, frac] = v.toFixed(n.decimals).split('.');
  if (group) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  const out = `${pre}${int}${frac ? dec + frac : ''}${post}`;
  return value < -1e-12 ? (/^\s*\(/.test(like) ? `(${out})` : `-${out}`) : out;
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
  const g = groups(out, m.start, cols, r => totalRows.has(r));
  for (const t of m.totals) {
    const at = g.find(x => x.r === t.r); if (!at) continue;
    for (const [c, k] of t.cols) {
      if (edits.has(`${t.r},${c}`)) continue;
      const s = at.sums[k][c]; if (!s.n) continue;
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
      const at = q.text.indexOf(was); if (at < 0) return;
      /* the whole number, not a part of a longer one */
      if (/[\d.,]/.test(q.text[at - 1] ?? '') || /\d/.test(q.text[at + was.length] ?? '')) return;
      const k = `${i}|${q.text}|${was}`; if (seen.has(k)) return; seen.add(k);
      out.push({ page: i + 1, was, now: ch.now.trim(), text: q.text.length > 120 ? `${q.text.slice(0, 117)}…` : q.text });
    }));
  }
  return out;
}

/** The table as spreadsheet cells, with the totals and worked-out columns as formulas, so it keeps working in Sheets. */
export function asFormulas(rows: string[][], m: Model = model(rows)): string[][] {
  const col = (c: number) => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  const out = rows.map(r => r.map(c => { const n = num(c); return n ? String(n.value) : c; }));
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
