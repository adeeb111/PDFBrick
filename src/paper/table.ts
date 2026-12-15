// Paper to Data: OCR words from a scanned receipt, statement or printed table become rows and columns. Numbers are
// read as numbers; anything the reader was unsure of is flagged with the reason, never quietly guessed. A receipt's
// items are added up and checked against the total printed on it.

import { newSheet, key, type Sheet } from '../office/sheet-io';
import { addr } from '../office/formula';
import { t } from '../i18n/i18n';

export interface OcrWord { s: string; x: number; y: number; w: number; h: number; c?: number }
export interface Flag { r: number; c: number; why: string; /** a check that the amounts add up, done again after each fix */ sum?: true }
export interface Box { x: number; y: number; w: number; h: number }
export interface PaperTable {
  rows: string[][];
  /** per cell: the number it reads as (null for text) */
  nums: (number | null)[][];
  money: boolean;
  /** the currency the paper is in, when its symbol or code says (EUR for €); none for a plain $ or no sign */
  cur?: string;
  /** per cell: the currency written beside that amount itself (a page can mix EUR and USD) */
  curs?: (string | undefined)[][];
  /** per column: whether it holds money (a quantity column beside a price column does not) */
  moneyCols?: boolean[];
  flags: Flag[];
  /** where each cell was on the page (PDF points), so a value to check can be shown beside what the paper says */
  boxes: (Box | null)[][];
  kind: 'table' | 'receipt';
  /** receipts: the amount column, which rows are items, and the printed total row */
  receipt?: { amountCol: number; items: number[]; /** tax and tip lines counted when there is no subtotal */ extras?: number[]; totalRow: number; against: number; sum: number; printed: number | null };
}

const LOW = 80;

/** Reads "1,234.50", "$12", "(4.00)", "4.00-", "1.234,56", "৳ 250", and digits read as letters ("1O.5O"). */
const CUR: [RegExp, string][] = [[/€|\bEUR\b/i, 'EUR'], [/£|\bGBP\b/i, 'GBP'], [/¥|\bJPY\b/i, 'JPY'], [/৳|\bBDT\b|\bTk\b/i, 'BDT'], [/₹|\bINR\b|\bRs\.?(?=\s*\d)/i, 'INR'], [/\bUSD\b|US\$/i, 'USD'], [/\bCAD\b|C\$/i, 'CAD'], [/\bAUD\b|A\$/i, 'AUD'], [/\bCHF\b/i, 'CHF'], [/\bCNY\b|\bRMB\b/i, 'CNY'], [/\bMXN\b/i, 'MXN'], [/\bNZD\b|NZ\$/i, 'NZD'], [/\bHKD\b|HK\$/i, 'HKD'], [/\bSGD\b|S\$/i, 'SGD'], [/\bPKR\b/i, 'PKR'], [/\bAED\b/i, 'AED'], [/\bSAR\b/i, 'SAR'], [/\bKWD\b/i, 'KWD']];
// codes and symbols to take off before reading the digits: US$ and C$ as a whole, not just the $
const MONEY_MARK = /\b(?:US|C|A|NZ|HK|S)\$|[$€£¥৳₹]|\b(?:USD|CAD|EUR|GBP|BDT|INR|JPY|AUD|CHF|CNY|RMB|MXN|NZD|HKD|SGD|PKR|AED|SAR|KWD|Tk)\b|\bRs\.?(?=\s*\d)/gi;
// digits of other scripts read as 0–9: Bengali ০–৯, Devanagari ०–९, Arabic-Indic ٠–٩ and ۰–۹
const toAscii = (s: string) => s.replace(/[০-৯]/g, d => String(d.charCodeAt(0) - 0x09e6)).replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966)).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0));
export function readNumber(raw: string): { v: number; fixed: boolean; money: boolean; cur?: string; dotThousands?: boolean; bracket?: boolean } | null {
  let s = toAscii(raw.trim());
  if (!s) return null;
  const money = new RegExp(MONEY_MARK.source, 'i').test(s);
  const cur = CUR.find(([re]) => re.test(s))?.[1];
  s = s.replace(MONEY_MARK, '').trim().replace(/^([(\-−–+])\s+/, '$1').replace(/\s+([)\-])$/, '$1');
  // spaces inside: only thousands grouping (1 234,56) is one number; two numbers side by side (3 12.50) or digits
  // in groups (a card number 4111 1111 1111 1111) are not one number
  if (/\s/.test(s)) { if (/^[(\-−–+]?\d{1,3}(\s\d{3})+([.,]\d+)?[)\-]?$/.test(s)) s = s.replace(/\s+/g, ''); else return null; }
  // 1'234.56: thousands grouped with an apostrophe (Swiss), the same as with spaces
  if (/^[(\-−–+]?\d{1,3}(['’]\d{3})+([.,]\d+)?[)\-]?$/.test(s)) s = s.replace(/['’]/g, '');
  let neg = false;
  // an amount with one of its two brackets lost ("12.50)") is read as in brackets, and flagged; "1)" is a list's number
  const bracket = /^(\(\s*[\d.,]*[.,]\d{2}|[\d.,]*[.,]\d{2}\s*\))$/.test(s);
  if (bracket) { neg = true; s = s.replace(/[()\s]/g, ''); }
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  if (/^[-−–]/.test(s)) { neg = true; s = s.slice(1); }
  else if (/^\+/.test(s)) s = s.slice(1);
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
  // more digits than a spreadsheet number keeps exactly (an account or parcel number): text, every digit kept
  if (s.replace(/\D/g, '').replace(/^0+/, '').length > 15) return null;
  // 1.234,56 (decimal comma) against 1,234.56
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s) || /^\d+,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  // 1.234.567: dots grouping thousands, twice or more (one dot, 1.234, stays a decimal and is flagged)
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '');
  // 1,234.56, and the Indian lakh grouping 1,23,456.78
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) || /^\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(s) || /^\d+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\.\d+$/.test(s)) { /* .50 */ }
  else return null;
  // 1.234 is read as one point two three four, but on paper from a country that groups thousands with dots it is
  // 1234: the value stands and is flagged, so the person checks it
  const dotThousands = /^\d{1,3}\.\d{3}$/.test(s);
  const v = Number(s);
  return Number.isFinite(v) ? { v: neg ? -v : v, fixed, money, cur, ...(dotThousands ? { dotThousands } : {}), ...(bracket ? { bracket } : {}) } : null;
}

interface Seg { x0: number; x1: number; y0: number; y1: number; text: string; conf: number }

/**
 * Words on one row: a word joins the row when its middle is near the row's middle, measured against the row's usual
 * word height. The row does not grow with each word, so one tall word (a bracket, a capital in a bigger font) does
 * not pull the next row in, and tight rows stay apart.
 */
function lines(words: OcrWord[]): OcrWord[][] {
  const ws = words.filter(w => w.s.trim()).sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const out: { mids: number[]; hs: number[]; ws: OcrWord[] }[] = [];
  for (const w of ws) {
    const l = out.at(-1), mid = w.y + w.h / 2;
    if (l) {
      const lm = median(l.mids), lh = median(l.hs);
      if (Math.abs(mid - lm) < 0.5 * lh) { l.ws.push(w); l.mids.push(mid); l.hs.push(w.h); continue; }
    }
    out.push({ mids: [mid], hs: [w.h], ws: [w] });
  }
  return out.map(l => l.ws.sort((a, b) => a.x - b.x));
}

/**
 * Words close together are one cell. What counts as close is learnt from the line itself: about two and a half of
 * its usual word spaces, within sensible bounds of the letter height, so widely spaced writing stays one cell and
 * narrow columns with small gaps between them still come apart.
 */
function segments(line: OcrWord[], colStart: (x: number, h: number) => boolean = () => false, pageSpace?: number): Seg[] {
  const segs: Seg[] = [];
  const h = median(line.map(w => w.h));
  const gaps = line.slice(1).map((w, i) => w.x - (line[i].x + line[i].w)).filter(g => g > 0).sort((a, b) => a - b);
  const space = pageSpace ?? (gaps.length >= 3 ? gaps[Math.floor(gaps.length * 0.25)] : h * 0.35);
  const cut = Math.max(h * 0.6, Math.min(h * 3, space * 2.5));
  for (const w of line) {
    const s = segs.at(-1);
    // a smaller gap still starts a cell where other rows start one too (a narrow column of numbers)
    // (but never at a plain word space: a phone or account number in groups, 613 555 0199, is one value)
    if (s && w.x - s.x1 < cut && !(w.x - s.x1 > Math.max(h * 0.3, Math.min(space * 1.5, h * 0.6)) && colStart(w.x, h))) { s.text += ` ${w.s}`; s.x1 = w.x + w.w; s.y0 = Math.min(s.y0, w.y); s.y1 = Math.max(s.y1, w.y + w.h); s.conf = Math.min(s.conf, w.c ?? 100); }
    else segs.push({ x0: w.x, x1: w.x + w.w, y0: w.y, y1: w.y + w.h, text: w.s, conf: w.c ?? 100 });
  }
  return segs;
}
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

export function readPaper(words: OcrWord[]): PaperTable {
  const ls = lines(words);
  // where words start, row by row: a place where words start in several rows (and after a gap) is a column's edge
  // sorted by x, so each question looks only at the starts near x (a page of a few thousand words stays quick)
  const starts = ls.flatMap((l, li) => l.flatMap((w, i) => (i > 0 && w.x - (l[i - 1].x + l[i - 1].w) > 0 ? [{ x: w.x, li }] : []))).sort((a, b) => a.x - b.x);
  const need = Math.max(3, ls.length * 0.4);
  const colStart = (x: number, h: number) => {
    let lo = 0, hi = starts.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (starts[m].x <= x - h * 0.5) lo = m + 1; else hi = m; }
    const rows = new Set<number>();
    for (let k = lo; k < starts.length && starts[k].x < x + h * 0.5; k++) rows.add(starts[k].li);
    return rows.size >= need;
  };
  // the usual word space on this page (gaps before a column's edge left out), so a short row is judged like the rest
  const pageGaps = ls.flatMap(l => l.slice(1).map((w, i) => ({ g: w.x - (l[i].x + l[i].w), x: w.x, h: w.h }))).filter(p => p.g > 0 && !colStart(p.x, p.h)).map(p => p.g).sort((a, b) => a - b);
  const pageSpace = pageGaps.length >= 3 ? pageGaps[Math.floor(pageGaps.length * 0.25)] : undefined;
  const segLines = ls.map(l => segments(l, colStart, pageSpace)).filter(s => s.length);
  // columns are the x-ranges that cells of several lines share
  const cols: { x0: number; x1: number }[] = [];
  // narrow cells first, so the columns are found before long ones; a long cell that reaches across two columns (a
  // description running into the amounts) does not join them for the whole page
  for (const s of segLines.filter(l => l.length > 1).flat().sort((a, b) => (a.x1 - a.x0) - (b.x1 - b.x0))) {
    const hit = cols.filter(k => s.x0 < k.x1 && s.x1 > k.x0);
    if (hit.length > 1) continue;
    const c = hit[0];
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
  const rows: string[][] = [], nums: (number | null)[][] = [], flags: Flag[] = [], boxes: (Box | null)[][] = [], curs: (string | undefined)[][] = [];
  const marked = Array<boolean>(cols.length).fill(false);
  let money = false, cur: string | undefined;
  for (const l of segLines) {
    const r = rows.length, row = Array<string>(cols.length).fill(''), nrow = Array<number | null>(cols.length).fill(null), brow = Array<Box | null>(cols.length).fill(null), crow = Array<string | undefined>(cols.length).fill(undefined);
    for (const s of l) {
      const c = pick(s);
      const bx = brow[c];
      brow[c] = bx ? { x: Math.min(bx.x, s.x0), y: Math.min(bx.y, s.y0), w: Math.max(bx.x + bx.w, s.x1) - Math.min(bx.x, s.x0), h: Math.max(bx.y + bx.h, s.y1) - Math.min(bx.y, s.y0) } : { x: s.x0, y: s.y0, w: s.x1 - s.x0, h: s.y1 - s.y0 };
      // a second piece in the same cell ("$ 12" and ".50") is read with the first: the cell's number is worked out
      // from the joined text, so what the sheet holds is what the cell shows
      const joined = !!row[c];
      row[c] = joined ? `${row[c]} ${s.text}` : s.text;
      const n = readNumber(row[c]) ?? (joined ? readNumber(row[c].replace(/\s+/g, '')) : null);
      if (joined) { nrow[c] = null; crow[c] = undefined; }
      if (n) {
        nrow[c] = n.v; money ||= n.money; cur ??= n.cur; crow[c] = n.cur; if (n.money) marked[c] = true;
        if (n.fixed) flags.push({ r, c, why: t('read "{text}" as {value}: letters looked like digits', { text: row[c], value: n.v }) });
        if (n.bracket) flags.push({ r, c, why: t('read "{text}" as {value}: one of its brackets is missing', { text: row[c], value: n.v }) });
        if (n.dotThousands) flags.push({ r, c, why: t('read "{text}" as {value}; if the dot groups thousands it is {other}', { text: row[c], value: n.v, other: Math.round(n.v * 1000) }) });
        if (joined) flags.push({ r, c, why: t('read as one value from two pieces: "{text}"', { text: row[c] }) });
      }
      if (s.conf < LOW) flags.push({ r, c, why: t('the reader was {n}% sure', { n: Math.round(s.conf) }) });
    }
    rows.push(row); nums.push(nrow); boxes.push(brow); curs.push(crow);
  }
  // an amount whose point the reader took for a colon ("3:25" among 24.50 and 12.00) is read as the decimal and
  // flagged; a column of times (9:30, 12:15) has no decimals and stays as read
  for (let c = 0; c < cols.length; c++) {
    const decimals = rows.filter((row, r) => nums[r][c] !== null && /\d\.\d{2}\b/.test(row[c])).length;
    const colons = rows.filter((row, r) => nums[r][c] === null && /^\D*\d+:\d{2}\D*$/.test(row[c].trim()));
    if (decimals < 2 || colons.length * 2 >= decimals) continue;
    rows.forEach((row, r) => {
      if (nums[r][c] !== null || !/^\D*\d+:\d{2}\D*$/.test(row[c].trim())) return;
      const fixed = row[c].replace(/(\d):(\d{2})/, '$1.$2'), n = readNumber(fixed);
      if (!n) return;
      flags.push({ r, c, why: t('read "{text}" as {value}: the other amounts have a decimal point', { text: row[c], value: n.v }) });
      row[c] = fixed; nums[r][c] = n.v; money ||= n.money; cur ??= n.cur; curs[r][c] = n.cur; if (n.money) marked[c] = true;
    });
  }
  // a code on the paper's own lines (a header saying EUR, a total "Tk 250") counts even beside plain numbers
  cur ??= CUR.find(([re]) => segLines.flat().some(s => re.test(s.text)))?.[1];
  if (cur) money = true;
  // which columns are money: those with a sign or code in them; with none marked, those with cents (12.50), so a
  // quantity column (2, 3) beside the prices stays a plain number
  const has = (c: number, f: (v: number) => boolean) => nums.some(r => r[c] !== null && f(r[c]!));
  const moneyCols = marked.some(Boolean) ? marked : cols.map((_, c) => money && has(c, v => !Number.isInteger(v)));
  const out: PaperTable = { rows, nums, money, cur, curs, moneyCols, flags, boxes, kind: 'table' };
  receipt(out);
  return out;
}

// tax and tip lines are not items; discounts and fees before the subtotal are, since the subtotal includes them.
// A total line says only that it is the total ("Total", "TOTAL DUE:", "Total (incl. tax) EUR"): an item called
// "Total cereal" is an item.
const TOTAL = /^(grand\s*total|total(\s*(due|amount|to\s*pay))?|amount\s*due|balance\s*due|to\s*pay)\b[\s:.-]*(\([^)]*\)\s*)?(incl\.?\b.*|including\b.*|[A-Z]{3}|[$€£¥৳₹])?\s*(\([^)]*\))?[\s:]*$/i;
// How a receipt was paid, printed between the subtotal and the total. A line that starts "Gift" there is not: a gift card
// bought after the subtotal is a purchase the total includes (a gift card paid with is printed after the total, where
// nothing is added up).
const PAID = /\b(total|cash|change|tender(ed)?|paid|payment|card|visa|master\s*card|amex|debit|credit|balance)\b/i;
// Nor is a charge for paying by card ("Card fee", "Credit card surcharge"): the total includes it.
const BOUGHT = /^gift\b|\b(fee|surcharge)s?\b/i;
const SUB = /^sub\s*-?\s*total\b/i;
// a tax or tip line starts with the word ("HST 13%", "Sales tax", "Tip"); "Tax-free tea" is an item
const EXTRA = /^(sales\s+|service\s+|state\s+|city\s+)?(tax(?:es)?|hst|gst|pst|qst|vat|tips?|gratuity)\b(?![\s-]*(free|exempt))/i;

/** A receipt: the right-most column is mostly amounts and a line says total. The items are added up and checked. */
function receipt(tb: PaperTable) {
  // decided again from scratch each time: a "Total" corrected away makes it a plain table again
  tb.kind = 'table'; delete tb.receipt;
  const width = tb.rows[0]?.length ?? 0; if (width < 2) return;
  const amountCol = width - 1;
  const amounts = tb.nums.filter(r => r[amountCol] !== null).length;
  const label = (r: number) => tb.rows[r].slice(0, amountCol).join(' ').replace(/\s+/g, ' ').trim();
  // the last total line on the paper is the total (a "Total" higher up may be a running one)
  let totalRow = -1;
  tb.rows.forEach((_, r) => { if (TOTAL.test(label(r)) && tb.nums[r][amountCol] !== null) totalRow = r; });
  if (amounts < 2 || totalRow < 0) return;
  tb.kind = 'receipt';
  const subRow = tb.rows.findIndex((_, r) => r < totalRow && SUB.test(label(r)) && tb.nums[r][amountCol] !== null);
  const end = subRow >= 0 ? subRow : totalRow;
  const items: number[] = [], extras: number[] = [];
  for (let r = 0; r < end; r++) if (tb.nums[r][amountCol] !== null && !TOTAL.test(label(r))) (EXTRA.test(label(r)) ? extras : items).push(r);
  // with no subtotal, the total includes the tax and tip printed above it
  const counted = subRow >= 0 ? items : [...items, ...extras].sort((a, b) => a - b);
  const sum = round(counted.reduce((a, r) => a + tb.nums[r][amountCol]!, 0));
  const target = subRow >= 0 ? subRow : totalRow;
  const printed = tb.nums[target][amountCol];
  tb.receipt = { amountCol, items, ...(subRow < 0 && extras.length ? { extras } : {}), totalRow, against: target, sum, printed };
  if (printed !== null && Math.abs(sum - printed) > 0.005) tb.flags.push({ r: target, c: amountCol, why: t('the items add up to {sum}, not {printed}: a line or a digit was misread', { sum: sum.toFixed(2), printed: printed.toFixed(2) }), sum: true });
  if (subRow >= 0) {
    let s = tb.nums[subRow][amountCol]!;
    // what is added after the subtotal: tax, tip, fees and discounts, not a running total or how it was paid
    for (let r = subRow + 1; r < totalRow; r++) if (tb.nums[r][amountCol] !== null && !TOTAL.test(label(r)) && (!PAID.test(label(r)) || BOUGHT.test(label(r)))) s +=
 tb.nums[r][amountCol]!;
    const tot = tb.nums[totalRow][amountCol]!;
    if (Math.abs(round(s) - tot) > 0.005) tb.flags.push({ r: totalRow, c: amountCol, why: t('subtotal and the lines after it make {sum}, not {printed}', { sum: round(s).toFixed(2), printed: tot.toFixed(2) }), sum: true });
  }
}
const round = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- into a workbook

const AMBER = '#FDF0C7';
/* what a sheet would run as a formula if it were typed in */
const FORMULA_LIKE = /^\s*[=+\-@]/;

/** One sheet per page read, and a "Check these" sheet listing every flagged cell and why. Receipts get formulas that
 *  add the items up next to the printed total, so a misread digit shows as a difference. */
export function paperBook(pages: { page: number; t: PaperTable }[]): Sheet[] {
  const book: Sheet[] = [], check = newSheet(t('Check these'));
  [t('Sheet'), t('Cell'), t('Reads'), t('Why to check')].forEach((h, c) => { check.cells.set(key(0, c), h); check.styles.set(key(0, c), { b: true }); });
  check.colW.set(3, 380); check.freeze = true;
  let cr = 1;
  for (const { page, t: tb } of pages) {
    const s = newSheet(t('Page {n}', { n: page + 1 }));
    tb.rows.forEach((row, r) => row.forEach((v, c) => {
      if (!v) return;
      const n = tb.nums[r][c];
      s.cells.set(key(r, c), n !== null ? String(n) : v);
      // a cell's own currency first (EUR 10 then USD 10 on one page), then the paper's
      const isMoney = tb.moneyCols ? tb.moneyCols[c] || !!tb.curs?.[r]?.[c] : tb.money, cc = tb.curs?.[r]?.[c] ?? tb.cur;
      // a whole number shows as printed (a year 2019, a postcode 90210, a count 3), decimals only where the paper has
      // them; a code with leading zeros (0199) is text, so its zeros stay
      if (n !== null) s.styles.set(key(r, c), { align: 'right', ...(isMoney ? { fmt: 'currency' as const } : /[.,]\d{1,2}\s*[)\-]?$|\.\d+/.test(v) ? { fmt: 'number' as const } : {}), ...(isMoney && cc ? { cur: cc } : {}) });
      // a code with leading zeros, and text that would read as a formula (=SUM(A1:A3) printed on the paper), is text
      else if (/^0\d+$/.test(v.trim()) || FORMULA_LIKE.test(v)) s.styles.set(key(r, c), { fmt: 'text' });
    }));
    for (const f of tb.flags) {
      s.styles.set(key(f.r, f.c), { ...s.styles.get(key(f.r, f.c)), fill: AMBER });
      check.cells.set(key(cr, 0), s.name); check.cells.set(key(cr, 1), addr(f.r, f.c));
      check.cells.set(key(cr, 2), s.cells.get(key(f.r, f.c)) ?? ''); check.cells.set(key(cr, 3), f.why);
      if (s.styles.get(key(f.r, f.c))?.fmt === 'text') check.styles.set(key(cr, 2), { fmt: 'text' });
      cr++;
    }
    if (tb.receipt && tb.receipt.items.length) {
      const { amountCol: c, items, extras = [], against: printedRow } = tb.receipt, r0 = tb.rows.length + 1;
      const counted = [...items, ...extras].sort((a, b) => a - b);
      const fmt = { align: 'right' as const, fmt: (tb.money ? 'currency' : 'number') as 'currency' | 'number', ...(tb.cur ? { cur: tb.cur } : {}) };
      s.cells.set(key(r0, 0), extras.length ? t('Items, tax and tip add up to') : t('Items add up to')); s.styles.set(key(r0, 0), { b: true });
      s.cells.set(key(r0, c), `=${counted.map(r => addr(r, c)).join('+')}`); s.styles.set(key(r0, c), fmt);
      s.cells.set(key(r0 + 1, 0), t('Difference from {line}', { line: tb.rows[printedRow].slice(0, c).join(' ').trim() || t('total') }));
      s.cells.set(key(r0 + 1, c), `=${addr(printedRow, c)}-${addr(r0, c)}`); s.styles.set(key(r0 + 1, c), fmt);
    }
    s.colW.set(0, 220);
    book.push(s);
  }
  if (cr === 1) check.cells.set(key(1, 3), t('Nothing to check: every value was read with confidence.'));
  book.push(check);
  return book;
}

/** A value checked by the person: the cell takes what they typed (read as a number when it is one), and its flags go.
 *  A receipt is added up again, so a fixed digit clears (or raises) the total check. */
export function settle(t: PaperTable, r: number, c: number, value: string) {
  t.rows[r][c] = value;
  const n = readNumber(value);
  t.nums[r][c] = n ? n.v : null;
  if (t.curs?.[r]) t.curs[r][c] = n?.cur;
  // a value corrected to money makes its column money (and the paper, if it was not)
  if (n?.money) { t.money = true; t.cur ??= n.cur; if (t.moneyCols) t.moneyCols[c] = true; }
  // a value corrected away from money: its column is judged again as when the page was first read
  else if (t.moneyCols) {
    const marks = t.moneyCols.map((_, k) => t.rows.some(row => { const v = row[k] ?? ''; return !!(readNumber(v) ?? readNumber(v.replace(/\s+/g, '')))?.money; }));
    t.moneyCols[c] = marks.some(Boolean) ? marks[c] : t.money && t.nums.some(row => row[c] !== null && !Number.isInteger(row[c]!));
  }
  t.flags = t.flags.filter(f => !(f.r === r && f.c === c) && !f.sum);
  receipt(t);
}
