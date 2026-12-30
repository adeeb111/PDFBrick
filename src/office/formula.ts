// Spreadsheet formulas: =A1+B2*3, =SUM(A1:A10), =IF(B2>0,"yes","no"), =VLOOKUP(…), =Sheet2!C4 …
// A small parser and evaluator; the functions themselves come from formula.js (MIT), which
// follows Excel's behaviour for several hundred functions.
import * as F from '@formulajs/formulajs';
import { locale } from '../i18n/i18n';
import { formulaIn } from './fn-names';
import * as Bonds from './fn-bonds';

export type Val = number | string | boolean | null | Err;
export class Err { constructor(public code: string) {} toString() { return this.code; } }
export const ERR = { div: new Err('#DIV/0!'), name: new Err('#NAME?'), ref: new Err('#REF!'), val: new Err('#VALUE!'), circ: new Err('#CIRC!'), na: new Err('#N/A'), num: new Err('#NUM!'), nul: new Err('#NULL!'), spill: new Err('#SPILL!'), calc: new Err('#CALC!') };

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
  /** a sheet's formula cells (row, column, raw text): the ones whose answer may be a block of cells spill into the
   *  empty cells beside them (=SORT(A2:A9) fills a column, as in Excel); none: answers never spill */
  formulas?(sheet: string): Iterable<[number, number, string]>;
  /** a cell a spill cannot fill though it holds nothing (part of merged cells) */
  taken?(sheet: string, r: number, c: number): boolean;
  /** a row SUBTOTAL leaves out: filtered out (all false), or hidden in any way (all true); none: no row is */
  hidden?(sheet: string, r: number, all: boolean): boolean;
}

/** A spilled answer: the block of cells a formula's answer fills, from its own cell (r, c) down and across. */
export interface Spill { r: number; c: number; rows: number; cols: number; v: Val[][] }
/** A function made with LAMBDA, with the names it can see where it was made. */
class Lambda { constructor(public params: string[], public body: Node, public scopes: Map<string, Val>[], public sheet: string) {} }
const isArr = (v: unknown): v is Val[][] => Array.isArray(v);
const asArr = (v: Val): Val[][] => (isArr(v) ? v : [[v]]);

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
    // B2# is the whole spilled answer of B2 (Excel's spill range operator); #REF! and the like are errors
    if (c === '#' && !spaced && out.at(-1)?.t === 'ref' && !/[A-Za-z]/.test(s[i + 1] ?? '')) { out.push({ t: 'op', v: '#' }); i++; continue; }
    if (c === '#') { const e = /^#[A-Z0-9/_]+[!?]?/.exec(rest); push({ t: 'err', v: e?.[0] ?? '#VALUE!' }); i += e?.[0].length ?? 1; continue; }
    const two = s.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '<>') { push({ t: 'op', v: two }); i += 2; continue; }
    if (c === '{') braces++; else if (c === '}') braces = Math.max(0, braces - 1);
    // inside an array constant ; starts a new row; elsewhere it separates arguments, as , does
    if ('+-*/^&=<>(),:%;{}@'.includes(c)) { push({ t: 'op', v: c === ';' && !braces ? ',' : c }); i++; continue; }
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
type Node = { k: 'lit'; v: Val } | { k: 'arr'; v: Val[][] } | { k: 'ref'; r: number; c: number; sheet?: string } | RangeNode | { k: 'isect'; a: Node; b: Node } | { k: 'union'; of: Node[] } | { k: 'nm'; name: string } | { k: 'fn'; name: string; args: Node[] } | { k: 'bin'; op: string; a: Node; b: Node; pct?: boolean } | { k: 'un'; op: string; a: Node } | { k: 'call'; f: Node; args: Node[] } | { k: 'span'; a: Node; b: Node };

/** The functions that take a list of references as long as one likes. */
const MANY = new Set(['SUM', 'AVERAGE', 'COUNT', 'COUNTA', 'MAX', 'MIN', 'PRODUCT', 'SUMSQ', 'STDEV', 'STDEV.S', 'STDEV.P', 'STDEVP', 'STDEVA', 'STDEVPA', 'VAR', 'VAR.S', 'VAR.P', 'VARP', 'VARA', 'VARPA', 'MAXA', 'MINA', 'AVERAGEA', 'MEDIAN', 'MODE', 'MODE.SNGL', 'MODE.MULT', 'GEOMEAN', 'HARMEAN', 'AVEDEV', 'DEVSQ', 'KURT', 'SKEW', 'SKEW.P', 'GCD', 'LCM', 'AND', 'OR', 'XOR']);
const isPlace = (n: Node): boolean => ['ref', 'range', 'nm', 'span', 'isect', 'union'].includes(n.k) || (n.k === 'fn' && ['OFFSET', 'INDIRECT', 'INDEX', 'ANCHORARRAY'].includes(n.name));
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
    // @ is Excel's implicit intersection: one value where a block of cells would be (=@A1:A9 is the cell in this row)
    if (isOp('@')) { next(); return { k: 'un', op: '@', a: unary() }; }
    if (isOp('-') || isOp('+')) { const op = (next() as { v: string }).v; return { k: 'un', op, a: unary() }; }
    let a = primary();
    while (isOp('%')) { next(); a = { k: 'bin', op: '/', a, b: { k: 'lit', v: 100 }, pct: true }; }
    return a;
  };
  const primary = (): Node => {
    let a = postfix();
    while (isOp(' ')) { next(); a = { k: 'isect', a, b: postfix() }; }
    return a;
  };
  // B2# (the spilled answer of B2) and a function called where it is made: =LAMBDA(x,x+1)(2)
  const postfix = (): Node => {
    let a = operand();
    for (;;) {
      if (isOp('#') && a.k === 'ref') { next(); a = { k: 'fn', name: 'ANCHORARRAY', args: [a] }; continue; }
      if (isOp('(') && (a.k === 'fn' || a.k === 'call')) { next(); a = { k: 'call', f: a, args: argList() }; continue; }
      /* INDEX(B1:B9,2):B9, OFFSET(…):C9 */
      if (isOp(':') && (a.k === 'fn' || a.k === 'span')) { next(); a = { k: 'span', a, b: postfix() }; continue; }
      return a;
    }
  };
  const argList = (): Node[] => {
    const args: Node[] = [];
    if (!isOp(')')) { do { args.push(isOp(',') || isOp(')') ? { k: 'lit', v: null } : expr()); } while (isOp(',') && next()); }
    if (!isOp(')')) throw ERR.val;
    next();
    return args;
  };
  const operand = (): Node => {
    const tk = next();
    if (!tk) throw ERR.val;
    if (tk.t === 'whole') return tk.kind === 'col' ? { k: 'range', a: { r: 0, c: tk.a }, b: { r: 0, c: tk.b }, whole: 'col', sheet: tk.sheet, sheet2: tk.sheet2 } : { k: 'range', a: { r: tk.a, c: 0 }, b: { r: tk.b, c: 0 }, whole: 'row', sheet: tk.sheet, sheet2: tk.sheet2 };
    /* TRUE() is TRUE: LibreOffice saves every TRUE or FALSE typed in a cell that way */
    if (tk.t === 'bool' && isOp('(')) { next(); if (!isOp(')')) throw ERR.val; next(); }
    if (tk.t === 'num' || tk.t === 'str' || tk.t === 'bool') return { k: 'lit', v: tk.v };
    if (tk.t === 'err') return { k: 'lit', v: new Err(tk.v) };
    if (tk.t === 'ref') {
      const a = parseRef(tk.v);
      if (!a) throw ERR.ref;
      if (isOp(':')) {
        next();
        /* B1:INDEX(B1:B9,3) and the like: a range whose other end a function works out */
        if (peek()?.t === 'name' && !tk.sheet2) return { k: 'span', a: { k: 'ref', ...a, sheet: tk.sheet }, b: postfix() };
        const e = next(); const b = e?.t === 'ref' ? parseRef(e.v) : null; if (!b) throw ERR.ref; return { k: 'range', a, b, sheet: tk.sheet, sheet2: tk.sheet2 };
      }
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
      const args = argList();
      /* (functions that take any number of references take a union as so many of them) */
      return { k: 'fn', name: tk.v, args: args.some(a => a.k === 'union') && MANY.has(tk.v) ? args.flatMap(a => (a.k === 'union' ? a.of : [a])) : args };
    }
    if (tk.t === 'op' && tk.v === '(') {
      let e = expr();
      /* (A1:A3,C1:C3): several references as one, Excel's union */
      if (isOp(',')) { const of = [e]; while (isOp(',')) { next(); of.push(expr()); } if (!of.every(isPlace)) throw ERR.val; e = { k: 'union', of: of.flatMap(x => (x.k === 'union' ? x.of : [x])) }; }
      if (!isOp(')')) throw ERR.val; next(); return isOp('(') ? { k: 'call', f: e, args: (next(), argList()) } : e;
    }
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
  return typeof n === 'number' ? n : (typeof n === 'string' ? wordDate(v) : null) ?? ERR.val;
};
/** A number as text, as Excel turns one into text: at most 15 significant digits (0.1+0.2 is "0.3"). */
export const numText = (n: number): string => {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  const r = Number(n.toPrecision(15));
  /* (16 digits or more before the point: written with E, as Excel shows 1E+15) */
  if (Math.abs(r) >= 1e15) return r.toExponential().replace(/e\+?/, 'E+').replace('E+-', 'E-');
  return String(r).replace(/e([+-])(\d)$/, 'e$10$2').toUpperCase();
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
  /* (Excel's day 60: 29 February 1900, which the calendar never had) */
  if (y === 1900 && mo === 2 && da === 29) return 60 + (h * 3600 + mi * 60 + se) / 86400;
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
/* (0,125 is no 125: a thousands group never starts with 0) */
const PLAIN = /^-?((?!0+,)\d{1,3}(,\d{3})+|\d+)(\.\d+)?$|^-?\.\d+$/;
const COMMA_MONEY = /^(-?)\s*([$€£¥]?)\s*(-?)((?!0+[. \u00a0\u202f])\d{1,3}(?:\.\d{3})+,\d{2}|(?!0+[. \u00a0\u202f])\d{1,3}(?:[ \u00a0\u202f]\d{3})+,\d{2}|\d+,\d{2})\s*([$€£¥]?)$/;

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
  if (/^-?\d+(\.\d+)?\s?%$/.test(t)) return Number(t.slice(0, -1)) / 100;
  if (/^(true|false)$/i.test(t)) return /^true$/i.test(t);
  // an error value as Excel writes it (a cell kept from an .xlsx: #DIV/0!) is that error, so formulas pass it on
  const err = Object.values(ERR).find(e => e.code === t.toUpperCase()); if (err) return err;
  // an accounting negative with its minus after it (1,234.50- or $5-), as Excel takes it typed
  { const tm = /^([$€£¥]?)\s*((?:(?!0+,)\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)\s*-$/.exec(t); if (tm) return -Number(tm[2].replace(/,/g, '')); }
  // money and accounting negatives: $1,234.50, -$5, €3.20, (100)
  { const par = /^\((.+)\)$/.exec(t), inner = par ? par[1].trim() : t, m = MONEY.exec(inner);
    const body = m ? `${m[1] || m[3]}${m[4].trim()}` : inner;
    if ((par || m) && !(m && m[1] && m[3]) && PLAIN.test(body)) { const n = Number(body.replace(/,/g, '')); return par ? -Math.abs(n) : n; } }
  /* the sign after it (5€, 1,250 €): with a point and three digits it is a thousand and more, as everywhere in the app;
     that way round is read only for the euro, which is written so */
  { const m = /^(-?)\s*([\d.,]+)\s?([$€£¥])$/.exec(t), three = !!m && /^[1-9]\d{0,2}\.\d{3}$/.test(m[2]);
    if (m && PLAIN.test(m[2]) && (!three || m[3] === '€')) { const n = Number(three ? m[2].replace('.', '') : m[2].replace(/,/g, '')); return m[1] ? -n : n; } }
  /* an amount with its sign and a decimal comma (€ 1.250,00, 1 250,00 €): the sign and two digits after the comma leave
     no other reading */
  if (/[$€£¥]/.test(t)) {
    const m = COMMA_MONEY.exec(t);
    if (m && !!m[2] !== !!m[5] && !(m[1] && m[3])) { const n = Number(m[4].replace(/[. \u00a0\u202f]/g, '').replace(',', '.')); return m[1] || m[3] ? -n : n; }
  }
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

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z$/;
/** A cell's value from its text and its format: 2024-01-31T10:00:00Z is that date and time in a cell formatted as a date
 *  (the text itself stays as written), and text elsewhere. */
export const literalAs = (raw: string, fmt?: string): Val => literal(fmt === 'date' && ISO_UTC.test(raw) ? raw.slice(0, -1) : raw);

const WORD_DATE = new RegExp(String.raw`^(?:(\p{L}+)\.?,?\s+)?(?:(\d{1,2})(?:\s*[-/]\s*|\s+(?:de\s+)?|\.\s*)([\p{L}\p{M}]+)\.?|([\p{L}\p{M}]+)\.?(?:\s*[-/]\s*|\s+)(\d{1,4})(?!\d))(?:(?:\s*[-/]\s*|\s*,\s*|\s+(?:de[l]?\s+)?)(\d{4}|\d{2}))?(?:,?\s+${TIME})?$`, 'iu');
const DASH_DATE = new RegExp(String.raw`^(?:(\d{4})/(\d{1,2})/(\d{1,2})|(\d{1,2})-(\d{1,2})-(\d{4}|\d{2}))(?:\s+${TIME})?$`, 'i');
const bareWord = (s: string) => s.normalize('NFD').replace(/[\p{M}.]/gu, '').toLowerCase();
const wordsOf = new Map<string, { months: Map<string, number>; days: Set<string> }>();
/** The month and weekday names a language's dates are written with, long and short. */
function dateWords(lang: string) {
  let w = wordsOf.get(lang);
  if (!w) { const n = namesIn(lang); w = { months: new Map(), days: new Set([...n.days, ...n.day].map(bareWord)) }; [n.months, n.mon].forEach(l => l.forEach((m, i) => w!.months.set(bareWord(m), i + 1))); wordsOf.set(lang, w); }
  return w;
}
/** Text that is a date with its month in words, in English or the chosen language (3-Jan-2024, Jan 5, 2024, 3 janvier
 *  2024, Jan 2024), or one with dashes in the system's order, as a day number: what Excel makes of it in =A1+1. Without
 *  a year it is this year's. Null for all else. */
function wordDate(text: string): number | null {
  const t = text.trim(); if (t.length < 5 || t.length > 60 || !/\d/.test(t)) return null;
  const year = (y: string) => (y.length === 2 ? (Number(y) < 30 ? 2000 : 1900) + Number(y) : Number(y));
  const whole = (day: number | null, at: (string | undefined)[]) => { const time = at[0] ? timeOf(at[0], at[1]!, at[2], at[3]) : 0; return day === null || time === null ? null : day + time; };
  const n = DASH_DATE.exec(t);
  if (n) { const [a, b] = isMonthFirst() ? [n[4], n[5]] : [n[5], n[4]]; return whole(n[1] ? dayNumber(+n[1], +n[2], +n[3]) : dayNumber(year(n[6]), +a, +b), n.slice(7)); }
  if (!/\p{L}{3}/u.test(t)) return null;
  const m = WORD_DATE.exec(t); if (!m) return null;
  for (const lang of new Set(['en', locale().split('-')[0]])) {
    const w = dateWords(lang), mon = w.months.get(bareWord(m[3] ?? m[4])); if (!mon || (m[1] && !w.days.has(bareWord(m[1])))) continue;
    const now = new Date().getFullYear(); let y = m[6] ? year(m[6]) : now, d = Number(m[2] ?? m[5]);
    /* (Jan 2024 is its first day; Jan 24 the 24th of this year; Jan 32, no day of it, January 1932) */
    if (m[5] && !m[6] && (m[5].length === 4 || dayNumber(now, mon, d) === null)) { if (m[5].length === 3) return null; y = year(m[5].padStart(2, '0')); d = 1; } else if (m[5] && m[5].length > 2) return null;
    return whole(dayNumber(y, mon, d), m.slice(7));
  }
  return null;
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
const NUMERIC = new Set(['SUM', 'PRODUCT', 'SUMPRODUCT', 'AVERAGE', 'MAX', 'MIN', 'MEDIAN', 'MODE', 'MODE.SNGL', 'STDEV', 'STDEV.S', 'STDEV.P', 'STDEVP', 'VAR', 'VAR.S', 'VAR.P', 'VARP', 'GEOMEAN', 'HARMEAN', 'AVEDEV', 'DEVSQ', 'LARGE', 'SMALL', 'KURT', 'SKEW', 'PERCENTILE', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE', 'QUARTILE.INC', 'QUARTILE.EXC', 'SUMSQ', 'NPV', 'Z.TEST', 'MULTINOMIAL']);
/** Functions that pick cells out of a range: an error elsewhere in the range does not matter, only in what they use. */
const LOOKUP = new Set(['VLOOKUP', 'HLOOKUP', 'LOOKUP', 'MATCH', 'INDEX', 'CHOOSE', 'ROWS', 'COLUMNS', 'XLOOKUP', 'DSUM', 'DCOUNT', 'DCOUNTA', 'DAVERAGE', 'DMAX', 'DMIN', 'DGET', 'DPRODUCT', 'DSTDEV', 'DSTDEVP', 'DVAR', 'DVARP']);
/** Functions that count: errors are counted (COUNTA) or skipped (COUNT), never passed on; and those that show or hand
 *  on whatever is there. */
const COUNTS = new Set(['COUNT', 'COUNTA', 'COUNTBLANK', 'COUNTIF', 'COUNTIFS', 'AGGREGATE', 'ARRAYTOTEXT', 'VALUETOTEXT', 'TRIMRANGE']);
const ERROR_TYPE: Record<string, number> = { '#NULL!': 1, '#DIV/0!': 2, '#VALUE!': 3, '#REF!': 4, '#NAME?': 5, '#NUM!': 6, '#N/A': 7, '#SPILL!': 9, '#CALC!': 14 };

/** The most cells one range may cover. */
export const MAX_RANGE_CELLS = 2_000_000;
/** The most cells all spilled answers of a workbook may fill: more is #SPILL!, a few short formulas could take all memory. */
const MAX_SPILT = 8_000_000;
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
  /** answers that spill, by sheet and their own cell (row × 16384 + column); and those blocked (#SPILL!), with the
   *  cells they would fill */
  private spills = new Map<string, Map<number, Spill>>();
  private blocked = new Map<string, Map<number, Spill>>();
  /** cells of all spilled answers kept */
  private spilt = 0;
  /** the formula cells of a sheet whose answer may spill, top to bottom; sheets whose spills are all known */
  private cands = new Map<string, [number, number][]>();
  private spillsKnown = new Set<string>();
  /** set while what is being worked out read a value not settled yet: it is not kept, and is worked out again */
  private taint = false;
  /** how many formulas are being worked out only to see where they spill (from coverOf) */
  private probing = 0;
  /** set when an empty cell was read by the formula that may spill over it */
  private selfHit = false;
  /** blocks worked out from unsettled values (their size), and the cells a formula read inside where it may spill */
  private tentative = new Map<string, { rows: number; cols: number }>();
  private selfReads = new Map<string, [number, number][]>();
  /** values worked out from unsettled ones, kept for one try only (so a long chain is worked out once a try, not
   *  again at every read) */
  private soft = new Map<string, Map<number, Val>>();
  /** the cell being worked out (for @), and the names LET and LAMBDA give, innermost last */
  private here: { sheet: string; r: number; c: number } | undefined;
  private scopes: Map<string, Val>[] = [];
  constructor(private book: Book) {}
  reset() { this.cache.clear(); this.spills.clear(); this.spilt = 0; this.blocked.clear(); this.cands.clear(); this.spillsKnown.clear(); this.tentative.clear(); this.selfReads.clear(); this.soft.clear(); this.taint = false; }

  /** Whether a cell with nothing typed in it shows part of another cell's spilled answer. */
  spilled(sheet: string, r: number, c: number): boolean {
    return this.book.raw(sheet, r, c) === '' && this.coverOf(sheet, r, c) !== undefined;
  }
  /** The spilled answer a cell is the start of or part of (blocked ones too, with blocked: true), if any. */
  spillAt(sheet: string, r: number, c: number): (Spill & { blocked?: boolean }) | undefined {
    if (this.book.raw(sheet, r, c).startsWith('=')) {
      this.value(sheet, r, c);
      const ck = r * 16384 + c, b = this.blocked.get(sheet)?.get(ck);
      return this.spills.get(sheet)?.get(ck) ?? (b ? { ...b, blocked: true } : undefined);
    }
    if (this.book.raw(sheet, r, c) !== '' || this.coverOf(sheet, r, c) === undefined) return undefined;
    for (const sp of this.spills.get(sheet)?.values() ?? []) if (r >= sp.r && r < sp.r + sp.rows && c >= sp.c && c < sp.c + sp.cols) return sp;
    return undefined;
  }

  private keepSoft(sheet: string, ck: number, v: Val) { let m = this.soft.get(sheet); if (!m) this.soft.set(sheet, (m = new Map())); m.set(ck, v); }

  /** The cells a sheet's spilled answers fill (not their own cells), as row, column. */
  spillCells(sheet: string): [number, number][] {
    if (!this.busy.size) this.coverOf(sheet, 1_048_576, 16_384);
    const out: [number, number][] = [];
    for (const sp of this.spills.get(sheet)?.values() ?? []) for (let i = 0; i < sp.rows && out.length < MAX_RANGE_CELLS; i++) for (let j = 0; j < sp.cols; j++) if (i || j) out.push([sp.r + i, sp.c + j]);
    return out;
  }
  /** How far a sheet's cells reach with its spilled answers (rows, columns): beyond what was typed when a spill runs
   *  past it. */
  spillEnd(sheet: string): { rows: number; cols: number } {
    if (!this.busy.size) this.coverOf(sheet, 1_048_576, 16_384);
    let rows = 0, cols = 0;
    for (const sp of this.spills.get(sheet)?.values() ?? []) { rows = Math.max(rows, sp.r + sp.rows); cols = Math.max(cols, sp.c + sp.cols); }
    return { rows, cols };
  }

  /** The formula cells of a sheet that may spill, top to bottom, left to right. */
  private candidates(sheet: string): [number, number][] {
    let l = this.cands.get(sheet);
    if (l) return l;
    l = [];
    const names = this.book.names ? this.book.names(sheet) ?? {} : undefined;
    for (const [r, c, raw] of this.book.formulas?.(sheet) ?? []) if (raw.startsWith('=') && !this.book.text?.(sheet, r, c) && mayArray(raw, names)) l.push([r, c]);
    l.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    this.cands.set(sheet, l);
    return l;
  }
  /** What an empty cell shows of a spilled answer over it, if one does. */
  private coverOf(sheet: string, r: number, c: number): Val | undefined {
    const look = (): Val | undefined => { for (const sp of this.spills.get(sheet)?.values() ?? []) if (r >= sp.r && r < sp.r + sp.rows && c >= sp.c && c < sp.c + sp.cols && (r !== sp.r || c !== sp.c)) return spillVal(sp.v[r - sp.r][c - sp.c]); return undefined; };
    if (this.spillsKnown.has(sheet)) return look();
    if (!this.busy.size) {
      // read from outside any formula (the grid): the formulas above and to the left that may spill are worked out,
      // again while one was worked out with a value not settled yet (one formula reading another's spill)
      const all = this.candidates(sheet);
      for (let pass = 0; pass < 4; pass++) {
        const was = this.taint; this.taint = false; this.soft.clear();
        let unsettled = false, seen = 0;
        try { for (const [ar, ac] of all) { if (ar > r) break; seen++; if (ac <= c) this.cell(sheet, ar, ac); } } finally { unsettled = this.taint; this.taint = was; }
        if (!unsettled) { if (seen === all.length && all.every(([, ac]) => ac <= c)) this.spillsKnown.add(sheet); break; }
      }
      return look();
    }
    // read while a formula is worked out: only the formulas above and to the left can spill here
    const me = this.here ? `${this.here.sheet}!${this.here.r},${this.here.c}` : '';
    for (const [ar, ac] of this.candidates(sheet)) {
      if (ar > r) break;
      if (ac > c || (ar === r && ac === c)) continue;
      const k = `${sheet}!${ar},${ac}`;
      if (this.busy.has(k) || this.pending.has(k)) {
        // the formula being worked out may spill over this cell: noted, so it is circular if it does; a formula further
        // out may too, so what is read here is not settled yet (worked out again once that one is)
        if (k === me) { let l = this.selfReads.get(k); if (!l) this.selfReads.set(k, (l = [])); l.push([r, c]); this.selfHit = true; }
        else {
          /* (one whose size is known from an earlier try, and does not reach here, does not matter) */
          const t = this.tentative.get(k);
          if (!t || (r < ar + t.rows && c < ac + t.cols)) this.taint = true;
        }
        continue;
      }
      const was = this.taint; this.taint = false;
      let unsettled = false;
      /* (worked out only to see where it spills: a formula it meets that is being worked out is not a circle yet) */
      this.probing++;
      try { this.cell(sheet, ar, ac); } finally { this.probing--; unsettled = this.taint; this.taint = was; }
      const t = this.tentative.get(k);
      if (unsettled && t && r < ar + t.rows && c < ac + t.cols) this.taint = true;
    }
    return look();
  }
  /** A formula's answer that is a block of cells: spilled from its cell when the cells it would fill are empty and in
   *  the sheet, otherwise #SPILL!. The cell itself shows the block's first value. A block worked out from values not
   *  settled yet is not spilled until it is worked out again. */
  private spill(sheet: string, r: number, c: number, v: Val[][]): Val {
    const rows = v.length, cols = v[0]?.length ?? 0;
    if (!rows || !cols) return ERR.calc;
    const sp: Spill = { r, c, rows, cols, v }, ck = r * 16384 + c, key = `${sheet}!${r},${c}`;
    // a formula that reads cells its own answer fills is circular, as in Excel
    const self = this.selfReads.get(key); this.selfReads.delete(key);
    if (self?.some(([a, b]) => a < r + rows && b < c + cols)) return ERR.circ;
    if (this.taint) { this.tentative.set(key, { rows, cols }); return spillVal(v[0][0]); }
    this.tentative.delete(key);
    const block = () => { let b = this.blocked.get(sheet); if (!b) this.blocked.set(sheet, (b = new Map())); b.set(ck, { ...sp, v: [[v[0][0]]] }); return ERR.spill; };
    if (r + rows > 1_048_576 || c + cols > 16_384 || rows * cols > MAX_RANGE_CELLS || this.spilt + rows * cols > MAX_SPILT) return block();
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if ((i || j) && (this.book.raw(sheet, r + i, c + j) !== '' || this.book.taken?.(sheet, r + i, c + j))) return block();
    const mine = this.spills.get(sheet) ?? new Map<number, Spill>();
    for (const o of mine.values()) if (o.r !== r || o.c !== c) if (r < o.r + o.rows && o.r < r + rows && c < o.c + o.cols && o.c < c + cols) return block();
    const was = mine.get(ck); this.spilt += rows * cols - (was ? was.rows * was.cols : 0);
    mine.set(ck, sp); this.spills.set(sheet, mine);
    // cells already read as empty show their part now
    const sc = this.cache.get(sheet);
    if (sc) for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if ((i || j) && sc.has((r + i) * 16384 + c + j)) sc.set((r + i) * 16384 + c + j, spillVal(v[i][j]));
    return spillVal(v[0][0]);
  }
  /** A formula (with its =) worked out as if it were in this cell, without keeping its answer (a rule's formula in
   *  conditional formatting). */
  evaluate(sheet: string, f: string, r: number, c: number): Val {
    if (!this.depth) this.soft.clear();
    if (this.book.plain && f.includes('[')) f = this.book.plain(f.startsWith('=') ? f : `=${f}`, sheet, r, c);
    let n = this.parsed.get(f);
    if (!n) { try { n = parse(f.replace(/^=/, '')); } catch (e) { n = e instanceof Err ? e : ERR.val; } this.parsed.set(f, n); }
    if (n instanceof Err) return n;
    // a long chain the formula reaches is worked out first, a part at a time (as value() does), then the formula
    for (let tries = 0; tries < 100; tries++) {
      const was = this.here; this.here = { sheet, r, c };
      try {
        let v = this.eval(n, sheet);
        if (v instanceof Lambda) return ERR.calc;
        if (Array.isArray(v)) v = this.one(v as Val[][], n, sheet, r, c);
        return v === null ? 0 : v;
      } catch (e) {
        if (e instanceof Deep) { this.value(e.sheet, e.r, e.c); continue; }
        return e instanceof Err ? e : ERR.val;
      } finally { this.here = was; }
    }
    return ERR.val;
  }

  /** A formula worked out as if in this cell, a block of cells kept as a block (for showing a formula's parts). */
  evaluateBlock(sheet: string, f: string, r: number, c: number): Val | Val[][] {
    if (!this.depth) this.soft.clear();
    if (this.book.plain && f.includes('[')) f = this.book.plain(f.startsWith('=') ? f : `=${f}`, sheet, r, c);
    let n: Node | Err;
    try { n = parse(f.replace(/^=/, '')); } catch (e) { return e instanceof Err ? e : ERR.val; }
    const was = this.here; this.here = { sheet, r, c };
    try { const v = this.eval(n, sheet); return v instanceof Lambda ? ERR.calc : v; } catch (e) { return e instanceof Err ? e : ERR.val; } finally { this.here = was; }
  }

  value(sheet: string, r: number, c: number): Val {
    if (this.depth > 0) return this.cell(sheet, r, c);
    // worked out again while it read a value not settled yet (a spill being worked out when it was read): each try
    // settles more, as what was worked out is kept
    let v: Val = null;
    for (let pass = 0; pass < 5; pass++) {
      const was = this.taint; this.taint = false; this.soft.clear();
      try { v = this.top(sheet, r, c); } finally { const unsettled = this.taint; this.taint = was; if (!unsettled) pass = 99; }
    }
    return v;
  }
  private top(sheet: string, r: number, c: number): Val {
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
    const soft = this.soft.get(sheet)?.get(ck);
    if (soft !== undefined) { this.taint = true; return soft; }
    const raw = this.book.raw(sheet, r, c);
    if (raw === '') {
      const was = this.taint, hitWas = this.selfHit; this.taint = false; this.selfHit = false;
      const sv = this.coverOf(sheet, r, c) ?? null, unsettled = this.taint, mine = this.selfHit;
      this.taint = was || unsettled; this.selfHit = hitWas;
      /* a cell the formula being worked out may spill over is not kept: read again, it is a circle again */
      if (mine) return sv;
      if (!unsettled) sc.set(ck, sv); else this.keepSoft(sheet, ck, sv);
      return sv;
    }
    // a cell formatted as Text shows what was typed, even =A1 (as in Excel): imported text that starts with = is
    // kept this way so it is never run as a formula
    const text = raw !== '' && !!this.book.text?.(sheet, r, c);
    /* a leading apostrophe only marks text, in a Text cell too: it is never shown */
    if (text || !raw.startsWith('=') || raw.length < 2) { const v = text ? (raw.startsWith("'") ? raw.slice(1) : raw) : raw.endsWith('Z') ? literalAs(raw, this.book.fmt?.(sheet, r, c)) : literal(raw); sc.set(ck, v); return v; }
    const key = `${sheet}!${r},${c}`;
    if (this.busy.has(key) || this.pending.has(key)) {
      /* met while a formula is worked out only to learn where it spills: not settled, so it is worked out again */
      if (this.probing) this.taint = true;
      return ERR.circ;
    }
    if (this.depth >= MAX_DEPTH) throw new Deep(sheet, r, c);
    this.busy.add(key); this.depth++;
    let v: Val, unsettled = false;
    const was = this.here, scopes = this.scopes, taintWas = this.taint; this.here = { sheet, r, c }; this.scopes = []; this.taint = false;
    try {
      const src = this.book.plain && raw.includes('[') ? this.book.plain(raw, sheet, r, c) : raw;
      let n = this.parsed.get(src);
      if (!n) { try { n = parse(src.slice(1)); } catch (e) { n = e instanceof Err ? e : ERR.val; } this.parsed.set(src, n); }
      v = n instanceof Err ? n : this.eval(n, sheet);
      if (v instanceof Lambda) v = ERR.calc;
      // a block of cells spills where the sheet lets it (a sheet given without its formula cells shows one value,
      // as Excel did before spilling)
      if (Array.isArray(v)) v = this.book.formulas ? this.spill(sheet, r, c, v as Val[][]) : this.one(v as Val[][], n as Node, sheet, r, c);
      // a formula that points at an empty cell shows 0, as in Excel
      if (v === null) v = 0;
    } catch (e) {
      if (e instanceof Deep) throw e;
      v = e instanceof Err ? e : ERR.val;
    } finally { this.busy.delete(key); this.depth--; this.here = was; this.scopes = scopes; unsettled = this.taint; this.taint = taintWas || unsettled; }
    if (!unsettled) sc.set(ck, v); else this.keepSoft(sheet, ck, v);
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
    // a block worked out cell by cell from a range (=IF(B1:B3>1,1,0)) is that range's shape: its cell in this row
    if (n.k !== 'range') { const f = sameShape(n, v.length, v[0]?.length ?? 0); if (f) n = f; }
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
    // a spilled cell shows in its formula's format (=SORT over dates gives dates)
    if (raw === '' && this.book.formulas) { const sp = this.spillAt(sheet, r, c); if (sp && (sp.r !== r || sp.c !== c)) return this.fmtAt(sheet, sp.r, sp.c, this.book.fmt?.(sheet, sp.r, sp.c)); }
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

  /** The cells a reference covers, for the functions that give a reference rather than values (INDEX, OFFSET,
   *  INDIRECT) and the ranges they end: null when the formula part is not a reference at all. */
  private refBox(x: Node, sheet: string, depth = 0): Box | Err | null {
    if (depth > 50) return ERR.ref;
    const one = (v: Val): number | Err => { const a = num(this.first(v)); return a instanceof Err ? a : Math.trunc(a); };
    switch (x.k) {
      case 'ref': { const s = this.sheetName(x.sheet, sheet); return s === null ? ERR.ref : { sheet: s, r1: x.r, c1: x.c, r2: x.r, c2: x.c }; }
      case 'range': {
        if (x.sheet2 !== undefined) return null;
        const s = this.sheetName(x.sheet, sheet); if (s === null) return ERR.ref;
        const b = this.span(x, s); return { sheet: s, r1: Math.min(b.a.r, b.b.r), c1: Math.min(b.a.c, b.b.c), r2: Math.max(b.a.r, b.b.r), c2: Math.max(b.a.c, b.b.c) };
      }
      case 'isect': { const v = this.intersect(x, sheet); if (v instanceof Err) return v; const b = this.lastBox; return b ? this.refBox(b, sheet, depth + 1) : null; }
      case 'span': {
        const a = this.refBox(x.a, sheet, depth + 1), b = this.refBox(x.b, sheet, depth + 1);
        if (a instanceof Err) return a; if (b instanceof Err) return b; if (!a || !b) return ERR.val;
        if (a.sheet !== b.sheet) return ERR.ref;
        return { sheet: a.sheet, r1: Math.min(a.r1, b.r1), c1: Math.min(a.c1, b.c1), r2: Math.max(a.r2, b.r2), c2: Math.max(a.c2, b.c2) };
      }
      case 'nm': {
        for (const sc of this.scopes) if (sc.has(x.name)) return null;
        const to = this.nameOf(x.name, sheet); if (to === undefined) return null;
        let p: Node; try { p = parse(to.replace(/^=/, '')); } catch { return null; }
        return this.refBox(p, sheet, depth + 1);
      }
      case 'fn': {
        if (x.name === 'ANCHORARRAY' && x.args[0]?.k === 'ref') {
          const o = x.args[0], s = this.sheetName(o.sheet, sheet); if (s === null) return ERR.ref;
          const v = this.eval(x, sheet); if (v instanceof Err) return v; const m = asArr(v);
          return { sheet: s, r1: o.r, c1: o.c, r2: o.r + m.length - 1, c2: o.c + m[0].length - 1 };
        }
        if (x.name === 'INDEX') {
          const src = x.args[0] && this.refBox(x.args[0], sheet, depth + 1); if (!src || src instanceof Err) return src ?? null;
          const has = (i: number) => !!x.args[i] && !(x.args[i].k === 'lit' && (x.args[i] as { v: Val }).v === null);
          if (has(3)) { const an = one(this.eval(x.args[3], sheet)); if (an instanceof Err) return an; if (an < 1) return ERR.val; if (an > 1) return ERR.ref; }
          let R = has(1) ? one(this.eval(x.args[1], sheet)) : 0, C = has(2) ? one(this.eval(x.args[2], sheet)) : 0;
          if (R instanceof Err) return R; if (C instanceof Err) return C;
          if (R < 0 || C < 0) return ERR.val;
          const rows = src.r2 - src.r1 + 1, cols = src.c2 - src.c1 + 1;
          /* one number for a single row picks along it */
          if (!has(2) && rows === 1 && cols > 1) { C = R; R = 0; }
          if (R > rows || C > cols) return ERR.ref;
          return { sheet: src.sheet, r1: R ? src.r1 + R - 1 : src.r1, r2: R ? src.r1 + R - 1 : src.r2, c1: C ? src.c1 + C - 1 : src.c1, c2: C ? src.c1 + C - 1 : src.c2 };
        }
        if (x.name === 'OFFSET') {
          if (x.args.length < 3 || x.args.length > 5) return ERR.val;
          const base = this.refBox(x.args[0], sheet, depth + 1); if (base instanceof Err) return base; if (!base) return ERR.val;
          const at = (i: number, d: number) => (x.args[i] && !(x.args[i].k === 'lit' && (x.args[i] as { v: Val }).v === null) ? one(this.eval(x.args[i], sheet)) : d);
          const dr = at(1, 0), dc = at(2, 0), h = at(3, base.r2 - base.r1 + 1), w = at(4, base.c2 - base.c1 + 1);
          for (const v of [dr, dc, h, w]) if (v instanceof Err) return v;
          const [R, C, H, W] = [dr, dc, h, w] as number[];
          if (!H || !W) return ERR.ref;
          /* a negative height or width reaches up or to the left, as in Excel */
          const r0 = base.r1 + R, c0 = base.c1 + C;
          const b = { sheet: base.sheet, r1: H > 0 ? r0 : r0 + H + 1, r2: H > 0 ? r0 + H - 1 : r0, c1: W > 0 ? c0 : c0 + W + 1, c2: W > 0 ? c0 + W - 1 : c0 };
          return b.r1 < 0 || b.c1 < 0 || b.r2 > 1_048_575 || b.c2 > 16_383 ? ERR.ref : b;
        }
        if (x.name === 'INDIRECT') {
          if (!x.args.length || x.args.length > 2) return ERR.val;
          const tv = this.first(this.eval(x.args[0], sheet)); if (tv instanceof Err) return tv;
          const a1 = x.args[1] ? truth(this.first(this.eval(x.args[1], sheet))) : true; if (a1 instanceof Err) return a1;
          const text = str(tv).trim(); if (!text) return ERR.ref;
          if (a1) {
            let p: Node; try { p = parse(text); } catch { return ERR.ref; }
            if (p.k !== 'ref' && p.k !== 'range' && p.k !== 'nm') return ERR.ref;
            return this.refBox(p, sheet, depth + 1) ?? ERR.ref;
          }
          /* R1C1: R2C3, R[1]C[-1] (from this cell), with a sheet in front if any */
          const m = /^(?:(?:'((?:[^']|'')+)'|([^!]+))!)?(R(?:\[-?\d+\]|\d+)?C(?:\[-?\d+\]|\d+)?)(?::(R(?:\[-?\d+\]|\d+)?C(?:\[-?\d+\]|\d+)?))?$/i.exec(text);
          if (!m) return ERR.ref;
          const s = this.sheetName(m[1]?.replace(/''/g, "'") ?? m[2], sheet); if (s === null) return ERR.ref;
          const h = this.here, end = (t: string): [number, number] | null => {
            const q = /^R(\[(-?\d+)\]|(\d+))?C(\[(-?\d+)\]|(\d+))?$/i.exec(t)!;
            const r = q[3] ? Number(q[3]) - 1 : (h?.r ?? 0) + Number(q[2] ?? 0), c = q[6] ? Number(q[6]) - 1 : (h?.c ?? 0) + Number(q[5] ?? 0);
            return r < 0 || c < 0 || r > 1_048_575 || c > 16_383 ? null : [r, c];
          };
          const p1 = end(m[3]), p2 = m[4] ? end(m[4]) : p1; if (!p1 || !p2) return ERR.ref;
          return { sheet: s, r1: Math.min(p1[0], p2[0]), c1: Math.min(p1[1], p2[1]), r2: Math.max(p1[0], p2[0]), c2: Math.max(p1[1], p2[1]) };
        }
        return null;
      }
      default: return null;
    }
  }
  /** What a name stands for: a defined name's formula, or the data rows of the table so called. */
  private nameOf(name: string, sheet: string): string | undefined {
    const to = this.book.names?.(sheet)?.[name]; if (to !== undefined || !this.book.plain) return to;
    const h = this.here, f = this.book.plain(`=${name}`, sheet, h?.r ?? 0, h?.c ?? 0); return f === `=${name}` ? undefined : f;
  }
  /** What a reference holds: one cell's value, or its block. */
  private boxValue(b: Box | Err | null, sheet: string): Val {
    if (b instanceof Err) return b; if (!b) return ERR.val;
    if (b.r1 === b.r2 && b.c1 === b.c2) return this.cell(b.sheet, b.r1, b.c1);
    return this.range({ k: 'range', a: { r: b.r1, c: b.c1 }, b: { r: b.r2, c: b.c2 }, sheet: b.sheet }, sheet) as unknown as Val;
  }

  private eval(n: Node, sheet: string): Val {
    switch (n.k) {
      case 'lit': return n.v;
      case 'arr': return n.v as unknown as Val;
      case 'ref': { const s = this.sheetName(n.sheet, sheet); if (s === null) return ERR.ref; return this.cell(s, n.r, n.c); }
      case 'range': return this.range(n, sheet) as unknown as Val;
      case 'isect': return this.intersect(n, sheet);
      case 'span': return this.boxValue(this.refBox(n, sheet), sheet);
      /* where one list is wanted (LARGE, RANK), its cells one below another */
      case 'union': return n.of.flatMap(x => asArr(this.eval(x, sheet)).flat().map(v => [v])) as unknown as Val;
      case 'nm': {
        // a name LET or LAMBDA gave comes first
        for (let i = this.scopes.length - 1; i >= 0; i--) if (this.scopes[i].has(n.name)) return this.scopes[i].get(n.name)!;
        const to = this.nameOf(n.name, sheet);
        // a name that leads back to itself is an error; a long chain of names that each stand for the next is fine
        if (to === undefined || this.naming.has(n.name)) return ERR.name;
        if (this.naming.size > 500) return ERR.num;
        let p = this.parsed.get(`=${to.replace(/^=/, '')}`);
        if (!p) { try { p = parse(to.replace(/^=/, '')); } catch (e) { p = e instanceof Err ? e : ERR.name; } this.parsed.set(`=${to.replace(/^=/, '')}`, p); }
        if (p instanceof Err) return p;
        this.naming.add(n.name);
        try { return this.eval(p, sheet); } finally { this.naming.delete(n.name); }
      }
      case 'un': {
        if (n.op === '@') return this.single(n.a, sheet);
        const v = this.eval(n.a, sheet), neg = (x: Val): Val => { const a = num(x); return a instanceof Err ? a : n.op === '-' ? -a : a; };
        return isArr(v) ? v.map(row => row.map(neg)) as unknown as Val : neg(v);
      }
      case 'call': {
        const f = this.eval(n.f, sheet);
        return f instanceof Lambda ? this.invoke(f, n.args.map(a => this.eval(a, sheet))) : f instanceof Err ? f : ERR.val;
      }
      case 'bin': {
        const A = this.eval(n.a, sheet), B = this.eval(n.b, sheet);
        // a block of cells works cell by cell: =A1:A3*2, =A1:A3>B1 (a single row or column is used for every row or
        // column of the other, as in Excel)
        if (isArr(A) || isArr(B)) return lift([A, B], ([a, b]) => this.binop(n.op, a, b));
        return this.binop(n.op, A, B);
      }
      case 'fn': return this.call(n, sheet);
    }
  }

  private binop(op: string, A: Val, B: Val): Val {
    if (A instanceof Lambda || B instanceof Lambda) return ERR.calc;
    if (A instanceof Err) return A; if (B instanceof Err) return B;
    if (op === '&') return str(A) + str(B);
    if (['=', '<>', '<', '>', '<=', '>='].includes(op)) {
      // A blank cell equals "" next to text, 0 next to a number and FALSE next to TRUE/FALSE, as in Excel.
      const blank = (o: Val) => typeof o === 'string' ? '' : typeof o === 'boolean' ? false : 0;
      const a0 = A ?? blank(B), b0 = B ?? blank(A);
      // different kinds compare by kind, as in Excel: every number < every text < FALSE < TRUE
      const rank = (o: Val) => (typeof o === 'number' ? 0 : typeof o === 'string' ? 1 : 2);
      if (rank(a0) !== rank(b0)) { const p = rank(a0), q = rank(b0); return op === '=' ? false : op === '<>' ? true : op === '<' ? p < q : op === '>' ? p > q : op === '<=' ? p <= q : p >= q; }
      const x = typeof a0 === 'string' && typeof b0 === 'string' ? a0.toLowerCase() : a0, y = typeof a0 === 'string' && typeof b0 === 'string' ? b0.toLowerCase() : b0;
      /* (numbers compare to 15 significant digits, as in Excel: 0.1+0.2=0.3 is TRUE) */
      if (typeof x === 'number' && typeof y === 'number' && same15(x, y)) return op === '=' || op === '<=' || op === '>=';
      return op === '=' ? x === y : op === '<>' ? x !== y : op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : x >= y;
    }
    const a = num(A), b = num(B);
    if (a instanceof Err) return a; if (b instanceof Err) return b;
    if (op === '/' && b === 0) return ERR.div;
    if (op === '^' && a === 0 && b <= 0) return b === 0 ? ERR.num : ERR.div;
    const out = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '/' ? a / b : Math.pow(a, b);
    // too large, or a negative number to a fractional power: Excel's #NUM!, never Infinity or NaN
    return Number.isFinite(out) ? out : ERR.num;
  }

  private call(n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    const name = n.name;
    // a function LET or LAMBDA named (=LET(f, LAMBDA(x, x*2), f(3))), or a defined name that is a LAMBDA
    for (let i = this.scopes.length - 1; i >= 0; i--) if (this.scopes[i].has(name)) { const f = this.scopes[i].get(name); return f instanceof Lambda ? this.invoke(f, n.args.map(a => this.eval(a, sheet))) : ERR.val; }
    if (!(name in DYN) && this.book.names?.(sheet)?.[name] !== undefined) { const f = this.eval({ k: 'nm', name }, sheet); if (f instanceof Lambda) return this.invoke(f, n.args.map(a => this.eval(a, sheet))); }
    if (name === 'OFFSET' || name === 'INDIRECT') return this.boxValue(this.refBox(n, sheet), sheet);
    if (name === 'IF') {
      const c = this.eval(n.args[0], sheet);
      // a block of conditions gives a block of answers: =IF(A1:A9>0,"yes","no")
      if (isArr(c)) return lift([c, this.eval(n.args[1] ?? { k: 'lit', v: false }, sheet), n.args[2] ? this.eval(n.args[2], sheet) : false], ([x, y, z]) => { const t = truth(x); return t instanceof Err ? t : t ? y : z; });
      const t = truth(c); if (t instanceof Err) return t;
      return this.eval(n.args[t ? 1 : 2] ?? { k: 'lit', v: false }, sheet);
    }
    if (name === 'AND' || name === 'OR' || name === 'XOR') return this.logic(name, n.args, sheet);
    if (name === 'IFERROR' || name === 'IFNA') {
      const v = this.eval(n.args[0], sheet), fails = (x: Val) => x instanceof Err && (name === 'IFERROR' || x.code === '#N/A');
      if (isArr(v)) return lift([v, this.eval(n.args[1] ?? { k: 'lit', v: '' }, sheet)], ([x, y]) => (fails(x) ? y : x));
      return fails(v) ? this.eval(n.args[1] ?? { k: 'lit', v: '' }, sheet) : v;
    }
    // the functions that ask about errors are answered here: formula.js knows only its own error values
    if (name === 'ISERROR' || name === 'ISERR' || name === 'ISNA' || name === 'ERROR.TYPE') {
      if (n.args.length !== 1) return ERR.val;
      const one = (v: Val): Val => name === 'ERROR.TYPE' ? (v instanceof Err ? ERROR_TYPE[v.code] ?? ERR.na : ERR.na) : v instanceof Err && (name === 'ISERROR' || (name === 'ISNA' ? v.code === '#N/A' : v.code !== '#N/A'));
      const v = this.eval(n.args[0], sheet);
      return isArr(v) ? lift([v], ([x]) => one(x)) : one(v);
    }
    /* and the ones that ask what a value is: an error is an answer to them, not passed on */
    if (name in KIND) {
      if (n.args.length !== 1) return ERR.val;
      const v = this.eval(n.args[0], sheet), one = KIND[name];
      return !isArr(v) ? one(v) : name === 'TYPE' ? 64 : lift([v], ([x]) => one(x));
    }
    if (name === 'ISREF') { if (n.args.length !== 1) return ERR.val; const a = n.args[0]; return a.k !== 'lit' && !!this.refBox(a, sheet) && !(this.refBox(a, sheet) instanceof Err); }
    if (name in DYN) return this.dyn(name, n, sheet);
    // a block where these functions take one value (what to look up, a criterion, CHOOSE's number) gives a block of
    // answers: =COUNTIF(A:A,{"a","b"}), =VLOOKUP(D1:D3,…)
    const at = LIFT_AT[name];
    if (at && at.some(i => n.args[i] && this.mayBlock(n.args[i]))) {
      /* the lifted arguments are worked out once: a single value goes on as that value */
      const first = new Map<number, Val>(); for (const i of at) if (n.args[i] && this.mayBlock(n.args[i])) first.set(i, this.eval(n.args[i], sheet));
      if (![...first.values()].some(isArr)) return this.call({ ...n, args: n.args.map((a, i) => (first.has(i) ? { k: 'lit', v: first.get(i)! } as Node : a)) }, sheet);
      const vals = n.args.map((a, i) => (first.has(i) ? first.get(i)! : this.eval(a, sheet)));
      /* CHOOSE({1,2},A1:A9,C1:C9): the columns picked, side by side */
      if (name === 'CHOOSE') return lift(vals, ([k, ...xs]) => { const i = num(k); return i instanceof Err ? i : i < 1 || i >= vals.length ? ERR.val : xs[Math.trunc(i) - 1]; });
      {
        const lifted = at.filter(i => isArr(vals[i])), lits = (xs: Val[]): Node[] => vals.map((v, i) => { const k = lifted.indexOf(i); return k >= 0 ? { k: 'lit', v: xs[k] } : isArr(v) ? { k: 'arr', v } : { k: 'lit', v }; });
        return lift(lifted.map(i => vals[i]), xs => nested1(this.call({ k: 'fn', name, args: lits(xs) }, sheet)));
      }
    }
    /* IFS and SWITCH: only the answer picked is worked out, so an error in another one does not matter (a block in a
       condition goes the general way) */
    if (name === 'IFS' && n.args.length >= 2 && n.args.length % 2 === 0 && !n.args.some((a, i) => i % 2 === 0 && this.mayBlock(a))) {
      for (let i = 0; i < n.args.length; i += 2) { const c = this.first(this.eval(n.args[i], sheet)), ok = truth(c); if (ok instanceof Err) return ok; if (ok) return this.eval(n.args[i + 1], sheet); }
      return ERR.na;
    }
    if (name === 'SWITCH' && n.args.length >= 3 && !n.args.some((a, i) => (i === 0 || (i % 2 === 1 && i + 1 < n.args.length)) && this.mayBlock(a))) {
      const v = this.first(this.eval(n.args[0], sheet)); if (v instanceof Err) return v;
      const norm = (q: Val) => (typeof q === 'string' ? q.toLowerCase() : q);
      let i = 1;
      for (; i + 1 < n.args.length; i += 2) { const w = this.first(this.eval(n.args[i], sheet)); if (w instanceof Err) return w; if (typeof v === 'number' && typeof w === 'number' ? same15(v, w) : norm(v) === norm(w)) return this.eval(n.args[i + 1], sheet); }
      return i < n.args.length ? this.eval(n.args[i], sheet) : ERR.na;
    }
    if (name === 'XLOOKUP') return this.xlookup(n, sheet);
    if (name === 'XMATCH') return this.xmatch(n, sheet);
    if (name === 'CHOOSE') {
      /* the number is cut to a whole one (2.7 picks the second), as in Excel; only the value picked is worked out */
      if (n.args.length < 2) return ERR.val;
      const k = num(this.first(this.eval(n.args[0], sheet))); if (k instanceof Err) return k;
      const i = Math.trunc(k); if (i < 1 || i >= n.args.length) return ERR.val;
      return this.eval(n.args[i], sheet);
    }
    /* (a whole column has all the sheet's rows, however few are read) */
    if ((name === 'ROWS' || name === 'COLUMNS') && n.args.length === 1 && n.args[0].k === 'range' && n.args[0].whole === (name === 'ROWS' ? 'col' : 'row')) return name === 'ROWS' ? 1_048_576 : 16_384;
    if (CRIT_FNS.has(name)) return this.criteria(name, n, sheet);
    if (name === 'VLOOKUP' || name === 'HLOOKUP') return this.tableLookup(name, n, sheet);
    if (name === 'MATCH') return this.match(n, sheet);
    if (name === 'LOOKUP') return this.lookup(n, sheet);
    /* COUNT: numbers in ranges and cells; typed straight in, a number in text or a truth value counts too (Excel) */
    if (name === 'COUNT') { let c = 0; for (const a of n.args) { const v = this.eval(a, sheet); if (isArr(v)) c += (v as Val[][]).flat().filter(x => typeof x === 'number').length; else if (a.k === 'ref' || a.k === 'range') c += typeof v === 'number' ? 1 : 0; else if (v !== null && !(v instanceof Err) && !(num(v) instanceof Err)) c++; } return c; }
    if ((name === 'SUBTOTAL' || name === 'AGGREGATE') && n.args.length >= 2) return this.subtotal(name === 'AGGREGATE', n, sheet);
    if (name in AGG) return this.aggregate(name, n, sheet);
    /* (an older name, and one formula.js keeps nested: NORM.S.DIST is F.NORM.S.DIST) */
    if (name in ALIAS && !(name in OWN)) return this.call({ ...n, name: ALIAS[name] }, sheet);
    if (name in CUMULATIVE) {
      const [to, lo, hi] = CUMULATIVE[name]; if (n.args.length < lo || n.args.length > hi) return ERR.val;
      return this.call({ ...n, name: to, args: [...n.args.slice(0, lo), { k: 'lit', v: true }, ...n.args.slice(lo)] }, sheet);
    }
    if (name in OWN) return this.apply1(name, undefined, n, sheet);
    if (PLACE_FNS.has(name)) return this.place(name, n.args, sheet);
    const fn = name.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' || typeof o === 'function' ? (o as Record<string, unknown>)[k] : undefined), F as unknown);
    return typeof fn === 'function' ? this.apply1(name, fn, n, sheet) : ERR.name;
  }

  /** A function of values given its arguments' values. */
  private apply1(name: string, fn: unknown, n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    const args = n.args.map(a => this.eval(a, sheet));
    if (args.some(a => a instanceof Lambda)) return ERR.calc;
    // a function of one value given a block works cell by cell (=LEN(A1:A9) gives nine lengths), as in Excel
    if (LIFT.has(name) && args.some(isArr)) return lift(args, xs => this.apply(name, fn, xs, n));
    return this.apply(name, fn, args, n);
  }

  private apply(name: string, fn: unknown, args: Val[], n: Extract<Node, { k: 'fn' }>): Val {
    if (NUMERIC.has(name)) {
      // text and truth values in a range or a cell reference are left out; typed in the formula they count as numbers
      const keep = (x: Val) => (typeof x === 'number' || x instanceof Err ? x : null);
      // (formula.js counts a blank it is given as 0, so it gets the numbers alone)
      const block = (v: Val[][]) => (name in OWN ? v.map(row => row.map(keep)) : [v.flat().filter(x => keep(x) !== null)]);
      args = args.map((v, i) => Array.isArray(v) ? block(v as Val[][]) as unknown as Val : n.args[i].k === 'ref' ? keep(v) : v === null || v instanceof Err ? v : num(v));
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

  /** AND, OR and XOR. In a cell or a range, words and blanks do not count; what is typed in the formula or worked out
   *  must be a truth value or a number ("TRUE" and "FALSE" are). With nothing that counts: #VALUE!. */
  private logic(name: string, args: Node[], sheet: string): Val {
    let seen = 0, yes = 0;
    for (const a of args) {
      const v = this.eval(a, sheet);
      if (v instanceof Err) return v; if ((v as unknown) instanceof Lambda) return ERR.calc;
      if (isArr(v)) { for (const row of v as Val[][]) for (const x of row) { if (x instanceof Err) return x; if (typeof x === 'boolean' || typeof x === 'number') { seen++; if (x) yes++; } } continue; }
      if (typeof v === 'string' || v === null) {
        if (a.k !== 'lit' && isPlace(a)) continue;
        const t = truth(v); if (t instanceof Err) return t; seen++; if (t) yes++; continue;
      }
      seen++; if (v) yes++;
    }
    return !seen ? ERR.val : name === 'AND' ? yes === seen : name === 'OR' ? yes > 0 : yes % 2 === 1;
  }

  /** The functions that ask about a reference itself, not what its cells hold: AREAS, CELL, ISFORMULA, FORMULATEXT,
   *  SHEET and SHEETS. */
  private place(name: string, args: Node[], sheet: string): Val {
    const all = this.book.sheets(), here = this.here;
    if (name === 'AREAS') { if (args.length !== 1) return ERR.val; const a = args[0], bs = (a.k === 'union' ? a.of : [a]).map(x => this.refBox(x, sheet)); return bs.find((b): b is Err => b instanceof Err) ?? (bs.includes(null) ? ERR.val : bs.length); }
    if (name === 'SHEETS' && !args.length) return all.length;
    if (name === 'SHEET' && !args.length) return all.indexOf(here?.sheet ?? sheet) + 1;
    const a = name === 'CELL' ? args[1] : args[0]; if (args.length > (name === 'CELL' ? 2 : 1) || (!a && name !== 'CELL')) return ERR.val;
    if (a?.k === 'range' && a.sheet2 !== undefined && name.startsWith('SHEET')) {
      const p = this.sheetName(a.sheet, sheet), q = this.sheetName(a.sheet2, sheet); if (p === null || q === null) return ERR.ref;
      return name === 'SHEETS' ? Math.abs(all.indexOf(p) - all.indexOf(q)) + 1 : Math.min(all.indexOf(p), all.indexOf(q)) + 1;
    }
    const b = a ? this.refBox(a, sheet) : here ? { sheet: here.sheet, r1: here.r, c1: here.c, r2: here.r, c2: here.c } : null;
    if (b instanceof Err) return b;
    if (name === 'SHEET' && !b) { const v = this.first(this.eval(a, sheet)); if (v instanceof Err) return v; const s = typeof v === 'string' ? this.sheetName(v, sheet) : null; return s === null ? ERR.na : all.indexOf(s) + 1; }
    if (!b) return ERR.val;
    if (name === 'SHEET') return all.indexOf(b.sheet) + 1; if (name === 'SHEETS') return 1;
    if (name === 'CELL') {
      const what = args[0] ? this.first(this.eval(args[0], sheet)) : null; if (what instanceof Err) return what;
      const raw = this.book.raw(b.sheet, b.r1, b.c1), value = () => this.cell(b.sheet, b.r1, b.c1);
      switch (str(what).trim().toLowerCase()) {
        case 'address': return `${b.sheet === (here?.sheet ?? sheet) ? '' : sheetPrefix(b.sheet)}$${colName(b.c1)}$${b.r1 + 1}`;
        case 'row': return b.r1 + 1; case 'col': return b.c1 + 1;
        case 'contents': { const v = raw === '' ? null : value(); return v === null ? 0 : v; }
        case 'type': { if (raw === '') return this.spilled(b.sheet, b.r1, b.c1) ? (typeof value() === 'string' ? 'l' : 'v') : 'b'; return typeof value() === 'string' ? 'l' : 'v'; }
        /* what else CELL tells (the file's name, a colour, a width) is not known here: said, not guessed */
        case 'filename': case 'format': case 'color': case 'parentheses': case 'prefix': case 'protect': case 'width': return ERR.name;
        default: return ERR.val;
      }
    }
    /* ISFORMULA and FORMULATEXT, a cell at a time */
    if ((b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1) > MAX_RANGE_CELLS) return ERR.num;
    const one = (r: number, c: number): Val => { const raw = this.book.raw(b.sheet, r, c), is = raw.length > 1 && raw.startsWith('=') && !this.book.text?.(b.sheet, r, c); return name === 'ISFORMULA' ? is : is ? raw : ERR.na; };
    if (b.r1 === b.r2 && b.c1 === b.c2) return one(b.r1, b.c1);
    return Array.from({ length: b.r2 - b.r1 + 1 }, (_, i) => Array.from({ length: b.c2 - b.c1 + 1 }, (_c, j) => one(b.r1 + i, b.c1 + j))) as unknown as Val;
  }

  /** @ on a value: one cell where a block would be. A range gives the cell in this cell's row or column, as Excel's
   *  implicit intersection does; any other block gives its first value. */
  private single(a: Node, sheet: string): Val {
    const v = this.eval(a, sheet);
    if (!isArr(v)) return v instanceof Lambda ? ERR.calc : v;
    const h = this.here;
    if ((a.k === 'range' || a.k === 'nm') && h && h.sheet === sheet) return this.one(v, a, sheet, h.r, h.c);
    // @B2# is the spilled cell in this row (or column)
    if (a.k === 'fn' && a.name === 'ANCHORARRAY' && a.args[0]?.k === 'ref' && h) {
      const o = a.args[0], rng: Node = { k: 'range', a: { r: o.r, c: o.c }, b: { r: o.r + v.length - 1, c: o.c + (v[0]?.length ?? 1) - 1 }, sheet: o.sheet };
      if (this.sheetName(o.sheet, sheet) === h.sheet) return this.one(v, rng, sheet, h.r, h.c);
    }
    return v[0]?.[0] ?? null;
  }

  /** Whether an argument may be a block, without working it out when it plainly is not (a cell, a number, text). */
  private mayBlock(a: Node): boolean { return !(a.k === 'lit' || a.k === 'ref'); }

  /** A LAMBDA called with these values. */
  private lambdaDepth = 0;
  private invoke(f: Lambda, args: Val[]): Val {
    if (args.length !== f.params.length) return ERR.val;
    if (this.lambdaDepth > 1000) return ERR.num;
    const scope = new Map<string, Val>(f.params.map((p, i) => [p, args[i] ?? null]));
    const saved = this.scopes; this.scopes = [...f.scopes, scope]; this.lambdaDepth++;
    try { return this.eval(f.body, f.sheet); } finally { this.scopes = saved; this.lambdaDepth--; }
  }

  /** Excel's dynamic-array functions (FILTER, SORT, UNIQUE, SEQUENCE, LET, LAMBDA and the rest). */
  private dyn(name: string, n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    const A = n.args, has = (i: number) => !!A[i] && !(A[i].k === 'lit' && (A[i] as { v: Val }).v === null);
    const ev = (i: number): Val => (has(i) ? this.eval(A[i], sheet) : null);
    /* a whole number argument, or its default when left out */
    const int = (i: number, d: number): number | Err => {
      if (!has(i)) return d;
      const v = num(this.first(ev(i)));
      return v instanceof Err ? v : Math.trunc(v);
    };
    const arr = (i: number): Val[][] | Err => { const v = ev(i); if (v instanceof Lambda) return ERR.calc; if (v instanceof Err) return v; return asArr(v); };
    /* an error given where a block is joined in is a block of one error (=VSTACK(1,NA()) is {1;#N/A}) */
    const block = (i: number): Val[][] | Err => { const v = ev(i); return v instanceof Lambda ? ERR.calc : asArr(v); };
    const fnArg = (v: Val): Lambda | Err => (v instanceof Lambda ? v : v instanceof Err ? v : ERR.val);
    const nested = (v: Val): Val => (isArr(v) ? (v.length === 1 && v[0].length === 1 ? v[0][0] : ERR.calc) : v instanceof Lambda ? ERR.calc : v);
    const bad = (...xs: unknown[]) => xs.find(x => x instanceof Err) as Err | undefined;
    switch (name) {
      case 'LET': {
        if (A.length < 3 || A.length % 2 === 0) return ERR.val;
        const scope = new Map<string, Val>(), saved = this.scopes; this.scopes = [...saved, scope];
        try {
          for (let i = 0; i < A.length - 1; i += 2) { const nm = A[i]; if (nm.k !== 'nm') return ERR.val; scope.set(nm.name, this.eval(A[i + 1], sheet)); }
          return this.eval(A[A.length - 1], sheet);
        } finally { this.scopes = saved; }
      }
      case 'LAMBDA': {
        if (!A.length) return ERR.val;
        const ps = A.slice(0, -1);
        if (ps.some(p => p.k !== 'nm')) return ERR.val;
        return new Lambda(ps.map(p => (p as { name: string }).name), A[A.length - 1], [...this.scopes], sheet) as unknown as Val;
      }
      case 'MAP': {
        if (A.length < 2) return ERR.val;
        const f = fnArg(ev(A.length - 1)); if (f instanceof Err) return f;
        const xs = A.slice(0, -1).map((_, i) => ev(i));
        return lift(xs.map(x => (isArr(x) ? x : [[x]]) as unknown as Val), v => nested(this.invoke(f, v)));
      }
      case 'REDUCE': case 'SCAN': {
        if (A.length !== 3) return ERR.val;
        const f = fnArg(ev(2)); if (f instanceof Err) return f;
        const src = arr(1); if (src instanceof Err) return src;
        let acc = ev(0);
        const out = src.map(row => row.map(x => (acc = this.invoke(f, [acc, x]), name === 'SCAN' ? nested(acc) : null)));
        return name === 'SCAN' ? out as unknown as Val : acc;
      }
      case 'BYROW': case 'BYCOL': {
        const src = arr(0); if (src instanceof Err) return src;
        const f = fnArg(ev(1)); if (f instanceof Err) return f;
        if (name === 'BYROW') return src.map(row => [nested(this.invoke(f, [[row] as unknown as Val]))]) as unknown as Val;
        return [src[0].map((_, j) => nested(this.invoke(f, [src.map(r => [r[j]]) as unknown as Val])))] as unknown as Val;
      }
      case 'MAKEARRAY': {
        const r = int(0, 0), c = int(1, 0), f = fnArg(ev(2)); const e = bad(r, c, f); if (e) return e;
        if ((r as number) < 1 || (c as number) < 1) return ERR.val;
        if ((r as number) * (c as number) > MAX_RANGE_CELLS) return ERR.num;
        return Array.from({ length: r as number }, (_, i) => Array.from({ length: c as number }, (_, j) => nested(this.invoke(f as Lambda, [i + 1, j + 1])))) as unknown as Val;
      }
      case 'ANCHORARRAY': {
        const a = A[0];
        if (!a || a.k !== 'ref') return ERR.ref;
        const s = this.sheetName(a.sheet, sheet); if (s === null) return ERR.ref;
        this.cell(s, a.r, a.c);
        const sp = this.spills.get(s)?.get(a.r * 16384 + a.c);
        return sp ? sp.v.map(row => row.map(spillVal)) as unknown as Val : ERR.ref;
      }
      case 'SINGLE': return A[0] ? this.single(A[0], sheet) : ERR.val;
      case 'ISOMITTED': {
        const a = A[0];
        if (!a || a.k !== 'nm') return false;
        for (let i = this.scopes.length - 1; i >= 0; i--) if (this.scopes[i].has(a.name)) return this.scopes[i].get(a.name) === null;
        return false;
      }
      case 'INDEX': {
        // INDEX(block, row, column): 0 or nothing for the row (or column) gives the whole column (or row)
        const src = arr(0); if (src instanceof Err) return src;
        if (A.length < 2 || A.length > 4) return ERR.val;
        if (has(3)) { const an = int(3, 1); if (an instanceof Err) return an; if (an < 1) return ERR.val; if (an !== 1) return ERR.ref; }
        // blocks of row or column numbers: one answer for each (=INDEX(B1:B9,{1;3}))
        { const rv = has(1) ? this.eval(A[1], sheet) : null, cv = has(2) ? this.eval(A[2], sheet) : null;
          if (isArr(rv) || isArr(cv)) return lift([rv, cv], ([a, b]) => nested(this.dyn('INDEX', { ...n, args: [{ k: 'arr', v: src }, { k: 'lit', v: a }, ...(has(2) ? [{ k: 'lit', v: b } as Node] : [])] }, sheet))); }
        const r = int(1, 0), c = int(2, 0); const e = bad(r, c); if (e) return e;
        let R = r as number, C = c as number;
        if (R < 0 || C < 0) return ERR.val;
        /* one number for a single row or column picks along it */
        if (A.length === 2 || !has(2)) { if (src.length === 1 && src[0].length > 1 && !has(2)) { C = R; R = 0; if (!C) return src as unknown as Val; } }
        if (R > src.length || C > src[0].length) return ERR.ref;
        if (R && C) return src[R - 1][C - 1];
        if (R) return (src[0].length === 1 ? src[R - 1][0] : [src[R - 1]]) as unknown as Val;
        if (C) return (src.length === 1 ? src[0][C - 1] : src.map(row => [row[C - 1]])) as unknown as Val;
        return src as unknown as Val;
      }
      case 'ROW': case 'COLUMN': {
        // the row (or column) numbers of a reference, not its values: =ROW(A1:A3) is {1;2;3}
        const h = this.here, a = A[0];
        if (!a) return h ? (name === 'ROW' ? h.r + 1 : h.c + 1) : ERR.val;
        let box: { r1: number; c1: number; r2: number; c2: number } | null = null;
        if (a.k === 'ref') box = { r1: a.r, c1: a.c, r2: a.r, c2: a.c };
        else if (a.k === 'range') { const sn = this.sheetName(a.sheet, sheet); if (sn === null) return ERR.ref; const b = this.span(a, sn); box = { r1: Math.min(b.a.r, b.b.r), c1: Math.min(b.a.c, b.b.c), r2: Math.max(b.a.r, b.b.r), c2: Math.max(b.a.c, b.b.c) }; }
        else if (a.k === 'fn' && a.name === 'ANCHORARRAY' && a.args[0]?.k === 'ref') { const o = a.args[0], v = this.eval(a, sheet); if (v instanceof Err) return v; const m = asArr(v); box = { r1: o.r, c1: o.c, r2: o.r + m.length - 1, c2: o.c + m[0].length - 1 }; }
        else if (a.k === 'fn' || a.k === 'span' || a.k === 'isect') { const b = this.refBox(a, sheet); if (b instanceof Err) return b; if (b) box = b; }
        else if (a.k === 'nm') { const to = this.book.names?.(sheet)?.[a.name]; if (to === undefined) return ERR.name; let p: Node; try { p = parse(to.replace(/^=/, '')); } catch { return ERR.val; } return this.dyn(name, { ...n, args: [p] }, sheet); }
        if (!box) return ERR.val;
        if (name === 'ROW') return box.r1 === box.r2 ? box.r1 + 1 : Array.from({ length: Math.min(box.r2 - box.r1 + 1, MAX_RANGE_CELLS) }, (_, i) => [box!.r1 + i + 1]) as unknown as Val;
        return box.c1 === box.c2 ? box.c1 + 1 : [Array.from({ length: box.c2 - box.c1 + 1 }, (_, i) => box!.c1 + i + 1)] as unknown as Val;
      }
      case 'FILTER': {
        const src = arr(0), inc = arr(1); const e = bad(src, inc); if (e) return e;
        const S = src as Val[][], I = inc as Val[][];
        const byRow = I[0].length === 1 && I.length === S.length, byCol = !byRow && I.length === 1 && I[0].length === S[0].length;
        if (!byRow && !byCol) return ERR.val;
        const flags: boolean[] = [];
        for (const x of byRow ? I.map(r => r[0]) : I[0]) { const t = truth(x); if (t instanceof Err) return t; flags.push(t); }
        const out = byRow ? S.filter((_, i) => flags[i]) : S.map(r => r.filter((_, j) => flags[j]));
        if (!out.length || !out[0].length) return has(2) ? ev(2) : ERR.calc;
        return out as unknown as Val;
      }
      case 'SORT': {
        const src = arr(0); if (src instanceof Err) return src;
        const byCol = has(3) && truth(this.first(ev(3))) === true;
        const M = byCol ? transpose(src) : src;
        const idx = has(1) ? asArr(ev(1)).flat() : [1], ord = has(2) ? asArr(ev(2)).flat() : [1];
        const keys: { col: number; desc: boolean }[] = [];
        for (let k = 0; k < idx.length; k++) {
          const i = num(idx[k]), o = num(ord[Math.min(k, ord.length - 1)] ?? 1);
          if (i instanceof Err) return i; if (o instanceof Err) return o;
          if (i < 1 || i > M[0].length || (o !== 1 && o !== -1)) return ERR.val;
          keys.push({ col: Math.trunc(i) - 1, desc: o === -1 });
        }
        const sorted = sortRows(M, keys.map(k => ({ get: (row: Val[]) => row[k.col], desc: k.desc })));
        return (byCol ? transpose(sorted) : sorted) as unknown as Val;
      }
      case 'SORTBY': {
        const src = arr(0); if (src instanceof Err) return src;
        if (A.length < 2) return ERR.val;
        const bys: { v: Val[]; desc: boolean }[] = [];
        let cols: boolean | undefined;
        for (let i = 1; i < A.length; i += 2) {
          const b = arr(i); if (b instanceof Err) return b;
          const o = int(i + 1, 1); if (o instanceof Err) return o; if (o !== 1 && o !== -1) return ERR.val;
          const isCol = b[0].length === 1 && b.length === src.length, isRow = b.length === 1 && b[0].length === src[0].length;
          const asCols = isRow && !isCol;
          if (!isCol && !isRow) return ERR.val;
          if (cols !== undefined && cols !== asCols) return ERR.val;
          cols = asCols;
          bys.push({ v: asCols ? b[0] : b.map(r => r[0]), desc: o === -1 });
        }
        const M = cols ? transpose(src) : src;
        const order = sortRows(M.map((_, i) => [i] as Val[]), bys.map(b => ({ get: (row: Val[]) => b.v[row[0] as number], desc: b.desc }))).map(r => r[0] as number);
        const out = order.map(i => M[i]);
        return (cols ? transpose(out) : out) as unknown as Val;
      }
      case 'UNIQUE': {
        const src = arr(0); if (src instanceof Err) return src;
        const byCol = has(1) && truth(this.first(ev(1))) === true, once = has(2) && truth(this.first(ev(2))) === true;
        const M = byCol ? transpose(src) : src;
        const seen = new Map<string, number>(), firstAt: number[] = [];
        M.forEach((row, i) => { const k = row.map(keyOf).join('\u0001'); if (!seen.has(k)) firstAt.push(i); seen.set(k, (seen.get(k) ?? 0) + 1); });
        const out = firstAt.filter(i => !once || seen.get(M[i].map(keyOf).join('\u0001')) === 1).map(i => M[i]);
        if (!out.length) return ERR.calc;
        return (byCol ? transpose(out) : out) as unknown as Val;
      }
      case 'SEQUENCE': case 'RANDARRAY': {
        const rows = int(0, 1), cols = int(1, 1); const e = bad(rows, cols); if (e) return e;
        const R = rows as number, C = cols as number;
        if (R < 0 || C < 0) return ERR.val;
        if (R === 0 || C === 0) return ERR.calc;
        if (R * C > MAX_RANGE_CELLS) return ERR.num;
        if (name === 'SEQUENCE') {
          const st = has(2) ? num(this.first(ev(2))) : 1, sp = has(3) ? num(this.first(ev(3))) : 1; const e2 = bad(st, sp); if (e2) return e2;
          return Array.from({ length: R }, (_, i) => Array.from({ length: C }, (_, j) => (st as number) + (i * C + j) * (sp as number))) as unknown as Val;
        }
        const lo = has(2) ? num(this.first(ev(2))) : 0, hi = has(3) ? num(this.first(ev(3))) : 1, whole = has(4) && truth(this.first(ev(4))) === true; const e2 = bad(lo, hi); if (e2) return e2;
        if ((lo as number) > (hi as number)) return ERR.val;
        const L = lo as number, H = hi as number;
        return Array.from({ length: R }, () => Array.from({ length: C }, () => (whole ? Math.floor(Math.ceil(L) + Math.random() * (Math.floor(H) - Math.ceil(L) + 1)) : L + Math.random() * (H - L)))) as unknown as Val;
      }
      case 'TAKE': case 'DROP': {
        const src = arr(0); if (src instanceof Err) return src;
        const r = has(1) ? int(1, 0) : undefined, c = has(2) ? int(2, 0) : undefined; const e = bad(r, c); if (e) return e;
        const cut = <T,>(l: T[], k: number | undefined): T[] => k === undefined ? l : name === 'TAKE' ? (k >= 0 ? l.slice(0, k) : l.slice(Math.max(0, l.length + k))) : (k >= 0 ? l.slice(k) : l.slice(0, Math.max(0, l.length + k)));
        if (name === 'TAKE' && (r === 0 || c === 0)) return ERR.calc;
        const out = cut(src, r as number | undefined).map(row => cut(row, c as number | undefined));
        return out.length && out[0].length ? out as unknown as Val : ERR.calc;
      }
      case 'CHOOSEROWS': case 'CHOOSECOLS': {
        const src = arr(0); if (src instanceof Err) return src;
        if (A.length < 2) return ERR.val;
        const M = name === 'CHOOSECOLS' ? transpose(src) : src, pick: Val[][] = [];
        for (let i = 1; i < A.length; i++) for (const x of asArr(ev(i)).flat()) {
          const k = num(x); if (k instanceof Err) return k;
          const at = Math.trunc(k) > 0 ? Math.trunc(k) - 1 : M.length + Math.trunc(k);
          if (Math.trunc(k) === 0 || at < 0 || at >= M.length) return ERR.val;
          pick.push(M[at]);
        }
        return (name === 'CHOOSECOLS' ? transpose(pick) : pick) as unknown as Val;
      }
      case 'VSTACK': case 'HSTACK': {
        if (!A.length) return ERR.val;
        const parts: Val[][][] = [];
        for (let i = 0; i < A.length; i++) { const a = block(i); if (a instanceof Err) return a; parts.push(name === 'HSTACK' ? transpose(a) : a); }
        const w = Math.max(...parts.map(p => p[0].length));
        if (parts.reduce((t, p) => t + p.length, 0) * w > MAX_RANGE_CELLS) return ERR.num;
        const out = parts.flatMap(p => p.map(row => [...row, ...Array<Val>(w - row.length).fill(ERR.na)]));
        if (out.length * w > MAX_RANGE_CELLS) return ERR.num;
        return (name === 'HSTACK' ? transpose(out) : out) as unknown as Val;
      }
      case 'TOCOL': case 'TOROW': {
        const src = arr(0); if (src instanceof Err) return src;
        const ig = int(1, 0), byCol = has(2) && truth(this.first(ev(2))) === true; if (ig instanceof Err) return ig;
        const list = (byCol ? transpose(src) : src).flat().filter(x => !((ig === 1 || ig === 3) && x === null) && !((ig === 2 || ig === 3) && x instanceof Err));
        if (!list.length) return ERR.calc;
        return (name === 'TOCOL' ? list.map(x => [x]) : [list]) as unknown as Val;
      }
      case 'EXPAND': {
        const src = block(0); if (src instanceof Err) return src;
        const r = has(1) ? int(1, 0) : src.length, c = has(2) ? int(2, 0) : src[0].length; const e = bad(r, c); if (e) return e;
        const R = r as number, C = c as number;
        if (R < src.length || C < src[0].length) return ERR.val;
        if (R * C > MAX_RANGE_CELLS) return ERR.num;
        const pad = has(3) ? this.first(ev(3)) : ERR.na;
        return Array.from({ length: R }, (_, i) => Array.from({ length: C }, (_, j) => (i < src.length && j < src[0].length ? src[i][j] : pad))) as unknown as Val;
      }
      case 'WRAPROWS': case 'WRAPCOLS': {
        const src = arr(0); if (src instanceof Err) return src;
        if (src.length > 1 && src[0].length > 1) return ERR.val;
        const k = int(1, 0); if (k instanceof Err) return k; if (k < 1) return ERR.num;
        const pad = has(2) ? this.first(ev(2)) : ERR.na, list = src.flat(), out: Val[][] = [];
        for (let i = 0; i < list.length; i += k) { const row = list.slice(i, i + k); while (row.length < k) row.push(pad); out.push(row); }
        return (name === 'WRAPCOLS' ? transpose(out) : out) as unknown as Val;
      }
      case 'TRANSPOSE': { const src = arr(0); return src instanceof Err ? src : transpose(src) as unknown as Val; }
      case 'TEXTSPLIT': {
        const t = this.first(ev(0)); if (t instanceof Err) return t;
        const delims = (i: number) => (has(i) ? asArr(ev(i)).flat().map(str).filter(Boolean) : []);
        const cd = delims(1), rd = delims(2), ignore = has(3) && truth(this.first(ev(3))) === true, ci = int(4, 0) === 1;
        if (!cd.length && !rd.length) return ERR.val;
        const pad = has(5) ? this.first(ev(5)) : ERR.na;
        const split = (s: string, ds: string[]): string[] => {
          if (!ds.length) return [s];
          const rx = new RegExp(ds.map(d => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), ci ? 'gi' : 'g');
          const parts = s.split(rx); return ignore ? parts.filter(p => p !== '') : parts;
        };
        const rows = split(str(t), rd).map(r => split(r, cd));
        if (!rows.length) return ERR.calc;
        const w = Math.max(...rows.map(r => r.length));
        return rows.map(r => [...r as Val[], ...Array<Val>(w - r.length).fill(pad)]) as unknown as Val;
      }
      case 'TEXTBEFORE': case 'TEXTAFTER': {
        const tv = ev(0), dv = ev(1);
        const inst = int(2, 1), ci = int(3, 0) === 1, atEnd = int(4, 0) === 1, nf = has(5) ? ev(5) : ERR.na;
        if (inst instanceof Err) return inst;
        const one = (text: Val): Val => {
          if (text instanceof Err) return text;
          const s = str(text), ds = asArr(dv).flat().map(str);
          if (inst === 0 || Math.abs(inst) > s.length + 1) return ERR.val;
          const S = ci ? s.toLowerCase() : s, D = ds.map(d => (ci ? d.toLowerCase() : d));
          /* every place a delimiter starts, with its length, in order */
          const hits: [number, number][] = [];
          for (let i = 0; i <= S.length; i++) { const d = D.find(x => S.startsWith(x, i)); if (d !== undefined) { hits.push([i, d.length]); if (d.length) i += d.length - 1; } }
          if (atEnd) hits.push([S.length, 0]);
          if (inst < 0 && atEnd) hits.unshift([0, 0]);
          const h = inst > 0 ? hits[inst - 1] : hits[hits.length + inst];
          if (!h) return nested(nf);
          return name === 'TEXTBEFORE' ? s.slice(0, h[0]) : s.slice(h[0] + h[1]);
        };
        return isArr(tv) ? lift([tv], ([x]) => one(x)) : one(tv);
      }
    }
    return ERR.name;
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
      if (v instanceof Lambda) { err ??= ERR.calc; continue; }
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

  /** SUBTOTAL and AGGREGATE as Excel works them out: over every range given (not only the first), leaving out the
   *  cells that are a SUBTOTAL or AGGREGATE themselves (no total counted twice; AGGREGATE's options 0-3), rows
   *  filtered out (SUBTOTAL), all hidden rows (SUBTOTAL 101-111, AGGREGATE's options 1, 3, 5, 7) and errors
   *  (AGGREGATE's options 2, 3, 6, 7). */
  private subtotal(agg: boolean, n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    const fv = num(this.first(this.eval(n.args[0], sheet))); if (fv instanceof Err) return fv;
    const code = Math.trunc(fv);
    let opt = 0;
    if (agg) { const o = num(this.first(this.eval(n.args[1], sheet))); if (o instanceof Err) return o; opt = Math.trunc(o); if (opt < 0 || opt > 7) return ERR.val; }
    const base = !agg && code > 100 ? code - 100 : code;
    if (base < 1 || base > (agg ? 19 : 11) || (agg && code > 100)) return ERR.val;
    const fn = ['AVERAGE', 'COUNT', 'COUNTA', 'MAX', 'MIN', 'PRODUCT', 'STDEV.S', 'STDEV.P', 'SUM', 'VAR.S', 'VAR.P', 'MEDIAN', 'MODE.SNGL', 'LARGE', 'SMALL', 'PERCENTILE.INC', 'QUARTILE.INC', 'PERCENTILE.EXC', 'QUARTILE.EXC'][base - 1];
    const withK = agg && base >= 14;
    if (withK && n.args.length < 4) return ERR.val;
    const data = agg ? (withK ? [n.args[2]] : n.args.slice(2)) : n.args.slice(1);
    if (!data.length) return ERR.val;
    const skipNested = !agg || opt <= 3, allHidden = agg ? (opt & 1) === 1 : code > 100, skipErr = agg && (opt & 2) === 2;
    const nested = /\b(?:_xlfn\.)?(?:SUBTOTAL|AGGREGATE)\s*\(/i;
    const vals: Val[] = [];
    for (const a of data) {
      const box = a.k === 'ref' ? { s: this.sheetName(a.sheet, sheet), r1: a.r, r2: a.r, c1: a.c, c2: a.c }
        : a.k === 'range' && a.sheet2 === undefined ? (() => { const s = this.sheetName(a.sheet, sheet); if (s === null) return { s }; const b = this.span(a, s); return { s, r1: Math.min(b.a.r, b.b.r), r2: Math.max(b.a.r, b.b.r), c1: Math.min(b.a.c, b.b.c), c2: Math.max(b.a.c, b.b.c) }; })() : undefined;
      if (box) {
        const { s } = box; if (s === null || box.r1 === undefined) return ERR.ref;
        if ((box.r2 - box.r1 + 1) * (box.c2! - box.c1! + 1) > MAX_RANGE_CELLS) return ERR.num;
        for (let r = box.r1; r <= box.r2; r++) {
          if (!agg || allHidden) { if (this.book.hidden?.(s, r, allHidden)) continue; }
          for (let c = box.c1!; c <= box.c2!; c++) {
            if (skipNested) { const raw = this.book.raw(s, r, c); if (raw.startsWith('=') && nested.test(raw)) continue; }
            const x = this.cell(s, r, c);
            if (!(skipErr && x instanceof Err)) vals.push(x);
          }
        }
        continue;
      }
      const v = this.eval(a, sheet);
      if (v instanceof Lambda) return ERR.calc;
      for (const x of asArr(v).flat()) if (!(skipErr && x instanceof Err)) vals.push(x);
    }
    const args: Node[] = [{ k: 'arr', v: [vals.length ? vals : [null]] }];
    if (withK) args.push(n.args[3]);
    return this.call({ k: 'fn', name: fn, args }, sheet);
  }

  /** The first cell of a range given where one value is wanted. */
  private first(v: Val): Val { return Array.isArray(v) ? ((v as Val[][])[0]?.[0] ?? null) : v; }

  /** COUNTIF, COUNTIFS, SUMIF, SUMIFS, AVERAGEIF and AVERAGEIFS, with Excel's criteria: ">5", "<>x", "a*" (* and ? as
   *  wildcards, ~ before them for the signs themselves), "" for blank cells, a number or a cell. */
  private criteria(name: string, n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    const A = n.args, multi = name.endsWith('IFS'), counting = name.startsWith('COUNT');
    const block = (x: Node): Val[][] | Err => { const v = this.eval(x, sheet); return v instanceof Err ? v : asArr(v); };
    const pairs: [Val[][], (v: Val) => boolean][] = [];
    let target: Val[][] | undefined;
    if (multi) {
      const from = counting ? 0 : 1;
      if (A.length < from + 2 || (A.length - from) % 2) return ERR.val;
      if (!counting) { const t = block(A[0]); if (t instanceof Err) return t; target = t; }
      for (let i = from; i < A.length; i += 2) {
        const r = block(A[i]); if (r instanceof Err) return r;
        const c = this.first(this.eval(A[i + 1], sheet)); if (c instanceof Err) return c;
        pairs.push([r, critTest(c)]);
      }
      const R = pairs[0][0].length, C = pairs[0][0][0].length;
      if (pairs.some(([r]) => r.length !== R || r[0].length !== C) || (target && (target.length !== R || target[0].length !== C))) return ERR.val;
    } else {
      if (A.length < 2 || A.length > (counting ? 2 : 3)) return ERR.val;
      const r = block(A[0]); if (r instanceof Err) return r;
      const c = this.first(this.eval(A[1], sheet)); if (c instanceof Err) return c;
      pairs.push([r, critTest(c)]);
      if (!counting) {
        /* the cells summed: the same size as the range checked, from the top-left cell of the one given */
        const third = A[2] && !(A[2].k === 'lit' && A[2].v === null) ? A[2] : undefined;
        if (!third) target = r;
        else {
          const b = this.refBox(third, sheet);
          if (b instanceof Err) return b;
          if (b) { const t = this.range({ k: 'range', a: { r: b.r1, c: b.c1 }, b: { r: b.r1 + r.length - 1, c: b.c1 + r[0].length - 1 }, sheet: b.sheet }, sheet); target = t; }
          else { const t = block(third); if (t instanceof Err) return t; target = t; }
        }
      }
    }
    const R = pairs[0][0].length, C = pairs[0][0][0].length;
    let count = 0, sum = 0, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      if (!pairs.every(([r, ok]) => ok(r[i][j]))) continue;
      if (counting) { count++; continue; }
      const v = target![i]?.[j] ?? null;
      if (v instanceof Err) return v;
      if (typeof v === 'number') { sum += v; count++; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    if (counting) return count;
    if (name === 'MAXIFS' || name === 'MINIFS') return count ? (name === 'MAXIFS' ? hi : lo) : 0;
    if (name.startsWith('SUM')) return sum;
    return count ? sum / count : ERR.div;
  }
  /** VLOOKUP and HLOOKUP: an exact match when their last argument is FALSE or 0, text with * ? and ~ as Excel's
   *  wildcards; else the nearest at or under it (findNear). */
  private tableLookup(name: string, n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    if (n.args.length < 3 || n.args.length > 4) return ERR.val;
    const mode = n.args[3] ? this.first(this.eval(n.args[3], sheet)) : true;
    if (mode instanceof Err) return mode;
    const exact = mode === null || mode === false || mode === 0 || (typeof mode === 'string' && /^(false|0)$/i.test(mode));
    const want = this.first(this.eval(n.args[0], sheet)); if (want instanceof Err) return want;
    const tv = this.eval(n.args[1], sheet); if (tv instanceof Err) return tv;
    const k = num(this.first(this.eval(n.args[2], sheet))); if (k instanceof Err) return k;
    const T = asArr(tv), across = name === 'HLOOKUP', idx = Math.trunc(k);
    if (idx < 1) return ERR.val;
    if (idx > (across ? T.length : T[0].length)) return ERR.ref;
    const list = across ? T[0] : T.map(r => r[0]);
    const at = exact ? findExact(want, list) : findNear(want, list);
    if (at < 0) return ERR.na;
    return across ? T[idx - 1][at] : T[at][idx - 1];
  }
  /** MATCH(what, where, [1 the nearest at or under it, 0 exact with Excel's wildcards, -1 the nearest at or over it in
   *  a list from high to low]). */
  private match(n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    if (n.args.length < 2 || n.args.length > 3) return ERR.val;
    const t = n.args[2] ? num(this.first(this.eval(n.args[2], sheet))) : 1; if (t instanceof Err) return t;
    const want = this.first(this.eval(n.args[0], sheet)); if (want instanceof Err) return want;
    const lv = this.eval(n.args[1], sheet); if (lv instanceof Err) return lv;
    const L = asArr(lv); if (L.length > 1 && L[0].length > 1) return ERR.na;
    const list = L.length > 1 ? L.map(r => r[0]) : L[0], at = t === 0 ? findExact(want, list) : findNear(want, list, t < 0);
    return at < 0 ? ERR.na : at + 1;
  }
  /** LOOKUP(what, where, [results]): the nearest at or under it in a row or column, and what stands there in the
   *  results. Given a block and no results, it looks in the first column and answers from the last (in the first and
   *  last row when the block is wider than tall). */
  private lookup(n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    if (n.args.length < 2 || n.args.length > 3) return ERR.val;
    const want = this.first(this.eval(n.args[0], sheet)); if (want instanceof Err) return want;
    const lv = this.eval(n.args[1], sheet); if (lv instanceof Err) return lv;
    const L = asArr(lv), across = L[0].length > L.length, line = (m: Val[][], k: 0 | -1) => (across ? m.at(k)! : m.map(r => r.at(k)!));
    let res = line(L, -1);
    if (n.args[2]) {
      if (L.length > 1 && L[0].length > 1) return ERR.na;
      const rv = this.eval(n.args[2], sheet); if (rv instanceof Err) return rv;
      const R = asArr(rv); if (R.length > 1 && R[0].length > 1) return ERR.na;
      res = R.length > 1 ? R.map(r => r[0]) : R[0];
    }
    const at = findNear(want, line(L, 0));
    return at < 0 || at >= res.length ? ERR.na : res[at];
  }
  /** XMATCH(what, where, [match: 0 exact, -1 or next smaller, 1 or next larger, 2 wildcard], [search: 1, -1, 2, -2]):
   *  the position, as XLOOKUP finds it. */
  private xmatch(n: Extract<Node, { k: 'fn' }>, sheet: string): Val {
    if (n.args.length < 2 || n.args.length > 4) return ERR.val;
    const look = this.eval(n.args[1], sheet); if (look instanceof Err) return look;
    const L = asArr(look); if (L.length > 1 && L[0].length > 1) return ERR.val;
    const pos: Val[][] = L.length > 1 ? L.map((_, i) => [i + 1]) : [L[0].map((_, i) => i + 1)];
    const search = n.args[3] ? num(this.first(this.eval(n.args[3], sheet))) : 1; if (search instanceof Err) return search;
    return this.xlookup({ k: 'fn', name: 'XLOOKUP', args: [n.args[0], { k: 'arr', v: L }, { k: 'arr', v: pos }, { k: 'lit', v: null }, n.args[2] ?? { k: 'lit', v: 0 }, { k: 'lit', v: search < 0 ? -1 : 1 }] }, sheet);
  }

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
    const opt = (i: number, d: number) => (n.args[i] ? num(this.first(this.eval(n.args[i], sheet))) : d);
    const mode = opt(4, 0), way = opt(5, 1);
    if (mode instanceof Err) return mode; if (way instanceof Err) return way;
    const dir = way < 0 ? -1 : 1;
    const norm = (v: Val) => (typeof v === 'string' ? v.toLowerCase() : v);
    const w = norm(want);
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

/** The cells a reference covers, on one sheet. */
interface Box { sheet: string; r1: number; c1: number; r2: number; c2: number }
/** The functions that ask what a value is. */
const KIND: Record<string, (v: Val) => Val> = {
  ISNUMBER: v => typeof v === 'number', ISTEXT: v => typeof v === 'string', ISNONTEXT: v => typeof v !== 'string', ISBLANK: v => v === null, ISLOGICAL: v => typeof v === 'boolean',
  TYPE: v => (v instanceof Err ? 16 : (v as unknown) instanceof Lambda ? 128 : typeof v === 'string' ? 2 : typeof v === 'boolean' ? 4 : 1),
};
/** The functions Calc.place works out. */
const PLACE_FNS = new Set(['AREAS', 'CELL', 'ISFORMULA', 'FORMULATEXT', 'SHEET', 'SHEETS']);
/** The functions with Excel's criteria, worked out here (formula.js has no wildcards). */
const CRIT_FNS = new Set(['COUNTIF', 'COUNTIFS', 'SUMIF', 'SUMIFS', 'AVERAGEIF', 'AVERAGEIFS', 'MAXIFS', 'MINIFS']);
/** Excel's text pattern as a test: * any text, ? any one character, ~ before either (or itself) for the sign. */
/** Excel's wildcards (* any run, ? one character, ~ before either for itself), matched against the whole text, case
 *  aside. A plain step-by-step match: a pattern like *a*a*a*b never takes long (a regular expression could take
 *  seconds on a crafted file). */
export function wildRx(p: string): { test: (s: string) => boolean } {
  type Tok = { k: 'c'; c: string } | { k: '?' } | { k: '*' };
  const toks: Tok[] = [];
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '~' && i + 1 < p.length && '*?~'.includes(p[i + 1])) { toks.push({ k: 'c', c: p[++i].toLowerCase() }); continue; }
    if (ch === '*') { if (toks.at(-1)?.k !== '*') toks.push({ k: '*' }); } else if (ch === '?') toks.push({ k: '?' }); else toks.push({ k: 'c', c: ch.toLowerCase() });
  }
  return {
    test(text: string) {
      const s = [...text.toLowerCase()];
      let i = 0, j = 0, star = -1, back = 0;
      while (i < s.length) {
        const t = toks[j];
        if (t && (t.k === '?' || (t.k === 'c' && t.c === s[i]))) { i++; j++; }
        else if (t && t.k === '*') { star = j++; back = i; }
        else if (star >= 0) { j = star + 1; i = ++back; }
        else return false;
      }
      while (toks[j]?.k === '*') j++;
      return j === toks.length;
    },
  };
}
/** Where a value is in a list, matched exactly: numbers as numbers, text whatever its case and with wildcards. A blank
 *  cell looked for is looked for as 0, as Excel's MATCH and VLOOKUP do (XLOOKUP looks for a blank). */
function findExact(want: Val, list: Val[]): number {
  if (want === null) want = 0;
  if (typeof want === 'string') {
    const rx = /[*?~]/.test(want) ? wildRx(want) : null, w = want.toLowerCase();
    return list.findIndex(v => typeof v === 'string' && (rx ? rx.test(v) : v.toLowerCase() === w));
  }
  return typeof want === 'number' ? list.findIndex(v => typeof v === 'number' && same15(v, want)) : list.findIndex(v => v === want);
}
/** Where the last value at or under one is in a list from low to high (`down`: at or over it, from high to low), or -1.
 *  Halving the list as Excel does, so a list that is not in order gives Excel's answer too. Only values of the same
 *  kind count: a heading, the blanks under a table and errors are passed over. */
function findNear(want: Val, list: Val[], down = false): number {
  const w = want ?? 0;
  const ok = (v: Val) => {
    const d = typeof v === 'number' && typeof w === 'number' ? (same15(v, w) ? 0 : v - w) : typeof v === 'string' && typeof w === 'string' ? compareWords(v, w) : Number(v) - Number(w);
    return down ? d >= 0 : d <= 0;
  };
  let lo = 0, hi = list.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    let i = mid; while (i <= hi && typeof list[i] !== typeof w) i++;
    if (i > hi) hi = mid - 1; else if (ok(list[i])) { at = i; lo = i + 1; } else hi = mid - 1;
  }
  return at;
}
/** A criterion as a test of one cell (">5", "<>x", "a*", "", 5, TRUE, or a blank cell, read as 0). */
function critTest(c: Val): (v: Val) => boolean {
  if (c === null) c = 0;
  if (typeof c === 'number') { const k = c; return v => (typeof v === 'number' ? same15(v, k) : typeof v === 'string' && v.trim() !== '' && Number(v) === k); }
  if (typeof c === 'boolean') return v => v === c;
  if (c instanceof Err) { const code = c.code; return v => v instanceof Err && v.code === code; }
  const m = /^(<=|>=|<>|=|<|>)?([\s\S]*)$/.exec(c)!, op = m[1] ?? '', rest = m[2];
  const lit = rest.trim() === '' ? null : literal(rest.trim()), n = typeof lit === 'number' ? lit : null;
  const isBlank = (v: Val) => v === null || v === '';
  if (rest === '') {
    /* "<>" counts every cell with something in it, a formula that answers "" too; "" takes blanks and such answers */
    if (op === '') return isBlank;
    if (op === '=') return v => v === null;
    if (op === '<>') return v => v !== null;
  }
  if (typeof lit === 'boolean' && (op === '' || op === '=' || op === '<>')) return v => (v === lit) === (op !== '<>');
  if (/^#[A-Z/0!?]+$/i.test(rest.trim()) && (op === '' || op === '=' || op === '<>')) { const code = rest.trim().toUpperCase(); return v => (v instanceof Err && v.code === code) === (op !== '<>'); }
  if (n !== null) {
    const same = (v: Val) => (typeof v === 'number' ? same15(v, n) : typeof v === 'string' && v.trim() !== '' && Number(v) === n);
    switch (op) {
      case '': case '=': return same;
      /* (text that looks like the number is not it: "0" is not 0 here, though "=0" finds it) */
      case '<>': return v => !(typeof v === 'number' && same15(v, n));
      case '<': return v => typeof v === 'number' && v < n;
      case '>': return v => typeof v === 'number' && v > n;
      case '<=': return v => typeof v === 'number' && v <= n;
      default: return v => typeof v === 'number' && v >= n;
    }
  }
  const rx = wildRx(rest), low = rest.toLowerCase();
  switch (op) {
    case '': case '=': return v => typeof v === 'string' && rx.test(v);
    case '<>': return v => !(typeof v === 'string' && rx.test(v));
    case '<': return v => typeof v === 'string' && v.toLowerCase() < low;
    case '>': return v => typeof v === 'string' && v.toLowerCase() > low;
    case '<=': return v => typeof v === 'string' && v.toLowerCase() <= low;
    default: return v => typeof v === 'string' && v.toLowerCase() >= low;
  }
}

/** The functions worked out by Calc.dyn. */
const DYN: Record<string, true> = Object.fromEntries(['LET', 'LAMBDA', 'MAP', 'REDUCE', 'SCAN', 'BYROW', 'BYCOL', 'MAKEARRAY', 'ANCHORARRAY', 'SINGLE', 'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'SEQUENCE', 'RANDARRAY', 'TAKE', 'DROP', 'CHOOSEROWS', 'CHOOSECOLS', 'VSTACK', 'HSTACK', 'TOCOL', 'TOROW', 'EXPAND', 'WRAPROWS', 'WRAPCOLS', 'TRANSPOSE', 'TEXTSPLIT', 'TEXTBEFORE', 'TEXTAFTER', 'ISOMITTED', 'INDEX', 'ROW', 'COLUMN'].map(k => [k, true]));
/** Functions taking one value at these places: a block there gives a block of answers, one per value. */
const LIFT_AT: Record<string, number[]> = { VLOOKUP: [0], HLOOKUP: [0], MATCH: [0], XMATCH: [0], XLOOKUP: [0], LOOKUP: [0], COUNTIF: [1], SUMIF: [1], AVERAGEIF: [1], CHOOSE: [0], COUNTIFS: [1, 3, 5, 7, 9, 11], SUMIFS: [2, 4, 6, 8, 10, 12], AVERAGEIFS: [2, 4, 6, 8, 10, 12], MAXIFS: [2, 4, 6, 8, 10, 12], MINIFS: [2, 4, 6, 8, 10, 12], LARGE: [1], SMALL: [1] };
/** One value from what a lifted function gave: a block of one is its value; a bigger block cannot sit in one cell. */
const nested1 = (v: Val): Val => (isArr(v) ? (v.length === 1 && v[0].length === 1 ? v[0][0] : ERR.calc) : v);
/** A range in a formula with this many rows and columns, the first found: where a block worked out cell by cell
 *  from it came from. */
function sameShape(n: Node, rows: number, cols: number): RangeNode | null {
  const kids = (x: Node): Node[] => x.k === 'fn' ? x.args : x.k === 'bin' ? [x.a, x.b] : x.k === 'un' ? [x.a] : x.k === 'call' ? x.args : [];
  const todo = [n];
  for (let k = 0; todo.length && k < 500; k++) {
    const x = todo.shift()!;
    if (x.k === 'range' && !x.whole && x.sheet2 === undefined && Math.abs(x.a.r - x.b.r) + 1 === rows && Math.abs(x.a.c - x.b.c) + 1 === cols) return x;
    todo.push(...kids(x));
  }
  return null;
}
/** Functions of single values: given a block, they work cell by cell and give a block, as in Excel. */
/** Upper or lower case one letter for one, as Excel does: a letter whose case is more than one letter (ß, the ﬁ
 *  ligature) stays as it is, İ lowers to i, and a final Σ lowers to σ as any other (JavaScript's own case change
 *  writes SS for ß and ς at the end of a word). */
const caseEach = (s: string, up: boolean): string => {
  let out = '';
  for (const ch of s) {
    if (!up && ch === '\u0130') { out += 'i'; continue; }
    const c = up ? ch.toUpperCase() : ch.toLowerCase();
    out += [...c].length === 1 ? c : ch;
  }
  return out;
};
const LIFT = new Set(['PMT', 'IPMT', 'PPMT', 'FV', 'PV', 'NPER', 'ISPMT', 'EFFECT', 'NOMINAL', 'ABS', 'INT', 'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'TRUNC', 'SIGN', 'SQRT', 'EXP', 'LN', 'LOG', 'LOG10', 'MOD', 'POWER', 'CEILING', 'FLOOR', 'CEILING.MATH', 'FLOOR.MATH', 'EVEN', 'ODD', 'FACT', 'SIN', 'COS', 'TAN', 'DEGREES', 'RADIANS', 'LEN', 'UPPER', 'LOWER', 'PROPER', 'TRIM', 'CLEAN', 'LEFT', 'RIGHT', 'MID', 'REPT', 'SUBSTITUTE', 'REPLACE', 'FIND', 'SEARCH', 'EXACT', 'VALUE', 'NUMBERVALUE', 'TEXT', 'FIXED', 'DOLLAR', 'CHAR', 'CODE', 'UNICHAR', 'UNICODE', 'N', 'T', 'NOT', 'ISNUMBER', 'ISTEXT', 'ISNONTEXT', 'ISBLANK', 'ISLOGICAL', 'ISEVEN', 'ISODD', 'DATE', 'TIME', 'YEAR', 'MONTH', 'DAY', 'HOUR', 'MINUTE', 'SECOND', 'WEEKDAY', 'WEEKNUM', 'ISOWEEKNUM', 'EDATE', 'EOMONTH', 'DATEVALUE', 'TIMEVALUE', 'DAYS']);
/** Functions whose answer may be a block of cells even when given single values. */
const BLOCK_FNS = new Set(['FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'SEQUENCE', 'RANDARRAY', 'TAKE', 'DROP', 'CHOOSEROWS', 'CHOOSECOLS', 'VSTACK', 'HSTACK', 'TOCOL', 'TOROW', 'EXPAND', 'WRAPROWS', 'WRAPCOLS', 'TRANSPOSE', 'TEXTSPLIT', 'MAP', 'SCAN', 'BYROW', 'BYCOL', 'MAKEARRAY', 'ANCHORARRAY', 'MMULT', 'MINVERSE', 'MUNIT', 'FREQUENCY', 'LINEST', 'LOGEST', 'TREND', 'GROWTH', 'MODE.MULT', 'REDUCE', 'TRIMRANGE']);
/** Functions whose answer is one of their arguments: a block when that argument is one. */
const PASS_FNS = new Set(['IF', 'IFS', 'IFERROR', 'IFNA', 'CHOOSE', 'SWITCH', 'LET', 'XLOOKUP', 'SINGLE', 'TEXTBEFORE', 'TEXTAFTER', 'VLOOKUP', 'HLOOKUP', 'MATCH', 'XMATCH', 'LOOKUP', 'COUNTIF', 'SUMIF', 'AVERAGEIF']);

/** A parsed formula written out again (references as A1, ranges, functions, operators), for showing its parts. */
function nodeText(n: Node): string {
  const lit = (v: Val) => (typeof v === 'string' ? `"${v.replace(/"/g, '""')}"` : v === null ? '' : v instanceof Err ? v.code : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : numText(v));
  const pre = (sh?: string, sh2?: string) => sheetPrefix(sh, sh2);
  switch (n.k) {
    case 'lit': return lit(n.v);
    case 'arr': return `{${n.v.map(r => r.map(lit).join(',')).join(';')}}`;
    case 'ref': return `${pre(n.sheet)}${addr(n.r, n.c)}`;
    case 'range': return n.whole === 'col' ? `${pre(n.sheet, n.sheet2)}${colName(n.a.c)}:${colName(n.b.c)}` : n.whole === 'row' ? `${pre(n.sheet, n.sheet2)}${n.a.r + 1}:${n.b.r + 1}` : `${pre(n.sheet, n.sheet2)}${addr(n.a.r, n.a.c)}:${addr(n.b.r, n.b.c)}`;
    case 'isect': return `${nodeText(n.a)} ${nodeText(n.b)}`;
    case 'span': return `${nodeText(n.a)}:${nodeText(n.b)}`;
    case 'nm': return n.name;
    case 'fn': return n.name === 'ANCHORARRAY' && n.args[0]?.k === 'ref' ? `${nodeText(n.args[0])}#` : `${n.name}(${n.args.map(nodeText).join(',')})`;
    case 'call': return `${nodeText(n.f)}(${n.args.map(nodeText).join(',')})`;
    case 'union': return `(${n.of.map(nodeText).join(',')})`;
    case 'un': return `${n.op}${n.a.k === 'bin' && !n.a.pct ? `(${nodeText(n.a)})` : nodeText(n.a)}`;
    case 'bin': {
      /* an operation inside another keeps its brackets, so -(A1+B1) never reads as -A1+B1 */
      const side = (x: Node) => (x.k === 'bin' && !x.pct ? `(${nodeText(x)})` : nodeText(x));
      return n.pct ? `${side(n.a)}%` : `${side(n.a)}${n.op}${side(n.b)}`;
    }
  }
}
/** A formula as typed, with the decimal commas of many languages read as points: =1,5 is 1.5, and where ; is between a
 *  function's values a comma inside a number is its decimal one (=SUM(1,5;2) is 3.5). =SUM(1,5) stays two values. */
export function typedCommas(raw: string): string {
  if (!raw.startsWith('=') || !raw.includes(',')) return raw;
  /* text, quoted sheet names, table columns and array constants are left alone */
  const bits = raw.split(/("(?:[^"]|"")*"|'(?:[^']|'')*'|\{[^{}]*\}|\[[^[\]]*\])/), semi = bits.some((b, i) => i % 2 === 0 && b.includes(';'));
  let depth = 0;
  return bits.map((b, i) => (i % 2 ? b : b.replace(/[()]|(?<![\p{L}\p{N}_$.:,])\d+,\d+(?![\p{L}\p{N}_.,:])/gu, m => {
    if (m === '(') depth++; else if (m === ')') depth--; else if (semi || depth === 0) return m.replace(',', '.');
    return m;
  }))).join('');
}

const YES_NO: Record<string, [yes: string, no: string]> = { fr: ['vrai', 'faux'], es: ['verdadero', 'falso'] };
const decimals = new Map<string, string>();
const decimalOf = (loc: string) => { let d = decimals.get(loc); if (!d) decimals.set(loc, d = new Intl.NumberFormat(loc).formatToParts(1.5).find(p => p.type === 'decimal')?.value ?? '.'); return d; };
/** What was typed in a cell, read the way the chosen language writes it: 1,5 and 1 234,50 in French are the numbers 1.5
 *  and 1234.50, Bengali and Arabic digits are digits, VRAI is TRUE, 14h30 is a time and =SOMME(A1:A5) is =SUM(A1:A5).
 *  Anything else stays as typed. */
export function typedHere(raw: string, loc = locale()): string {
  if (raw.startsWith('=')) return formulaIn(typedCommas(raw), loc);
  /* (+5 is 5, as in Excel; a longer row of digits after + is a phone number) */
  if (/^\s*\+\d{1,9}([.,]\d+)?\s*$/.test(raw)) return typedHere(raw.trim().slice(1), loc);
  const v = raw.trim(), lang = loc.split('-')[0], yes = YES_NO[lang]?.indexOf(v.toLowerCase()) ?? -1;
  if (yes >= 0) return yes ? 'FALSE' : 'TRUE';
  const west = v.replace(/[\u0660-\u0669\u06F0-\u06F9\u09E6-\u09EF]/g, d => String((d >= '০' ? d.charCodeAt(0) - 6 : d.charCodeAt(0)) % 16)).replace(/\u066B/g, '.').replace(/\u066C/g, ',');
  if (west !== v) return typeof literal(west) === 'number' ? west : raw;
  const clock = lang === 'fr' ? /^(\d{1,2}) ?h ?(\d{2})$/i.exec(v) : null;
  if (clock && Number(clock[1]) < 24 && Number(clock[2]) < 60) return `${clock[1]}:${clock[2]}`;
  if (decimalOf(loc) !== ',') return raw;
  /* (192.168.100.200 is an address, as in a CSV file) */
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v) && v.split('.').every(n => Number(n) < 256)) return raw;
  /* (one point and three digits, 1.234, may be either: it is left as it is) */
  const m = /^(-?\s?[$€£¥]?\s?)(\d{1,3}(?:[ \u00A0\u202F]\d{3})+|\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?(\s?[%€$£¥]?)(-?)$/.exec(v);
  if (!m) return raw;
  /* a sign after the amount (12,50 €, 300 €) goes in front, where it is read; an amount with its sign has no three
     decimals, so 1.234 € is 1234 */
  const after = /[€$£¥]/.test(m[4]) ? m[4].trim() : '', before = /[$€£¥]/.test(m[1]);
  if ((after && before) || (!m[3] && !((after || before) && !/^0\d*\./.test(m[2])) && !/[ \u00A0\u202F]|\..*\./.test(m[2]))) return raw;
  return `${m[1]}${after}${m[2].replace(/\D/g, '')}${(m[3] ?? '').replace(',', '.')}${after ? '' : m[4].trim()}${m[5]}`;
}

/** Whether a formula can be read at all: an operator with nothing after it or a bracket too many cannot, and a file
 *  holding one is damaged to Excel. References and functions not known here are not judged: they may be fine in Excel. */
function readable(f: string): boolean {
  let g = f.replace(/^=/, '').replace(/\[[^[\]]*\](?=[\p{L}_][\p{L}\p{N}_.]*!)/gu, '');
  /* a table's columns ([@x], T[[#All],[x]]) stand as a number here: only the shape is looked at */
  for (let k = 0; k < 10 && /\[[^[\]]*\]/.test(g); k++) g = g.replace(/\[[^[\]]*\]/g, '0');
  /* Excel's own shapes not worked out here: A1.:.A9 (trimmed), INDIRECT(…)# (all a formula spilled), A1:B2:C3 */
  g = g.replace(/\.?:\.?(?=[$\p{L}\d])/gu, ':').replace(/\)#/g, ')').replace(/(\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+)(?::\$?[A-Z]{1,3}\$?\d+)+/gi, '$1');
  try { parse(g); return true; } catch (e) { return e !== ERR.val; }
}
/** A formula as it is taken when typed: brackets left open at its end are closed, as Excel does. Undefined when it
 *  cannot be read even so. */
export function takenFormula(f: string): string | undefined {
  if (readable(f)) return f;
  let open = 0;
  for (const m of f.replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'/g, '').matchAll(/[()]/g)) open += m[0] === '(' ? 1 : -1;
  if (open <= 0) return undefined;
  const closed = f.trimEnd() + ')'.repeat(open);
  return readable(closed) ? closed : undefined;
}

/** A formula's parts in the order they are worked out, innermost first, ending with the whole formula: each
 *  function, operation and range (not the plain numbers and text typed in it). */
export function formulaSteps(raw: string): string[] {
  let n: Node; try { n = parse(raw.replace(/^=/, '')); } catch { return []; }
  const out: string[] = [];
  const walk = (x: Node) => {
    if (x.k === 'fn' && (x.name === 'LET' || x.name === 'LAMBDA')) { out.push(nodeText(x)); return; }
    if (x.k === 'call') { walk(x.f); x.args.forEach(walk); out.push(nodeText(x)); }
    else if (x.k === 'fn') { x.args.forEach(walk); out.push(nodeText(x)); }
    else if (x.k === 'bin') { walk(x.a); walk(x.b); out.push(nodeText(x)); }
    else if (x.k === 'un') { walk(x.a); out.push(nodeText(x)); }
    else if (x.k === 'span') { walk(x.a); walk(x.b); out.push(nodeText(x)); }
    else if (x.k === 'union') { x.of.forEach(walk); out.push(nodeText(x)); }
    else if (x.k === 'ref' || x.k === 'range' || x.k === 'nm' || x.k === 'isect' || x.k === 'arr') out.push(nodeText(x));
  };
  walk(n);
  return [...new Set(out)];
}

/** Whether a function is one of Excel's that PDFBrick works out. */
const knownFn = (name: string) => name in DYN || name in OWN || name in AGG || PLACE_FNS.has(name) || name === 'AND' || name === 'OR' || name === 'XOR' || ['IF', 'IFERROR', 'IFNA', 'ISERROR', 'ISERR', 'ISNA', 'ERROR.TYPE', 'XLOOKUP', 'XMATCH', 'OFFSET', 'INDIRECT', 'CHOOSE'].includes(name) || typeof (F as unknown as Record<string, unknown>)[name] === 'function' || typeof (F as unknown as Record<string, Record<string, unknown>>)[name.split('.')[0]]?.[name.split('.')[1]] === 'function';

/** Whether a formula's answer may be a block of cells (so it may spill). Formulas of single values (=A1*2,
 *  =SUM(A1:A9), =VLOOKUP(…)) never do; ranges, arrays and the functions above may. */
export function mayArray(raw: string, names?: Record<string, string>): boolean {
  // a table's column in this row ([@Qty], Table1[[#This Row],[Qty]]) is one value; any other structured reference
  // (Table1[Qty]) is a column of them
  if (raw.includes('[')) { raw = raw.replace(/[\p{L}_\\][\p{L}\p{N}_.]*\[\[#This Row\],\s*\[[^\]]*\]\]|\[@\[[^\]]*\]\]|\[@[^\]]*\]/giu, '0'); if (raw.includes('[')) return true; }
  let n: Node;
  try { n = parse(raw.replace(/^=/, '')); } catch { return false; }
  return blocks(names)(n);
}
/** Whether a part of a formula may be a block of cells. */
function blocks(names?: Record<string, string>): (x: Node) => boolean {
  /* a defined name may when what it stands for may (given the names); a name not defined is LET's or LAMBDA's */
  let depth = 0;
  const named = (name: string): boolean => {
    if (!names) return true;
    const to = names[name];
    if (to === undefined || depth > 20) return false;
    depth++;
    try { return may(parse(to.replace(/^=/, ''))); } catch { return false; } finally { depth--; }
  };
  const may = (x: Node): boolean => {
    switch (x.k) {
      case 'lit': case 'ref': return false;
      case 'arr': return x.v.length * (x.v[0]?.length ?? 0) > 1;
      case 'range': return !(x.a.r === x.b.r && x.a.c === x.b.c && !x.whole && x.sheet2 === undefined);
      case 'isect': case 'call': case 'span': case 'union': return true;
      case 'nm': return named(x.name);
      case 'un': return x.op !== '@' && may(x.a);
      case 'bin': return may(x.a) || may(x.b);
      case 'fn':
        if (BLOCK_FNS.has(x.name)) return true;
        // a lookup gives a block when what it looks up is a block, or when what it returns is wider than one value
        if (x.name === 'XLOOKUP') {
          const [w, look, ret] = x.args;
          if ((w && may(w)) || x.args.slice(3).some(may)) return true;
          if (!look || !ret || look.k !== 'range' || ret.k !== 'range') return !!ret && may(ret);
          const col = look.whole === 'col' || look.a.c === look.b.c, wide = ret.whole === 'col' ? ret.a.c !== ret.b.c : ret.whole === 'row' ? ret.a.r !== ret.b.r : col ? ret.a.c !== ret.b.c : ret.a.r !== ret.b.r;
          return wide;
        }
        if (LIFT_AT[x.name]) return LIFT_AT[x.name].some(i => !!x.args[i] && may(x.args[i])) || (x.name === 'CHOOSE' && x.args.slice(1).some(may));
        if (x.name === 'ISFORMULA' || x.name === 'FORMULATEXT') return x.args.some(a => a.k !== 'ref' && may(a));
        if (PASS_FNS.has(x.name) || LIFT.has(x.name) || x.name.startsWith('IS')) return x.args.some(may);
        if (x.name === 'INDEX') {
          // a row or column number of 0 (or one worked out, which may be 0) gives a whole column or row; one number for
          // a block of rows and columns gives a whole row. A cell's number, MATCH and the like are taken as not 0.
          let src: Node | undefined = x.args[0];
          for (let k = 0; src?.k === 'nm' && names && k < 20; k++) { const to: string | undefined = names[src.name]; try { src = to === undefined ? undefined : parse(to.replace(/^=/, '')); } catch { src = undefined; } }
          const wide = !!src && (src.k !== 'range' ? src.k !== 'ref' : src.whole === 'col' ? src.a.c !== src.b.c : src.whole === 'row' ? true : src.a.c !== src.b.c && src.a.r !== src.b.r);
          /* (a cell, or a count, may hold 0: the whole column then) */
          const safe = (a: Node) => (a.k === 'lit' && typeof a.v === 'number' && a.v !== 0) || (a.k === 'fn' && ['MATCH', 'XMATCH', 'ROW', 'COLUMN', 'ROWS', 'COLUMNS'].includes(a.name));
          const nums = x.args.slice(1, 3);
          return nums.some(a => !safe(a) && !(a.k === 'lit' && typeof a.v === 'number')) || nums.some(a => a.k === 'lit' && (a.v === 0 || a.v === null)) || (wide && x.args.length === 2) || nums.some(may);
        }
        if (x.name === 'INDIRECT') { const a = x.args[0]; return !(a?.k === 'lit' && typeof a.v === 'string' && !a.v.includes(':')); }
        if (x.name === 'OFFSET') return x.args.slice(3, 5).some(a => !(a.k === 'lit' && (a.v === 1 || a.v === null)));
        if (x.name === 'ROW' || x.name === 'COLUMN') return x.args.some(a => a.k !== 'ref' && may(a));
        /* a function Excel does not have is a LAMBDA kept as a name: it may give a block */
        if (!knownFn(x.name)) return names ? names[x.name] !== undefined : true;
        return false;
    }
  };
  return may;
}
/** Whether a formula works on a block cell by cell on its way to one answer: =SUM((A1:A9>5)*1), =OR(B2:B5>8). Its file
 *  has to say so (an array formula); a plain one takes only the cell of its own row there, in Excel and LibreOffice. */
export function overBlocks(raw: string, names?: Record<string, string>): boolean {
  if (!/[:{[]/.test(raw) && !names) return false;
  let n: Node;
  /* (a table's column is a block, its cell in this row one value) */
  try { n = parse(raw.replace(/^=/, '').replace(/(?:[\p{L}_\\][\p{L}\p{N}_.]*)?\[(?:[^[\]]|\[[^\]]*\])*\]/gu, m => (/@|#This Row/i.test(m) ? 'A1' : 'A1:A2'))); } catch { return false; }
  /* (a name of LET's or LAMBDA's may be a block) */
  const may = blocks(/\b(LET|LAMBDA)\(/i.test(raw) ? undefined : names ?? {});
  /* (SUMPRODUCT works its sums and comparisons out cell by cell by itself, but not an IF in them) */
  const over = (x: Node, own: boolean): boolean => {
    if (x.k === 'un') return x.op !== '@' && ((!own && may(x.a)) || over(x.a, own));
    if (x.k === 'bin') return (!own && (may(x.a) || may(x.b))) || over(x.a, own) || over(x.b, own);
    if (x.k !== 'fn') return false;
    const at = LIFT_AT[x.name], self = x.name === 'SUMPRODUCT', cond = x.name === 'IF' || x.name === 'IFS' || x.name === 'IFERROR' || x.name === 'IFNA';
    if (at ? !own && at.some(i => !!x.args[i] && may(x.args[i])) : (cond || (!own && (LIFT.has(x.name) || x.name === 'ROW' || x.name === 'COLUMN' || x.name.startsWith('IS')))) && x.args.some(may)) return true;
    return x.args.some(y => over(y, self || (own && !cond)));
  };
  return over(n, false);
}

/** A block of answers from blocks and single values, cell by cell: a single value, row or column is used for every
 *  row or column of the others; past the end of a shorter block is #N/A, as in Excel. */
function lift(vals: Val[], f: (xs: Val[]) => Val): Val {
  let rows = 1, cols = 1;
  const arrs = vals.map(v => (isArr(v) ? v : null));
  for (const a of arrs) if (a && a.length && a[0].length) { rows = Math.max(rows, a.length); cols = Math.max(cols, a[0].length); }
  if (rows * cols > MAX_RANGE_CELLS) return ERR.num;
  const at = (v: Val, a: Val[][] | null, i: number, j: number): Val => {
    if (!a) return v;
    const ii = a.length === 1 ? 0 : i, jj = a[0].length === 1 ? 0 : j;
    return ii < a.length && jj < a[0].length ? a[ii][jj] : ERR.na;
  };
  const out: Val[][] = [];
  for (let i = 0; i < rows; i++) { const row: Val[] = new Array(cols); for (let j = 0; j < cols; j++) row[j] = f(vals.map((v, k) => at(v, arrs[k], i, j))); out.push(row); }
  return out as unknown as Val;
}
/** A value as a truth value, as IF and FILTER read one: text "TRUE"/"FALSE" counts; other text is #VALUE!. */
function truth(c: Val): boolean | Err {
  if (c instanceof Err) return c;
  if (typeof c === 'string') { if (/^true$/i.test(c.trim())) return true; if (/^false$/i.test(c.trim())) return false; return ERR.val; }
  if ((c as unknown) instanceof Lambda) return ERR.calc;
  return !!c && c !== 0;
}
/** A value shown in a spilled cell: an empty one shows 0, as in Excel. */
const spillVal = (v: Val): Val => (v === null ? 0 : v instanceof Lambda ? ERR.calc : v);
const transpose = (m: Val[][]): Val[][] => (m.length ? m[0].map((_, j) => m.map(row => row[j])) : m);
/** A value as UNIQUE compares it: text whatever its case. */
const keyOf = (v: Val) => (v instanceof Err ? `e${v.code}` : typeof v === 'string' ? `s${v.toLowerCase()}` : typeof v === 'number' ? `n${Number(v.toPrecision(15)) + 0}` : typeof v === 'boolean' ? `b${v}` : 'z');
/** Words in Excel's order: letter by letter (A10 before A2), letter case aside, hyphens and apostrophes passed over
 *  unless the words are the same without them (the one with them is then last). */
export function compareWords(a: string, b: string, lang?: string): number {
  const bare = (s: string) => s.replace(/['’\-‐]/g, '');
  return bare(a).localeCompare(bare(b), lang, { sensitivity: 'accent', numeric: false }) || a.length - b.length;
}
/** Rows sorted by keys, keeping their order where the keys are equal: numbers, then text (whatever its case), then
 *  FALSE and TRUE, then errors, and empty cells last, as Excel's SORT. */
function sortRows(m: Val[][], keys: { get: (row: Val[]) => Val; desc: boolean }[]): Val[][] {
  const rank = (v: Val) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : v instanceof Err ? 3 : 4);
  const cmp = (a: Val, b: Val): number => {
    const p = rank(a), q = rank(b);
    if (p !== q) return p - q;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    if (typeof a === 'string' && typeof b === 'string') return compareWords(a, b);
    if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
    return 0;
  };
  return m.map((row, i) => ({ row, i })).sort((x, y) => {
    for (const k of keys) {
      const a = k.get(x.row), b = k.get(y.row);
      /* empty cells stay last either way */
      if ((a === null) !== (b === null)) return a === null ? 1 : -1;
      const d = cmp(a, b); if (d) return k.desc ? -d : d;
    }
    return x.i - y.i;
  }).map(x => x.row);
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
  /** ADDRESS(row, column, [1 $A$1, 2 A$1, 3 $A1, 4 A1], [A1 style], [sheet]) */
  ADDRESS: ([row, col, abs, a1, sh]) => {
    const r = num(row), c = num(col), k = abs === undefined || abs === null ? 1 : num(abs);
    if (r instanceof Err) return r; if (c instanceof Err) return c; if (k instanceof Err) return k;
    const R = Math.trunc(r), C = Math.trunc(c), K = Math.trunc(k);
    if (R < 1 || C < 1 || R > 1_048_576 || C > 16_384 || K < 1 || K > 4) return ERR.val;
    const style = a1 === undefined || a1 === null ? true : truth(a1); if (style instanceof Err) return style;
    const rAbs = K === 1 || K === 2, cAbs = K === 1 || K === 3;
    const at = style ? `${cAbs ? '$' : ''}${colName(C - 1)}${rAbs ? '$' : ''}${R}` : `R${rAbs ? R : `[${R}]`}C${cAbs ? C : `[${C}]`}`;
    const s = sh === undefined || sh === null ? '' : str(sh);
    return s ? `${sheetPrefix(s)}${at}` : at;
  },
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
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    const f = str(fmt), x = typeof v === 'number' ? v : num(v);
    if (typeof v === 'string' && f.trim() === '@') return v;
    if (x instanceof Err) return typeof v === 'string' ? (f.includes('@') ? f.replace(/@/g, v) : v) : x;
    /* a date or time before Excel's first day cannot be shown (Excel gives #VALUE!, not a year before 1900) */
    if (x < 0 && !f.includes(';')) { const bare = f.replace(/\[(?![hms]+\])[^\]]*\]/gi, '').replace(/"[^"]*"|\\./g, ''); if (/[ymdhs]/i.test(bare.replace(/[eE][+-]/g, '')) && !/[0#?]/.test(bare.replace(/\.0+/g, ''))) return ERR.val; }
    return formatText(x, f);
  },
  DATEVALUE: ([v]) => {
    if (typeof v !== 'string') return ERR.val;
    const d = literal(v);
    if (typeof d === 'number' && typedFmt(v) === 'date') return Math.floor(d);
    /* a date written as 1901-02-29, a day that is not: not read on into March by the browser (Excel does not) */
    if (ISO_DATE.test(v.trim())) return ERR.val;
    const t = wordDate(v); return t === null ? ERR.val : Math.floor(t);
  },
  // Excel's day 60 is 29 February 1900, a day that never was; formula.js gives 1 March for it
  DAY: ([v]) => datePart(v, 'd'),
  MONTH: ([v]) => datePart(v, 'm'),
  YEAR: ([v]) => datePart(v, 'y'),
  /* a time typed as text ("12:30", "6:05 PM") is read as Excel reads it; formula.js gives #VALUE! for it */
  HOUR: ([v]) => timePart(v, 0),
  MINUTE: ([v]) => timePart(v, 1),
  SECOND: ([v]) => timePart(v, 2),
};

function timePart(v: Val, part: 0 | 1 | 2): Val {
  const x = typeof v === 'string' ? OWN.VALUE([v]) : v === null ? 0 : v;
  if (x instanceof Err) return x;
  if (typeof x !== 'number' && typeof x !== 'boolean') return ERR.val;
  const n = Number(x);
  if (n < 0 || n >= 2_958_466) return ERR.num;
  const secs = Math.round((n - Math.floor(n)) * 86400) % 86400;
  return part === 0 ? Math.floor(secs / 3600) : part === 1 ? Math.floor(secs / 60) % 60 : secs % 60;
}

function datePart(v: Val, part: 'y' | 'm' | 'd'): Val {
  const x = typeof v === 'string' ? OWN.DATEVALUE([v]) : v === null ? 0 : v;
  if (x instanceof Err) return x;
  if (typeof x !== 'number' && typeof x !== 'boolean') return ERR.val;
  const n = Math.floor(Number(x) + 0.5 / 86400);
  if (n < 0 || n >= 2_958_466) return ERR.num;
  if (n === 60) return part === 'y' ? 1900 : part === 'm' ? 2 : 29;
  if (n === 0) return part === 'y' ? 1900 : part === 'm' ? 1 : 0;
  const d = fromExcelDate(n);
  return part === 'y' ? d.getUTCFullYear() : part === 'm' ? d.getUTCMonth() + 1 : d.getUTCDate();
}

/* ---- Excel's own answers where formula.js differs (checked against Excel's documented behaviour) ---- */
/** The numbers of a block (or a value): text, truth values and blanks in it left out; an error kept. */
const nums = (vs: Val[]): (number | Err)[] => vs.flatMap(v => (isArr(v) ? (v as Val[][]).flat() : [v])).filter((x): x is number | Err => typeof x === 'number' || x instanceof Err);
const firstErr = (xs: (number | Err)[]) => xs.find((x): x is Err => x instanceof Err);
/** A number moved k places along (x * 10^k) through its decimal form, so 1.005 is 1.005 and not 1.00499…, and very
 *  small or very large numbers keep their digits. */
const shift = (x: number, k: number) => { const [m, e] = x.toExponential().split('e'); return Number(`${m}e${Number(e) + k}`); };
/** Rounds at a number of decimals (half away from zero), without binary fractions getting in the way (1.005 → 1.01). */
const roundTo = (x: number, d: number, how: 'near' | 'up' | 'down' = 'near'): number => {
  if (x === 0 || !Number.isFinite(x)) return x;
  const k = Math.trunc(d), a = Number(Math.abs(x).toPrecision(15)), s = shift(a, k);
  const r = how === 'near' ? Math.floor(s + 0.5) : how === 'up' ? Math.ceil(s) : Math.floor(s);
  return Math.sign(x) * shift(r, -k);
};
const round3 = (how: 'near' | 'up' | 'down') => ([v, d]: Val[]): Val => {
  const x = num(v), k = d === undefined || d === null ? 0 : num(d);
  if (x instanceof Err) return x; if (k instanceof Err) return k;
  return roundTo(x, k, how);
};
/** Two numbers equal as Excel sees them: to 15 significant digits (0.1+0.2 = 0.3). */
export const same15 = (a: number, b: number) => a === b || Number(a.toPrecision(15)) === Number(b.toPrecision(15));
const serialOf = (y: number, m: number, d: number) => {
  /* (Excel's calendar: day 1 is 1 January 1900, and it counts a 29 February 1900 that never was) */
  const y2 = y + Math.floor((m - 1) / 12), m2 = ((m - 1) % 12 + 12) % 12;
  const start = (Date.UTC(y2, m2, 1) - Date.UTC(1899, 11, 31)) / 864e5;
  return (y2 > 1900 || (y2 === 1900 && m2 >= 2) ? start + 1 : start) + d - 1;
};
const ymd = (n: number): [number, number, number] => { const y = datePart(n, 'y'), m = datePart(n, 'm'), d = datePart(n, 'd'); return [y as number, m as number, d as number]; };
const serialArg = (v: Val): number | Err => { const x = typeof v === 'string' ? OWN.DATEVALUE([v]) : num(v); return x instanceof Err ? x : typeof x === 'number' ? Math.floor(x) : ERR.val; };
/** A day from a date and time: the last half second before midnight is the next day, as Excel shows it. */
const dayArg = (v: Val): number | Err => { const x = typeof v === 'string' ? OWN.DATEVALUE([v]) : num(v); return x instanceof Err ? x : typeof x === 'number' ? Math.floor(x + 0.5 / 86400) : ERR.val; };
const dow = (serial: number) => ((Math.floor(serial) % 7) + 6) % 7; /* 0 Sunday … 6 Saturday, as Excel counts (WEEKDAY(1) is Sunday) */
const textArg = (v: Val) => str(v);
/** Part of a text, counted as Excel counts (UTF-16 units: an emoji is 2, so LEN, LEFT, MID and FIND agree), with half
 *  of a character past U+FFFF at either end left out rather than kept as a broken character. */
const unitSlice = (s: string, from: number, to?: number) => s.slice(from, to).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '');
const fixedText = (x: number, d: number, commas: boolean) => {
  const r = roundTo(x, d, 'near'), places = Math.max(0, Math.trunc(d));
  return Math.abs(r).toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: commas });
};
Object.assign(OWN, {
  ROUND: round3('near'), ROUNDUP: round3('up'), ROUNDDOWN: round3('down'),
  MOD: ([a, b]: Val[]) => { const x = num(a), y = num(b); if (x instanceof Err) return x; if (y instanceof Err) return y; if (y === 0) return ERR.div; const r = x - y * Math.floor(x / y); return Math.abs(r) < 1e-12 * Math.abs(y) ? 0 : Number(r.toPrecision(15)); },
  'ISO.CEILING': ([a, b]: Val[]) => { const x = num(a), s = b === undefined || b === null ? 1 : num(b); if (x instanceof Err) return x; if (s instanceof Err) return s; if (s === 0) return 0; const k = Math.abs(s); return Math.ceil(Number((x / k).toPrecision(15))) * k; },
  POWER: ([a, b]: Val[]) => { const x = num(a), y = num(b); if (x instanceof Err) return x; if (y instanceof Err) return y; if (x === 0 && y === 0) return ERR.num; if (x === 0 && y < 0) return ERR.div; const r = Math.pow(x, y); return Number.isFinite(r) ? r : ERR.num; },
  LOG: ([a, b]: Val[]) => { const x = num(a), base = b === undefined || b === null ? 10 : num(b); if (x instanceof Err) return x; if (base instanceof Err) return base; if (x <= 0 || base <= 0) return ERR.num; if (base === 1) return ERR.div; return Math.log(x) / Math.log(base); },
  FACT: ([a]: Val[]) => { const x = num(a); if (x instanceof Err) return x; if (x < 0) return ERR.num; let r = 1; for (let i = 2; i <= Math.trunc(x); i++) r *= i; return Number.isFinite(r) ? r : ERR.num; },
  SUMPRODUCT: (args: Val[]) => {
    const A = args.map(asArr); if (!A.length) return ERR.val;
    const R = A[0].length, C = A[0][0]?.length ?? 0;
    if (A.some(a => a.length !== R || (a[0]?.length ?? 0) !== C)) return ERR.val;
    let s = 0;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { let p = 1; for (const a of A) { const v = a[r][c]; if (v instanceof Err) return v; p *= typeof v === 'number' ? v : 0; } s += p; }
    return s;
  },
  MAXA: (args: Val[]) => { const xs: number[] = []; for (const v of args) { if (isArr(v)) { for (const x of (v as Val[][]).flat()) { if (x instanceof Err) return x; if (typeof x === 'number') xs.push(x); else if (typeof x === 'boolean') xs.push(x ? 1 : 0); else if (typeof x === 'string') xs.push(0); } } else { if (v === null) continue; const n = num(v); if (n instanceof Err) return n; xs.push(n); } } return xs.length ? Math.max(...xs) : 0; },
  MINA: (args: Val[]) => { const xs: number[] = []; for (const v of args) { if (isArr(v)) { for (const x of (v as Val[][]).flat()) { if (x instanceof Err) return x; if (typeof x === 'number') xs.push(x); else if (typeof x === 'boolean') xs.push(x ? 1 : 0); else if (typeof x === 'string') xs.push(0); } } else { if (v === null) continue; const n = num(v); if (n instanceof Err) return n; xs.push(n); } } return xs.length ? Math.min(...xs) : 0; },
  'RANK.EQ': ([v, ref, order]: Val[]) => { const x = num(v); if (x instanceof Err) return x; const xs = nums([ref]); const e = firstErr(xs); if (e) return e; const o = order === undefined || order === null ? 0 : num(order); if (o instanceof Err) return o; if (!(xs as number[]).some(n => same15(n, x))) return ERR.na; return 1 + (xs as number[]).filter(n => (o ? n < x : n > x) && !same15(n, x)).length; },
  CORREL: ([a, b]: Val[]) => {
    const A = asArr(a).flat(), B = asArr(b).flat(); if (A.length !== B.length) return ERR.na;
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i < A.length; i++) { const p = A[i], q = B[i]; if (p instanceof Err) return p; if (q instanceof Err) return q; if (typeof p === 'number' && typeof q === 'number') { xs.push(p); ys.push(q); } }
    if (xs.length < 2) return ERR.div;
    const mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length;
    let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
    return sxx === 0 || syy === 0 ? ERR.div : sxy / Math.sqrt(sxx * syy);
  },
  LARGE: ([a, k]: Val[]) => { const xs = nums([a]); const e = firstErr(xs); if (e) return e; const n = num(k); if (n instanceof Err) return n; const i = Math.ceil(n); if (i < 1 || i > xs.length) return ERR.num; return (xs as number[]).sort((p, q) => q - p)[i - 1]; },
  SMALL: ([a, k]: Val[]) => { const xs = nums([a]); const e = firstErr(xs); if (e) return e; const n = num(k); if (n instanceof Err) return n; const i = Math.floor(n); if (i < 1 || i > xs.length) return ERR.num; return (xs as number[]).sort((p, q) => p - q)[i - 1]; },
  MEDIAN: (args: Val[]) => { const xs = nums(args); const e = firstErr(xs); if (e) return e; if (!xs.length) return ERR.num; const s = (xs as number[]).sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; },
  'MODE.SNGL': (args: Val[]) => { const xs = nums(args); const e = firstErr(xs); if (e) return e; const seen = new Map<number, number>(); let best: number | null = null, n = 1; for (const x of xs as number[]) { const c = (seen.get(x) ?? 0) + 1; seen.set(x, c); if (c > n) { n = c; best = x; } } return best === null ? ERR.na : best; },
  GEOMEAN: (args: Val[]) => { const xs = nums(args); const e = firstErr(xs); if (e) return e; if (!xs.length || (xs as number[]).some(x => x <= 0)) return ERR.num; return Math.exp((xs as number[]).reduce((s, x) => s + Math.log(x), 0) / xs.length); },
  HARMEAN: (args: Val[]) => { const xs = nums(args); const e = firstErr(xs); if (e) return e; if (!xs.length) return ERR.na; if ((xs as number[]).some(x => x <= 0)) return ERR.num; return xs.length / (xs as number[]).reduce((s, x) => s + 1 / x, 0); },
  'SKEW.P': (args: Val[]) => { const m = moments(args); if (m instanceof Err) return m; return m.n < 3 || m.s2 === 0 ? ERR.div : m.s3 / m.n / (m.s2 / m.n) ** 1.5; },
  'RANK.AVG': ([v, ref, order]: Val[]) => { const r = OWN['RANK.EQ']([v, ref, order ?? null]); return typeof r === 'number' ? r + ((nums([ref]) as number[]).filter(n => same15(n, num(v) as number)).length - 1) / 2 : r; },
  DEVSQ: (args: Val[]) => { const m = moments(args); return m instanceof Err ? m : m.n ? m.s2 : ERR.num; },
  SKEW: (args: Val[]) => { const m = moments(args); if (m instanceof Err) return m; const { n, s2, s3 } = m; if (n < 3 || s2 === 0) return ERR.div; const sd = Math.sqrt(s2 / (n - 1)); return n / ((n - 1) * (n - 2)) * s3 / sd ** 3; },
  KURT: (args: Val[]) => { const m = moments(args); if (m instanceof Err) return m; const { n, s2, s4 } = m; if (n < 4 || s2 === 0) return ERR.div; const v = s2 / (n - 1); return n * (n + 1) / ((n - 1) * (n - 2) * (n - 3)) * s4 / v ** 2 - 3 * (n - 1) ** 2 / ((n - 2) * (n - 3)); },
  SLOPE: ([ys, xs]: Val[]) => { const l = line(ys, xs); return l instanceof Err ? l : l.m; },
  INTERCEPT: ([ys, xs]: Val[]) => { const l = line(ys, xs); return l instanceof Err ? l : l.b; },
  FORECAST: ([x, ys, xs]: Val[]) => { const v = num(x); if (v instanceof Err) return v; const l = line(ys, xs); return l instanceof Err ? l : l.m * v + l.b; },
  'FORECAST.LINEAR': (a: Val[]) => OWN.FORECAST(a),
  RSQ: ([ys, xs]: Val[]) => { const c = OWN.CORREL([ys, xs]); return typeof c === 'number' ? c * c : c; },
  STEYX: ([ys, xs]: Val[]) => { const l = line(ys, xs); return l instanceof Err ? l : l.n < 3 ? ERR.div : Math.sqrt(Math.max(0, l.syy - l.sxy ** 2 / l.sxx) / (l.n - 2)); },
  NOT: ([v]: Val[]) => { const t = truth(v); return t instanceof Err ? t : !t; },
  /* weeks from Monday, the first with a Thursday in the year; the days before 1 January 1900 fall in 1899's last */
  ISOWEEKNUM: ([v]: Val[]) => { const n = dayArg(v); if (n instanceof Err) return n; if (n < 0) return ERR.num; const thu = n + 3 - (dow(n) + 6) % 7; if (thu < 1) return 52; const [y] = ymd(thu); return Math.floor((thu - (y === 1900 ? 1 : serialOf(y, 1, 1))) / 7) + 1; },
  /* Excel's own count of a 360-day year, which is not YEARFRAC's: the last day of February as a start counts as the
     30th, as an end it does not */
  DAYS360: ([a, b, eu]: Val[]) => {
    const s = serialArg(a), e = serialArg(b), europe = eu === undefined || eu === null ? false : truth(eu); if (s instanceof Err) return s; if (e instanceof Err) return e; if (europe instanceof Err) return europe; if (s < 0 || e < 0) return ERR.num;
    let [y1, m1, d1] = ymd(s), [y2, m2, d2] = ymd(e);
    if (europe) { d1 = Math.min(30, d1); d2 = Math.min(30, d2); }
    else { if (d1 === 31 || m1 === 2 && d1 === ymd(serialOf(y1, 3, 1) - 1)[2]) d1 = 30; if (d2 === 31) { if (d1 < 30) { d2 = 1; m2++; } else d2 = 30; } }
    return (y2 - y1) * 360 + (m2 - m1) * 30 + d2 - d1;
  },
  DISC: ([a, b, pr, red, basis]: Val[]) => { const t = held(a, b, basis), p = num(pr), q = num(red); if (p instanceof Err) return p; if (q instanceof Err) return q; if (t instanceof Err) return t; return p <= 0 || q <= 0 ? ERR.num : (q - p) / q / t; },
  INTRATE: ([a, b, inv, red, basis]: Val[]) => { const t = held(a, b, basis), p = num(inv), q = num(red); if (p instanceof Err) return p; if (q instanceof Err) return q; if (t instanceof Err) return t; return p <= 0 || q <= 0 ? ERR.num : (q - p) / p / t; },
  FREQUENCY: ([data, bins]: Val[]) => { const xs = nums([data]), bs = nums([bins]); const e = firstErr(xs) ?? firstErr(bs); if (e) return e; const b = [...(bs as number[])].sort((p, q) => p - q), out = new Array(b.length + 1).fill(0); for (const x of xs as number[]) { const i = b.findIndex(v => x <= v); out[i < 0 ? b.length : i]++; } return out.map(v => [v]); },
  REPLACE: ([v, at, n, by]: Val[]) => { const a = num(at), k = num(n); if (a instanceof Err) return a; if (k instanceof Err) return k; if (a < 1 || k < 0) return ERR.val; const s = textArg(v), i = Math.trunc(a) - 1; return s.slice(0, i) + textArg(by) + s.slice(i + Math.trunc(k)); },
  CLEAN: ([v]: Val[]) => textArg(v).replace(/[\0-\x1F]/g, ''),
  /* Windows' own characters between 128 and 159 (149 is a bullet, 150 a dash), as Excel has them */
  CHAR: ([v]: Val[]) => { const n = num(v); if (n instanceof Err) return n; const c = Math.trunc(n); return c < 1 || c > 255 ? ERR.val : c >= 128 && c < 160 ? CP1252[c - 128] : String.fromCharCode(c); },
  CODE: ([v]: Val[]) => { const s = textArg(v); if (!s) return ERR.val; const i = CP1252.indexOf(s[0]); return i >= 0 ? 128 + i : s.charCodeAt(0); },
  LEN: ([v]: Val[]) => (v instanceof Err ? v : textArg(v).length),
  /* the first character's code point, an emoji's whole (128512, not half of it), and back */
  UNICODE: ([v]: Val[]) => { if (v instanceof Err) return v; const c = textArg(v).codePointAt(0); return c === undefined ? ERR.val : c; },
  UNICHAR: ([v]: Val[]) => { const n = num(v); if (n instanceof Err) return n; const c = Math.trunc(n); return c < 1 || c > 0x10ffff ? ERR.val : c >= 0xd800 && c <= 0xdfff ? ERR.na : String.fromCodePoint(c); },
  UPPER: ([v]: Val[]) => (v instanceof Err ? v : caseEach(textArg(v), true)),
  LOWER: ([v]: Val[]) => (v instanceof Err ? v : caseEach(textArg(v), false)),
  TRIM: ([v]: Val[]) => (v instanceof Err ? v : textArg(v).replace(/ +/g, ' ').replace(/^ | $/g, '')),
  PROPER: ([v]: Val[]) => (v instanceof Err ? v : caseEach(textArg(v), false).replace(/(^|[^\p{L}])(\p{L})/gu, (_m, a: string, b: string) => a + caseEach(b, true))),
  CONCAT: (args: Val[]) => { let s = ''; for (const v of args) for (const x of asArr(v).flat()) { if (x instanceof Err) return x; if (s.length <= 32767) s += textArg(x); } return s.length > 32767 ? ERR.val : s; },
  CONCATENATE: (args: Val[]) => { let s = ''; for (const v of args) { const x = isArr(v) ? asArr(v)[0][0] : v; if (x instanceof Err) return x; s += textArg(x); } return s; },
  TEXTJOIN: ([sep, skip, ...rest]: Val[]) => { const d = textArg(sep), ig = truth(skip ?? true); if (ig instanceof Err) return ig; const parts: string[] = []; let long = 0; for (const v of rest) for (const x of asArr(v).flat()) { if (x instanceof Err) return x; const t = textArg(x); if (ig && t === '') continue; if (long > 32767) continue; long += t.length + (parts.length ? d.length : 0); parts.push(t); } if (long > 32767) return ERR.val; const s = parts.join(d); return s.length > 32767 ? ERR.val : s; },
  LEFT: ([v, n]: Val[]) => { const k = n === undefined || n === null ? 1 : num(n); if (k instanceof Err) return k; if (k < 0) return ERR.val; return unitSlice(textArg(v), 0, Math.trunc(k)); },
  RIGHT: ([v, n]: Val[]) => { const k = n === undefined || n === null ? 1 : num(n); if (k instanceof Err) return k; if (k < 0) return ERR.val; const c = textArg(v); return Math.trunc(k) ? unitSlice(c, Math.max(0, c.length - Math.trunc(k))) : ''; },
  MID: ([v, at, n]: Val[]) => { const a = num(at), k = num(n); if (a instanceof Err) return a; if (k instanceof Err) return k; if (a < 1 || k < 0) return ERR.val; return unitSlice(textArg(v), Math.trunc(a) - 1, Math.trunc(a) - 1 + Math.trunc(k)); },
  REPT: ([v, n]: Val[]) => { const k = num(n); if (k instanceof Err) return k; if (k < 0) return ERR.val; const s = textArg(v); return s.length * Math.trunc(k) > 32767 ? ERR.val : s.repeat(s ? Math.trunc(k) : 0); },
  FIND: ([f, v, at]: Val[]) => { const s = textArg(v), w = textArg(f), a = at === undefined || at === null ? 1 : num(at); if (a instanceof Err) return a; if (a < 1 || a > s.length + 1) return ERR.val; const i = s.indexOf(w, Math.trunc(a) - 1); return i < 0 ? ERR.val : i + 1; },
  SEARCH: ([f, v, at]: Val[]) => { const s = textArg(v), w = textArg(f), a = at === undefined || at === null ? 1 : num(at); if (a instanceof Err) return a; if (a < 1 || a > s.length + 1) return ERR.val; if (!/[*?~]/.test(w)) { const i = s.toLowerCase().indexOf(w.toLowerCase(), Math.trunc(a) - 1); return i < 0 ? ERR.val : i + 1; } const g = wildRx(`${w}*`); for (let i = Math.trunc(a) - 1; i <= s.length; i++) if (g.test(s.slice(i))) return i + 1; return ERR.val; },
  VALUE: ([v]: Val[]) => {
    if (v instanceof Err) return v; if (typeof v === 'number') return v; if (v === null) return 0; if (typeof v === 'boolean' || v.trim() === '') return ERR.val;
    let s = v.trim(), neg = false; const paren = /^\((.*)\)$/.exec(s); if (paren) { s = paren[1]; neg = true; }
    const tm = /^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?\s*(am|pm)?$/i.exec(s);
    if (tm) { let h = Number(tm[1]); if (tm[4]) { if (h > 12) return ERR.val; h = h % 12 + (/pm/i.test(tm[4]) ? 12 : 0); } return (h * 3600 + Number(tm[2]) * 60 + Number(tm[3] ?? 0)) / 86400; }
    const x = literal(s); return typeof x === 'number' ? (neg ? -x : x) : (neg ? null : wordDate(s)) ?? ERR.val;
  },
  TIMEVALUE: ([v]: Val[]) => { if (typeof v !== 'string') return ERR.val; const s = v.trim().replace(/^.*?\s(?=\d{1,2}:)/, ''); const x = OWN.VALUE([s]); return typeof x === 'number' && /:/.test(s) ? x - Math.floor(x) : ERR.val; },
  FIXED: ([v, d, nc]: Val[]) => { const x = num(v), k = d === undefined || d === null ? 2 : num(d); if (x instanceof Err) return x; if (k instanceof Err) return k; const off = nc === undefined || nc === null ? false : truth(nc); if (off instanceof Err) return off; const t = fixedText(x, k, !off); return roundTo(x, k, 'near') < 0 ? `-${t}` : t; },
  DOLLAR: ([v, d]: Val[]) => { const x = num(v), k = d === undefined || d === null ? 2 : num(d); if (x instanceof Err) return x; if (k instanceof Err) return k; const t = `$${fixedText(x, k, true)}`; return roundTo(x, k, 'near') < 0 ? `(${t})` : t; },
  TIME: ([h, m, s]: Val[]) => { const a = num(h), b = num(m), c = num(s); for (const z of [a, b, c]) if (z instanceof Err) return z; const [H, M, S] = [a, b, c].map(z => Math.trunc(z as number)); if (H > 32767 || M > 32767 || S > 32767) return ERR.num; const t = H * 3600 + M * 60 + S; if (t < 0) return ERR.num; return (t % 86400) / 86400; },
  DATE: ([y, m, d]: Val[]) => { const a = num(y), b = num(m), c = num(d); for (const z of [a, b, c]) if (z instanceof Err) return z; let Y = Math.trunc(a as number); if (Y < 0 || Y >= 10000) return ERR.num; if (Y < 1900) Y += 1900; const n = serialOf(Y, Math.trunc(b as number), Math.trunc(c as number)); return n < 0 || n >= 2_958_466 ? ERR.num : n; },
  /* counted on Excel's own calendar, as DATE is: February 1900 has a 29th (day 60), as in Excel; formula.js went by the
     real calendar and gave 59 for the end of February 1900 */
  EDATE: ([v, k]: Val[]) => { const s = serialArg(v), n = num(k); if (s instanceof Err) return s; if (n instanceof Err) return n; if (s < 0) return ERR.num; const [y, m, d] = ymd(s), to = m + Math.trunc(n), r = serialOf(y, to, Math.min(d, serialOf(y, to + 1, 1) - serialOf(y, to, 1))); return r < 0 || r >= 2_958_466 ? ERR.num : r; },
  EOMONTH: ([v, k]: Val[]) => { const s = serialArg(v), n = num(k); if (s instanceof Err) return s; if (n instanceof Err) return n; if (s < 0) return ERR.num; const [y, m] = ymd(s), e = serialOf(y, m + Math.trunc(n) + 1, 1) - 1, r = e === 60 ? 59 : e; return r < 1 || r >= 2_958_466 ? ERR.num : r; },
  WEEKDAY: ([v, ty]: Val[]) => { const n = dayArg(v); if (n instanceof Err) return n; if (n < 0) return ERR.num; const t = ty === undefined || ty === null ? 1 : num(ty); if (t instanceof Err) return t; const w = dow(n); const start = ({ 1: 0, 2: 1, 3: 1, 11: 1, 12: 2, 13: 3, 14: 4, 15: 5, 16: 6, 17: 0 } as Record<number, number>)[Math.trunc(t)]; if (start === undefined) return ERR.num; const r = ((w - start + 7) % 7); return Math.trunc(t) === 3 ? r : r + 1; },
  WEEKNUM: ([v, ty]: Val[]) => { const n = serialArg(v); if (n instanceof Err) return n; if (n < 0) return ERR.num; const t = ty === undefined || ty === null ? 1 : Math.trunc(num(ty) as number); if (t === 21) return (F as unknown as { ISOWEEKNUM: (x: number) => number }).ISOWEEKNUM(n); const start = ({ 1: 0, 17: 0, 2: 1, 11: 1, 12: 2, 13: 3, 14: 4, 15: 5, 16: 6 } as Record<number, number>)[t]; if (start === undefined) return ERR.num; const [Y] = ymd(n), jan1 = Y === 1900 ? 1 : serialOf(Y, 1, 1), off = (dow(jan1) - start + 7) % 7; return Math.floor((n - jan1 + off) / 7) + 1; },
  /* working days are counted on Excel's day numbers (formula.js went by the real calendar, which has no day 60, so a
     span across February 1900 came out a day short) */
  NETWORKDAYS: ([a, b, hol]: Val[]) => netWorkdays(a, b, null, hol),
  'NETWORKDAYS.INTL': ([a, b, we, hol]: Val[]) => netWorkdays(a, b, we, hol),
  WORKDAY: ([a, n, hol]: Val[]) => workday(a, n, null, hol),
  'WORKDAY.INTL': ([a, n, we, hol]: Val[]) => workday(a, n, we, hol),
  DAYS: ([b, a]: Val[]) => { const e = serialArg(b), s = serialArg(a); if (e instanceof Err) return e; if (s instanceof Err) return s; return e < 0 || s < 0 ? ERR.num : e - s; },
  DATEDIF: ([a, b, u]: Val[]) => {
    const s = serialArg(a), e = serialArg(b); if (s instanceof Err) return s; if (e instanceof Err) return e; if (s > e) return ERR.num;
    const [y1, m1, d1] = ymd(s), [y2, m2, d2] = ymd(e), unit = textArg(u).toUpperCase();
    const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
    switch (unit) {
      case 'D': return e - s;
      case 'M': return months;
      case 'Y': return Math.floor(months / 12);
      case 'YM': return months % 12;
      case 'MD': { if (d2 >= d1) return d2 - d1; const prev = serialOf(y2, m2, 1) - 1, [, , pd] = ymd(prev); return pd - d1 + d2 < 0 ? d2 : (prev - serialOf(y2, m2 - 1, Math.min(d1, pd))) + d2; }
      /* (counted in the first date's year, so a leap year there counts) */
      case 'YD': return serialOf(m2 < m1 || (m2 === m1 && d2 < d1) ? y1 + 1 : y1, m2, d2) - s;
      default: return ERR.num;
    }
  },
  NPV: ([rate, ...vs]: Val[]) => { const r = num(rate); if (r instanceof Err) return r; const xs = nums(vs); const e = firstErr(xs); if (e) return e; if (r === -1) return ERR.div; return (xs as number[]).reduce((s, x, i) => s + x / (1 + r) ** (i + 1), 0); },
  'STDEV.S': (args: Val[]) => spread(args, 1, true), 'STDEV.P': (args: Val[]) => spread(args, 0, true), 'VAR.S': (args: Val[]) => spread(args, 1, false), 'VAR.P': (args: Val[]) => spread(args, 0, false),
  YEARFRAC: ([a, b, basis]: Val[]) => {
    const s = serialArg(a), e = serialArg(b), k = basis === undefined || basis === null ? 0 : num(basis);
    if (s instanceof Err) return s; if (e instanceof Err) return e; if (k instanceof Err) return k;
    const kind = Math.trunc(k); return s < 0 || e < 0 || kind < 0 || kind > 4 ? ERR.num : Bonds.yearPart(s, e, kind);
  },
  IPMT: (args: Val[]) => { const per = num(args[1]), n = num(args[2]); if (per instanceof Err) return per; if (n instanceof Err) return n; if (per < 1 || per > n) return ERR.num; const r = (F as unknown as { IPMT: (...x: unknown[]) => unknown }).IPMT(...args.map(v => v ?? undefined)); return typeof r === 'number' && Number.isFinite(r) ? r : ERR.num; },
  PPMT: (args: Val[]) => { const per = num(args[1]), n = num(args[2]); if (per instanceof Err) return per; if (n instanceof Err) return n; if (per < 1 || per > n) return ERR.num; const r = (F as unknown as { PPMT: (...x: unknown[]) => unknown }).PPMT(...args.map(v => v ?? undefined)); return typeof r === 'number' && Number.isFinite(r) ? r : ERR.num; },
});
/** The year fraction between a settlement and a maturity after it. */
function held(a: Val, b: Val, basis: Val | undefined): number | Err { const s = serialArg(a), e = serialArg(b); if (s instanceof Err) return s; if (e instanceof Err) return e; if (s >= e) return ERR.num; const y = OWN.YEARFRAC([s, e, basis ?? null]); return y instanceof Err ? y : typeof y === 'number' && y > 0 ? y : ERR.num; }
/** How many numbers there are, and the sums of their distances from the mean squared, cubed and to the fourth. */
function moments(args: Val[]): { n: number; s2: number; s3: number; s4: number } | Err {
  const xs = nums(args), e = firstErr(xs); if (e) return e; const v = xs as number[], m = v.reduce((a, b) => a + b, 0) / v.length; let s2 = 0, s3 = 0, s4 = 0;
  for (const x of v) { const d = x - m; s2 += d * d; s3 += d ** 3; s4 += d ** 4; } return { n: v.length, s2, s3, s4 };
}
/** The straight line through pairs of cells; a pair with anything but two numbers is left out whole. */
function line(ys: Val, xs: Val): { m: number; b: number; n: number; sxx: number; syy: number; sxy: number } | Err {
  const Y = asArr(ys).flat(), X = asArr(xs).flat(); if (X.length !== Y.length) return ERR.na; const p: [number, number][] = [];
  for (let i = 0; i < X.length; i++) { const x = X[i], y = Y[i]; if (x instanceof Err) return x; if (y instanceof Err) return y; if (typeof x === 'number' && typeof y === 'number') p.push([x, y]); }
  const n = p.length; if (!n) return ERR.div; const mx = p.reduce((a, q) => a + q[0], 0) / n, my = p.reduce((a, q) => a + q[1], 0) / n; let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of p) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); } return sxx === 0 ? ERR.div : { m: sxy / sxx, b: my - sxy / sxx * mx, n, sxx, syy, sxy };
}
/** Standard deviation or variance of the numbers given (sample: less one); fewer numbers than that is #DIV/0!. */
function spread(args: Val[], less: 0 | 1, root: boolean): Val {
  const xs = nums(args); const e = firstErr(xs); if (e) return e;
  const n = xs.length; if (n - less < 1) return ERR.div;
  const m = (xs as number[]).reduce((s, v) => s + v, 0) / n, v = (xs as number[]).reduce((s, x) => s + (x - m) ** 2, 0) / (n - less);
  return root ? Math.sqrt(v) : v;
}
/** Whether a formula uses a function worked out here only approximately (the statistical distributions and their
 *  inverses, special functions such as GAMMA and BESSELJ, and the finance ones found by trying values over and over):
 *  its answer agrees with Excel's to about eight significant digits, not the last few. */
export const inexactFormula = (f: string): boolean => /(?:^|[^\w.])(?:_xlfn\.)?(?:NORM|LOGNORM|LOGINV|CHI|F\.|FDIST|FINV|FTEST|T\.|TDIST|TINV|TTEST|BETA|GAMMA|EXPON|WEIBULL|POISSON|BINOM|CRITBINOM|NEGBINOM|HYPGEOM|CONFIDENCE|Z\.TEST|ZTEST|GAUSS|PHI|ERF|BESSEL|IRR|XIRR|MIRR|RATE|YIELD|PRICE|DURATION|MDURATION|ODDF|ODDL)[\w.]*\s*\(/i.test(f);
/** Windows' characters 128 to 159 (the five it leaves empty stay as they are). */
const CP1252 = '\u20AC\x81\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\x8D\u017D\x8F\x90\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\x9D\u017E\u0178';
/** Older names Excel still opens (STDEV, VAR, RANK…) and those formula.js keeps a level deeper. */
const ALIAS: Record<string, string> = { CHIDIST: 'CHISQ.DIST.RT', CHIINV: 'CHISQ.INV.RT', CHITEST: 'CHISQ.TEST', FDIST: 'F.DIST.RT', FINV: 'F.INV.RT', FTEST: 'F.TEST', TINV: 'T.INV.2T', TTEST: 'T.TEST', STDEV: 'STDEV.S', STDEVP: 'STDEV.P', VAR: 'VAR.S', VARP: 'VAR.P', MODE: 'MODE.SNGL', RANK: 'RANK.EQ', PERCENTILE: 'PERCENTILE.INC', QUARTILE: 'QUARTILE.INC', PERCENTRANK: 'PERCENTRANK.INC', 'CEILING.PRECISE': 'ISO.CEILING', 'FORECAST.LINEAR': 'FORECAST', PEARSON: 'CORREL', COVAR: 'COVARIANCE.P', POISSON: 'POISSON.DIST', WEIBULL: 'WEIBULL.DIST', CONFIDENCE: 'CONFIDENCE.NORM' };
/** Older names that are always cumulative, for the newer function with its cumulative argument TRUE put in at this
 *  place: NORMSDIST(x) is NORM.S.DIST(x,TRUE), BETADIST(x,a,b,[A],[B]) is BETA.DIST(x,a,b,TRUE,[A],[B]). With the
 *  fewest and most arguments Excel takes. */
const CUMULATIVE: Record<string, [string, number, number]> = { NORMSDIST: ['NORM.S.DIST', 1, 1], LOGNORMDIST: ['LOGNORM.DIST', 3, 3], BETADIST: ['BETA.DIST', 3, 5] };
/** A formula.js function by its name (NORM.S.DIST), with its error made one of these. */
const viaF = (name: string, ...a: unknown[]): Val => {
  const fn = name.split('.').reduce<unknown>((o, k) => (o && (typeof o === 'object' || typeof o === 'function') ? (o as Record<string, unknown>)[k] : undefined), F as unknown);
  if (typeof fn !== 'function') return ERR.name;
  try {
    const r = (fn as (...x: unknown[]) => unknown)(...a);
    if (r instanceof Error) return new Err(r.message?.startsWith('#') ? r.message : '#VALUE!');
    return typeof r === 'number' ? (Number.isFinite(r) ? r : ERR.num) : (r as Val) ?? null;
  } catch { return ERR.val; }
};
/** One number (a block where one is wanted is #VALUE!). */
const one = (v: Val): number | Err => (isArr(v) ? ERR.val : num(v));
/** The numbers given (a block or one value), each as a number, or the first error. */
const numsOf = (v: Val): number[] | Err => {
  const out: number[] = [];
  for (const x of asArr(v).flat()) { if (x instanceof Err) return x; if (typeof x === 'number') out.push(x); }
  return out;
};
/* the right tail of the chi-squared distribution */
const chiRight = (x: number, df: number): Val => { const c = viaF('CHISQ.DIST', x, df, true); return typeof c === 'number' ? 1 - c : c; };
/* the right tail of Student's t distribution, for any x (formula.js takes x of 0 or more only) */
const tRight = (x: number, df: number): Val => { if (x >= 0) return viaF('T.DIST.RT', x, df); const r = viaF('T.DIST.RT', -x, df); return typeof r === 'number' ? 1 - r : r; };
Object.assign(OWN, {
  /** ATAN2(x, y): the angle of the point (x, y), x first as in Excel (JavaScript's Math.atan2 takes y first) */
  ATAN2: ([x, y]: Val[]) => {
    const a = one(x), b = one(y); if (a instanceof Err) return a; if (b instanceof Err) return b;
    return a === 0 && b === 0 ? ERR.div : Math.atan2(b, a);
  },
  /** COUNTA: every value that is there, empty text ("" from a formula or in a block) and errors too; only empty cells
   *  are left out */
  COUNTA: (args: Val[]) => args.reduce<number>((n, v) => n + (isArr(v) ? (v as Val[][]).flat().filter(x => x !== null && x !== undefined).length : v === null || v === undefined ? 0 : 1), 0),
  /** ERF(lower, [upper]): from 0 to lower, or from lower to upper when upper is given */
  ERF: ([lo, hi]: Val[]) => {
    const a = one(lo); if (a instanceof Err) return a;
    const ea = viaF('ERF', a); if (hi === undefined || hi === null || typeof ea !== 'number') return ea;
    const b = one(hi); if (b instanceof Err) return b;
    const eb = viaF('ERF', b); return typeof eb === 'number' ? eb - ea : eb;
  },
  /** T.DIST(x, df, cumulative): the left tail when cumulative, else the density */
  'T.DIST': ([x, df, cum]: Val[]) => {
    const t = one(x), d = one(df), c = cum === undefined || isArr(cum) ? ERR.val : truth(cum);
    if (t instanceof Err) return t; if (d instanceof Err) return d; if (c instanceof Err) return c;
    const n = Math.trunc(d); if (n < 1) return ERR.num;
    if (c) { const r = tRight(t, n); return typeof r === 'number' ? 1 - r : r; }
    const lg = (z: number) => viaF('GAMMALN', z) as number;
    return Math.exp(lg((n + 1) / 2) - lg(n / 2)) / Math.sqrt(n * Math.PI) * (1 + t * t / n) ** (-(n + 1) / 2);
  },
  /** T.DIST.RT(x, df): the right tail, for x under 0 too */
  'T.DIST.RT': ([x, df]: Val[]) => {
    const t = one(x), d = one(df); if (t instanceof Err) return t; if (d instanceof Err) return d;
    const n = Math.trunc(d); return n < 1 ? ERR.num : tRight(t, n);
  },
  /** T.TEST(array1, array2, tails, type): type 1 paired, 2 two samples of equal variance, 3 of unequal variance */
  'T.TEST': ([a1, a2, tl, ty]: Val[]) => {
    const tails = one(tl), type = one(ty); if (tails instanceof Err) return tails; if (type instanceof Err) return type;
    const T = Math.trunc(tails), K = Math.trunc(type);
    if ((T !== 1 && T !== 2) || K < 1 || K > 3) return ERR.num;
    let t: number, df: number;
    if (K === 1) {
      const A = asArr(a1).flat(), B = asArr(a2).flat();
      if (A.length !== B.length) return ERR.na;
      const d: number[] = [];
      for (let i = 0; i < A.length; i++) { const x = A[i], y = B[i]; if (x instanceof Err) return x; if (y instanceof Err) return y; if (typeof x === 'number' && typeof y === 'number') d.push(x - y); }
      const n = d.length; if (n < 2) return ERR.div;
      const m = d.reduce((s, v) => s + v, 0) / n, v = d.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1);
      if (v === 0) return ERR.div;
      t = Math.abs(m) / Math.sqrt(v / n); df = n - 1;
    } else {
      const A = numsOf(a1), B = numsOf(a2); if (A instanceof Err) return A; if (B instanceof Err) return B;
      const n1 = A.length, n2 = B.length; if (n1 < 2 || n2 < 2) return ERR.div;
      const m1 = A.reduce((s, v) => s + v, 0) / n1, m2 = B.reduce((s, v) => s + v, 0) / n2;
      const v1 = A.reduce((s, x) => s + (x - m1) ** 2, 0) / (n1 - 1), v2 = B.reduce((s, x) => s + (x - m2) ** 2, 0) / (n2 - 1);
      if (K === 2) { const sp = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2); if (sp === 0) return ERR.div; t = Math.abs(m1 - m2) / Math.sqrt(sp * (1 / n1 + 1 / n2)); df = n1 + n2 - 2; }
      else { const q1 = v1 / n1, q2 = v2 / n2; if (q1 + q2 === 0) return ERR.div; t = Math.abs(m1 - m2) / Math.sqrt(q1 + q2); df = (q1 + q2) ** 2 / (q1 * q1 / (n1 - 1) + q2 * q2 / (n2 - 1)); }
    }
    /* (Excel's degrees of freedom for unequal variances are not cut to a whole number) */
    const r = K === 3 ? tailT(t, df) : tRight(t, df);
    return typeof r === 'number' ? r * T : r;
  },
  /** F.TEST(array1, array2): the two-tailed chance that the two variances are not different, from the F distribution
   *  of the ratio of the sample variances (n1-1 and n2-1 degrees of freedom); fewer than 2 numbers or a variance of 0
   *  is #DIV/0! (formula.js gives the ratio itself) */
  'F.TEST': ([a1, a2]: Val[]) => {
    const A = numsOf(a1), B = numsOf(a2); if (A instanceof Err) return A; if (B instanceof Err) return B;
    const n1 = A.length, n2 = B.length; if (n1 < 2 || n2 < 2) return ERR.div;
    const m1 = A.reduce((s, v) => s + v, 0) / n1, m2 = B.reduce((s, v) => s + v, 0) / n2;
    const v1 = A.reduce((s, x) => s + (x - m1) ** 2, 0) / (n1 - 1), v2 = B.reduce((s, x) => s + (x - m2) ** 2, 0) / (n2 - 1);
    if (v1 === 0 || v2 === 0) return ERR.div;
    const d1 = n1 - 1, d2 = n2 - 1, f = v1 / v2;
    const left = viaF('BETA.DIST', d1 * f / (d1 * f + d2), d1 / 2, d2 / 2, true);
    return typeof left === 'number' ? 2 * Math.min(left, 1 - left) : left;
  },
  /** CHISQ.TEST(actual, expected): the chance of the chi-squared statistic, with (rows-1)×(columns-1) degrees of
   *  freedom, or one less than the count for a single row or column */
  'CHISQ.TEST': ([act, exp]: Val[]) => {
    if (!isArr(act) || !isArr(exp)) return ERR.na;
    const r = act.length, c = act[0]?.length ?? 0;
    if (exp.length !== r || (exp[0]?.length ?? 0) !== c) return ERR.na;
    let x2 = 0;
    for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) {
      const a = act[i][j], e = exp[i][j];
      if (a instanceof Err) return a; if (e instanceof Err) return e;
      if (typeof a !== 'number' || typeof e !== 'number') continue;
      if (e === 0) return ERR.div;
      x2 += (a - e) ** 2 / e;
    }
    const df = r === 1 || c === 1 ? r * c - 1 : (r - 1) * (c - 1);
    return df < 1 ? ERR.na : chiRight(x2, df);
  },
  /** CHISQ.DIST.RT(x, df): the right tail (formula.js refuses x under 1) */
  'CHISQ.DIST.RT': ([x, df]: Val[]) => {
    const a = one(x), d = one(df); if (a instanceof Err) return a; if (d instanceof Err) return d;
    const n = Math.trunc(d); return a < 0 || n < 1 || n > 1e10 ? ERR.num : chiRight(a, n);
  },
});
/* the right tail of Student's t for degrees of freedom that need not be whole (by the regularized incomplete beta:
   half of I(df/(df+t²); df/2, 1/2)) */
const tailT = (t: number, df: number): Val => { const r = viaF('BETA.DIST', df / (df + t * t), df / 2, 0.5, true); return typeof r === 'number' ? r / 2 : r; };

/** A multiple of a step, the count of steps taken without binary fractions in the way (0.3/0.1 is 3, not 2.99…). */
const stepped = (x: number, s: number, to: (n: number) => number) => Number((to(Number((x / s).toPrecision(15))) * s).toPrecision(15)) + 0;
/** CEILING and FLOOR: a step under 0 is for numbers under 0 only. */
const toStep = (to: (n: number) => number, zero: Val) => ([a, b]: Val[]): Val => {
  const x = one(a), s = one(b); if (x instanceof Err) return x; if (s instanceof Err) return s;
  return x === 0 ? 0 : s === 0 ? zero : x > 0 && s < 0 ? ERR.num : stepped(x, s, to);
};
/** CEILING.MATH and FLOOR.MATH: the step's sign does not count; with a mode, numbers under 0 go the other way. */
const mathStep = (to: (n: number) => number, back: (n: number) => number) => ([a, b, mode]: Val[]): Val => {
  const x = one(a), s = b === undefined || b === null ? 1 : one(b), m = mode === undefined ? 0 : one(mode);
  if (x instanceof Err) return x; if (s instanceof Err) return s; if (m instanceof Err) return m;
  return s === 0 ? 0 : stepped(x, Math.abs(s), x < 0 && m !== 0 ? back : to);
};
/** Digits above 9 in capitals, as Excel writes them (FF). */
const capitals = (name: string) => (args: Val[]): Val => { const v = viaF(name, ...args.map(a => a ?? undefined)); return typeof v === 'string' ? v.toUpperCase() : v; };
/** DSUM and the like: the field's values in the rows of a table that meet the criteria (its first row names columns;
 *  the conditions in one row all hold, and one row of them is enough). Text there is met by what begins with it. */
const pickedBy = (f: (vals: Val[]) => Val, counts = false) => ([db, field, crit]: Val[]): Val => {
  if (!isArr(db) || !isArr(crit) || crit.length < 2) return ERR.val;
  const [heads, ...rows] = db as Val[][], [names, ...conds] = crit as Val[][];
  const column = (v: Val) => { const w = str(v).trim().toLowerCase(); return w ? heads.findIndex(h => str(h).trim().toLowerCase() === w) : -1; };
  let at = -1;
  /* (the field left out: DCOUNT and DCOUNTA count the rows) */
  if (field === null || field === undefined) { if (!counts) return ERR.val; } else {
    if (field instanceof Err) return field;
    at = typeof field === 'number' ? Math.trunc(field) - 1 : column(field);
    if (at < 0 || at >= heads.length) return ERR.val;
  }
  const tests: [number, (v: Val) => boolean][][] = [];
  for (const row of conds) {
    const all: [number, (v: Val) => boolean][] = [];
    for (let j = 0; j < row.length; j++) {
      const c = row[j]; if (c === null || c === '') continue;
      if (c instanceof Err) return c;
      const k = column(names[j]); if (k < 0) return ERR.val;
      const words = typeof c === 'string' && !/^[<>=]/.test(c) && typeof literal(c.trim()) === 'string';
      all.push([k, critTest(words ? `${c}*` : c)]);
    }
    tests.push(all);
  }
  return f(rows.filter(row => tests.some(all => all.every(([k, ok]) => ok(row[k])))).map(row => (at < 0 ? 1 : row[at])));
};
const dbNumbers = (f: (xs: number[]) => Val) => pickedBy(vals => { const xs = nums(vals); return firstErr(xs) ?? f(xs as number[]); });
const dbSpread = (sample: boolean, root: boolean) => dbNumbers(xs => { const d = xs.length - (sample ? 1 : 0); if (d < 1) return ERR.div; const m = moments(xs); if (m instanceof Err) return m; return root ? Math.sqrt(m.s2 / d) : m.s2 / d; });
/** Days from the settlement of a Treasury bill to its end, which is at most a year on. */
const billDays = (a: Val, b: Val): number | Err => { const s = serialArg(a), e = serialArg(b); if (s instanceof Err) return s; if (e instanceof Err) return e; const y = OWN.EDATE([s, 12]); return y instanceof Err ? y : e <= s || e > (y as number) ? ERR.num : e - s; };
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** Least squares for LINEST, TREND, LOGEST and GROWTH: one row or column of y, and x as one block of the same shape or
 *  a column (row) for each variable. `log`: y is fitted as b·m^x. */
interface Fit { m: number[]; b: number; se: number[]; seb: number; n: number; df: number; res: number; reg: number; mean: boolean; tall: boolean }
function fitted(ys: Val, xs: Val | undefined, konst: Val | undefined, log: boolean): Fit | Err {
  const Y = asArr(ys), tall = (Y[0]?.length ?? 0) === 1 || Y.length > 1, y: number[] = [];
  const X = xs === undefined || xs === null ? undefined : variables(xs, Y.length, Y[0].length); if (X instanceof Err) return X;
  /* (a row blank in y and in every x is left out; a gap on one side only is an error) */
  const all = Y.flat(), kept = all.map((_, r) => r).filter(r => !X || all[r] !== null || X.some(x => x[r] !== null));
  for (const r of kept) { const v = all[r]; if (v instanceof Err) return v; if (typeof v !== 'number') return ERR.val; if (log && v <= 0) return ERR.num; y.push(log ? Math.log(v) : v); }
  const k0 = konst === undefined || konst === null ? 1 : num(konst); if (k0 instanceof Err) return k0;
  const vars = X?.map(x => kept.map(r => x[r])) as number[][] | undefined ?? [y.map((_, i) => i + 1)], bad = vars.flat().find(v => typeof v !== 'number') as Val | undefined;
  if (bad !== undefined) return bad instanceof Err ? bad : ERR.val;
  const n = y.length, mean = k0 !== 0, k = vars.length;
  const at = (a: number[]) => (mean ? total(a) / n : 0), my = at(y), mx = vars.map(at);
  /* each variable made square to those before it (Gram-Schmidt, twice), then solved from the last one back */
  const q: number[][] = [], R = vars.map(() => new Array<number>(k).fill(0)), used: boolean[] = [];
  for (let j = 0; j < k; j++) {
    const v = vars[j].map(x => x - mx[j]), size = Math.sqrt(total(v.map(x => x * x)));
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < j; i++) if (used[i]) { const d = total(v.map((x, r) => x * q[i][r])); R[i][j] += d; v.forEach((x, r) => { v[r] = x - d * q[i][r]; }); }
    const len = Math.sqrt(total(v.map(x => x * x)));
    /* (a variable that says nothing new gets 0, as in Excel) */
    used[j] = len > 1e-10 * size && len > 0; R[j][j] = len; q.push(used[j] ? v.map(x => x / len) : v);
  }
  if (!n || !used.some(Boolean)) return ERR.div;
  const dy = y.map(v => v - my), solve = (rhs: number[]) => { const c = new Array<number>(k).fill(0); for (let i = k - 1; i >= 0; i--) if (used[i]) { let t = rhs[i]; for (let j = i + 1; j < k; j++) t -= R[i][j] * c[j]; c[i] = t / R[i][i]; } return c; };
  const m = solve(q.map((e, i) => (used[i] ? total(e.map((x, r) => x * dy[r])) : 0))), b = mean ? my - total(m.map((c, j) => c * mx[j])) : 0;
  const res = total(y.map((v, r) => (v - b - total(m.map((c, j) => c * vars[j][r]))) ** 2)), reg = total(dy.map(v => v * v)) - res;
  const df = n - used.filter(Boolean).length - (mean ? 1 : 0), s2 = df > 0 ? res / df : 0;
  /* the inverse of R, a column at a time: its rows give how sure each number is */
  const inv = vars.map((_, j) => solve(vars.map((_x, i) => (i === j ? 1 : 0))));
  const se = vars.map((_, i) => Math.sqrt(s2 * total(inv.map((c, j) => (used[j] ? c[i] ** 2 : 0))))), seb = Math.sqrt(s2 * (1 / n + total(inv.map((c, j) => (used[j] ? total(c.map((x, i) => x * mx[i])) ** 2 : 0)))));
  return { m, b, se, seb, n, df, res, reg, mean, tall };
}
/** A block of x as one list of numbers for each variable, for y of these rows and columns. */
function variables(xs: Val, rows: number, cols: number): Val[][] | Err {
  const X = asArr(xs), flat = X.flat();
  if (X.length === rows && X[0].length === cols) return [flat];
  if (cols === 1 && X.length === rows) return X[0].map((_, j) => X.map(r => r[j]));
  if (rows === 1 && X[0].length === cols) return X;
  return rows * cols === flat.length && (X.length === 1 || X[0].length === 1) ? [flat] : ERR.ref;
}
function lineStats(ys: Val, xs: Val, konst: Val, stats: Val, log: boolean): Val {
  const f = fitted(ys, xs, konst, log); if (f instanceof Err) return f;
  const s = stats === undefined || stats === null ? 0 : num(stats); if (s instanceof Err) return s;
  const out = (v: number) => (log ? Math.exp(v) : v), pad = (a: Val[]): Val[] => [...a, ...new Array<Val>(Math.max(0, f.m.length + 1 - a.length)).fill(ERR.na)];
  const top: Val[] = [...f.m.map(out).reverse(), out(f.b)]; if (!s) return [top] as unknown as Val;
  const k = f.n - f.df - (f.mean ? 1 : 0), sure = f.df > 0;
  return [top, [...[...f.se].reverse(), f.mean ? f.seb : ERR.na], pad([f.res + f.reg > 0 ? f.reg / (f.res + f.reg) : 1, sure ? Math.sqrt(f.res / f.df) : 0]), pad([sure && f.res > 0 ? f.reg / k / (f.res / f.df) : ERR.num, f.df]), pad([f.reg, f.res])] as unknown as Val;
}
function along(ys: Val, xs: Val, nx: Val, konst: Val, log: boolean): Val {
  const f = fitted(ys, xs, konst, log); if (f instanceof Err) return f;
  const given = nx ?? xs, at = (vs: number[]) => { const v = f.b + total(f.m.map((c, j) => c * vs[j])); return log ? Math.exp(v) : v; };
  if (given === undefined || given === null) return asArr(ys).map((r, i) => r.map((_, j) => at([i * r.length + j + 1]))) as unknown as Val;
  const N = asArr(given), bad = N.flat().find(v => typeof v !== 'number'); if (bad instanceof Err) return bad; if (bad !== undefined) return ERR.val;
  if (f.m.length === 1) return N.map(r => r.map(v => at([v as number]))) as unknown as Val;
  if (f.tall) return N[0].length === f.m.length ? N.map(r => [at(r as number[])]) as unknown as Val : ERR.ref;
  return N.length === f.m.length ? [N[0].map((_, j) => at(N.map(r => r[j] as number)))] as unknown as Val : ERR.ref;
}

/** CONVERT's units, a line for each kind of measure: how many of the first unit one is. Units that take a prefix (km,
 *  mg, kPa) start with a dot. */
const UNITS: [string, number][][] = `.g 1 sg 14593.902937206364 lbm 453.59237 .u 1.66053886282828e-24 ozm 28.349523125 grain 0.06479891 cwt 45359.237 shweight 45359.237 lcwt 50802.34544 uk_cwt 50802.34544 hweight 50802.34544 stone 6350.29318 ton 907184.74 uk_ton 1016046.9088 LTON 1016046.9088 brton 1016046.9088
.m 1 mi 1609.344 Nmi 1852 in 0.0254 ft 0.3048 yd 0.9144 .ang 1e-10 ell 1.143 .ly 9460730472580800 .parsec 30856775814913673 .pc 30856775814913673 Picapt ${0.0254 / 72} Pica ${0.0254 / 72} pica ${0.0254 / 6} survey_mi ${6336000 / 3937}
.sec 1 .s 1 mn 60 min 60 hr 3600 day 86400 d 86400 yr 31557600
.Pa 1 .p 1 .atm 101325 .at 101325 .mmHg 133.322 psi 6894.757293168362 .bar 100000 Torr ${101325 / 760}
.N 1 .dyn 1e-5 .dy 1e-5 lbf 4.4482216152605 .pond 0.00980665
.J 1 .e 1e-7 .c 4.184 .cal 4.1868 .eV 1.602176634e-19 .ev 1.602176634e-19 HPh 2684519.537696173 hh 2684519.537696173 .Wh 3600 .wh 3600 flb 1.3558179483314004 BTU 1055.05585262 btu 1055.05585262
.W 1 .w 1 HP 745.6998715822702 h 745.6998715822702 PS 735.49875
.T 1 .ga 1e-4
.l 1 .L 1 .lt 1 tsp 0.00492892159375 tspm 0.005 tbs 0.01478676478125 oz 0.0295735295625 cup 0.2365882365 pt 0.473176473 us_pt 0.473176473 uk_pt 0.56826125 qt 0.946352946 uk_qt 1.1365225 gal 3.785411784 uk_gal 4.54609 barrel 158.987294928 bushel 35.23907016688 ft3 28.316846592 in3 0.016387064 yd3 764.554857984 m3 1000 mi3 4168181825440.579584 Nmi3 6352182208000 ang3 1e-27 GRT 2831.6846592 regton 2831.6846592 MTON 1132.67386368
m2 1 uk_acre 4046.8564224 us_acre 4046.872609874252 .ar 100 ha 10000 ft2 0.09290304 in2 0.00064516 yd2 0.83612736 mi2 2589988.110336 Nmi2 3429904 ang2 1e-20 Morgen 2500
.bit 1 .byte 8
.m/s 1 .m/sec 1 .m/h ${1 / 3600} .m/hr ${1 / 3600} mph 0.44704 kn ${1852 / 3600} admkn ${1853.184 / 3600}`.split('\n').map(l => { const w = l.split(' '); return w.flatMap((u, i) => (i % 2 ? [] : [[u, Number(w[i + 1])] as [string, number]])); });
const PREFIX: Record<string, number> = { Y: 24, Z: 21, E: 18, P: 15, T: 12, G: 9, M: 6, k: 3, h: 2, da: 1, e: 1, d: -1, c: -2, m: -3, u: -6, n: -9, p: -12, f: -15, a: -18, z: -21, y: -24 };
const BINARY = ['ki', 'Mi', 'Gi', 'Ti', 'Pi', 'Ei', 'Zi', 'Yi'];
/** The kind of measure of a unit and how many of that kind's first unit it is. */
function unitOf(u: string): [number, number] | undefined {
  const name = u.replace('^', '');
  for (let k = 0; k < UNITS.length; k++) { const f = UNITS[k].find(([n]) => n === name || n === `.${name}`); if (f) return [k, f[1]]; }
  /* (km2 is a square kilometre: the prefix is squared or cubed with the metre) */
  const metre = /^(da|[YZEPTGMkhedcmunpfazy])m([23])$/.exec(name); if (metre) { const [k, f] = unitOf(`m${metre[2]}`)!; return [k, f * 10 ** (PREFIX[metre[1]] * Number(metre[2]))]; }
  for (const len of [1, 2]) for (let k = 0; k < UNITS.length; k++) {
    const f = UNITS[k].find(([n]) => n === `.${name.slice(len)}`), pre = name.slice(0, len); if (!f) continue;
    if (pre in PREFIX) return [k, f[1] * 10 ** PREFIX[pre]];
    if (BINARY.includes(pre) && /^\.(bit|byte)$/.test(f[0])) return [k, f[1] * 1024 ** (BINARY.indexOf(pre) + 1)];
  }
  return undefined;
}
/* a temperature to degrees Celsius and back */
const TEMPS: Record<string, [(x: number) => number, (c: number) => number]> = {
  C: [x => x, c => c], F: [x => (x - 32) * 5 / 9, c => c * 9 / 5 + 32], K: [x => x - 273.15, c => c + 273.15], Rank: [x => x * 5 / 9 - 273.15, c => (c + 273.15) * 9 / 5], Reau: [x => x * 1.25, c => c / 1.25],
};
const TEMP_NAMES: Record<string, string> = { cel: 'C', fah: 'F', kel: 'K' };

/* whole numbers of 0 or more, for GCD and LCM */
const wholes = (a: Val[]): number[] | Err => {
  const out: number[] = [];
  for (const x of a.flatMap(v => asArr(v).flat())) { if (x === null || x === undefined) continue; const n = num(x); if (n instanceof Err) return n; if (n < 0) return ERR.num; out.push(Math.trunc(n)); }
  return out;
};
const gcd = (a: number, b: number): number => { while (b) [a, b] = [b, a % b]; return a; };
/** The values STDEVA, VARA and their like count: numbers, TRUE as 1, FALSE and text in a range as 0; blanks are left out. */
const counted = (args: Val[]): Val[] => args.flatMap(v => (isArr(v) ? (v as Val[][]).flat().map(x => (typeof x === 'string' ? 0 : typeof x === 'boolean' ? Number(x) : x)) : [v === null ? null : num(v)]));
/* more of formula.js that differs from Excel, found by working the same formulas out in both */
Object.assign(OWN, {
  CEILING: toStep(Math.ceil, 0), FLOOR: toStep(Math.floor, ERR.div),
  'CEILING.MATH': mathStep(Math.ceil, Math.floor), 'FLOOR.MATH': mathStep(Math.floor, Math.ceil),
  TRUNC: ([a, d]: Val[]) => { const x = one(a), k = d === undefined || d === null ? 0 : one(d); if (x instanceof Err) return x; if (k instanceof Err) return k; return Math.trunc(k) === 0 ? Math.trunc(x) + 0 : roundTo(x, k, 'down'); },
  BASE: capitals('BASE'), BIN2HEX: capitals('BIN2HEX'), DEC2HEX: capitals('DEC2HEX'), OCT2HEX: capitals('OCT2HEX'),
  /* the words of a link, or its address when it has none */
  HYPERLINK: (a: Val[]) => (a.length < 1 || a.length > 2 ? ERR.val : a.length < 2 ? a[0] : a[1] ?? 0),
  /** NUMBERVALUE(text, [decimal sign], [grouping sign]): spaces do not count, a % at the end divides by 100 */
  NUMBERVALUE: ([v, dec, grp]: Val[]) => {
    if (typeof v === 'number') return v; if (typeof v === 'boolean') return ERR.val;
    const d = dec === undefined || dec === null ? '.' : str(dec)[0], g = grp === undefined || grp === null ? ',' : str(grp)[0];
    let s = str(v).replace(/\s/g, ''); if (!s) return 0; if (!d || !g || (d === g && grp)) return ERR.val;
    const pct = /%*$/.exec(s)![0].length; s = s.slice(0, s.length - pct);
    const [whole, frac, more] = s.split(d); if (more !== undefined || frac?.includes(g)) return ERR.val;
    const n = whole.split(g).join('') + (frac === undefined ? '' : `.${frac}`);
    return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(n) ? Number(n) / 100 ** pct : ERR.val;
  },
  CONVERT: ([x, from, to]: Val[]) => {
    const n = num(x); if (n instanceof Err) return n; if (from instanceof Err) return from; if (to instanceof Err) return to;
    const a = String(from ?? ''), b = String(to ?? ''), ta = TEMPS[TEMP_NAMES[a] ?? a], tb = TEMPS[TEMP_NAMES[b] ?? b];
    if (ta && tb) return a === b ? n : tb[1](ta[0](n));
    const u = unitOf(a), v = unitOf(b); if (u && v) return u[0] === v[0] ? n * (u[1] / v[1]) : ERR.na;
    /* (units Excel has not, which Ask converts too: volts, henries, degrees of angle) */
    return viaF('CONVERT', n, a, b);
  },
  LINEST: ([y, x, c, s]: Val[]) => lineStats(y, x, c, s, false), LOGEST: ([y, x, c, s]: Val[]) => lineStats(y, x, c, s, true),
  TREND: ([y, x, n, c]: Val[]) => along(y, x, n, c, false), GROWTH: ([y, x, n, c]: Val[]) => along(y, x, n, c, true),
  /* (the density over A to B is thinner the wider they are apart) */
  'BETA.DIST': ([x, a, b, cum, lo, hi]: Val[]) => {
    const c = num(cum ?? null), l = lo === undefined || lo === null ? 0 : num(lo), h = hi === undefined || hi === null ? 1 : num(hi); if (c instanceof Err) return c; if (l instanceof Err) return l; if (h instanceof Err) return h;
    const r = viaF('BETA.DIST', x, a, b, c !== 0, l, h); return typeof r === 'number' && c === 0 ? r / (h - l) : r;
  },
  'QUARTILE.INC': ([a, q]: Val[]) => { const k = one(q); if (k instanceof Err) return k; const i = Math.trunc(k); return i < 0 || i > 4 ? ERR.num : viaF('PERCENTILE.INC', numsOf(a), i / 4); },
  'PERCENTRANK.INC': (a: Val[]) => rankIn('PERCENTRANK.INC', a), 'PERCENTRANK.EXC': (a: Val[]) => rankIn('PERCENTRANK.EXC', a),
  TRIMMEAN: ([a, p]: Val[]) => {
    const xs = numsOf(a), q = one(p); if (xs instanceof Err) return xs; if (q instanceof Err) return q;
    if (q < 0 || q >= 1 || !xs.length) return ERR.num;
    const cut = Math.floor(Number((xs.length * q / 2).toPrecision(15))), rest = xs.sort((i, j) => i - j).slice(cut, xs.length - cut);
    return rest.reduce((s, x) => s + x, 0) / rest.length;
  },
  'MODE.MULT': (args: Val[]) => {
    const xs = nums(args), e = firstErr(xs); if (e) return e;
    const seen = new Map<number, number>(); for (const x of xs as number[]) seen.set(x, (seen.get(x) ?? 0) + 1);
    let most = 1; for (const k of seen.values()) most = Math.max(most, k);
    return most < 2 ? ERR.na : [...seen].filter(([, k]) => k === most).map(([x]) => [x]);
  },
  SUMSQ: (args: Val[]) => { const xs = nums(args); return firstErr(xs) ?? (xs as number[]).reduce((s, x) => s + x * x, 0); },
  GCD: (a: Val[]) => { const w = wholes(a); return w instanceof Err ? w : w.reduce(gcd, 0); },
  LCM: (a: Val[]) => { const w = wholes(a); return w instanceof Err ? w : w.includes(0) ? 0 : w.reduce((x, y) => x / gcd(x, y) * y, 1); },
  SERIESSUM: ([x, n, m, a]: Val[]) => { const X = one(x), N = one(n), M = one(m), A = numsOf(a); if (X instanceof Err) return X; if (N instanceof Err) return N; if (M instanceof Err) return M; if (A instanceof Err) return A; const r = A.reduce((s, k, i) => s + k * X ** (N + i * M), 0); return Number.isFinite(r) ? r : ERR.num; },
  /** MIRR(values, finance rate, reinvest rate): each payment and income keeps its own period */
  MIRR: ([v, fin, re]: Val[]) => {
    const xs = numsOf(v), f = one(fin), r = one(re); if (xs instanceof Err) return xs; if (f instanceof Err) return f; if (r instanceof Err) return r;
    const n = xs.length; if (!xs.some(x => x > 0) || !xs.some(x => x < 0) || f <= -1 || r <= -1) return ERR.div;
    let paid = 0, got = 0; xs.forEach((x, i) => { if (x < 0) paid -= x / (1 + f) ** i; else got += x * (1 + r) ** (n - 1 - i); });
    return (got / paid) ** (1 / (n - 1)) - 1;
  },
  /** DB(cost, salvage, life, period, [months in the first year]): with a first year cut short, one more year takes the rest */
  DB: (args: Val[]) => {
    const [cost, salvage, life, per, m0] = args.map(a => (a === null ? 0 : one(a))), month = m0 === undefined ? 12 : m0 instanceof Err ? m0 : Math.trunc(m0);
    if (cost instanceof Err) return cost; if (salvage instanceof Err) return salvage; if (life instanceof Err) return life; if (per instanceof Err) return per; if (month instanceof Err) return month;
    if (cost < 0 || salvage < 0 || life <= 0 || per <= 0 || month < 1 || month > 12 || per > (month < 12 ? life + 1 : life)) return ERR.num;
    if (salvage >= cost) return 0;
    const rate = roundTo(1 - (salvage / cost) ** (1 / life), 3); let gone = cost * rate * month / 12, now = gone;
    for (let i = 2; i <= per; i++) { now = (cost - gone) * rate * (i > life ? (12 - month) / 12 : 1); gone += now; }
    return now;
  },
  /* a Treasury bill counts the days there are, not months of 30 */
  TBILLPRICE: ([a, b, d]: Val[]) => { const n = billDays(a, b), r = one(d); if (n instanceof Err) return n; if (r instanceof Err) return r; const p = 100 * (1 - r * n / 360); return r <= 0 || p < 0 ? ERR.num : p; },
  TBILLYIELD: ([a, b, p]: Val[]) => { const n = billDays(a, b), x = one(p); if (n instanceof Err) return n; if (x instanceof Err) return x; return x <= 0 ? ERR.num : (100 - x) / x * 360 / n; },
  TBILLEQ: ([a, b, d]: Val[]) => {
    const n = billDays(a, b), r = one(d); if (n instanceof Err) return n; if (r instanceof Err) return r;
    const p = 1 - r * n / 360; if (r <= 0 || p <= 0) return ERR.num;
    if (n <= 182) return 365 * r / (360 - r * n);
    /* (more than half a year: worked out as a bond that pays every six months, which Excel does and its help does not say) */
    const t = n / (n === 366 ? 366 : 365); return 2 * (Math.sqrt(t * t - (2 * t - 1) * (1 - 1 / p)) - t) / (2 * t - 1);
  },
  PRICEDISC: ([a, b, d, red, basis]: Val[]) => { const t = held(a, b, basis), p = one(d), q = one(red); if (p instanceof Err) return p; if (q instanceof Err) return q; if (t instanceof Err) return t; return p <= 0 || q <= 0 ? ERR.num : q * (1 - p * t); },
  IRR: ([v, guess]: Val[]) => { const xs = numsOf(v), g = guess === undefined || guess === null ? 0.1 : one(guess); return xs instanceof Err ? xs : g instanceof Err ? g : xs.length < 2 ? ERR.num : viaF('IRR', xs, g); },
  STDEVA: (a: Val[]) => spread(counted(a), 1, true), STDEVPA: (a: Val[]) => spread(counted(a), 0, true), VARA: (a: Val[]) => spread(counted(a), 1, false), VARPA: (a: Val[]) => spread(counted(a), 0, false),
  DSUM: dbNumbers(xs => xs.reduce((s, x) => s + x, 0)), DCOUNT: pickedBy(vals => vals.filter(v => typeof v === 'number').length, true), DCOUNTA: pickedBy(vals => vals.filter(v => v !== null).length, true),
  DAVERAGE: dbNumbers(xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : ERR.div)),
  DMAX: dbNumbers(xs => xs.reduce((m, x) => Math.max(m, x), xs[0] ?? 0)), DMIN: dbNumbers(xs => xs.reduce((m, x) => Math.min(m, x), xs[0] ?? 0)),
  DPRODUCT: dbNumbers(xs => (xs.length ? xs.reduce((s, x) => s * x, 1) : 0)), DGET: pickedBy(vals => (vals.length === 1 ? vals[0] : vals.length ? ERR.num : ERR.val)),
  DSTDEV: dbSpread(true, true), DSTDEVP: dbSpread(false, true), DVAR: dbSpread(true, false), DVARP: dbSpread(false, false),
});
/* two lists side by side: a pair with a blank, text or a truth value in it is left out */
for (const name of ['SUMX2MY2', 'SUMX2PY2', 'SUMXMY2', 'COVARIANCE.P', 'COVARIANCE.S']) OWN[name] = ([a, b]: Val[]) => {
  const X = asArr(a).flat(), Y = asArr(b).flat(); if (X.length !== Y.length) return ERR.na;
  const at = X.map((_, i) => i).filter(i => typeof X[i] === 'number' && typeof Y[i] === 'number'); if (at.length < (name === 'COVARIANCE.S' ? 2 : 1)) return ERR.div;
  return viaF(name, at.map(i => X[i]), at.map(i => Y[i]));
};
/* a value outside the list has no rank in it: #N/A */
function rankIn(name: string, [a, v, d]: Val[]): Val {
  const xs = numsOf(a), x = one(v), k = d === undefined || d === null ? 3 : one(d); if (xs instanceof Err) return xs; if (x instanceof Err) return x; if (k instanceof Err) return k;
  if (!xs.length || k < 1) return ERR.num;
  return xs.every(n => n > x) || xs.every(n => n < x) ? ERR.na : viaF(name, xs, x, Math.trunc(k));
}

/** A function of plain numbers and dates (`d` at a place: a date; a number: what an argument left out is; `i`: a number cut
 *  to a whole one). An answer that is no number is #NUM!. */
type Arg = 'd' | 'n' | 'i' | number | [number, 'i'];
const plainFn = (args: Arg[], f: (...x: number[]) => number) => (given: Val[]): Val => {
  if (given.length > args.length) return ERR.val;
  const xs: number[] = [];
  for (let k = 0; k < args.length; k++) {
    const a = args[k], v = given[k], out = v === undefined || v === null;
    if (out && (typeof a === 'number' || Array.isArray(a))) { xs.push(Array.isArray(a) ? a[0] : a); continue; }
    if (v === undefined || isArr(v)) return ERR.val;
    const x = a === 'd' ? serialArg(v) : num(v); if (x instanceof Err) return x;
    xs.push(a === 'i' || Array.isArray(a) ? Math.trunc(x) : x);
  }
  const r = f(...xs); return Number.isFinite(r) ? r + 0 : ERR.num;
};
const BASIS: Arg = [0, 'i'];
Object.assign(OWN, {
  ...Object.fromEntries(Object.entries(Bonds.COUP).map(([name, f]) => [name, plainFn(['d', 'd', 'i', BASIS], f)])),
  PRICE: plainFn(['d', 'd', 'n', 'n', 'n', 'i', BASIS], Bonds.price), YIELD: plainFn(['d', 'd', 'n', 'n', 'n', 'i', BASIS], Bonds.yieldFor),
  DURATION: plainFn(['d', 'd', 'n', 'n', 'i', BASIS], (...a) => Bonds.duration(a[0], a[1], a[2], a[3], a[4], a[5], false)),
  MDURATION: plainFn(['d', 'd', 'n', 'n', 'i', BASIS], (...a) => Bonds.duration(a[0], a[1], a[2], a[3], a[4], a[5], true)),
  RECEIVED: plainFn(['d', 'd', 'n', 'n', BASIS], Bonds.received), YIELDDISC: plainFn(['d', 'd', 'n', 'n', BASIS], Bonds.yieldDisc),
  PRICEMAT: plainFn(['d', 'd', 'd', 'n', 'n', BASIS], Bonds.priceMat), YIELDMAT: plainFn(['d', 'd', 'd', 'n', 'n', BASIS], Bonds.yieldMat),
  ACCRINTM: plainFn(['d', 'd', 'n', 1000, BASIS], Bonds.accrIntM),
  ACCRINT: plainFn(['d', 'd', 'd', 'n', 1000, 'i', BASIS, 1], (...a) => Bonds.accrInt(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7] !== 0)),
  ODDFPRICE: plainFn(['d', 'd', 'd', 'd', 'n', 'n', 'n', 'i', BASIS], Bonds.oddFPrice), ODDFYIELD: plainFn(['d', 'd', 'd', 'd', 'n', 'n', 'n', 'i', BASIS], Bonds.oddFYield),
  ODDLPRICE: plainFn(['d', 'd', 'd', 'n', 'n', 'n', 'i', BASIS], (...a) => Bonds.oddLast(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], true)),
  ODDLYIELD: plainFn(['d', 'd', 'd', 'n', 'n', 'n', 'i', BASIS], (...a) => Bonds.oddLast(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], false)),
  VDB: plainFn(['n', 'n', 'n', 'n', 'n', 2, 0], (...a) => Bonds.vdb(a[0], a[1], a[2], a[3], a[4], a[5], a[6] !== 0)), DDB: plainFn(['n', 'n', 'n', 'n', 2], Bonds.ddb),
  SYD: plainFn(['n', 'n', 'n', 'n'], (cost, salvage, life, per) => (salvage < 0 || life <= 0 || per <= 0 || per > life ? NaN : (cost - salvage) * (life - per + 1) * 2 / (life * (life + 1)))),
  AMORLINC: plainFn(['n', 'd', 'd', 'n', 'n', 'n', BASIS], Bonds.amorLinc), AMORDEGRC: plainFn(['n', 'd', 'd', 'n', 'n', 'n', BASIS], Bonds.amorDegrc),
  CUMIPMT: plainFn(['n', 'n', 'n', 'n', 'n', 'i'], (...a) => payments('IPMT', a)), CUMPRINC: plainFn(['n', 'n', 'n', 'n', 'n', 'i'], (...a) => payments('PPMT', a)),
  /** DOLLARDE(1.02, 16): 1 and 02/16 */
  DOLLARDE: ([v, by]: Val[]) => { const x = one(v ?? null), k = one(by ?? null); if (x instanceof Err) return x; if (k instanceof Err) return k; const n = Math.trunc(k); return n < 0 ? ERR.num : n === 0 ? ERR.div : Math.trunc(x) + (x - Math.trunc(x)) * 10 ** Math.ceil(Math.log10(n)) / n; },
  /** COMPLEX(real, imaginary, [i or j]) */
  COMPLEX: ([a, b, unit]: Val[]) => { const x = one(a ?? null), y = one(b ?? null), u = unit === undefined || unit === null ? 'i' : str(unit); if (x instanceof Err) return x; if (y instanceof Err) return y; return u === 'i' || u === 'j' ? complexText(x, y, u) : ERR.val; },
  ROMAN: ([v, form]: Val[]) => { const x = one(v ?? null), f = form === undefined || form === null || form === true ? 0 : form === false ? 4 : one(form); if (x instanceof Err) return x; if (f instanceof Err) return f; const n = Math.trunc(x), k = Math.trunc(f); return n < 0 || n > 3999 || k < 0 || k > 4 ? ERR.val : roman(n, k); },
  /** ARABIC reads every form ROMAN writes: a sign before a greater one is taken away */
  ARABIC: ([v]: Val[]) => {
    const s = str(v ?? null).trim().toUpperCase(), neg = s.startsWith('-'), worth = [...(neg ? s.slice(1) : s)].map(c => ROMAN_WORTH['MDCLXVI'.indexOf(c)]);
    if (worth.length > 255 || worth.includes(undefined as never)) return ERR.val;
    const n = worth.reduce((sum, w, k) => sum + (w < (worth[k + 1] ?? 0) ? -w : w), 0); return neg ? -n + 0 : n;
  },
  MDETERM: ([v]: Val[]) => { const m = square(v ?? null); return m instanceof Err ? m : solve(m).det; },
  MINVERSE: ([v]: Val[]) => { const m = square(v ?? null); if (m instanceof Err) return m; const { inverse } = solve(m); return inverse ? inverse as unknown as Val : ERR.num; },
  'ERF.PRECISE': ([x]: Val[]) => OWN.ERF([x]), 'ERFC.PRECISE': ([x]: Val[]) => viaF('ERFC', one(x ?? null)),
  /* the B functions count bytes: a Chinese character is 2 where Chinese is the language, everything is 1 elsewhere */
  LENB: ([v]: Val[]) => bytes(str(v ?? null)), LEFTB: ([v, n]: Val[]) => { const k = n === undefined || n === null ? 1 : one(n); return k instanceof Err ? k : k < 0 ? ERR.val : byBytes(str(v ?? null), 0, Math.trunc(k)); },
  RIGHTB: ([v, n]: Val[]) => { const k = n === undefined || n === null ? 1 : one(n), s = str(v ?? null); return k instanceof Err ? k : k < 0 ? ERR.val : byBytes(s, Math.max(0, bytes(s) - Math.trunc(k)), Math.trunc(k)); },
  MIDB: ([v, at, n]: Val[]) => { const a = one(at ?? null), k = one(n ?? null); return a instanceof Err ? a : k instanceof Err ? k : a < 1 || k < 0 ? ERR.val : byBytes(str(v ?? null), Math.trunc(a) - 1, Math.trunc(k)); },
  REPLACEB: ([v, at, n, by]: Val[]) => { const a = one(at ?? null), k = one(n ?? null), s = str(v ?? null); return a instanceof Err ? a : k instanceof Err ? k : a < 1 || k < 0 ? ERR.val : byBytes(s, 0, Math.trunc(a) - 1) + str(by ?? null) + byBytes(s, Math.trunc(a) - 1 + Math.trunc(k), Infinity); },
  FINDB: (a: Val[]) => inBytes('FIND', a), SEARCHB: (a: Val[]) => inBytes('SEARCH', a),
  /** ENCODEURL: the UTF-8 bytes of everything but letters, digits and - _ . ~ as %20 and the like */
  ENCODEURL: ([v]: Val[]) => { try { return encodeURIComponent(str(v ?? null)).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`); } catch { return ERR.val; } },
  VALUETOTEXT: ([v, form]: Val[]) => { const f = strict(form); return f instanceof Err ? f : asText(v ?? null, f); },
  ARRAYTOTEXT: ([v, form]: Val[]) => { const f = strict(form); if (f instanceof Err) return f; const rows = asArr(v ?? null).map(r => r.map(x => asText(x, f))); return f ? `{${rows.map(r => r.join(',')).join(';')}}` : rows.flat().join(', '); },
  PERCENTOF: ([part, all]: Val[]) => { const a = nums([part ?? null]), b = nums([all ?? null]), e = firstErr(a) ?? firstErr(b); if (e) return e; const whole = total(b as number[]); return whole ? total(a as number[]) / whole : ERR.div; },
  /** TRIMRANGE(range, [rows], [columns]): without the empty rows and columns at its edges (0 none, 1 before, 2 after, 3 both) */
  TRIMRANGE: ([v, rows, cols]: Val[]) => {
    const how = [rows, cols].map(x => (x === undefined || x === null ? 3 : one(x))), e = how.find((x): x is Err => x instanceof Err); if (e) return e;
    const [R, C] = (how as number[]).map(Math.trunc); if (R < 0 || R > 3 || C < 0 || C > 3) return ERR.val;
    const edges = (full: boolean[], k: number): [number, number] => { let a = 0, b = full.length; if (k & 1) while (a < b && !full[a]) a++; if (k & 2) while (b > a && !full[b - 1]) b--; return [a, b]; };
    const m = asArr(v ?? null), [r1, r2] = edges(m.map(r => r.some(x => x !== null)), R), [c1, c2] = edges(m[0].map((_, j) => m.some(r => r[j] !== null)), C);
    return r2 > r1 && c2 > c1 ? m.slice(r1, r2).map(r => r.slice(c1, c2)) as unknown as Val : ERR.ref;
  },
});
/* the functions of complex numbers write them as Excel does: -i, not -1i, and 15 digits */
for (const name of ['IMCONJUGATE', 'IMCOS', 'IMCOSH', 'IMCOT', 'IMCSC', 'IMCSCH', 'IMDIV', 'IMEXP', 'IMLN', 'IMLOG10', 'IMLOG2', 'IMPOWER', 'IMPRODUCT', 'IMSEC', 'IMSECH', 'IMSIN', 'IMSINH', 'IMSQRT', 'IMSUB', 'IMSUM', 'IMTAN']) OWN[name] = (args: Val[]) => {
  const v = viaF(name, ...args.map(a => (isArr(a) ? (a as Val[][]).flat().filter(x => x !== null) : typeof a === 'number' ? numText(a) : a))); if (v instanceof Err) return v;
  const m = /^([+-]?[\d.]+(?:e[+-]?\d+)?)??(?:([+-]?(?:[\d.]+(?:e[+-]?\d+)?)?)([ij]))?$/i.exec(String(v)); if (!m) return v;
  return complexText(Number(m[1] ?? 0), m[3] ? (/\d/.test(m[2]) ? Number(m[2]) : Number(`${m[2]}1`)) : 0, m[3] ?? 'i');
};
function complexText(x: number, y: number, unit: string): string {
  const b = numText(Math.abs(y)), im = b === '0' ? '' : `${b === '1' ? '' : b}${unit}`, re = numText(x);
  return !im ? re : `${re === '0' ? '' : re}${y < 0 ? '-' : re === '0' ? '' : '+'}${im}`;
}
const ROMAN_WORTH = [1000, 500, 100, 50, 10, 5, 1];
/** A number in Roman numerals: form 0 the classic one, 1 to 4 shorter and shorter (499: CDXCIX, LDVLIV, XDIX, VDIV, ID). */
function roman(n: number, form: number): string {
  const S = 'MDCLXVI'; let out = '';
  for (let i = 0; i < 7; i += 2) {
    const digit = Math.floor(n / ROMAN_WORTH[i]);
    if (digit % 5 !== 4) { out += (digit > 4 ? S[i - 1] : '') + S[i].repeat(digit % 5); n %= ROMAN_WORTH[i]; continue; }
    /* 4 and 9 are one sign before a greater one: a lesser sign still, as far as the form lets it */
    const big = digit === 4 ? i - 1 : i - 2; let small = i;
    for (let k = 0; k < form && small < 6 && ROMAN_WORTH[big] - ROMAN_WORTH[small + 1] <= n; k++) small++;
    out += S[small] + S[big]; n += ROMAN_WORTH[small] - ROMAN_WORTH[big];
  }
  return out;
}
/** A square block of numbers, for MDETERM and MINVERSE; blanks, text and any other shape are #VALUE!. */
function square(v: Val): number[][] | Err {
  const m = asArr(v); if (!m.length || m.length > 512 || m.some(r => r.length !== m.length)) return ERR.val;
  for (const x of m.flat()) if (x instanceof Err) return x; else if (typeof x !== 'number') return ERR.val;
  return m.map(r => [...r]) as number[][];
}
/** The determinant and the inverse (none: a determinant of 0), by elimination with the largest pivot first. */
function solve(m: number[][]): { det: number; inverse?: number[][] } {
  const n = m.length, inv = m.map((_, i) => m.map((_r, j) => (i === j ? 1 : 0))); let det = 1;
  for (let k = 0; k < n; k++) {
    let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(m[i][k]) > Math.abs(m[p][k])) p = i;
    if (!m[p][k]) return { det: 0 };
    if (p !== k) { [m[p], m[k]] = [m[k], m[p]]; [inv[p], inv[k]] = [inv[k], inv[p]]; det = -det; }
    det *= m[k][k];
    for (let i = 0; i < n; i++) if (i !== k && m[i][k]) { const f = m[i][k] / m[k][k]; for (let j = k; j < n; j++) m[i][j] -= f * m[k][j]; for (let j = 0; j < n; j++) inv[i][j] -= f * inv[k][j]; }
  }
  return { det, inverse: inv.map((r, i) => r.map(x => x / m[i][i] + 0)) };
}
/** What the payments from one period to another hold of interest (IPMT) or of the loan (PPMT). */
function payments(name: 'IPMT' | 'PPMT', [rate, n, pv, from, to, due]: number[]): number {
  if (rate <= 0 || n <= 0 || pv <= 0 || from < 1 || to < from || to > n || (due !== 0 && due !== 1)) return NaN;
  let sum = 0; for (let k = Math.ceil(from); k <= to; k++) { const v = OWN[name]([rate, k, n, pv, 0, due]); if (typeof v !== 'number') return NaN; sum += v; }
  return sum;
}
const byteOf = (ch: string) => (/^zh/i.test(locale()) && ch > '\u00ff' ? 2 : 1);
const bytes = (s: string) => { let n = 0; for (let k = 0; k < s.length; k++) n += byteOf(s[k]); return n; };
/** The characters that lie wholly in these bytes of a text. */
const byBytes = (s: string, from: number, count: number) => { let at = 0, out = ''; for (const ch of s) { const w = bytes(ch); if (at >= from && at + w <= from + count) out += ch; at += w; } return out; };
function inBytes(name: 'FIND' | 'SEARCH', [what, where, from]: Val[]): Val {
  const s = str(where ?? null), a = from === undefined || from === null ? 1 : one(from); if (a instanceof Err) return a; if (a < 1) return ERR.val;
  const at = OWN[name]([what ?? null, s, byBytes(s, 0, Math.trunc(a) - 1).length + 1]); return typeof at === 'number' ? bytes(s.slice(0, at - 1)) + 1 : at;
}
const strict = (form: Val | undefined): boolean | Err => { const f = form === undefined || form === null ? 0 : one(form); return f instanceof Err ? f : f === 0 || f === 1 ? f === 1 : ERR.val; };
const asText = (v: Val, quoted: boolean): string => (v instanceof Err ? v.code : quoted && typeof v === 'string' ? `"${v.replace(/"/g, '""')}"` : str(v));

/** Functions whose answer is a date. */
/** The weekend of WORKDAY.INTL and NETWORKDAYS.INTL, by day of the week (0 Sunday … 6 Saturday): Excel's codes (1 Saturday
 *  and Sunday … 7 Friday and Saturday, 11 Sunday only … 17 Saturday only) or seven 0s and 1s from Monday. */
const weekendOf = (we: Val): boolean[] | Err => {
  const m = new Array<boolean>(7).fill(false);
  if (we === undefined || we === null) { m[0] = m[6] = true; return m; }
  if (we instanceof Err) return we;
  if (typeof we === 'string') {
    if (!/^[01]{7}$/.test(we) || we === '1111111') return ERR.val;
    [...we].forEach((c, i) => { m[(i + 1) % 7] = c === '1'; }); return m;
  }
  const k = num(we); if (k instanceof Err) return k;
  const c = Math.trunc(k);
  if (c >= 1 && c <= 7) { m[(c + 5) % 7] = m[(c + 6) % 7] = true; return m; }
  if (c >= 11 && c <= 17) { m[c - 11] = true; return m; }
  return ERR.num;
};
/** The holidays given to WORKDAY and NETWORKDAYS, as whole day numbers. */
const holidaysOf = (hol: Val): Set<number> | Err => {
  const out = new Set<number>();
  if (hol === undefined || hol === null) return out;
  for (const x of asArr(hol).flat()) {
    if (x === null || x === '') continue;
    if (x instanceof Err) return x;
    if (typeof x === 'boolean') return ERR.val;
    const d = serialArg(x); if (d instanceof Err) return d; if (d < 0) return ERR.num;
    out.add(d);
  }
  return out;
};
const netWorkdays = (a: Val, b: Val, we: Val, hol: Val): Val => {
  const s = serialArg(a), e = serialArg(b); if (s instanceof Err) return s; if (e instanceof Err) return e;
  if (s < 0 || e < 0 || s >= 2_958_466 || e >= 2_958_466) return ERR.num;
  const off = weekendOf(we); if (off instanceof Err) return off;
  const hs = holidaysOf(hol); if (hs instanceof Err) return hs;
  const lo = Math.min(s, e), hi = Math.max(s, e), weeks = Math.floor((hi - lo + 1) / 7);
  let n = weeks * off.filter(x => !x).length;
  for (let d = lo + weeks * 7; d <= hi; d++) if (!off[dow(d)]) n++;
  for (const h of hs) if (h >= lo && h <= hi && !off[dow(h)]) n--;
  return s <= e ? n : -n;
};
const workday = (a: Val, k: Val, we: Val, hol: Val): Val => {
  const s = serialArg(a), n = num(k); if (s instanceof Err) return s; if (n instanceof Err) return n;
  if (s < 0) return ERR.num;
  const off = weekendOf(we); if (off instanceof Err) return off;
  const hs = holidaysOf(hol); if (hs instanceof Err) return hs;
  const step = n < 0 ? -1 : 1;
  let d = s;
  for (let left = Math.abs(Math.trunc(n)); left > 0;) { d += step; if (d < 0 || d >= 2_958_466) return ERR.num; if (!off[dow(d)] && !hs.has(d)) left--; }
  return d;
};
const DATE_FNS = new Set(['DATE', 'TODAY', 'NOW', 'EDATE', 'EOMONTH', 'DATEVALUE', 'WORKDAY', 'WORKDAY.INTL', 'COUPPCD', 'COUPNCD']);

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
    if (fmt === 'number') return v.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (fmt === 'currency') { try { return v.toLocaleString(locale(), { style: 'currency', currency: cur || 'CAD', currencyDisplay: 'narrowSymbol' }); } catch { return v.toLocaleString(locale(), { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol' }); } }
    if (fmt === 'percent') return `${(v * 100).toLocaleString(locale(), { maximumFractionDigits: 2 })}%`;
    if (fmt === 'time') return v >= 0 ? clock(v) : '#####';
    // a day number before 1900 or after the year 9999 is no date: it shows #####, as in Excel, rather than breaking;
    // a date with a time of day shows the time too
    if (fmt === 'date') {
      /* (to the whole second first: 24 steps of 1/24 come to a hair under midnight, which is the next day's 00:00) */
      v = Math.round(v * 86400) / 86400;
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
    return Number.isInteger(v) ? String(v) : String(Number((Math.round(v * 1e10) / 1e10).toPrecision(15)));
  }
  return v;
}

// ---------------------------------------------------------------- TEXT(value, format)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
interface Names { months: string[]; mon: string[]; days: string[]; day: string[] }
const named = new Map<string, Names>([['en', { months: MONTHS, mon: MONTHS.map(m => m.slice(0, 3)), days: DAYS, day: DAYS.map(d => d.slice(0, 3)) }]]);
/** Month and weekday names in a language, as Excel there writes them. */
function namesIn(lang: string): Names {
  let n = named.get(lang);
  if (!n) {
    const list = (count: number, at: (i: number) => number, o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat(lang, { ...o, timeZone: 'UTC' }); return Array.from({ length: count }, (_, i) => f.format(at(i))); };
    const month = (i: number) => Date.UTC(2023, i, 1), day = (i: number) => Date.UTC(2023, 0, 1 + i); /* (a Sunday) */
    named.set(lang, n = { months: list(12, month, { month: 'long' }), mon: list(12, month, { month: 'short' }), days: list(7, day, { weekday: 'long' }), day: list(7, day, { weekday: 'short' }) });
  }
  return n;
}
/** The languages a format code can ask for itself ([$-40C] is French), by Windows' number for them. */
const ASKED: Record<number, string> = { 0x01: 'ar', 0x04: 'zh', 0x07: 'de', 0x09: 'en', 0x0a: 'es', 0x0c: 'fr', 0x10: 'it', 0x16: 'pt', 0x39: 'hi', 0x45: 'bn' };

/** Before the character a number format fills the cell's spare width with (the * of accounting formats). */
export const FILL = '\u0001';
/** A number shown by an Excel format code (`fill`: with its filling marked by FILL): 0.00, #,##0, 0%, 000, 0.00E+00, $#,##0.00, yyyy-mm-dd, h:mm AM/PM… */
export function formatText(x: number, code: string, fill = false): string {
  const sections: string[] = []; let cur = '', q = false;
  for (let i = 0; i < code.length; i++) { const ch = code[i]; if (ch === '"') q = !q; if (ch === '\\' && !q) { cur += ch + (code[++i] ?? ''); continue; } if (ch === ';' && !q) { sections.push(cur); cur = ''; } else cur += ch; }
  sections.push(cur);
  /* "@": the number as text */
  if (sections.length === 1 && code.replace(/"[^"]*"|\\./g, '').includes('@')) return code.replace(/"([^"]*)"|\\(.)|@/g, (m, q2: string, e: string) => (m === '@' ? numText(x) : q2 ?? e));
  let sec = sections[0], sign = '';
  /* conditions in brackets ([>100]) say which part a number takes; a second part without one is for numbers under 0
     when a third follows, else for all the rest */
  const conds = sections.slice(0, 3).map(s => { const m = /\[(<=|>=|<>|<|>|=)\s*(-?\d+(?:\.\d+)?)\]/.exec(s.replace(/"[^"]*"/g, '')); return m ? { op: m[1], n: Number(m[2]) } : null; });
  if (conds.some(Boolean)) {
    const holds = (c: { op: string; n: number }) => (c.op === '<' ? x < c.n : c.op === '>' ? x > c.n : c.op === '<=' ? x <= c.n : c.op === '>=' ? x >= c.n : c.op === '=' ? x === c.n : x !== c.n);
    const second = (i: number) => i === 1 && sections.length > 2 && !conds[1];
    let i = conds.findIndex((c, k) => (c ? holds(c) : k === 0 ? x > 0 && sections.length > 1 : second(k) ? x < 0 : true));
    if (i < 0) i = Math.min(sections.length, 3) - 1;
    sec = sections[i]; if (x < 0) { if (!second(i)) sign = '-'; x = -x; }
  }
  /* (an empty second part before a third hides numbers under 0: 0;;) */
  else if (x < 0 && (sections.length > 2 || sections[1])) { sec = sections[1]; x = -x; }
  else if (x === 0 && sections.length > 2) sec = sections[2];
  else if (x < 0) { sign = '-'; x = -x; }
  const asked = /\[\$-([0-9a-f]+)/i.exec(sec);
  // a currency in brackets ([$$-409], [$EUR]) is written as it is; colours and conditions are left out; elapsed time
  // ([h]) is kept
  sec = sec.replace(/\[\$([^\]-]+)(?:-[^\]]*)?\]/g, (_m, c: string) => `"${c}"`);
  sec = sec.replace(/\[(?![hms]+\])[^\]]*\]/gi, '');
  const bare = sec.replace(/"[^"]*"|\\./g, '');
  if (/^\s*general\s*$/i.test(sec)) return sign + show(x);
  if (/[ymdhs]/i.test(bare.replace(/[eE][+-]/g, '')) && !/[0#?]/.test(bare.replace(/\.0+/g, ''))) return sign + formatDate(x, sec, (asked && ASKED[parseInt(asked[1], 16) & 0x3ff]) ?? locale().split('-')[0]);
  if (bare.includes('/')) { const f = fraction(x, sec); if (f !== undefined) return sign + f; }
  // literal pieces, and the run of digit places between them
  const toks: { lit?: string; ph?: string }[] = [];
  for (let i = 0; i < sec.length; i++) {
    const ch = sec[i];
    if (ch === '"') { const j = sec.indexOf('"', i + 1); toks.push({ lit: sec.slice(i + 1, j < 0 ? undefined : j) }); i = j < 0 ? sec.length : j; }
    else if (ch === '\\') toks.push({ lit: sec[++i] ?? '' });
    else if (ch === '_') { toks.push({ lit: ' ' }); i++; }
    /* (what fills the cell's spare width: marked where the cell is drawn, left out of plain text) */
    else if (ch === '*') { i++; if (fill && sec[i] && !toks.some(t => t.lit?.startsWith(FILL))) toks.push({ lit: FILL + sec[i] }); }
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
  if (expo !== undefined && x !== 0) {
    /* (##0.0E+0: with several places before the point the power goes up by as many: 12.3E+3) */
    const by = Math.max(1, (ip.match(/[0#?]/g) ?? []).length), all = Number(x.toExponential().split('e')[1]);
    e = Math.floor(all / by) * by; x = shift(x, -e); if (roundTo(x, decMax) >= 10 ** by) { x = shift(x, -by); e += by; }
  }
  let [is, ds = ''] = roundTo(x, decMax).toFixed(decMax).split('.');
  /* (a number under 0 that rounds to nothing has no sign) */
  if (sign && expo === undefined && !/[1-9]/.test(is + ds)) sign = '';
  while (ds.length > decMin && ds.endsWith('0')) ds = ds.slice(0, -1);
  if (is === '0' && intMin === 0) is = '';
  /* (? holds a digit's place with a space; not in a fraction, # ?/?) */
  const spaces = !bare.includes('/'), held = ip.replace(/[^0#?]/g, '');
  if (spaces && held.includes('?')) { if (is === '0') is = ''; is = held.slice(0, Math.max(0, held.length - is.length)).replace(/#/g, '').replace(/\?/g, ' ') + is; }
  else is = is.padStart(intMin, '0');
  /* words or signs between the digit places ("(000) 000-0000", "000-00-0000", "0 000") stay where they are, and the
     digits fill the places around them from the right (the first place takes any digits left over), as in Excel */
  const mid = expo === undefined && toks.slice(firstPh, lastPh + 1).some(t => t.lit !== undefined);
  if (ip.includes(',') && !mid) is = is.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (spaces) { const places = dp.replace(/[^0#?]/g, ''); for (let k = ds.length; k < places.length && places[k] === '?'; k++) ds += ' '; }
  let out = is + (mant.includes('.') ? `.${ds}` : '');
  if (mid) {
    const dot = toks.findIndex((t, k) => k >= firstPh && k <= lastPh && t.ph === '.'), intEnd = dot < 0 ? lastPh + 1 : dot;
    const isPlace = (t: { ph?: string }) => !!t.ph && /[0#?]/.test(t.ph), intToks = toks.slice(firstPh, intEnd), firstPlace = intToks.findIndex(isPlace);
    let left = [...is], whole = '';
    for (let k = intToks.length - 1; k >= 0; k--) {
      const t = intToks[k];
      if (t.lit !== undefined) whole = t.lit + whole;
      else if (isPlace(t)) { const take = k === firstPlace ? left.length : Math.min(1, left.length); whole = left.slice(left.length - take).join('') + whole; left = left.slice(0, left.length - take); }
    }
    let frac = '', rest = [...ds];
    if (dot >= 0) for (const t of toks.slice(dot + 1, lastPh + 1)) { if (t.lit !== undefined) frac += t.lit; else if (isPlace(t)) frac += rest.shift() ?? ''; }
    out = whole + (dot >= 0 ? `.${frac}` : '');
  }
  if (expo !== undefined) { const es = body.match(/E([+-])/)![1]; out += `E${e < 0 ? '-' : es === '+' ? '+' : ''}${String(Math.abs(e)).padStart(expo.length, '0')}`; }
  return sign + lits(0, firstPh) + out + lits(lastPh + 1 + tail, toks.length);
}

/** A number (not below 0) as a fraction, as Excel writes one: "# ?/?" (1.25 is 1 1/4), "# ??/??", "?/4" (1.3 is 5/4),
 *  "# ?/8". Without a whole part the fraction takes it all; a whole number shows the fraction's places as spaces. A ?
 *  holds a digit's place with a space (before the numerator, after the denominator), a 0 with a 0. */
function fraction(x: number, sec: string): string | undefined {
  const m = /^((?:"[^"]*"|\\.|[^#0?"\\])*?)(?:([#0?,]+)((?:\s|"[^"]*"|\\.)+))?([#0?]+)\/([#0?]+|[1-9]\d*)((?:"[^"]*"|\\.|[^#0?/"\\])*)$/.exec(sec);
  if (!m) return undefined;
  const [, pre, whole, sep, numP, denP, post] = m, lit = (s = '') => s.replace(/"([^"]*)"|\\(.)|_./g, (_a, q?: string, b?: string) => q ?? b ?? ' ').replace(/\*./g, '');
  const fixed = /^\d+$/.test(denP) ? Number(denP) : 0, maxQ = 10 ** Math.min(denP.length, 4) - 1;
  let w = whole ? Math.floor(x) : 0, r = x - w, p = 0, q = 1;
  if (fixed) { p = Math.round(r * fixed); q = fixed; }
  else { let best = Infinity; for (let k = 1; k <= maxQ; k++) { const n = Math.round(r * k), e = Math.abs(r - n / k); if (e < best - 1e-12) { best = e; p = n; q = k; } } }
  if (whole && p === q && !fixed) { w++; p = 0; }
  const pad = (s: string, ph: string, left: boolean) => { const need = ph.length - s.length; if (need <= 0) return s; const fill = [...ph.slice(left ? 0 : s.length, left ? need : undefined)].map(c => (c === '0' ? '0' : c === '?' ? ' ' : '')).join(''); return left ? fill + s : s + fill; };
  const wholeText = whole ? (w === 0 && !/0/.test(whole) && p !== 0 ? '' : whole.includes(',') ? String(w).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : String(w)) : '';
  const frac = whole && p === 0 && !fixed ? ' '.repeat(numP.length + 1 + denP.length) : `${pad(String(p), numP, true)}/${fixed ? denP : pad(String(q), denP, false)}`;
  const gap = whole ? (wholeText ? lit(sep) : ' '.repeat(lit(sep).length)) : '';
  return lit(pre) + wholeText + gap + frac + lit(post);
}

function formatDate(v: number, sec: string, lang: string): string {
  const names = namesIn(lang);
  /* (seconds shown with decimals: ss.000 is counted in thousandths, and the second is not rounded up) */
  const dec = Math.min(3, /s+\.(0+)/i.exec(sec)?.[1].length ?? 0), whole = Math.floor(v), count = Math.round((v - whole) * 86400 * 10 ** dec), over = count >= 86400 * 10 ** dec, day = over ? whole + 1 : whole, fine = over ? 0 : count, secs = Math.floor(fine / 10 ** dec), part = String(fine % 10 ** dec).padStart(dec, '0'), d = fromExcelDate(day);
  const Y = day === 60 || day === 0 ? 1900 : d.getUTCFullYear(), M = day === 60 ? 2 : day === 0 ? 1 : d.getUTCMonth() + 1, D = day === 60 ? 29 : day === 0 ? 0 : d.getUTCDate(), W = day === 0 ? 6 : (day + 6) % 7;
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
    if (/^m+$/.test(lk)) return lk.length === 1 ? String(M) : lk.length === 2 ? pad2(M) : lk.length === 3 ? names.mon[M - 1] : lk.length === 5 ? names.months[M - 1][0] : names.months[M - 1];
    if (/^d+$/.test(lk)) return lk.length === 1 ? String(D) : lk.length === 2 ? pad2(D) : lk.length === 3 ? names.day[W] : names.days[W];
    if (/^h+$/.test(lk)) { const h = ampm ? (H % 12 || 12) : H; return lk.length >= 2 ? pad2(h) : String(h); }
    if (/^s+$/.test(lk)) return lk.length >= 2 ? pad2(S) : String(S);
    if (/^\[h+\]$/.test(lk)) return String(day * 24 + H).padStart(lk.length - 2, '0');
    if (/^\[m+\]$/.test(lk)) return String((day * 24 + H) * 60 + MI).padStart(lk.length - 2, '0');
    if (/^\[s+\]$/.test(lk)) return String(Math.round(v * 86400)).padStart(lk.length - 2, '0');
    if (lk === 'am/pm') return H < 12 ? 'AM' : 'PM';
    if (lk === 'a/p') return H < 12 ? 'A' : 'P';
    if (/^\.0+$/.test(lk)) return `.${(dec ? part : '').padEnd(lk.length - 1, '0').slice(0, lk.length - 1)}`;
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

/** A formula with the inside of its brackets covered: a table's columns (Sales[Q1], [@Q2]) and another workbook's name
 *  ([Q1.xlsx]) are names, never cells. What was covered is given in order. */
function coverBrackets(f: string): { text: string; was: string[] } {
  const was: string[] = []; let text = '', i = 0;
  while (i < f.length) {
    const ch = f[i]; let j = i;
    if (ch === '"' || ch === "'") { for (j++; j < f.length; j++) if (f[j] === ch) { if (f[j + 1] !== ch) break; j++; } text += f.slice(i, j + 1); i = j + 1; continue; }
    if (ch === '[') {
      /* (within brackets an apostrophe takes the next sign as it is: Sales[Q1 '[net']]) */
      let depth = 0; for (; j < f.length; j++) { if (f[j] === "'") { j++; continue; } if (f[j] === '[') depth++; else if (f[j] === ']' && !--depth) break; }
      if (j < f.length) { was.push(f.slice(i, j + 1)); text += `[${'\u0001'.repeat(j - i - 1)}]`; i = j + 1; continue; }
    }
    text += ch; i++;
  }
  return { text, was };
}
/** Goes through the references in a formula (text in quotes is left alone) and puts back what `fn` gives for each: a
 *  changed reference, other text (#REF!), or nothing to leave it as it was. */
export function mapRefs(f: string, fn: (x: RefText) => RefText | string | undefined): string {
  const cover = f.includes('[') ? coverBrackets(f) : { text: f, was: [] };
  const out = cover.text.replace(REF_RX, (all: string, ...g: unknown[]) => {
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
      /* ([Other.xlsx]Data!A1 is another workbook's sheet, as '[Other.xlsx]My data'!A1 is: never this one's Data) */
      const book = src[at - 1] === ']' ? /\[[^[\]]*\]$/.exec(f.slice(0, at))?.[0] : undefined; if (book) sheet = book + sheet;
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
  let n = 0; return cover.was.length ? out.replace(/\[\u0001*\]/g, () => cover.was[n++]) : out;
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
const NEWER_FNS = new Set([
  /* (not worked out here, but written as they were read, or Excel would not know them again) */
  'WEBSERVICE', 'FILTERXML', 'FORECAST.ETS', 'FORECAST.ETS.CONFINT', 'FORECAST.ETS.SEASONALITY', 'FORECAST.ETS.STAT', 'FIELDVALUE', 'IMAGE', 'STOCKHISTORY', 'REGEXEXTRACT', 'REGEXREPLACE', 'REGEXTEST', 'GROUPBY', 'PIVOTBY', 'TRANSLATE', 'DETECTLANGUAGE',
  'CONCAT', 'TEXTJOIN', 'IFS', 'SWITCH', 'MAXIFS', 'MINIFS', 'XLOOKUP', 'XMATCH', 'IFNA', 'XOR', 'DAYS', 'ISOWEEKNUM', 'NUMBERVALUE', 'UNICHAR', 'UNICODE', 'SHEET', 'SHEETS', 'FORMULATEXT', 'ISFORMULA', 'ARABIC', 'BASE', 'DECIMAL', 'COT', 'COTH', 'CSC', 'CSCH', 'SEC', 'SECH', 'ACOT', 'ACOTH', 'COMBINA', 'PERMUTATIONA', 'PHI', 'GAUSS', 'GAMMA', 'BITAND', 'BITOR', 'BITXOR', 'BITLSHIFT', 'BITRSHIFT', 'STDEV.S', 'STDEV.P', 'VAR.S', 'VAR.P', 'MODE.SNGL', 'MODE.MULT', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE.INC', 'QUARTILE.EXC', 'RANK.EQ', 'RANK.AVG', 'NORM.DIST', 'NORM.INV', 'NORM.S.DIST', 'NORM.S.INV', 'T.DIST', 'T.DIST.2T', 'T.DIST.RT', 'T.INV', 'T.INV.2T', 'T.TEST', 'CEILING.MATH', 'CEILING.PRECISE', 'FLOOR.MATH', 'FLOOR.PRECISE', 'CONFIDENCE.NORM', 'CONFIDENCE.T', 'COVARIANCE.P', 'COVARIANCE.S', 'BINOM.DIST', 'BINOM.INV', 'EXPON.DIST', 'GAMMA.DIST', 'GAMMA.INV', 'GAMMALN.PRECISE', 'LOGNORM.DIST', 'LOGNORM.INV', 'POISSON.DIST', 'WEIBULL.DIST', 'CHISQ.DIST', 'CHISQ.DIST.RT', 'CHISQ.INV', 'CHISQ.INV.RT', 'CHISQ.TEST', 'F.DIST', 'F.DIST.RT', 'F.INV', 'F.INV.RT', 'F.TEST', 'SKEW.P', 'PERCENTRANK.INC', 'PERCENTRANK.EXC', 'AGGREGATE', 'ERF.PRECISE', 'ERFC.PRECISE', 'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'SEQUENCE', 'RANDARRAY', 'LET', 'TEXTBEFORE', 'TEXTAFTER', 'TEXTSPLIT', 'VSTACK', 'HSTACK', 'TOCOL', 'TOROW', 'CHOOSECOLS', 'CHOOSEROWS', 'TAKE', 'DROP', 'EXPAND', 'WRAPROWS', 'WRAPCOLS', 'LAMBDA', 'MAP', 'REDUCE', 'SCAN', 'BYROW', 'BYCOL', 'MAKEARRAY', 'ISOMITTED', 'ANCHORARRAY', 'SINGLE', 'RRI', 'PDURATION', 'BETA.DIST', 'BETA.INV', 'BINOM.DIST.RANGE', 'HYPGEOM.DIST', 'NEGBINOM.DIST', 'Z.TEST', 'IMCOSH', 'IMCOT', 'IMCSC', 'IMCSCH', 'IMSEC', 'IMSECH', 'IMSINH', 'IMTAN', 'FORECAST.LINEAR', 'MUNIT', 'ENCODEURL', 'ARRAYTOTEXT', 'VALUETOTEXT', 'PERCENTOF', 'TRIMRANGE']);
/** Of those, the ones written with a second prefix (_xlfn._xlws.SORT). */
const XLWS_FNS = new Set(['FILTER', 'SORT']);

/** A formula as the .xlsx format stores it: arguments separated by commas (the app also takes ;) and newer functions
 *  with their prefix. Text in quotes and quoted sheet names are left alone. */
export function toFileFormula(f: string): string {
  // @ in front of the whole formula is how a formula from before spilling shows: the file holds it without the @
  if (f.startsWith('@')) { f = f.slice(1); if (f.startsWith('(') && closeOf(f, 0) === f.length - 1) f = f.slice(1, -1); }
  // the names LET and LAMBDA give are written with a prefix too (_xlpm.x)
  const params = new Set<string>();
  try {
    const walk = (n: Node): void => {
      if (n.k === 'fn') {
        if (n.name === 'LET') n.args.forEach((a, i) => { if (i % 2 === 0 && i < n.args.length - 1 && a.k === 'nm') params.add(a.name); });
        if (n.name === 'LAMBDA') n.args.slice(0, -1).forEach(a => { if (a.k === 'nm') params.add(a.name); });
        n.args.forEach(walk);
      } else if (n.k === 'bin') { walk(n.a); walk(n.b); } else if (n.k === 'un') walk(n.a); else if (n.k === 'isect' || n.k === 'span') { walk(n.a); walk(n.b); } else if (n.k === 'union') n.of.forEach(walk); else if (n.k === 'call') { walk(n.f); n.args.forEach(walk); }
    };
    if (/LET|LAMBDA/i.test(f)) { let g = f; for (let k = 0; k < 10 && /\[[^[\]]*\]/.test(g); k++) g = g.replace(/\[[^[\]]*\]/g, '0'); walk(parse(g)); }
  } catch { /* not a formula that reads: written as it is */ }
  let out = '', braces = 0;
  const frames: { end: number; names: Set<string> }[] = [];
  /* where a _xlfn.SINGLE( opened for @ closes */
  const closes: number[] = [];
  for (let i = 0; i < f.length;) {
    while (closes.length && closes[closes.length - 1] <= i) { closes.pop(); out += ')'; }
    const ch = f[i];
    if (ch === '"' || ch === "'") { let j = i + 1; while (j < f.length) { if (f[j] === ch && f[j + 1] === ch) j += 2; else if (f[j] === ch) break; else j++; } out += f.slice(i, j + 1); i = j + 1; continue; }
    // a table's column in brackets (Table1[x], [@x]) is written as it is
    if (ch === '[') { let j = i, depth = 0; for (; j < f.length; j++) { if (f[j] === '[') depth++; else if (f[j] === ']' && --depth === 0) break; } out += f.slice(i, j + 1); i = j + 1; continue; }
    if (ch === '{') braces++; else if (ch === '}') braces = Math.max(0, braces - 1);
    if (ch === ';' && !braces) { out += ','; i++; continue; }
    // B2# is _xlfn.ANCHORARRAY(B2) in the file
    if (ch === '#' && !/[A-Za-z]/.test(f[i + 1] ?? '')) {
      const m = /((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?\$?[A-Za-z]{1,3}\$?\d+$/u.exec(out);
      if (m) { out = `${out.slice(0, m.index)}_xlfn.ANCHORARRAY(${m[0]})`; i++; continue; }
    }
    // @ inside a formula is _xlfn.SINGLE(…) round what it stands before: a reference, a name, a call or a bracket
    if (ch === '@') {
      if (f[i + 1] === '(') { out += '_xlfn.SINGLE'; i++; continue; }
      const m = /^((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?(?:\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?#?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}|\$?\d+:\$?\d+|[\p{L}_][\p{L}\p{N}_.]*)/u.exec(f.slice(i + 1));
      if (m) {
        let end = i + 1 + m[0].length;
        if (f[end] === '(') { const e2 = closeOf(f, end); if (e2 > 0) end = e2 + 1; }
        closes.push(end); out += '_xlfn.SINGLE('; i++; continue;
      }
    }
    const w = /^[\p{L}\p{N}_.$\\]+/u.exec(f.slice(i));
    if (w) {
      const u = w[0].toUpperCase(), call = /^\s*\(/.test(f.slice(i + w[0].length));
      while (frames.length && frames[frames.length - 1].end < i) frames.pop();
      /* the names a LET or LAMBDA gives count inside its brackets only (=LET(x,1,x)+x: the last x is the workbook's) */
      if (call && (u === 'LET' || u === 'LAMBDA') && !/[\p{L}\p{N}_.]/u.test(out.at(-1) ?? '')) {
        const open = f.indexOf('(', i + w[0].length), end = closeOf(f, open);
        if (end > 0) { const parts = topArgs(f.slice(open + 1, end)).map(a => a.trim().toUpperCase()); frames.push({ end, names: new Set(u === 'LET' ? parts.filter((_, k) => k % 2 === 0 && k < parts.length - 1) : parts.slice(0, -1)) }); }
      }
      // a name LET or LAMBDA gave (not a function of the same name called, nor a sheet's name before !)
      const param = params.has(u) && frames.some(fr => fr.names.has(u)) && !/[\p{L}\p{N}_.]/u.test(out.at(-1) ?? '') && f[i + w[0].length] !== '!' && !(call && knownFn(u));
      out += param ? `_xlpm.${w[0]}` : call && NEWER_FNS.has(u) ? `${XLWS_FNS.has(u) ? '_xlfn._xlws.' : '_xlfn.'}${w[0]}` : w[0];
      i += w[0].length; continue;
    }
    out += ch; i++;
  }
  while (closes.length) { closes.pop(); out += ')'; }
  return out;
}
/** A function's arguments as written, split at its own commas (or semicolons), not those in quotes or brackets. */
function topArgs(s: string): string[] {
  const out: string[] = []; let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' || ch === "'") { let j = i + 1; while (j < s.length) { if (s[j] === ch && s[j + 1] === ch) j += 2; else if (s[j] === ch) break; else j++; } i = j; continue; }
    if (ch === '(' || ch === '{' || ch === '[') depth++; else if (ch === ')' || ch === '}' || ch === ']') depth--;
    else if ((ch === ',' || ch === ';') && !depth) { out.push(s.slice(from, i)); from = i + 1; }
  }
  out.push(s.slice(from));
  return out;
}
/** Where the bracket opened at i closes (text in quotes skipped), or -1. */
function closeOf(f: string, i: number): number {
  let depth = 0;
  for (let j = i; j < f.length; j++) {
    const ch = f[j];
    if (ch === '"' || ch === "'") { j++; while (j < f.length && !(f[j] === ch && f[j + 1] !== ch)) j += f[j] === ch ? 2 : 1; continue; }
    if (ch === '(') depth++; else if (ch === ')' && --depth === 0) return j;
  }
  return -1;
}
/** A formula from an .xlsx file as it is typed: without the prefixes the file format adds (_xlfn.CONCAT is CONCAT). */
export const fromFileFormula = (f: string) => f
  .replace(/("(?:[^"]|"")*")|_xlfn\.ANCHORARRAY\(((?:'(?:[^']|'')+'!|[^()'",!]+!)?\$?[A-Za-z]{1,3}\$?\d+)\)/gi, (_m: string, s?: string, r?: string) => s ?? `${r}#`)
  .replace(/("(?:[^"]|"")*")|('(?:[^']|'')*')|_xlfn\.SINGLE\(/gi, (_m: string, s?: string, q?: string) => s ?? q ?? '@(')
  .replace(/("(?:[^"]|"")*")|('(?:[^']|'')*')|_xl(?:fn|ws|pm)\./gi, (_m: string, s?: string, q?: string) => s ?? q ?? '');

/** A cell as a chart takes it: the number itself, however the cell shows it; dates and words as shown. */
export const chartText = (v: Val, f?: NumFmt, cur?: string) => (typeof v === 'number' && f !== 'date' && f !== 'time' ? String(v) : show(v, f, cur));
/** A cell as a table of data takes it (Database, Visualization Studio): its $ or % kept, all its decimals ($0.125, not
 *  $0.13), and written one way in every language, so it reads back as the number it is. 15 digits at most, as in Excel. */
export function dataText(v: Val, f?: NumFmt, cur?: string): string {
  if (typeof v !== 'number' || (f !== 'number' && f !== 'currency' && f !== 'percent')) return show(v, f, cur);
  const n = Number((f === 'percent' ? v * 100 : v).toPrecision(15)), whole = String(Math.trunc(Math.abs(n))).length;
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: f === 'percent' ? 0 : 2, maximumFractionDigits: Math.max(2, Math.min(15, 15 - whole)) });
  return `${n < 0 ? '-' : ''}${f === 'currency' ? signFor(cur) : ''}${s}${f === 'percent' ? '%' : ''}`;
}
/** The sign an amount is written with: € for EUR; the code where a currency has no sign of its own ("SEK 5"). */
function signFor(cur?: string): string {
  if (!cur) return '$';
  let s = cur;
  try { s = new Intl.NumberFormat('en', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find(p => p.type === 'currency')?.value ?? cur; } catch { /* no such code */ }
  return /^\p{Sc}$/u.test(s) ? s : `${cur} `;
}
/* currency codes a value may carry before or after it ("CAD 5", "1 200 EUR"): add any that is missing here */
const CURRENCY_CODES = ['USD', 'CAD', 'AUD', 'NZD', 'EUR', 'GBP', 'CHF', 'JPY', 'CNY', 'RMB', 'HKD', 'SGD', 'INR', 'BDT', 'PKR', 'LKR', 'NPR', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'TRY', 'RUB', 'UAH', 'ZAR', 'NGN', 'KES', 'EGP', 'MAD', 'AED', 'SAR', 'QAR', 'ILS', 'KRW', 'TWD', 'THB', 'MYR', 'IDR', 'PHP', 'VND', 'MXN', 'BRL', 'ARS', 'CLP', 'COP', 'PEN'];
const CUR_HEAD = new RegExp(`^(?:(?:${CURRENCY_CODES.join('|')})\\s*|[A-Z]{0,2}\\p{Sc}\\s*)`, 'u');
const CUR_TAIL = new RegExp(`(?:\\s*\\p{Sc}|\\s+(?:${CURRENCY_CODES.join('|')}))$`, 'u');
/** A number however a cell or a shown value writes it: "1,234.5", "1.234,5", "1 234,5 €", "1'234", "(5)", "5-" (an
 *  accounting negative), "12%"; null when it is not one. A lone comma before three digits groups thousands ("1,234"),
 *  before any other count it is a decimal comma ("1,5"); `comma`: the values are written with a decimal comma, so a
 *  lone comma is always the decimal one and dots group thousands ("1.234" is a thousand and more). */
export function numberIn(v: string, comma = false): number | null {
  let s = v.trim();
  if (!s || s.length > 64) return null;
  if (/^[-+]?(\d+\.?\d*|\.\d+)e[-+]?\d+$/i.test(s)) { const n = Number(s); return Number.isFinite(n) ? n : null; }
  let neg = false, signs = 0;
  const par = /^\((.*)\)$/.exec(s); if (par) s = par[1].trim();
  const pct = /%$/.test(s); if (pct) s = s.slice(0, -1).trim();
  const sign = () => { const m = /^[-\u2212+]\s*/.exec(s); if (m) { signs++; if (m[0][0] !== '+') neg = !neg; s = s.slice(m[0].length); } };
  sign();
  s = s.replace(CUR_HEAD, '').replace(CUR_TAIL, '');
  sign();
  if (/[-\u2212]$/.test(s)) { signs++; neg = !neg; s = s.slice(0, -1).trim(); }
  if (signs > 1) return null;
  if (par) neg = true;
  s = s.replace(/(\d)[\s\u00a0\u202f'\u2019](?=\d)/g, '$1');
  if (!/^(\d[\d.,]*\d|\d|[.,]\d+)$/.test(s) || /[.,]{2}/.test(s)) return null;
  const dots = (s.match(/\./g) ?? []).length, commas = (s.match(/,/g) ?? []).length;
  /* thousands in threes (1,234,567), or the South Asian way (12,34,567) */
  const grouped = (int: string, sep: string) => !int.includes(sep) || (!/^0/.test(int) && new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`).test(int)) || (sep === ',' && /^[1-9]\d?(,\d{2})+,\d{3}$/.test(int));
  let body = s;
  if (dots && commas) {
    const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',', group = dec === '.' ? ',' : '.';
    const [int, frac, more] = s.split(dec);
    if (more !== undefined || !grouped(int, group)) return null;
    body = `${int.split(group).join('')}.${frac}`;
  } else if (commas === 1) body = comma || !/,\d{3}$/.test(s) || /^0,/.test(s) ? s.replace(',', '.') : s.replace(',', '');
  else if (commas > 1) { if (!grouped(s, ',')) return null; body = s.replace(/,/g, ''); }
  else if (dots > 1 || (comma && /^\d{1,3}(\.\d{3})+$/.test(s))) { if (!grouped(s, '.')) return null; body = s.replace(/\./g, ''); }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(body)) return null;
  const n = Number(body) / (pct ? 100 : 1);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}
/** A cell's text as a chart's number (see numberIn), with the comma read as the usual grouping one. */
export const chartNum = (v: string) => numberIn(v);
