// Paper to Data: OCR words from a scanned receipt, statement or printed table become rows and columns. Numbers are
// read as numbers; anything the reader was unsure of is flagged with the reason, never quietly guessed. A receipt's
// items are added up and checked against the total printed on it.

import { newSheet, key, type Sheet } from '../office/sheet-io';
import { addr } from '../office/formula';

export interface OcrWord { s: string; x: number; y: number; w: number; h: number; c?: number }
export interface Flag { r: number; c: number; why: string }
export interface Box { x: number; y: number; w: number; h: number }
export interface PaperTable {
  rows: string[][];
  /** per cell: the number it reads as (null for text) */
  nums: (number | null)[][];
  money: boolean;
  /** the currency the paper is in, when its symbol or code says (EUR for €); none for a plain $ or no sign */
  cur?: string;
  flags: Flag[];
  /** where each cell was on the page (PDF points), so a value to check can be shown beside what the paper says */
  boxes: (Box | null)[][];
  kind: 'table' | 'receipt';
  /** receipts: the amount column, which rows are items, and the printed total row */
  receipt?: { amountCol: number; items: number[]; totalRow: number; against: number; sum: number; printed: number | null };
}

const LOW = 80;

/** Reads "1,234.50", "$12", "(4.00)", "4.00-", "1.234,56", "৳ 250", and digits read as letters ("1O.5O"). */
const CUR: [RegExp, string][] = [[/€|\bEUR\b/i, 'EUR'], [/£|\bGBP\b/i, 'GBP'], [/¥|\bJPY\b/i, 'JPY'], [/৳|\bBDT\b|\bTk\b/i, 'BDT'], [/₹|\bINR\b/i, 'INR'], [/\bUSD\b|US\$/i, 'USD'], [/\bCAD\b|C\$/i, 'CAD']];
export function readNumber(raw: string): { v: number; fixed: boolean; money: boolean; cur?: string } | null {
  let s = raw.trim();
  if (!s) return null;
  const money = /[$€£¥৳₹]|\b(?:USD|CAD|EUR|GBP|BDT|INR|Tk)\b/i.test(s);
  const cur = CUR.find(([re]) => re.test(s))?.[1];
  s = s.replace(/[$€£¥৳₹]|\b(?:USD|CAD|EUR|GBP|BDT|INR|Tk)\b/gi, '').replace(/\s+/g, '');
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  if (/^[-−–]/.test(s)) { neg = true; s = s.slice(1); }
  if (!s) return null;
  // letters that OCR mixes up with digits, only when the token is mostly digits already
  const digits = (s.match(/\d/g) ?? []).length, letters = (s.match(/[OoIl|SB]/g) ?? []).length;
  let fixed = false;
  if (letters && digits >= 1 && digits >= letters && /^[\dOoIl|SB.,]+$/.test(s)) {
    s = s.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5').replace(/B/g, '8'); fixed = true;
  }
  if (!/^\d[\d.,]*$/.test(s) && !/^[.,]\d+$/.test(s)) return null;
  // 000123 is a number in name only (an invoice or account number): it stays text, zeros and all
  if (/^0\d+$/.test(s)) return null;
  // 1.234,56 (decimal comma) against 1,234.56
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s) || /^\d+,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) || /^\d+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else return null;
  const v = Number(s);
  return Number.isFinite(v) ? { v: neg ? -v : v, fixed, money, cur } : null;
}

interface Seg { x0: number; x1: number; y0: number; y1: number; text: string; conf: number }

function lines(words: OcrWord[]): OcrWord[][] {
  const ws = words.filter(w => w.s.trim()).sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const out: { y0: number; y1: number; ws: OcrWord[] }[] = [];
  for (const w of ws) {
    const l = out.at(-1);
    const ov = l ? Math.min(l.y1, w.y + w.h) - Math.max(l.y0, w.y) : -1;
    if (l && ov > 0.5 * Math.min(l.y1 - l.y0, w.h)) { l.ws.push(w); l.y0 = Math.min(l.y0, w.y); l.y1 = Math.max(l.y1, w.y + w.h); }
    else out.push({ y0: w.y, y1: w.y + w.h, ws: [w] });
  }
  return out.map(l => l.ws.sort((a, b) => a.x - b.x));
}

/** Words close together are one cell; a gap wider than about two letters starts the next one. */
function segments(line: OcrWord[]): Seg[] {
  const segs: Seg[] = [];
  const h = median(line.map(w => w.h));
  for (const w of line) {
    const s = segs.at(-1);
    if (s && w.x - s.x1 < h * 1.1) { s.text += ` ${w.s}`; s.x1 = w.x + w.w; s.y0 = Math.min(s.y0, w.y); s.y1 = Math.max(s.y1, w.y + w.h); s.conf = Math.min(s.conf, w.c ?? 100); }
    else segs.push({ x0: w.x, x1: w.x + w.w, y0: w.y, y1: w.y + w.h, text: w.s, conf: w.c ?? 100 });
  }
  return segs;
}
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

export function readPaper(words: OcrWord[]): PaperTable {
  const segLines = lines(words).map(segments).filter(s => s.length);
  // columns are the x-ranges that cells of several lines share
  const cols: { x0: number; x1: number }[] = [];
  for (const s of segLines.filter(l => l.length > 1).flat().sort((a, b) => a.x0 - b.x0)) {
    const c = cols.find(k => s.x0 < k.x1 && s.x1 > k.x0);
    if (c) { c.x0 = Math.min(c.x0, s.x0); c.x1 = Math.max(c.x1, s.x1); } else cols.push({ x0: s.x0, x1: s.x1 });
  }
  cols.sort((a, b) => a.x0 - b.x0);
  for (let i = 1; i < cols.length; i++) if (cols[i].x0 < cols[i - 1].x1) { cols[i - 1].x1 = Math.max(cols[i - 1].x1, cols[i].x1); cols.splice(i--, 1); }
  if (!cols.length) cols.push({ x0: 0, x1: Infinity });
  const pick = (s: Seg) => {
    let best = 0, bestOv = -Infinity;
    cols.forEach((c, i) => { const ov = Math.min(c.x1, s.x1) - Math.max(c.x0, s.x0); if (ov > bestOv) { bestOv = ov; best = i; } });
    return best;
  };
  const rows: string[][] = [], nums: (number | null)[][] = [], flags: Flag[] = [], boxes: (Box | null)[][] = [];
  let money = false, cur: string | undefined;
  for (const l of segLines) {
    const r = rows.length, row = Array<string>(cols.length).fill(''), nrow = Array<number | null>(cols.length).fill(null), brow = Array<Box | null>(cols.length).fill(null);
    for (const s of l) {
      const c = pick(s);
      const bx = brow[c];
      brow[c] = bx ? { x: Math.min(bx.x, s.x0), y: Math.min(bx.y, s.y0), w: Math.max(bx.x + bx.w, s.x1) - Math.min(bx.x, s.x0), h: Math.max(bx.y + bx.h, s.y1) - Math.min(bx.y, s.y0) } : { x: s.x0, y: s.y0, w: s.x1 - s.x0, h: s.y1 - s.y0 };
      if (row[c]) { row[c] += ` ${s.text}`; continue; }
      row[c] = s.text;
      const n = readNumber(s.text);
      if (n) { nrow[c] = n.v; money ||= n.money; cur ??= n.cur; if (n.fixed) flags.push({ r, c, why: `read "${s.text}" as ${n.v}: letters looked like digits` }); }
      if (s.conf < LOW) flags.push({ r, c, why: `the reader was ${Math.round(s.conf)}% sure` });
    }
    rows.push(row); nums.push(nrow); boxes.push(brow);
  }
  // a code on the paper's own lines (a header saying EUR, a total "Tk 250") counts even beside plain numbers
  cur ??= CUR.find(([re]) => segLines.flat().some(s => re.test(s.text)))?.[1];
  if (cur) money = true;
  const out: PaperTable = { rows, nums, money, cur, flags, boxes, kind: 'table' };
  receipt(out);
  return out;
}

// tax and tip lines are not items; discounts and fees before the subtotal are, since the subtotal includes them
const TOTAL = /\b(grand\s*total|total|amount\s*due|balance\s*due|to\s*pay)\b/i, SUB = /\bsub\s*-?\s*total\b/i, EXTRA = /\b(tax|hst|gst|pst|qst|vat|tip|gratuity)\b/i;

/** A receipt: the right-most column is mostly amounts and a line says total. The items are added up and checked. */
function receipt(t: PaperTable) {
  const width = t.rows[0]?.length ?? 0; if (width < 2) return;
  const amountCol = width - 1;
  const amounts = t.nums.filter(r => r[amountCol] !== null).length;
  const label = (r: number) => t.rows[r].slice(0, amountCol).join(' ');
  const totalRow = t.rows.findIndex((_, r) => TOTAL.test(label(r)) && !SUB.test(label(r)) && t.nums[r][amountCol] !== null);
  if (amounts < 2 || totalRow < 0) return;
  t.kind = 'receipt';
  const subRow = t.rows.findIndex((_, r) => r < totalRow && SUB.test(label(r)) && t.nums[r][amountCol] !== null);
  const end = subRow >= 0 ? subRow : totalRow;
  const items: number[] = [];
  for (let r = 0; r < end; r++) if (t.nums[r][amountCol] !== null && !EXTRA.test(label(r)) && !TOTAL.test(label(r))) items.push(r);
  const sum = round(items.reduce((a, r) => a + t.nums[r][amountCol]!, 0));
  const target = subRow >= 0 ? subRow : totalRow;
  const printed = t.nums[target][amountCol];
  t.receipt = { amountCol, items, totalRow, against: target, sum, printed };
  if (printed !== null && Math.abs(sum - printed) > 0.005) t.flags.push({ r: target, c: amountCol, why: `the items add up to ${sum.toFixed(2)}, not ${printed.toFixed(2)}: a line or a digit was misread` });
  if (subRow >= 0) {
    let s = t.nums[subRow][amountCol]!;
    for (let r = subRow + 1; r < totalRow; r++) if (t.nums[r][amountCol] !== null) s += t.nums[r][amountCol]!;
    const tot = t.nums[totalRow][amountCol]!;
    if (Math.abs(round(s) - tot) > 0.005) t.flags.push({ r: totalRow, c: amountCol, why: `subtotal and the lines after it make ${round(s).toFixed(2)}, not ${tot.toFixed(2)}` });
  }
}
const round = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- into a workbook

const AMBER = '#FDF0C7';

/** One sheet per page read, and a "Check these" sheet listing every flagged cell and why. Receipts get formulas that
 *  add the items up next to the printed total, so a misread digit shows as a difference. */
export function paperBook(pages: { page: number; t: PaperTable }[]): Sheet[] {
  const book: Sheet[] = [], check = newSheet('Check these');
  ['Sheet', 'Cell', 'Reads', 'Why to check'].forEach((h, c) => { check.cells.set(key(0, c), h); check.styles.set(key(0, c), { b: true }); });
  check.colW.set(3, 380); check.freeze = true;
  let cr = 1;
  for (const { page, t } of pages) {
    const s = newSheet(`Page ${page + 1}`);
    t.rows.forEach((row, r) => row.forEach((v, c) => {
      if (!v) return;
      const n = t.nums[r][c];
      s.cells.set(key(r, c), n !== null ? String(n) : v);
      if (n !== null) s.styles.set(key(r, c), { align: 'right', fmt: t.money ? 'currency' : 'number', ...(t.cur ? { cur: t.cur } : {}) });
    }));
    for (const f of t.flags) {
      s.styles.set(key(f.r, f.c), { ...s.styles.get(key(f.r, f.c)), fill: AMBER });
      check.cells.set(key(cr, 0), s.name); check.cells.set(key(cr, 1), addr(f.r, f.c));
      check.cells.set(key(cr, 2), s.cells.get(key(f.r, f.c)) ?? ''); check.cells.set(key(cr, 3), f.why); cr++;
    }
    if (t.receipt && t.receipt.items.length) {
      const { amountCol: c, items, against: printedRow } = t.receipt, r0 = t.rows.length + 1;
      const fmt = { align: 'right' as const, fmt: (t.money ? 'currency' : 'number') as 'currency' | 'number', ...(t.cur ? { cur: t.cur } : {}) };
      s.cells.set(key(r0, 0), 'Items add up to'); s.styles.set(key(r0, 0), { b: true });
      s.cells.set(key(r0, c), `=${items.map(r => addr(r, c)).join('+')}`); s.styles.set(key(r0, c), fmt);
      s.cells.set(key(r0 + 1, 0), `Difference from ${t.rows[printedRow].slice(0, c).join(' ').trim() || 'total'}`);
      s.cells.set(key(r0 + 1, c), `=${addr(printedRow, c)}-${addr(r0, c)}`); s.styles.set(key(r0 + 1, c), fmt);
    }
    s.colW.set(0, 220);
    book.push(s);
  }
  if (cr === 1) check.cells.set(key(1, 3), 'Nothing to check: every value was read with confidence.');
  book.push(check);
  return book;
}

/** A value checked by the person: the cell takes what they typed (read as a number when it is one), and its flags go.
 *  A receipt is added up again, so a fixed digit clears (or raises) the total check. */
export function settle(t: PaperTable, r: number, c: number, value: string) {
  t.rows[r][c] = value;
  const n = readNumber(value);
  t.nums[r][c] = n ? n.v : null;
  t.flags = t.flags.filter(f => !(f.r === r && f.c === c) && !f.why.includes('add up') && !f.why.includes('subtotal and the lines'));
  receipt(t);
}
