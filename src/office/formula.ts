// Spreadsheet formulas: =A1+B2*3, =SUM(A1:A10), =IF(B2>0,"yes","no"), =VLOOKUP(…), =Sheet2!C4 …
// A small parser and evaluator; the functions themselves come from formula.js (MIT), which
// follows Excel's behaviour for several hundred functions.
import * as F from '@formulajs/formulajs';

export type Val = number | string | boolean | null | Err;
export class Err { constructor(public code: string) {} toString() { return this.code; } }
export const ERR = { div: new Err('#DIV/0!'), name: new Err('#NAME?'), ref: new Err('#REF!'), val: new Err('#VALUE!'), circ: new Err('#CIRC!'), na: new Err('#N/A'), num: new Err('#NUM!'), nul: new Err('#NULL!') };

export interface Book {
  /** raw input of a cell (formula text starts with "=") */
  raw(sheet: string, r: number, c: number): string;
  sheets(): string[];
  /** How far a sheet's cells reach, for whole-column and whole-row ranges (A:A, 2:2); 2000 × 200 when not given. */
  extent?(sheet: string): { rows: number; cols: number };
  /** a formula with the structured references in it (SalesTable[Amount], [@Amount]) turned into the cells they
   *  stand for, as worked out at this cell (office/sheet-table.ts); none: such references are not read */
  plain?(f: string, sheet: string, r: number, c: number): string;
  /** true when the cell is formatted as Text: its raw input is shown as typed (00123 stays 00123) */
  text?(sheet: string, r: number, c: number): boolean;
  /** Excel's defined names usable from a sheet: name (upper case) → what it stands for (Sheet1!$A$1:$A$9, 0.2) */
  names?(sheet: string): Record<string, string> | undefined;
  /** the number format a cell was given, so a formula working on a date can show a date too */
  fmt?(sheet: string, r: number, c: number): NumFmt | undefined;
}

// ---------------------------------------------------------------- addresses
export const colName = (c: number) => { let s = ''; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
export const colIndex = (s: string) => [...s.toUpperCase()].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
export const addr = (r: number, c: number) => `${colName(c)}${r + 1}`;
export function parseRef(s: string): { r: number; c: number } | null {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(s);
  // row 0 and anything past Excel's last row or column (XFD1048576) is not a cell
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 1_048_576 || colIndex(m[1]) > 16_383) return null;
  return { r: Number(m[2]) - 1, c: colIndex(m[1]) };
}

/** A sheet name as written before ! without quotes: letters of any language (Données, Übersicht), digits, _ and . */
export const SHEET_WORD = String.raw`[\p{L}_][\p{L}\p{N}_.]*`;
const QUOTED = String.raw`'((?:[^']|''){1,62})'`;
const SHEET_PREFIX = new RegExp(String.raw`^(?:${QUOTED}|(${SHEET_WORD})):(?:${QUOTED}|(${SHEET_WORD}))!|^(?:${QUOTED}|(${SHEET_WORD}))!`, 'u');
/** How a sheet name is written in a formula: as it is when it can be, otherwise in quotes ('Q1 Sales'!A1). */
export function sheetRef(name: string): string {
  const plain = new RegExp(`^${SHEET_WORD}$`, 'u').test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) && !/^R\d*C\d*$/i.test(name) && !/^(TRUE|FALSE)$/i.test(name);
  return plain ? name : `'${name.replace(/'/g, "''")}'`;
}

// ---------------------------------------------------------------- tokens and parser
type Tok = { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'ref'; v: string; sheet?: string; sheet2?: string } | { t: 'whole'; kind: 'col' | 'row'; a: number; b: number; sheet?: string; sheet2?: string } | { t: 'name'; v: string } | { t: 'op'; v: string } | { t: 'bool'; v: boolean } | { t: 'err'; v: string };
function lex(s: string): Tok[] {
  const out: Tok[] = []; let i = 0, braces = 0, spaced = false;
  const isRefTok = (k?: Tok) => k?.t === 'ref' || k?.t === 'whole';
  // a space between two references is Excel's intersection: =SUM(C1:C3 C2:C3) adds the cells both cover
  const push = (k: Tok) => { if (spaced && isRefTok(k) && isRefTok(out.at(-1))) out.push({ t: 'op', v: ' ' }); out.push(k); spaced = false; };
  while (i < s.length) {
    const c = s[i], rest = s.slice(i);
    if (/\s/.test(c)) { i++; spaced = true; continue; }
    if (c === '"') { let j = i + 1, v = ''; while (j < s.length) { if (s[j] === '"' && s[j + 1] === '"') { v += '"'; j += 2; } else if (s[j] === '"') break; else v += s[j++]; } if (j >= s.length) throw ERR.val; push({ t: 'str', v }); i = j + 1; continue; }
    // a whole row range (2:5) before numbers, so 2 is not read as a number on its own
    let m: RegExpExecArray | null = /^\$?(\d+):\$?(\d+)(?![\d.])/.exec(rest);
    if (m && Number(m[1]) >= 1 && Number(m[2]) >= 1) { push({ t: 'whole', kind: 'row', a: Number(m[1]) - 1, b: Number(m[2]) - 1 }); i += m[0].length; continue; }
    if (/[0-9.]/.test(c)) { const n = /^(\d+(?:\.\d*)?|\.\d+)(e[+-]?\d+)?/i.exec(rest); if (!n) throw ERR.val; push({ t: 'num', v: Number(n[0]) }); i += n[0].length; continue; }
    if (c === '#') { const e = /^#[A-Z0-9/]+[!?]?/.exec(rest); push({ t: 'err', v: e?.[0] ?? '#VALUE!' }); i += e?.[0].length ?? 1; continue; }
    const two = s.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '<>') { push({ t: 'op', v: two }); i += 2; continue; }
    if (c === '{') braces++; else if (c === '}') braces = Math.max(0, braces - 1);
    // inside an array constant ; starts a new row; elsewhere it separates arguments, as , does
    if ('+-*/^&=<>(),:%;{}'.includes(c)) { push({ t: 'op', v: c === ';' && !braces ? ',' : c }); i++; continue; }
    // a sheet-qualified reference: Sheet2!A1, 'My sheet'!A1, Données!A1, a range through several sheets (Jan:Mar!B2,
    // 'Jan:Mar'!B2 as Excel writes it), and whole columns or rows of a sheet (Sheet2!A:A, Sheet2!2:5)
    const p = SHEET_PREFIX.exec(rest);
    if (p) {
      const un = (q?: string) => q?.replace(/''/g, "'");
      let sheet = un(p[1] ?? p[2] ?? p[5] ?? p[6])!, sheet2 = un(p[3] ?? p[4]);
      // a quoted name with a colon in it is two sheets: a sheet's own name cannot hold a colon
      if (sheet2 === undefined && p[5] !== undefined && sheet.includes(':')) [sheet, sheet2] = sheet.split(':', 2) as [string, string];
      const body = rest.slice(p[0].length);
      const cell = /^\$?[A-Za-z]{1,3}\$?\d+(?![\p{L}\p{N}_(])/u.exec(body);
      const col = /^\$?([A-Za-z]{1,3}):\$?([A-Za-z]{1,3})(?![\p{L}\p{N}_.(!])/u.exec(body), row = /^\$?(\d+):\$?(\d+)(?![\d.])/.exec(body);
      if (cell) { push({ t: 'ref', v: cell[0], sheet, sheet2 }); i += p[0].length + cell[0].length; continue; }
      if (col) { push({ t: 'whole', kind: 'col', a: colIndex(col[1]), b: colIndex(col[2]), sheet, sheet2 }); i += p[0].length + col[0].length; continue; }
      if (row && Number(row[1]) >= 1 && Number(row[2]) >= 1) { push({ t: 'whole', kind: 'row', a: Number(row[1]) - 1, b: Number(row[2]) - 1, sheet, sheet2 }); i += p[0].length + row[0].length; continue; }
      throw ERR.ref;
    }
    m = /^\$?[A-Za-z]{1,3}\$?\d+(?![\p{L}\p{N}_(])/u.exec(rest);
    if (m) { push({ t: 'ref', v: m[0] }); i += m[0].length; continue; }
    // whole columns: A:C, $B:$B
    m = /^\$?([A-Za-z]{1,3}):\$?([A-Za-z]{1,3})(?![\p{L}\p{N}_.(!])/u.exec(rest);
    if (m) { push({ t: 'whole', kind: 'col', a: colIndex(m[1]), b: colIndex(m[2]) }); i += m[0].length; continue; }
    m = NAME_START.exec(rest);
    // Excel writes functions newer than 2007 with a prefix in the file (_xlfn.CONCAT, _xlfn._xlws.SORT): the
    // function is the same one
    if (m) { const u = m[0].toUpperCase().replace(/^(?:_XLFN\.|_XLWS\.|_XLPM\.)+/, ''); push(u === 'TRUE' || u === 'FALSE' ? { t: 'bool', v: u === 'TRUE' } : { t: 'name', v: u }); i += m[0].length; continue; }
    throw ERR.val;
  }
  return out;
}

type RangeNode = { k: 'range'; a: { r: number; c: number }; b: { r: number; c: number }; sheet?: string; sheet2?: string; whole?: 'col' | 'row' };
type Node = { k: 'lit'; v: Val } | { k: 'arr'; v: Val[][] } | { k: 'ref'; r: number; c: number; sheet?: string } | RangeNode | { k: 'isect'; a: Node; b: Node } | { k: 'nm'; name: string } | { k: 'fn'; name: string; args: Node[] } | { k: 'bin'; op: string; a: Node; b: Node } | { k: 'un'; op: string; a: Node };

export function parse(src: string): Node {
  const t = lex(src); let i = 0;
  const peek = () => t[i], next = () => t[i++];
  const isOp = (v: string) => peek()?.t === 'op' && (peek() as { v: string }).v === v;
  const prec: Record<string, number> = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };
  const expr = (min = 0): Node => {
    let a = unary();
    for (;;) {
      const tk = peek();
      if (!tk || tk.t !== 'op' || !(tk.v in prec) || prec[tk.v] < min) return a;
      next();
      // every operator works left to right, ^ too: =2^3^2 is (2^3)^2 = 64, as in Excel
      a = { k: 'bin', op: tk.v, a, b: expr(prec[tk.v] + 1) };
    }
  };
  const unary = (): Node => {
    if (isOp('-') || isOp('+')) { const op = (next() as { v: string }).v; return { k: 'un', op, a: unary() }; }
    let a = primary();
    while (isOp('%')) { next(); a = { k: 'bin', op: '/', a, b: { k: 'lit', v: 100 } }; }
    return a;
  };
  const primary = (): Node => {
    let a = operand();
    while (isOp(' ')) { next(); a = { k: 'isect', a, b: operand() }; }
    return a;
  };
  const operand = (): Node => {
    const tk = next();
    if (!tk) throw ERR.val;
    if (tk.t === 'whole') return tk.kind === 'col' ? { k: 'range', a: { r: 0, c: tk.a }, b: { r: 0, c: tk.b }, whole: 'col', sheet: tk.sheet, sheet2: tk.sheet2 } : { k: 'range', a: { r: tk.a, c: 0 }, b: { r: tk.b, c: 0 }, whole: 'row', sheet: tk.sheet, sheet2: tk.sheet2 };
    if (tk.t === 'num' || tk.t === 'str' || tk.t === 'bool') return { k: 'lit', v: tk.v };
    if (tk.t === 'err') return { k: 'lit', v: new Err(tk.v) };
    if (tk.t === 'ref') {
      const a = parseRef(tk.v);
      if (!a) throw ERR.ref;
      if (isOp(':')) { next(); const e = next(); const b = e?.t === 'ref' ? parseRef(e.v) : null; if (!b) throw ERR.ref; return { k: 'range', a, b, sheet: tk.sheet, sheet2: tk.sheet2 }; }
      if (tk.sheet2) return { k: 'range', a, b: a, sheet: tk.sheet, sheet2: tk.sheet2 };
      return { k: 'ref', ...a, sheet: tk.sheet };
    }
    if (tk.t === 'op' && tk.v === '{') {
      // an array constant: {1,2,3} is a row, {1;2;3} a column
      const rows: Val[][] = [[]];
      for (;;) {
        let neg = false;
        if (isOp('-')) { next(); neg = true; } else if (isOp('+')) next();
        const e = next();
        if (e?.t === 'num') rows[rows.length - 1].push(neg ? -e.v : e.v);
        else if (!neg && (e?.t === 'str' || e?.t === 'bool')) rows[rows.length - 1].push(e.v);
        else if (!neg && e?.t === 'err') rows[rows.length - 1].push(new Err(e.v));
        else throw ERR.val;
        if (isOp(',')) { next(); continue; }
        if (isOp(';')) { next(); rows.push([]); continue; }
        if (isOp('}')) { next(); break; }
        throw ERR.val;
      }
      if (rows.some(r => r.length !== rows[0].length)) throw ERR.val;
      return { k: 'arr', v: rows };
    }
    if (tk.t === 'name') {
      // a name with no brackets after it is one of the workbook's defined names, worked out when the formula runs
      if (!isOp('(')) return { k: 'nm', name: tk.v };
      next();
      const args: Node[] = [];
      if (!isOp(')')) { do { args.push(isOp(',') || isOp(')') ? { k: 'lit', v: null } : expr()); } while (isOp(',') && next()); }
      if (!isOp(')')) throw ERR.val;
      next();
      return { k: 'fn', name: tk.v, args };
    }
    if (tk.t === 'op' && tk.v === '(') { const e = expr(); if (!isOp(')')) throw ERR.val; next(); return e; }
    throw ERR.val;
  };
  const n = expr();
  if (i < t.length) throw ERR.val;
  return n;
}

// ---------------------------------------------------------------- evaluation
/** Text used as a number reads as Excel reads typed input (" 5", "1,234", "12%", "$5", a date), never as JavaScript
 *  does ("0x10" is not 16, and blank text is not 0). */
const num = (v: Val): number | Err => {
  if (v instanceof Err) return v;
  if (v === null) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  const n = v.trim() === '' ? null : literal(v);
  return typeof n === 'number' ? n : ERR.val;
};
/** A number as text, as Excel turns one into text: at most 15 significant digits (0.1+0.2 is "0.3"). */
export const numText = (n: number): string => {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  return String(Number(n.toPrecision(15))).replace(/e([+-])(\d)$/, 'e$10$2').toUpperCase();
};
const str = (v: Val) => (v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : typeof v === 'number' ? numText(v) : String(v));

/** Whether the person's dates put the month before the day (1/2/2024 is 2 January), as their system shows dates. */
let monthFirst: boolean | undefined;
const isMonthFirst = () => {
  if (monthFirst === undefined) {
    try { const p = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(2024, 10, 22)); monthFirst = p.findIndex(x => x.type === 'month') < p.findIndex(x => x.type === 'day'); }
    catch { monthFirst = true; }
  }
  return monthFirst;
};
/** A day number for a date and time, or null when there is no such day. */
const dayNumber = (y: number, mo: number, da: number, h = 0, mi = 0, se = 0): number | null => {
  const ms = Date.UTC(y, mo - 1, da, h, mi, se), back = new Date(ms);
  if (y < 1900 || back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== da) return null;
  const n = (ms - Date.UTC(1899, 11, 30)) / 86400000;
  return n < 61 ? n - 1 : n;
};
const timeOf = (h: string, mi: string, se: string | undefined, ap: string | undefined): number | null => {
  let hh = Number(h); const mm = Number(mi), ss = Number(se ?? 0);
  if (ap) { if (hh < 1 || hh > 12) return null; hh = hh % 12 + (/^p/i.test(ap) ? 12 : 0); }
  return hh < 24 && mm < 60 && ss < 60 ? (hh * 3600 + mm * 60 + ss) / 86400 : null;
};
const TIME = String.raw`(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?(?:\s*([ap]m?))?`;
const ISO_DATE = new RegExp(String.raw`^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]${TIME})?$`, 'i');
const SLASH_DATE = new RegExp(String.raw`^(\d{1,2})/(\d{1,2})/(\d{4}|\d{2})(?:\s+${TIME})?$`, 'i');
const TIME_ONLY = new RegExp(`^${TIME}$`, 'i');
const NAME_START = new RegExp(`^${SHEET_WORD}`, 'u');
const MONEY = /^(-?)\s*([$€£¥])\s*(-?)(.*)$/;
const PLAIN = /^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$|^-?\.\d+$/;

/** Turns a cell's raw text into a value: numbers, booleans, percentages, money, dates and times as Excel takes them
 *  when typed, otherwise text. */
export function literal(raw: string): Val {
  // a leading apostrophe makes the rest text, shown and saved without it, as in Excel ('007 is the text 007)
  if (raw.startsWith("'")) return raw.slice(1);
  const t = raw.trim();
  // only an empty cell is blank: a cell holding a space is text, as in Excel
  if (t === '') return raw === '' ? null : raw;
  if (PLAIN.test(t)) return Number(t.replace(/,/g, ''));
  if (/^-?(\d+\.?\d*|\.\d+)e[+-]?\d+$/i.test(t) && Number.isFinite(Number(t))) return Number(t);
  if (/^-?\d+(\.\d+)?%$/.test(t)) return Number(t.slice(0, -1)) / 100;
  if (/^(true|false)$/i.test(t)) return /^true$/i.test(t);
  // an error value as Excel writes it (a cell kept from an .xlsx: #DIV/0!) is that error, so formulas pass it on
  const err = Object.values(ERR).find(e => e.code === t.toUpperCase()); if (err) return err;
  // money and accounting negatives: $1,234.50, -$5, €3.20, (100)
  { const par = /^\((.+)\)$/.exec(t), inner = par ? par[1].trim() : t, m = MONEY.exec(inner);
    const body = m ? `${m[1] || m[3]}${m[4].trim()}` : inner;
    if ((par || m) && !(m && m[1] && m[3]) && PLAIN.test(body)) { const n = Number(body.replace(/,/g, '')); return par ? -Math.abs(n) : n; } }
  // a typed date (2024-01-31, or with a time) is a date: a day number, as in Excel, so =A1+1 is the next day
  let d = ISO_DATE.exec(t);
  if (d) {
    const day = dayNumber(+d[1], +d[2], +d[3]), time = d[4] ? timeOf(d[4], d[5], d[6], d[7]) : 0;
    if (day !== null && time !== null) return day + time;
  }
  // a date with slashes, in the order the person's system writes dates (1/2/2024), with a two-digit year as Excel
  // reads one (29 is 2029, 30 is 1930)
  d = SLASH_DATE.exec(t);
  if (d) {
    const y = d[3].length === 2 ? (Number(d[3]) < 30 ? 2000 : 1900) + Number(d[3]) : Number(d[3]);
    const [mo, da] = isMonthFirst() ? [+d[1], +d[2]] : [+d[2], +d[1]];
    const day = dayNumber(y, mo, da), time = d[4] ? timeOf(d[4], d[5], d[6], d[7]) : 0;
    if (day !== null && time !== null) return day + time;
  }
  // a time of day (14:30, 2:30 PM) is the part of a day it is: 14:30 is 0.604…
  d = TIME_ONLY.exec(t);
  if (d) { const time = timeOf(d[1], d[2], d[3], d[4]); if (time !== null) return time; }
  return raw;
}

/** The format typed text shows in when the cell has none of its own: 12.5% as a percentage, $5 as money, a typed date
 *  or time as one (Excel keeps what was typed this way). */
export function typedFmt(raw: string): NumFmt | undefined {
  const t = raw.trim();
  if (!t || typeof literal(t) !== 'number') return undefined;
  if (/%$/.test(t)) return 'percent';
  // (only $, the app's own currency: a euro amount typed is given its currency when it is typed)
  if (/\$/.test(t)) return 'currency';
  if (/^\d{4}-\d{1,2}-\d{1,2}|^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(t)) return 'date';
  if (TIME_ONLY.test(t)) return 'time';
  return undefined;
}

/** Functions that work on numbers: text, TRUE and FALSE in their ranges are left out, as in Excel (=SUM over
 *  "12 apples" and 5 is 5, never 17). */
const NUMERIC = new Set(['SUM', 'PRODUCT', 'SUMPRODUCT', 'AVERAGE', 'MAX', 'MIN', 'MEDIAN', 'MODE', 'MODE.SNGL', 'STDEV', 'STDEV.S', 'STDEV.P', 'STDEVP', 'VAR', 'VAR.S', 'VAR.P', 'VARP', 'GEOMEAN', 'HARMEAN', 'AVEDEV', 'DEVSQ', 'LARGE', 'SMALL', 'KURT', 'SKEW', 'PERCENTILE', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE', 'QUARTILE.INC', 'QUARTILE.EXC', 'SUMSQ']);
/** Functions that pick cells out of a range: an error elsewhere in the range does not matter, only in what they use. */
const LOOKUP = new Set(['VLOOKUP', 'HLOOKUP', 'LOOKUP', 'MATCH', 'INDEX', 'CHOOSE', 'ROWS', 'COLUMNS', 'XLOOKUP']);
/** Functions that count: errors are counted (COUNTA) or skipped (COUNT), never passed on. */
const COUNTS = new Set(['COUNT', 'COUNTA', 'COUNTBLANK', 'COUNTIF', 'COUNTIFS', 'AGGREGATE']);
const ERROR_TYPE: Record<string, number> = { '#NULL!': 1, '#DIV/0!': 2, '#VALUE!': 3, '#REF!': 4, '#NAME?': 5, '#NUM!': 6, '#N/A': 7 };

/** The most cells one range may cover. */
export const MAX_RANGE_CELLS = 2_000_000;
/** How deep one formula may lean on others before the rest of the chain is worked out separately. */
const MAX_DEPTH = 200;
/** Thrown to stop at MAX_DEPTH: the cell named is worked out on its own first, and then the formula again. */
class Deep { constructor(public sheet: string, public r: number, public c: number) {} }

export class Calc {
  /** worked-out values by sheet, then by row × 16384 + column */
  private cache = new Map<string, Map<number, Val>>();
  private busy = new Set<string>();
  /** cells set aside to be finished once what they lean on is worked out */
  private pending = new Set<string>();
  private depth = 0;
  /** names being worked out (a name that stands for itself is an error, not a hang) and their parsed forms */
  private naming = new Set<string>();
  private parsed = new Map<string, Node | Err>();
  constructor(private book: Book) {}
  reset() { this.cache.clear(); }
  /** A formula (with its =) worked out as if it were in this cell, without keeping its answer (a rule's formula in
   *  conditional formatting). */
  evaluate(sheet: string, f: string, r: number, c: number): Val {
    if (this.book.plain && f.includes('[')) f = this.book.plain(f.startsWith('=') ? f : `=${f}`, sheet, r, c);
    let n = this.parsed.get(f);
    if (!n) { try { n = parse(f.replace(/^=/, '')); } catch (e) { n = e instanceof Err ? e : ERR.val; } this.parsed.set(f, n); }
    if (n instanceof Err) return n;
    // a long chain the formula reaches is worked out first, a part at a time (as value() does), then the formula
    for (let tries = 0; tries < 100; tries++) {
      try {
        let v = this.eval(n, sheet);
        if (Array.isArray(v)) v = this.one(v as Val[][], n, sheet, r, c);
        return v === null ? 0 : v;
      } catch (e) {
        if (e instanceof Deep) { this.value(e.sheet, e.r, e.c); continue; }
        return e instanceof Err ? e : ERR.val;
      }
    }
    return ERR.val;
  }

  value(sheet: string, r: number, c: number): Val {
    if (this.depth > 0) return this.cell(sheet, r, c);
    // A long chain (a running balance over thousands of rows) is worked out from its far end back, a part at a time,
    // rather than by one recursion as deep as the chain, which runs out of stack.
    const todo: [string, number, number][] = [[sheet, r, c]];
    for (;;) {
      const [s, rr, cc] = todo[todo.length - 1];
      try {
        const v = this.cell(s, rr, cc);
        todo.pop(); this.pending.delete(`${s}!${rr},${cc}`);
        if (!todo.length) return v;
        const [ps, pr, pc] = todo[todo.length - 1]; this.pending.delete(`${ps}!${pr},${pc}`);
      } catch (e) {
        if (!(e instanceof Deep)) throw e;
        this.pending.add(`${s}!${rr},${cc}`);
        todo.push([e.sheet, e.r, e.c]);
      }
    }
  }

  private cell(sheet: string, r: number, c: number): Val {
    let sc = this.cache.get(sheet);
    if (!sc) this.cache.set(sheet, (sc = new Map()));
    const ck = r * 16384 + c, hit = sc.get(ck);
    if (hit !== undefined) return hit;
    const raw = this.book.raw(sheet, r, c);
    // a cell formatted as Text shows what was typed, even =A1 (as in Excel): imported text that starts with = is
    // kept this way so it is never run as a formula
    const text = raw !== '' && !!this.book.text?.(sheet, r, c);
    /* a leading apostrophe only marks text, in a Text cell too: it is never shown */
    if (text || !raw.startsWith('=') || raw.length < 2) { const v = text ? (raw.startsWith("'") ? raw.slice(1) : raw) : literal(raw); sc.set(ck, v); return v; }
    const key = `${sheet}!${r},${c}`;
    if (this.busy.has(key) || this.pending.has(key)) return ERR.circ;
    if (this.depth >= MAX_DEPTH) throw new Deep(sheet, r, c);
    this.busy.add(key); this.depth++;
    let v: Val;
    try {
      const src = this.book.plain && raw.includes('[') ? this.book.plain(raw, sheet, r, c) : raw;
      let n = this.parsed.get(src);
      if (!n) { try { n = parse(src.slice(1)); } catch (e) { n = e instanceof Err ? e : ERR.val; } this.parsed.set(src, n); }
      v = n instanceof Err ? n : this.eval(n, sheet);
      if (Array.isArray(v)) v = this.one(v as Val[][], n as Node, sheet, r, c);
      // a formula that points at an empty cell shows 0, as in Excel
      if (v === null) v = 0;
    } catch (e) {
      if (e instanceof Deep) throw e;
      v = e instanceof Err ? e : ERR.val;
    } finally { this.busy.delete(key); this.depth--; }
    sc.set(ck, v);
    return v;
  }

  /** A formula that gives a block of cells shows one value, as in Excel before spilling: a single cell is itself, and a
   *  column (or row) of cells gives the one in this cell's row (or column). Anything else is #VALUE!, never quietly
   *  the top-left cell. */
  private one(v: Val[][], n: Node, sheet: string, r: number, c: number): Val {
    if (v.length === 1 && v[0]?.length === 1) return v[0][0];
    // a defined name standing for a range is that range
    for (let k = 0; n.k === 'nm' && k < 50; k++) {
      const to = this.book.names?.(sheet)?.[n.name], p = to === undefined ? undefined : this.parsed.get(`=${to.replace(/^=/, '')}`);
      if (!p || p instanceof Err) break;
      n = p;
    }
    if (n.k !== 'range' || n.sheet2 !== undefined) return ERR.val;
    const r0 = n.whole === 'col' ? 0 : Math.min(n.a.r, n.b.r), c0 = n.whole === 'row' ? 0 : Math.min(n.a.c, n.b.c);
    if (v[0]?.length === 1 && r - r0 >= 0 && r - r0 < v.length) return v[r - r0][0];
    if (v.length === 1 && c - c0 >= 0 && c - c0 < v[0].length) return v[0][c - c0];
    return ERR.val;
  }

  /** The format a cell shows in: its own; a date for a typed date; and a date for a formula whose answer is a date
   *  (=A1+1 where A1 is a date, =DATE(…), =TODAY()) while the cell itself is still General. */
  fmtAt(sheet: string, r: number, c: number, fmt?: NumFmt): NumFmt | undefined {
    const raw = this.book.raw(sheet, r, c), own = cellFmt(raw, fmt);
    if (own && own !== 'general') return own;
    return raw.startsWith('=') && this.isDate(raw, sheet, 0) ? 'date' : own;
  }
  private isDate(raw: string, sheet: string, depth: number): boolean {
    if (depth > 8) return false;
    let n = this.parsed.get(raw);
    if (!n) { try { n = parse(raw.slice(1)); } catch (e) { n = e instanceof Err ? e : ERR.val; } this.parsed.set(raw, n); }
    if (n instanceof Err) return false;
    const dated = (x: Node): boolean => {
      if (x.k === 'fn') return DATE_FNS.has(x.name) || ((x.name === 'MIN' || x.name === 'MAX') && x.args.some(dated));
      if (x.k === 'ref') {
        const s = this.sheetName(x.sheet, sheet); if (s === null) return false;
        const f = this.book.fmt?.(s, x.r, x.c), rw = this.book.raw(s, x.r, x.c);
        if (cellFmt(rw, f) === 'date') return true;
        return (!f || f === 'general') && rw.startsWith('=') && this.isDate(rw, s, depth + 1);
      }
      // a date plus or minus days is a date; a date minus a date is a number of days
      if (x.k === 'bin' && x.op === '+') return dated(x.a) !== dated(x.b);
      if (x.k === 'bin' && x.op === '-') return dated(x.a) && !dated(x.b);
      return false;
    };
    return dated(n);
  }

  /** Excel finds sheets whatever the case: =data!A1 reads the sheet named Data */
  private sheetName(want: string | undefined, here: string): string | null {
    if (want === undefined) return here;
    const all = this.book.sheets();
    return all.includes(want) ? want : all.find(n => n.toLowerCase() === want.toLowerCase()) ?? null;
  }

  /** A range with whole columns or rows made as long as the sheet's cells reach. */
  private span(n: RangeNode, s: string): RangeNode {
    if (!n.whole) return n;
    const ext = this.book.extent?.(s) ?? { rows: 2000, cols: 200 };
    return n.whole === 'col' ? { ...n, a: { r: 0, c: n.a.c }, b: { r: Math.max(0, ext.rows - 1), c: n.b.c }, whole: undefined } : { ...n, a: { r: n.a.r, c: 0 }, b: { r: n.b.r, c: Math.max(0, ext.cols - 1) }, whole: undefined };
  }

  private range(n: RangeNode, sheet: string): Val[][] {
    // through several sheets: the same cells of every sheet from the first named to the last, in tab order
    if (n.sheet2 !== undefined) {
      const all = this.book.sheets(), a = this.sheetName(n.sheet, sheet), b = this.sheetName(n.sheet2, sheet);
      if (a === null || b === null) throw ERR.ref;
      const i = all.indexOf(a), j = all.indexOf(b), out: Val[][] = [];
      for (let k = Math.min(i, j); k <= Math.max(i, j); k++) out.push(...this.range({ ...n, sheet: all[k], sheet2: undefined }, sheet));
      return out;
    }
    const s = this.sheetName(n.sheet, sheet);
    if (s === null) throw ERR.ref;
    // a whole column or row reaches as far as the sheet's cells do
    n = this.span(n, s);
    // a range so big that reading it would freeze the app (=SUM(A1:XFD1048576)) is refused; real sheets in PDFBrick are
    // far smaller than this
    if ((Math.abs(n.a.r - n.b.r) + 1) * (Math.abs(n.a.c - n.b.c) + 1) > MAX_RANGE_CELLS) throw ERR.num;
    const out: Val[][] = [], c1 = Math.min(n.a.c, n.b.c), c2 = Math.max(n.a.c, n.b.c);
    for (let r = Math.min(n.a.r, n.b.r); r <= Math.max(n.a.r, n.b.r); r++) { const row: Val[] = new Array(c2 - c1 + 1); for (let c = c1; c <= c2; c++) row[c - c1] = this.cell(s, r, c); out.push(row); }
    return out;
  }

  /** The cells two references both cover (Excel's space operator), as a range; #NULL! when they do not meet. */
  private intersect(n: Extract<Node, { k: 'isect' }>, sheet: string): Val {
    const box = (x: Node): RangeNode | null => {
      if (x.k === 'ref') return { k: 'range', a: { r: x.r, c: x.c }, b: { r: x.r, c: x.c }, sheet: x.sheet };
      if (x.k === 'range' && x.sheet2 === undefined) { const s = this.sheetName(x.sheet, sheet); return s === null ? null : { ...this.span(x, s), sheet: x.sheet }; }
      if (x.k === 'isect') { const v = this.intersect(x, sheet); return v instanceof Err ? null : (this.lastBox ?? null); }
      return null;
    };
    const a = box(n.a), b = box(n.b);
    if (!a || !b) return ERR.val;
    const sa = this.sheetName(a.sheet, sheet), sb = this.sheetName(b.sheet, sheet);
    if (sa === null || sb === null) return ERR.ref;
    const r1 = Math.max(Math.min(a.a.r, a.b.r), Math.min(b.a.r, b.b.r)), r2 = Math.min(Math.max(a.a.r, a.b.r), Math.max(b.a.r, b.b.r));
    const c1 = Math.max(Math.min(a.a.c, a.b.c), Math.min(b.a.c, b.b.c)), c2 = Math.min(Math.max(a.a.c, a.b.c), Math.max(b.a.c, b.b.c));
    if (sa !== sb || r1 > r2 || c1 > c2) return ERR.nul;
    this.lastBox = { k: 'range', a: { r: r1, c: c1 }, b: { r: r2, c: c2 }, sheet: sa };
    return this.range(this.lastBox, sheet) as unknown as Val;
  }
  private lastBox: RangeNode | undefined;

  private eval(n: Node, sheet: string): Val {
    switch (n.k) {
      case 'lit': return n.v;
      case 'arr': return n.v as unknown as Val;
      case 'ref': { const s = this.sheetName(n.sheet, sheet); if (s === null) return ERR.ref; return this.cell(s, n.r, n.c); }
      case 'range': return this.range(n, sheet) as unknown as Val;
      case 'isect': return this.intersect(n, sheet);
      case 'nm': {
        const to = this.book.names?.(sheet)?.[n.name];
        // a name that leads back to itself is an error; a long chain of names that each stand for the next is fine
        if (to === undefined || this.naming.has(n.name)) return ERR.name;
        if (this.naming.size > 500) return ERR.num;
        let p = this.parsed.get(`=${to.replace(/^=/, '')}`);
        if (!p) { try { p = parse(to.replace(/^=/, '')); } catch (e) { p = e instanceof Err ? e : ERR.name; } this.parsed.set(`=${to.replace(/^=/, '')}`, p); }
        if (p instanceof Err) return p;
        this.naming.add(n.name);
        try { return this.eval(p, sheet); } finally { this.naming.delete(n.name); }
      }
      case 'un': { const a = num(this.eval(n.a, sheet)); return a instanceof Err ? a : n.op === '-' ? -a : a; }
      case 'bin': {
        const A = this.eval(n.a, sheet), B = this.eval(n.b, sheet);
        if (A instanceof Err) return A; if (B instanceof Err) return B;
        if (n.op === '&') return str(A) + str(B);
        if (['=', '<>', '<', '>', '<=', '>='].includes(n.op)) {
          // A blank cell equals "" next to text, 0 next to a number and FALSE next to TRUE/FALSE, as in Excel.
          const blank = (o: Val) => typeof o === 'string' ? '' : typeof o === 'boolean' ? false : 0;
          const a0 = A ?? blank(B), b0 = B ?? blank(A);
          // different kinds compare by kind, as in Excel: every number < every text < FALSE < TRUE
          const rank = (o: Val) => (typeof o === 'number' ? 0 : typeof o === 'string' ? 1 : 2);
          if (rank(a0) !== rank(b0)) { const p = rank(a0), q = rank(b0); return n.op === '=' ? false : n.op === '<>' ? true : n.op === '<' ? p < q : n.op === '>' ? p > q : n.op === '<=' ? p <= q : p >= q; }
          const x = typeof a0 === 'string' && typeof b0 === 'string' ? a0.toLowerCase() : a0, y = typeof a0 === 'string' && typeof b0 === 'string' ? b0.toLowerCase() : b0;
          return n.op === '=' ? x === y : n.op === '<>' ? x !== y : n.op === '<' ? x < y : n.op === '>' ? x > y : n.op === '<=' ? x <= y : x >= y;
        }
        const a = num(A), b = num(B);
        if (a instanceof Err) return a; if (b instanceof Err) return b;
        if (n.op === '/' && b === 0) return ERR.div;
        const out = n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : n.op === '/' ? a / b : Math.pow(a, b);
        // too large, or a negative number to a fractional power: Excel's #NUM!, never Infinity or NaN
        return Number.isFinite(out) ? out : ERR.num;
      }
      case 'fn': return this.call(n, sheet);
    }
  }

  private call(n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    const name = n.name;
    if (name === 'IF') {
      const c = this.eval(n.args[0], sheet); if (c instanceof Err) return c;
      // as Excel: text "TRUE"/"FALSE" counts as the truth value, other text is #VALUE!
      let t: boolean;
      if (typeof c === 'string') { if (/^true$/i.test(c.trim())) t = true; else if (/^false$/i.test(c.trim())) t = false; else if (c === '') t = false; else return ERR.val; }
      else t = !!c && c !== 0;
      return this.eval(n.args[t ? 1 : 2] ?? { k: 'lit', v: false }, sheet);
    }
    if (name === 'IFERROR' || name === 'IFNA') {
      const v = this.first(this.eval(n.args[0], sheet));
      return v instanceof Err && (name === 'IFERROR' || v.code === '#N/A') ? this.eval(n.args[1] ?? { k: 'lit', v: '' }, sheet) : v;
    }
    // the functions that ask about errors are answered here: formula.js knows only its own error values
    if (name === 'ISERROR' || name === 'ISERR' || name === 'ISNA' || name === 'ERROR.TYPE') {
      if (n.args.length !== 1) return ERR.val;
      const v = this.first(this.eval(n.args[0], sheet));
      if (name === 'ERROR.TYPE') return v instanceof Err ? ERROR_TYPE[v.code] ?? ERR.na : ERR.na;
      return v instanceof Err && (name === 'ISERROR' || (name === 'ISNA' ? v.code === '#N/A' : v.code !== '#N/A'));
    }
    if (name === 'XLOOKUP') return this.xlookup(n, sheet);
    if (name in AGG) return this.aggregate(name, n, sheet);
    const fn = (F as unknown as Record<string, unknown>)[name] ?? (F as unknown as Record<string, Record<string, unknown>>)[name.split('.')[0]]?.[name.split('.')[1]];
    if (typeof fn !== 'function' && !(name in OWN)) return ERR.name;
    let args = n.args.map(a => this.eval(a, sheet));
    if (NUMERIC.has(name)) {
      // text and truth values in a range or a cell reference are left out; typed in the formula they count as numbers
      const keep = (x: Val) => (typeof x === 'number' || x instanceof Err ? x : null);
      args = args.map((v, i) => Array.isArray(v) ? (v as Val[][]).map(row => row.map(keep)) as unknown as Val : n.args[i].k === 'ref' ? keep(v) : v === null || v instanceof Err ? v : num(v));
    }
    // an error inside a range counts too (=SUM over a #DIV/0! cell is #DIV/0!, and a sum over itself is circular),
    // except for the functions that pick cells out of a range (only the cell they use matters) and those that count
    const ranged = !LOOKUP.has(name) && !COUNTS.has(name) && args.some(a => Array.isArray(a)) ? (args.filter(a => Array.isArray(a)).flat(2) as unknown[]).find(v => v instanceof Err) as Err | undefined : undefined;
    const bad = COUNTS.has(name) ? undefined : args.find(a => a instanceof Err) as Err | undefined ?? ranged;
    if (bad) return bad;
    if (name in OWN) return OWN[name](args);
    try {
      const r = (fn as (...a: unknown[]) => unknown)(...args.map(a => (a instanceof Err ? new Error(a.code) : Array.isArray(a) ? (a as Val[][]).map(row => row.map(x => (x instanceof Err ? new Error(x.code) : x))) : a)));
      if (r instanceof Error) return new Err(r.message?.startsWith('#') ? r.message : '#VALUE!');
      if (r instanceof Date) return name === 'DATEVALUE' ? Math.floor(excelDate(r)) : excelDate(r);
      if (typeof r === 'number' && !Number.isFinite(r)) return ERR.num;
      return (r as Val) ?? null;
    } catch { return ERR.val; }
  }

  /** SUM, AVERAGE, MIN, MAX and PRODUCT in one pass over their cells: they are by far the most used, and a running
   *  total (=SUM($A$1:A5000) down a column) reads millions of cells. Numbers in ranges and cell references count,
   *  text and TRUE/FALSE there do not; typed in the formula, text that reads as a number and TRUE/FALSE count. */
  private aggregate(name: string, n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    let sum = 0, prod = 1, count = 0, lo = Infinity, hi = -Infinity, err: Err | undefined;
    const add = (x: number) => { sum += x; prod *= x; count++; if (x < lo) lo = x; if (x > hi) hi = x; };
    for (const a of n.args) {
      // a range on one sheet is read straight from the worked-out cells, without making a copy of it first
      if (a.k === 'range' && a.sheet2 === undefined) {
        const s = this.sheetName(a.sheet, sheet);
        if (s === null) { err ??= ERR.ref; continue; }
        const b = this.span(a, s), r1 = Math.min(b.a.r, b.b.r), r2 = Math.max(b.a.r, b.b.r), c1 = Math.min(b.a.c, b.b.c), c2 = Math.max(b.a.c, b.b.c);
        if ((r2 - r1 + 1) * (c2 - c1 + 1) > MAX_RANGE_CELLS) { err ??= ERR.num; continue; }
        let sc = this.cache.get(s); if (!sc) this.cache.set(s, (sc = new Map()));
        for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
          let x = sc.get(r * 16384 + c);
          if (x === undefined) x = this.cell(s, r, c);
          if (typeof x === 'number') add(x); else if (x instanceof Err) err ??= x;
        }
        continue;
      }
      const v = this.eval(a, sheet);
      if (Array.isArray(v)) { for (const row of v as Val[][]) for (const x of row) { if (typeof x === 'number') add(x); else if (x instanceof Err) err ??= x; } }
      else if (v instanceof Err) err ??= v;
      else if (a.k === 'ref' || a.k === 'nm') { if (typeof v === 'number') add(v); }
      else if (v !== null || a.k !== 'lit') { const x = num(v); if (x instanceof Err) err ??= x; else add(x); }
    }
    if (err) return err;
    if (!n.args.length && name !== 'SUM') return ERR.val;
    const out = AGG[name](sum, prod, count, lo, hi);
    return typeof out === 'number' && !Number.isFinite(out) ? ERR.num : out;
  }

  /** The first cell of a range given where one value is wanted. */
  private first(v: Val): Val { return Array.isArray(v) ? ((v as Val[][])[0]?.[0] ?? null) : v; }

  /** XLOOKUP(what, where, results, [if not found], [match: 0 exact, -1 or next smaller, 1 or next larger, 2 wildcard],
   *  [search: 1 first to last, -1 last to first]) */
  private xlookup(n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    if (n.args.length < 3) return ERR.val;
    const want = this.first(this.eval(n.args[0], sheet)), look = this.eval(n.args[1], sheet), res = this.eval(n.args[2], sheet);
    if (want instanceof Err) return want;
    if (!Array.isArray(look) || !Array.isArray(res)) return ERR.val;
    const L = look as Val[][], R = res as Val[][];
    const byRow = L[0].length === 1, list = byRow ? L.map(r => r[0]) : L[0];
    if (!byRow && L.length !== 1) return ERR.val;
    if (byRow ? R.length !== L.length : R[0].length !== list.length) return ERR.val;
    const opt = (i: number, d: number) => { const v = n.args[i] ? num(this.first(this.eval(n.args[i], sheet))) : d; return v instanceof Err ? d : v; };
    const mode = opt(4, 0), dir = opt(5, 1) < 0 ? -1 : 1;
    const norm = (v: Val) => (typeof v === 'string' ? v.toLowerCase() : v);
    const w = norm(want ?? 0);
    const rx = mode === 2 && typeof want === 'string' ? new RegExp(`^${want.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/~\*/g, '\u0001').replace(/~\?/g, '\u0002').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/\u0001/g, '\\*').replace(/\u0002/g, '\\?')}$`, 'i') : null;
    let hit = -1, near = -1;
    for (let k = 0; k < list.length; k++) {
      const i = dir > 0 ? k : list.length - 1 - k, v = norm(list[i]);
      if (rx ? typeof list[i] === 'string' && rx.test(list[i] as string) : v === w) { hit = i; break; }
      if ((mode === -1 || mode === 1) && typeof v === typeof w && v !== null && w !== null && !(v instanceof Err)) {
        const better = (x: Val) => (mode === -1 ? x! < w! && (near < 0 || x! > norm(list[near])!) : x! > w! && (near < 0 || x! < norm(list[near])!));
        if (better(v)) near = i;
      }
    }
    if (hit < 0) hit = near;
    if (hit < 0) return n.args[3] && !(n.args[3].k === 'lit' && n.args[3].v === null) ? this.eval(n.args[3], sheet) : ERR.na;
    const out = byRow ? [R[hit]] : R.map(r => [r[hit]]);
    return out.length === 1 && out[0].length === 1 ? out[0][0] : (out as unknown as Val);
  }
}

/** The answers of the functions worked out by Calc.aggregate. */
const AGG: Record<string, (sum: number, prod: number, count: number, lo: number, hi: number) => Val> = {
  SUM: sum => sum,
  PRODUCT: (_s, prod, count) => (count ? prod : 0),
  AVERAGE: (sum, _p, count) => (count ? sum / count : ERR.div),
  MIN: (_s, _p, count, lo) => (count ? lo : 0),
  MAX: (_s, _p, count, _l, hi) => (count ? hi : 0),
};

/** Functions done here rather than by formula.js, where formula.js differs from Excel. */
const OWN: Record<string, (a: Val[]) => Val> = {
  SUBSTITUTE: ([text, from, to, nth]) => {
    const s = str(text), f = str(from), t = str(to);
    if (!f) return s;
    if (nth === undefined || nth === null) return s.split(f).join(t);
    const k = num(nth); if (k instanceof Err) return k; if (k < 1) return ERR.val;
    // only that occurrence is replaced: =SUBSTITUTE("aaa","a","b",2) is "aba"
    let at = -1; for (let i = 0; i < Math.floor(k); i++) { at = s.indexOf(f, at + 1); if (at < 0) return s; }
    return s.slice(0, at) + t + s.slice(at + f.length);
  },
  TEXT: ([v, fmt]) => {
    const f = str(fmt), x = typeof v === 'number' ? v : num(v);
    if (x instanceof Err) return typeof v === 'string' ? (f.includes('@') ? f.replace(/@/g, v) : v) : x;
    return formatText(x, f);
  },
  DATEVALUE: ([v]) => {
    if (typeof v !== 'string') return ERR.val;
    const d = literal(v);
    if (typeof d === 'number' && typedFmt(v) === 'date') return Math.floor(d);
    // other forms (31 January 2024, Jan 31, 2024) are read by the browser, in local time, then made a whole day
    const t = new Date(v);
    return Number.isNaN(t.getTime()) || /^\s*\d+(\.\d+)?\s*$/.test(v) ? ERR.val : Math.floor(excelDate(t));
  },
  // Excel's day 60 is 29 February 1900, a day that never was; formula.js gives 1 March for it
  DAY: ([v]) => datePart(v, 'd'),
  MONTH: ([v]) => datePart(v, 'm'),
  YEAR: ([v]) => datePart(v, 'y'),
};
function datePart(v: Val, part: 'y' | 'm' | 'd'): Val {
  const x = typeof v === 'string' ? OWN.DATEVALUE([v]) : v === null ? 0 : v;
  if (x instanceof Err) return x;
  if (typeof x !== 'number' && typeof x !== 'boolean') return ERR.val;
  const n = Math.floor(Number(x));
  if (n < 0 || n >= 2_958_466) return ERR.num;
  if (n === 60) return part === 'y' ? 1900 : part === 'm' ? 2 : 29;
  if (n === 0) return part === 'y' ? 1900 : part === 'm' ? 1 : 0;
  const d = fromExcelDate(n);
  return part === 'y' ? d.getUTCFullYear() : part === 'm' ? d.getUTCMonth() + 1 : d.getUTCDate();
}

/** Functions whose answer is a date. */
const DATE_FNS = new Set(['DATE', 'TODAY', 'NOW', 'EDATE', 'EOMONTH', 'DATEVALUE', 'WORKDAY', 'WORKDAY.INTL']);

/** Dates are numbers of days as in Excel: 1 is 1900-01-01. Excel counts a 29 February 1900 that never was (serial 60),
 *  so serials before 1 March 1900 sit one day later than a plain day count from 1899-12-30. A date from formula.js is
 *  read by its local calendar day and time, so the time zone (and old zones that were off by seconds) never shifts it. */
export const excelDate = (d: Date) => { const n = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()) - Date.UTC(1899, 11, 30)) / 86400000; return n < 61 ? n - 1 : n; };
export const fromExcelDate = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.round((n < 60 ? n + 1 : n) * 86400) * 1000);

export type NumFmt = 'general' | 'number' | 'currency' | 'percent' | 'date' | 'time' | 'text';
/** cur: the currency's ISO code for 'currency' cells (a receipt in euros shows €); none means the app's default. */
/** The format a cell shows in: its own, or the one its typed text implies (2024-01-31 a date, 12.5% a percentage)
 *  while its format is still General. */
export const cellFmt = (raw: unknown, fmt?: NumFmt): NumFmt | undefined =>
  (!fmt || fmt === 'general') && typeof raw === 'string' && !raw.startsWith('=') ? typedFmt(raw) ?? fmt : fmt;

const pad2 = (n: number) => String(n).padStart(2, '0');
/** The time of day of a day number: 14:30, or 14:30:15 when it has seconds. */
const clock = (v: number) => { const s = Math.round((v - Math.floor(v)) * 86400) % 86400; return `${Math.floor(s / 3600)}:${pad2(Math.floor(s / 60) % 60)}${s % 60 ? `:${pad2(s % 60)}` : ''}`; };

export function show(v: Val, fmt: NumFmt = 'general', cur?: string): string {
  if (v instanceof Err) return v.code;
  if (v === null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') {
    if (fmt === 'number') return v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (fmt === 'currency') { try { return v.toLocaleString(undefined, { style: 'currency', currency: cur || 'CAD', currencyDisplay: 'narrowSymbol' }); } catch { return v.toLocaleString(undefined, { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol' }); } }
    if (fmt === 'percent') return `${(v * 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
    if (fmt === 'time') return v >= 0 ? clock(v) : '#####';
    // a day number before 1900 or after the year 9999 is no date: it shows #####, as in Excel, rather than breaking;
    // a date with a time of day shows the time too
    if (fmt === 'date') {
      if (!(v >= 0 && v < 2_958_466)) return '#####';
      const day = Math.floor(v), time = Math.round((v - day) * 86400) ? ` ${clock(v).replace(/^(\d):/, '0$1:')}` : '';
      // Excel's day 60 is 29 February 1900, which the calendar never had
      if (day === 60) return `1900-02-29${time}`;
      const d = fromExcelDate(day);
      return Number.isNaN(d.getTime()) ? '#####' : d.toISOString().slice(0, 10) + time;
    }
    // a very small number shows in E notation, not as 0; a very large one too, rather than with digits never typed
    if (!Number.isInteger(v) && v !== 0 && Math.abs(v) < 1e-9) return v.toExponential(2).toUpperCase();
    if (Math.abs(v) >= 1e15) return v.toExponential(5).replace(/\.?0+e/, 'e').replace(/e([+-])(\d)$/, 'e$10$2').toUpperCase();
    return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e10) / 1e10);
  }
  return v;
}

// ---------------------------------------------------------------- TEXT(value, format)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Rounds half away from zero at a number of decimals, without binary fractions getting in the way (1.005 → 1.01). */
const roundTo = (n: number, d: number) => Math.sign(n) * Number(`${Math.round(Number(`${Math.abs(n)}e${d}`))}e-${d}`);

/** A number shown by an Excel format code: 0.00, #,##0, 0%, 000, 0.00E+00, $#,##0.00, yyyy-mm-dd, h:mm AM/PM… */
export function formatText(x: number, code: string): string {
  const sections: string[] = []; let cur = '', q = false;
  for (let i = 0; i < code.length; i++) { const ch = code[i]; if (ch === '"') q = !q; if (ch === '\\' && !q) { cur += ch + (code[++i] ?? ''); continue; } if (ch === ';' && !q) { sections.push(cur); cur = ''; } else cur += ch; }
  sections.push(cur);
  let sec = sections[0], sign = '';
  if (x < 0 && sections.length > 1 && sections[1] !== '') { sec = sections[1]; x = -x; }
  else if (x === 0 && sections.length > 2) sec = sections[2];
  else if (x < 0) { sign = '-'; x = -x; }
  // colours and conditions in brackets are left out; elapsed time ([h]) is kept
  sec = sec.replace(/\[(?![hms]+\])[^\]]*\]/gi, '');
  const bare = sec.replace(/"[^"]*"|\\./g, '');
  if (/^\s*general\s*$/i.test(sec)) return sign + show(x);
  if (/[ymdhs]/i.test(bare.replace(/[eE][+-]/g, '')) && !/[0#?]/.test(bare.replace(/\.0+/g, ''))) return sign + formatDate(x, sec);
  // literal pieces, and the run of digit places between them
  const toks: { lit?: string; ph?: string }[] = [];
  for (let i = 0; i < sec.length; i++) {
    const ch = sec[i];
    if (ch === '"') { const j = sec.indexOf('"', i + 1); toks.push({ lit: sec.slice(i + 1, j < 0 ? undefined : j) }); i = j < 0 ? sec.length : j; }
    else if (ch === '\\') toks.push({ lit: sec[++i] ?? '' });
    else if (ch === '_') { toks.push({ lit: ' ' }); i++; }
    else if (ch === '*') i++;
    else if (/[0#?.,]/.test(ch)) toks.push({ ph: ch });
    else if (/[eE]/.test(ch) && /[+-]/.test(sec[i + 1] ?? '')) { toks.push({ ph: `E${sec[i + 1]}` }); i++; }
    else toks.push({ lit: ch });
  }
  const firstPh = toks.findIndex(t => t.ph && /[0#?]/.test(t.ph)), lastPh = toks.length - 1 - [...toks].reverse().findIndex(t => t.ph && /[0#?]/.test(t.ph));
  const lits = (a: number, b: number) => toks.slice(a, b).map(t => t.lit ?? (t.ph === '.' || t.ph === ',' ? t.ph : '')).join('');
  const pct = (bare.match(/%/g) ?? []).length;
  x *= 100 ** pct;
  if (firstPh < 0) return sign + lits(0, toks.length);
  const body = toks.slice(firstPh, lastPh + 1).map(t => t.ph ?? '').join('');
  // commas right after the last digit place divide by a thousand each
  let tail = 0; for (let k = lastPh + 1; k < toks.length && toks[k].ph === ','; k++) tail++;
  x /= 1000 ** tail;
  const [mant, expo] = body.split(/E[+-]/);
  const [ip, dp = ''] = mant.split('.');
  const decMax = (dp.match(/[0#?]/g) ?? []).length, decMin = (dp.match(/0/g) ?? []).length, intMin = (ip.match(/0/g) ?? []).length;
  let e = 0;
  if (expo !== undefined && x !== 0) { e = Math.floor(Math.log10(x)); x /= 10 ** e; if (roundTo(x, decMax) >= 10) { x /= 10; e++; } }
  let [is, ds = ''] = roundTo(x, decMax).toFixed(decMax).split('.');
  while (ds.length > decMin && ds.endsWith('0')) ds = ds.slice(0, -1);
  if (is === '0' && intMin === 0) is = '';
  is = is.padStart(intMin, '0');
  if (ip.includes(',')) is = is.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  let out = is + (mant.includes('.') ? `.${ds}` : '');
  if (expo !== undefined) { const es = body.match(/E([+-])/)![1]; out += `E${e < 0 ? '-' : es === '+' ? '+' : ''}${String(Math.abs(e)).padStart(expo.length, '0')}`; }
  return sign + lits(0, firstPh) + out + lits(lastPh + 1 + tail, toks.length);
}

function formatDate(v: number, sec: string): string {
  const day = Math.floor(v), secs = Math.round((v - day) * 86400), d = fromExcelDate(day);
  const Y = day === 60 ? 1900 : d.getUTCFullYear(), M = day === 60 ? 2 : d.getUTCMonth() + 1, D = day === 60 ? 29 : day === 0 ? 0 : d.getUTCDate(), W = day === 0 ? 6 : (day + 6) % 7;
  const H = Math.floor(secs / 3600) % 24, MI = Math.floor(secs / 60) % 60, S = secs % 60;
  const ampm = /AM\/PM|A\/P/i.test(sec);
  const toks: { k: string; lit?: string }[] = [];
  for (let i = 0; i < sec.length;) {
    const rest = sec.slice(i), ch = sec[i];
    if (ch === '"') { const j = sec.indexOf('"', i + 1); toks.push({ k: 'lit', lit: sec.slice(i + 1, j < 0 ? undefined : j) }); i = j < 0 ? sec.length : j + 1; continue; }
    if (ch === '\\') { toks.push({ k: 'lit', lit: sec[i + 1] ?? '' }); i += 2; continue; }
    const m = /^(\[h+\]|\[m+\]|\[s+\]|AM\/PM|am\/pm|A\/P|a\/p|y+|m+|d+|h+|s+|\.0+)/i.exec(rest);
    if (m) { toks.push({ k: m[0] }); i += m[0].length; continue; }
    toks.push({ k: 'lit', lit: ch }); i++;
  }
  // m is minutes right after an hour or right before seconds, otherwise the month
  const isTime = (k?: string) => !!k && /^(h+|\[h+\])$/i.test(k), isSec = (k?: string) => !!k && /^(s+|\[s+\])$/i.test(k);
  const coded = toks.filter(t => t.k !== 'lit');
  return toks.map(t => {
    const k = t.k, lk = k.toLowerCase();
    if (k === 'lit') return t.lit;
    const at = coded.indexOf(t);
    if (/^m+$/.test(lk) && (isTime(coded[at - 1]?.k) || isSec(coded[at + 1]?.k))) return lk.length >= 2 ? pad2(MI) : String(MI);
    if (/^y+$/.test(lk)) return lk.length <= 2 ? pad2(Y % 100) : String(Y);
    if (/^m+$/.test(lk)) return lk.length === 1 ? String(M) : lk.length === 2 ? pad2(M) : lk.length === 3 ? MONTHS[M - 1].slice(0, 3) : lk.length === 5 ? MONTHS[M - 1][0] : MONTHS[M - 1];
    if (/^d+$/.test(lk)) return lk.length === 1 ? String(D) : lk.length === 2 ? pad2(D) : lk.length === 3 ? DAYS[W].slice(0, 3) : DAYS[W];
    if (/^h+$/.test(lk)) { const h = ampm ? (H % 12 || 12) : H; return lk.length >= 2 ? pad2(h) : String(h); }
    if (/^s+$/.test(lk)) return lk.length >= 2 ? pad2(S) : String(S);
    if (/^\[h+\]$/.test(lk)) return String(day * 24 + H);
    if (/^\[m+\]$/.test(lk)) return String((day * 24 + H) * 60 + MI);
    if (/^\[s+\]$/.test(lk)) return String(Math.round(v * 86400));
    if (lk === 'am/pm') return H < 12 ? 'AM' : 'PM';
    if (lk === 'a/p') return H < 12 ? 'A' : 'P';
    if (/^\.0+$/.test(lk)) return `.${'0'.repeat(lk.length - 1)}`;
    return k;
  }).join('');
}

// ---------------------------------------------------------------- references in formula text
/** One end of a reference: a cell (both parts), a whole column (r is -1) or a whole row (c is -1). */
export interface RefEnd { r: number; c: number; rAbs: boolean; cAbs: boolean }
/** A reference as written in a formula: A1, $A$1:B2, Sheet2!A:A, 'Q1 a'!3:5, Jan:Mar!B2. */
export interface RefText { sheet?: string; sheet2?: string; kind: 'cell' | 'col' | 'row'; a: RefEnd; b?: RefEnd; /** the sheet part as written, with its ! */ prefix: string }

const Q = String.raw`'(?:[^']|''){1,62}'`;
const REF_RX = new RegExp(String.raw`("(?:[^"]|"")*")|((?:${Q}|${SHEET_WORD})(?::(?:${Q}|${SHEET_WORD}))?!)?(?:(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?::(\$?)([A-Za-z]{1,3})(\$?)(\d+))?|(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})|(\$?)(\d+):(\$?)(\d+))(?![\p{L}\p{N}_(!.])`, 'gu');
const PREFIX_RX = new RegExp(`^(${Q}|${SHEET_WORD})(?::(${Q}|${SHEET_WORD}))?$`, 'u');
const unq = (s: string) => (s.startsWith("'") ? s.slice(1, -1).replace(/''/g, "'") : s);

/** Goes through the references in a formula (text in quotes is left alone) and puts back what `fn` gives for each: a
 *  changed reference, other text (#REF!), or nothing to leave it as it was. */
export function mapRefs(f: string, fn: (x: RefText) => RefText | string | undefined): string {
  return f.replace(REF_RX, (all: string, ...g: unknown[]) => {
    const [str, pre, cA, col, rA, row, cB, col2, rB, row2, wcA, wc1, wcB, wc2, wrA, wr1, wrB, wr2] = g as (string | undefined)[];
    const at = g[18] as number, src = g[19] as string;
    if (str) return all;
    // part of a longer name (LOG10, a defined name such as Tax2024): not a reference
    if (/[\p{L}\p{N}_.$']/u.test(src[at - 1] ?? '')) return all;
    let sheet: string | undefined, sheet2: string | undefined;
    if (pre) {
      const body = pre.slice(0, -1), m = PREFIX_RX.exec(body);
      sheet = unq(m?.[1] ?? body); sheet2 = m?.[2] !== undefined ? unq(m[2]) : undefined;
      // Excel writes a range through quoted sheets as 'Jan a:Mar b'!B2: a sheet's own name cannot hold a colon
      if (sheet2 === undefined && body.startsWith("'") && sheet.includes(':')) [sheet, sheet2] = sheet.split(':', 2) as [string, string];
    }
    const x: RefText = col !== undefined
      ? { sheet, sheet2, prefix: pre ?? '', kind: 'cell', a: { c: colIndex(col), r: Number(row) - 1, cAbs: !!cA, rAbs: !!rA }, b: col2 !== undefined ? { c: colIndex(col2), r: Number(row2) - 1, cAbs: !!cB, rAbs: !!rB } : undefined }
      : wc1 !== undefined
        ? { sheet, sheet2, prefix: pre ?? '', kind: 'col', a: { c: colIndex(wc1), r: -1, cAbs: !!wcA, rAbs: false }, b: { c: colIndex(wc2!), r: -1, cAbs: !!wcB, rAbs: false } }
        : { sheet, sheet2, prefix: pre ?? '', kind: 'row', a: { c: -1, r: Number(wr1) - 1, cAbs: false, rAbs: !!wrA }, b: { c: -1, r: Number(wr2) - 1, cAbs: false, rAbs: !!wrB } };
    if (x.kind === 'row' && (x.a.r < 0 || x.b!.r < 0)) return all;
    const out = fn(x);
    if (out === undefined) return all;
    if (typeof out === 'string') return out;
    const end = (e: RefEnd) => (out.kind === 'row' ? `${e.rAbs ? '$' : ''}${e.r + 1}` : out.kind === 'col' ? `${e.cAbs ? '$' : ''}${colName(e.c)}` : `${e.cAbs ? '$' : ''}${colName(e.c)}${e.rAbs ? '$' : ''}${e.r + 1}`);
    const prefix = out.sheet === x.sheet && out.sheet2 === x.sheet2 ? x.prefix : sheetPrefix(out.sheet, out.sheet2);
    return `${prefix}${end(out.a)}${out.b ? `:${end(out.b)}` : ''}`;
  });
}
/** The sheet part of a reference: Sheet2!, 'Q1 Sales'!, Jan:Mar! or 'Jan a:Mar b'! */
export function sheetPrefix(sheet?: string, sheet2?: string): string {
  if (sheet === undefined) return '';
  if (sheet2 === undefined) return `${sheetRef(sheet)}!`;
  return sheetRef(sheet).startsWith("'") || sheetRef(sheet2).startsWith("'") ? `'${`${sheet}:${sheet2}`.replace(/'/g, "''")}'!` : `${sheet}:${sheet2}!`;
}

/** Changes the sheet names a formula uses: `to` gives the new name for a name used, or nothing to keep it. */
export function renameRefs(f: string, to: (name: string) => string | undefined): string {
  return mapRefs(f, x => {
    if (x.sheet === undefined) return undefined;
    const a = to(x.sheet) ?? x.sheet, b = x.sheet2 === undefined ? undefined : to(x.sheet2) ?? x.sheet2;
    return a === x.sheet && b === x.sheet2 ? undefined : { ...x, sheet: a, sheet2: b };
  });
}

/** Functions newer than Excel 2007: the file format writes them with a prefix (_xlfn.CONCAT), or Excel shows #NAME?. */
const NEWER_FNS = new Set(['CONCAT', 'TEXTJOIN', 'IFS', 'SWITCH', 'MAXIFS', 'MINIFS', 'XLOOKUP', 'XMATCH', 'IFNA', 'XOR', 'DAYS', 'ISOWEEKNUM', 'NUMBERVALUE', 'UNICHAR', 'UNICODE', 'SHEET', 'SHEETS', 'FORMULATEXT', 'ISFORMULA', 'ARABIC', 'BASE', 'DECIMAL', 'COT', 'COTH', 'CSC', 'CSCH', 'SEC', 'SECH', 'ACOT', 'ACOTH', 'COMBINA', 'PERMUTATIONA', 'PHI', 'GAUSS', 'GAMMA', 'BITAND', 'BITOR', 'BITXOR', 'BITLSHIFT', 'BITRSHIFT', 'STDEV.S', 'STDEV.P', 'VAR.S', 'VAR.P', 'MODE.SNGL', 'MODE.MULT', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE.INC', 'QUARTILE.EXC', 'RANK.EQ', 'RANK.AVG', 'NORM.DIST', 'NORM.INV', 'NORM.S.DIST', 'NORM.S.INV', 'T.DIST', 'T.DIST.2T', 'T.DIST.RT', 'T.INV', 'T.INV.2T', 'T.TEST', 'CEILING.MATH', 'CEILING.PRECISE', 'FLOOR.MATH', 'FLOOR.PRECISE', 'CONFIDENCE.NORM', 'CONFIDENCE.T', 'COVARIANCE.P', 'COVARIANCE.S', 'BINOM.DIST', 'BINOM.INV', 'EXPON.DIST', 'GAMMA.DIST', 'GAMMA.INV', 'GAMMALN.PRECISE', 'LOGNORM.DIST', 'LOGNORM.INV', 'POISSON.DIST', 'WEIBULL.DIST', 'CHISQ.DIST', 'CHISQ.DIST.RT', 'CHISQ.INV', 'CHISQ.INV.RT', 'CHISQ.TEST', 'F.DIST', 'F.DIST.RT', 'F.INV', 'F.INV.RT', 'F.TEST', 'SKEW.P', 'PERCENTRANK.INC', 'PERCENTRANK.EXC', 'NETWORKDAYS.INTL', 'WORKDAY.INTL', 'AGGREGATE', 'ERF.PRECISE', 'ERFC.PRECISE', 'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'SEQUENCE', 'RANDARRAY', 'LET', 'TEXTBEFORE', 'TEXTAFTER', 'TEXTSPLIT', 'VSTACK', 'HSTACK', 'TOCOL', 'TOROW', 'CHOOSECOLS', 'CHOOSEROWS', 'TAKE', 'DROP', 'EXPAND', 'WRAPROWS', 'WRAPCOLS']);
/** Of those, the ones written with a second prefix (_xlfn._xlws.SORT). */
const XLWS_FNS = new Set(['FILTER', 'SORT']);

/** A formula as the .xlsx format stores it: arguments separated by commas (the app also takes ;) and newer functions
 *  with their prefix. Text in quotes and quoted sheet names are left alone. */
export function toFileFormula(f: string): string {
  let out = '', braces = 0;
  for (let i = 0; i < f.length;) {
    const ch = f[i];
    if (ch === '"' || ch === "'") { let j = i + 1; while (j < f.length) { if (f[j] === ch && f[j + 1] === ch) j += 2; else if (f[j] === ch) break; else j++; } out += f.slice(i, j + 1); i = j + 1; continue; }
    if (ch === '{') braces++; else if (ch === '}') braces = Math.max(0, braces - 1);
    if (ch === ';' && !braces) { out += ','; i++; continue; }
    const w = /^[\p{L}\p{N}_.$\\]+/u.exec(f.slice(i));
    if (w) {
      const u = w[0].toUpperCase(), call = /^\s*\(/.test(f.slice(i + w[0].length));
      out += call && NEWER_FNS.has(u) ? `${XLWS_FNS.has(u) ? '_xlfn._xlws.' : '_xlfn.'}${w[0]}` : w[0];
      i += w[0].length; continue;
    }
    out += ch; i++;
  }
  return out;
}
/** A formula from an .xlsx file as it is typed: without the prefixes the file format adds (_xlfn.CONCAT is CONCAT). */
export const fromFileFormula = (f: string) => f.replace(/("(?:[^"]|"")*")|('(?:[^']|'')*')|_xl(?:fn|ws|pm)\./gi, (_m: string, s?: string, q?: string) => s ?? q ?? '');
