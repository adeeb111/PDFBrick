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
  /** per cell: the currency the rest of the row, or the column's heading, gives an amount without one of its own */
  by?: (string | undefined)[][];
  /** per column: whether it holds money (a quantity column beside a price column does not) */
  moneyCols?: boolean[];
  flags: Flag[];
  /** where each cell was on the page (PDF points), so a value to check can be shown beside what the paper says */
  boxes: (Box | null)[][];
  kind: 'table' | 'receipt';
  /** receipts: the amount column, which rows are items, and the printed total row */
  receipt?: { amountCol: number; items: number[]; /** tax and tip lines counted with the items: there is no subtotal, or it includes them */ extras?: number[]; totalRow: number; against: number; sum: number; printed: number | null;
    /** the rows of each currency, when the amounts are in more than one: they cannot be added together */ mixed?: { cur: string; rows: number[] }[] };
}

const LOW = 80;

/** Reads "1,234.50", "$12", "(4.00)", "4.00-", "1.234,56", "৳ 250", and digits read as letters ("1O.5O"). */
const CUR: [RegExp, string][] = [[/€|\bEUR\b/i, 'EUR'], [/£|\bGBP\b/i, 'GBP'], [/¥|\bJPY\b/i, 'JPY'], [/৳|\bBDT\b|\bTk\b/i, 'BDT'], [/₹|\bINR\b|\bRs\.?(?=\s*\d)/i, 'INR'], [/\bUSD\b|US\$/i, 'USD'], [/\bCAD\b|C\$/i, 'CAD'], [/\bAUD\b|A\$/i, 'AUD'], [/\bCHF\b/i, 'CHF'], [/\bCNY\b|\bRMB\b/i, 'CNY'], [/\bMXN\b/i, 'MXN'], [/\bNZD\b|NZ\$/i, 'NZD'], [/\bHKD\b|HK\$/i, 'HKD'], [/\bSGD\b|S\$/i, 'SGD'], [/\bPKR\b/i, 'PKR'], [/\bAED\b/i, 'AED'], [/\bSAR\b/i, 'SAR'], [/\bKWD\b/i, 'KWD']];
/* a printed code says which money it is where a symbol could be several (CNY ¥ 42, PKR Rs. 42) */
const CODE = /\b(EUR|GBP|JPY|BDT|INR|USD|CAD|AUD|CHF|CNY|RMB|MXN|NZD|HKD|SGD|PKR|AED|SAR|KWD)\b/i;
const currencyIn = (s: string): string | undefined => { const m = CODE.exec(s)?.[1].toUpperCase(); return m === 'RMB' ? 'CNY' : m ?? CUR.find(([re]) => re.test(s))?.[1]; };
/* a cell that is only a currency (a column of its own beside the amounts): its code, "$" for a plain dollar sign */
const onlyCurrency = (s: string): string | undefined => { const v = s.trim().replace(/^\((.*)\)$/, '$1'); return !v || (v.replace(MONEY_MARK, '') && !/^Rs\.?$/i.test(v)) ? undefined : /^Rs/i.test(v) ? 'INR' : currencyIn(v) ?? '$'; };
/* a description that ends in one ("Meals EUR", "Total (USD)"): capitals only, words are words */
const endCurrency = (s: string): string | undefined => { const m = /(?:^|\s)\(?([A-Z]{2,3}|[A-Z]{0,2}\$|[€£¥৳₹])\)?[\s:]*$/.exec(s)?.[1]; return m ? onlyCurrency(m) : undefined; };
const ISO = /^[A-Z]{3}$/, DOLLARS = new Set(['USD', 'CAD', 'AUD', 'MXN', 'NZD', 'HKD', 'SGD']);
/** The currency of an amount: written with it, else what its row or heading says, else the paper's. "$" stands for a
 *  dollar sign on paper that names another currency, or two kinds of dollars. */
function currencyOf(tb: PaperTable, r: number, c: number): string | undefined {
  const cur = tb.curs?.[r]?.[c] ?? (/\$/.test(tb.rows[r][c]) ? '$' : tb.by?.[r]?.[c]) ?? tb.cur;
  if (cur !== '$') return cur;
  const named = new Set([...(tb.curs ?? []), ...(tb.by ?? [])].flat().filter(x => x && x !== '$')); if (tb.cur) named.add(tb.cur);
  const dollars = [...named].filter(x => DOLLARS.has(x!));
  return dollars.length === 1 ? dollars[0] : named.size ? '$' : undefined;
}
/* letters the reader mixes up with digits, as the digits they would be */
const asDigits = (s: string) => s.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
/** The text of a cell whose letters were read as digits (1O.5O), with the digits in their place (10.50). */
export const withDigits = (s: string) => { const cur = MONEY_MARK.exec(s); MONEY_MARK.lastIndex = 0; return cur ? s.split(MONEY_MARK).map(asDigits).join(cur[0]) : asDigits(s); };
// codes and symbols to take off before reading the digits: US$ and C$ as a whole, not just the $
const MONEY_MARK = /\b(?:US|C|A|NZ|HK|S)\$|[$€£¥৳₹]|\b(?:USD|CAD|EUR|GBP|BDT|INR|JPY|AUD|CHF|CNY|RMB|MXN|NZD|HKD|SGD|PKR|AED|SAR|KWD|Tk)\b|\bRs\.?(?=\s*\d)/gi;
// digits of other scripts read as 0–9: Bengali ০–৯, Devanagari ०–९, Arabic-Indic ٠–٩ and ۰–۹
// (the Arabic decimal and thousands marks too)
const toAscii = (s: string) => s.replace(/(?<=\d|[٠-٩۰-۹])٫/g, '.').replace(/(?<=[٠-٩۰-۹])٬/g, ',').replace(/[০-৯]/g, d => String(d.charCodeAt(0) - 0x09e6)).replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966)).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0));
/** `typed`: what a person typed or confirmed, whose letters are letters (the product code 2B is not 28). */
export function readNumber(raw: string, typed = false): { v: number; fixed: boolean; money: boolean; cur?: string; dotThousands?: boolean; bracket?: boolean } | null {
  let s = toAscii(raw.trim());
  if (!s) return null;
  const money = new RegExp(MONEY_MARK.source, 'i').test(s);
  const cur = currencyIn(s);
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
  if (!typed && letters && digits >= 1 && digits >= letters && /^[\dOoIl|SB.,]+$/.test(s)) {
    s = asDigits(s); fixed = true;
  }
  if (!/^\d[\d.,]*$/.test(s) && !/^[.,]\d+$/.test(s)) return null;
  // 000123 is a number in name only (an invoice or account number): it stays text, zeros and all
  if (/^0\d+$/.test(s)) return null;
  // more digits than a spreadsheet number keeps exactly (an account or parcel number): text, every digit kept
  if (s.replace(/\D/g, '').replace(/^0+/, '').length > 15) return null;
  // 1.234,56 (decimal comma) against 1,234.56; 0,125 is a decimal too: no thousands group starts with 0
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s) || /^(\d+,\d{1,2}|0+,\d+)$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  // 1.234.567: dots grouping thousands, twice or more (one dot, 1.234, stays a decimal and is flagged)
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '');
  // 1,234.56, and the Indian lakh grouping 1,23,456.78
  else if (/^(?!0+,)\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) || /^(?!0+,)\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(s) || /^\d+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\.\d+$/.test(s)) { /* .50 */ }
  else if (/^,\d{1,2}$/.test(s)) s = s.replace(',', '.');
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
        nrow[c] = n.v; crow[c] = n.cur;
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
      row[c] = fixed; nums[r][c] = n.v; curs[r][c] = n.cur;
    });
  }
  const out: PaperTable = { rows, nums, money: false, curs, flags, boxes, kind: 'table' };
  moneyOf(out);
  receipt(out);
  return out;
}

/** Columns that hold only currencies, and what they, a description's end or a heading say of the amounts without one. */
function currenciesBeside(tb: PaperTable): { by: (string | undefined)[][]; codeCols: boolean[] } {
  const { rows, nums } = tb, width = rows[0]?.length ?? 0, by = rows.map(() => Array<string | undefined>(width).fill(undefined));
  const lines = rows.map((_, r) => r).filter(r => nums[r].some(n => n !== null));
  const codeCols = Array.from({ length: width }, (_, c) => { const said = lines.filter(r => rows[r][c].trim()), n = said.filter(r => onlyCurrency(rows[r][c])).length; return n > 0 && n * 2 >= said.length && said.every(r => nums[r][c] === null); });
  /* in such a column a code not known here (SEK), or misread, is still another currency than the rest */
  const codeAt = (r: number, c: number) => onlyCurrency(rows[r][c]) ?? (codeCols[c] ? rows[r][c].trim() || undefined : undefined);
  const cents = Array.from({ length: width }, (_, c) => lines.some(r => nums[r][c] !== null && /[.,]\d{2}(?!\d)/.test(rows[r][c])));
  /* the codes stand before their amounts, unless the last such column has none after it */
  const last = codeCols.lastIndexOf(true), before = lines.some(r => nums[r].some((n, c) => c > last && n !== null));
  for (const r of lines) {
    const at = rows[r].map((_, c) => c).filter(c => nums[r][c] === null && codeAt(r, c));
    at.forEach((c, i) => {
      const [from, to] = before ? [c + 1, at[i + 1] ?? width] : [(at[i - 1] ?? -1) + 1, c];
      const has = nums[r].map((_, k) => k).filter(k => k >= from && k < to && nums[r][k] !== null), money = has.filter(k => cents[k]);
      /* (EUR | 2 | 20.00: the quantity is no money) */
      for (const k of money.length ? money : has.slice(-1)) by[r][k] = codeAt(r, c);
    });
    for (let c = 1, said: string | undefined; c < width; c++) {
      if (nums[r][c] === null) { if (rows[r][c].trim()) said = undefined; continue; }
      const left = rows[r].slice(0, c).findLastIndex(v => v.trim()); if (left >= 0 && nums[r][left] === null) said = endCurrency(rows[r][left]);
      if (cents[c] || nums[r].findLastIndex(n => n !== null) === c) by[r][c] ??= said;
    }
  }
  for (let c = 0; c < width; c++) {
    let head: string | undefined;
    if (!codeCols[c]) rows.forEach((row, r) => { if (nums[r][c] === null) head = onlyCurrency(row[c]) ?? head; else by[r][c] ??= head; });
  }
  return { by, codeCols };
}

/** Whether the page holds money, in which currency, and in which columns: worked out again after each correction, so a
 *  USD corrected to EUR leaves no USD behind. */
function moneyOf(tb: PaperTable) {
  const width = tb.rows[0]?.length ?? 0, marked = Array<boolean>(width).fill(false);
  let money = false;
  tb.rows.forEach((row, r) => row.forEach((v, c) => { if (tb.nums[r][c] !== null && (tb.curs?.[r]?.[c] || new RegExp(MONEY_MARK.source, 'i').test(v))) money = marked[c] = true; }));
  // a code on the paper's own lines (a header saying EUR, a total "Tk 250") counts even beside plain numbers
  const cur = tb.curs?.flat().find(Boolean) ?? tb.rows.flat().map(currencyIn).find(Boolean);
  tb.money = money || !!cur;
  tb.by = currenciesBeside(tb).by;
  if (cur) tb.cur = cur; else delete tb.cur;
  // which columns are money: those with a sign or code in them; with none marked, those with cents (12.50), so a
  // quantity column (2, 3) beside the prices stays a plain number
  tb.moneyCols = marked.some(Boolean) ? marked : marked.map((_, c) => tb.money && tb.nums.some(r => r[c] !== null && !Number.isInteger(r[c]!)));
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
  /* (a column of currencies after the amounts is not the amounts) */
  const { codeCols } = currenciesBeside(tb);
  let amountCol = width - 1; while (amountCol > 1 && codeCols[amountCol]) amountCol--;
  const amounts = tb.nums.filter(r => r[amountCol] !== null).length;
  const label = (r: number) => tb.rows[r].slice(0, amountCol).join(' ').replace(/\s+/g, ' ').trim();
  const amount = (r: number) => tb.nums[r][amountCol], of = (rows: number[]) => round(rows.reduce((a, r) => a + amount(r)!, 0)), same = (a: number, b: number) => Math.abs(round(a) - b) <= 0.005;
  // how it was paid (cash, a card, change), not something bought
  const paid = (r: number) => PAID.test(label(r)) && !BOUGHT.test(label(r)) && !TOTAL.test(label(r)) && !SUB.test(label(r));
  // the last total line on the paper is the total (a "Total" higher up may be a running one), but once it is paid the
  // receipt is added up: "Balance due 0.00" under the cash and the change is what is left to pay
  let totalRow = -1;
  for (let r = 0; r < tb.rows.length; r++) {
    if (amount(r) === null) continue;
    if (TOTAL.test(label(r))) totalRow = r; else if (totalRow >= 0 && paid(r)) break;
  }
  if (amounts < 2 || totalRow < 0) return;
  tb.kind = 'receipt';
  const lines = tb.rows.map((_, r) => r).filter(r => r < totalRow && amount(r) !== null && !TOTAL.test(label(r)));
  const subs = lines.filter(r => SUB.test(label(r))), subRow = subs[0] ?? -1, target = subRow >= 0 ? subRow : totalRow, printed = amount(target)!;
  const before = lines.filter(r => r < target), items = before.filter(r => !EXTRA.test(label(r))), taxes = before.filter(r => EXTRA.test(label(r)));
  // with no subtotal, the total includes the tax and tip printed above it; a subtotal does when that is what it adds up to
  const withTax = taxes.length > 0 && (subRow < 0 || (!same(of(items), printed) && same(of([...items, ...taxes]), printed)));
  const counted = withTax ? before : items, sum = of(counted);
  tb.receipt = { amountCol, items, ...(withTax ? { extras: taxes } : {}), totalRow, against: target, sum, printed };
  // amounts in more than one currency are never added together: each is added up on its own, and the total is asked about
  const money = [...lines.filter(r => !subs.includes(r) && (r < target || !paid(r)))], curOf = (r: number) => currencyOf(tb, r, amountCol);
  const codes = [...new Set([...money, ...subs, totalRow].map(curOf))];
  if (codes.length > 1) {
    tb.receipt.mixed = [...new Set(money.map(curOf))].map(cur => ({ cur: cur ?? '', rows: money.filter(r => curOf(r) === cur) }));
    tb.flags.push({ r: totalRow, c: amountCol, why: t('these amounts are in {list}: they cannot be added up without converting them', { list: codes.map(c => c ?? '—').join(', ') }), sum: true });
    return;
  }
  if (!same(sum, printed)) tb.flags.push({ r: target, c: amountCol, why: t('the items add up to {sum}, not {printed}: a line or a digit was misread', { sum: sum.toFixed(2), printed: printed.toFixed(2) }), sum: true });
  if (subRow >= 0) {
    let s = printed, section = 0;
    const off = (r: number, want: number) => tb.flags.push({ r, c: amountCol, why: t('subtotal and the lines after it make {sum}, not {printed}', { sum: round(want).toFixed(2), printed: amount(r)!.toFixed(2) }), sum: true });
    // what is added after the subtotal: tax, tip, fees and discounts, not how it was paid. Another subtotal is the
    // running one (10.00, then 5.00 more: 15.00) or that of its own part (5.00); either way it adds nothing
    for (const r of lines) {
      if (r <= subRow || paid(r)) continue;
      if (subs.includes(r)) { if (!same(s, amount(r)!) && !same(section, amount(r)!)) { off(r, s); s = amount(r)!; } section = 0; } else { s += amount(r)!; section += amount(r)!; }
    }
    const tot = amount(totalRow)!, above = withTax ? 0 : of(taxes);
    // (a tax printed above a subtotal that leaves it out is in the total)
    if (!same(s, tot) && !same(s + above, tot)) off(totalRow, s + above);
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
      const own = tb.curs?.[r]?.[c] ?? tb.by?.[r]?.[c], isMoney = tb.moneyCols ? tb.moneyCols[c] || !!own : tb.money, cc = n === null ? undefined : currencyOf(tb, r, c);
      // a whole number shows as printed (a year 2019, a postcode 90210, a count 3), decimals only where the paper has
      // them; a code with leading zeros (0199) is text, so its zeros stay
      if (n !== null) s.styles.set(key(r, c), { align: 'right', ...(isMoney ? { fmt: 'currency' as const } : /[.,]\d{1,2}\s*[)\-]?$|\.\d+/.test(v) ? { fmt: 'number' as const } : {}), ...(isMoney && cc && ISO.test(cc) ? { cur: cc } : {}) });
      // a code with leading zeros, and text that would read as a formula (=SUM(A1:A3) printed on the paper), is text
      // (and so is a number of more digits than a sheet keeps, or a code a sheet would read as one, 1E5)
      else if (/^0\d+$/.test(v.trim()) || v.replace(/\D/g, '').length > 15 || /^\d+(\.\d+)?E[+-]?\d+$/i.test(v.trim()) || FORMULA_LIKE.test(v)) s.styles.set(key(r, c), { fmt: 'text' });
    }));
    for (const f of tb.flags) {
      s.styles.set(key(f.r, f.c), { ...s.styles.get(key(f.r, f.c)), fill: AMBER });
      check.cells.set(key(cr, 0), s.name); check.cells.set(key(cr, 1), addr(f.r, f.c));
      check.cells.set(key(cr, 2), s.cells.get(key(f.r, f.c)) ?? ''); check.cells.set(key(cr, 3), f.why);
      if (s.styles.get(key(f.r, f.c))?.fmt === 'text') check.styles.set(key(cr, 2), { fmt: 'text' });
      cr++;
    }
    if (tb.receipt?.mixed) {
      const c = tb.receipt.amountCol;
      tb.receipt.mixed.forEach(({ cur, rows }, i) => {
        const r0 = tb.rows.length + 1 + i;
        s.cells.set(key(r0, 0), t('{currency} amounts add up to', { currency: cur || '—' })); s.styles.set(key(r0, 0), { b: true });
        s.cells.set(key(r0, c), `=${rows.map(r => addr(r, c)).join('+')}`); s.styles.set(key(r0, c), { align: 'right', fmt: 'currency', ...(ISO.test(cur) ? { cur } : {}) });
      });
    } else if (tb.receipt && tb.receipt.items.length) {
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
  const n = readNumber(value, true);
  /* (a value confirmed as it was read keeps its number, "$ 12 .50" read from two pieces; not one whose letters were
     taken for digits: what is confirmed is the text) */
  if (value !== t.rows[r][c] || n || readNumber(value)) { t.nums[r][c] = n ? n.v : null; if (t.curs?.[r]) t.curs[r][c] = n?.cur; }
  t.rows[r][c] = value;
  t.flags = t.flags.filter(f => !(f.r === r && f.c === c) && !f.sum);
  moneyOf(t);
  receipt(t);
}
