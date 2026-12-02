// Spreadsheet formulas: =A1+B2*3, =SUM(A1:A10), =IF(B2>0,"yes","no"), =VLOOKUP(…), =Sheet2!C4 …
// A small parser and evaluator; the functions themselves come from formula.js (MIT), which
// follows Excel's behaviour for several hundred functions.
import * as F from '@formulajs/formulajs';

export type Val = number | string | boolean | null | Err;
export class Err { constructor(public code: string) {} toString() { return this.code; } }
export const ERR = { div: new Err('#DIV/0!'), name: new Err('#NAME?'), ref: new Err('#REF!'), val: new Err('#VALUE!'), circ: new Err('#CIRC!'), na: new Err('#N/A'), num: new Err('#NUM!') };

export interface Book {
  /** raw input of a cell (formula text starts with "=") */
  raw(sheet: string, r: number, c: number): string;
  sheets(): string[];
  /** How far a sheet's cells reach, for whole-column and whole-row ranges (A:A, 2:2); 2000 × 200 when not given. */
  extent?(sheet: string): { rows: number; cols: number };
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

// ---------------------------------------------------------------- tokens and parser
type Tok = { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'ref'; v: string; sheet?: string; sheet2?: string } | { t: 'name'; v: string } | { t: 'op'; v: string } | { t: 'bool'; v: boolean } | { t: 'err'; v: string };
function lex(s: string): Tok[] {
  const out: Tok[] = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"') { let j = i + 1, v = ''; while (j < s.length) { if (s[j] === '"' && s[j + 1] === '"') { v += '"'; j += 2; } else if (s[j] === '"') break; else v += s[j++]; } if (j >= s.length) throw ERR.val; out.push({ t: 'str', v }); i = j + 1; continue; }
    if (/[0-9.]/.test(c)) { const m = /^(\d+(?:\.\d*)?|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i))!; out.push({ t: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
    if (c === '#') { const m = /^#[A-Z0-9/]+[!?]?/.exec(s.slice(i)); out.push({ t: 'err', v: m?.[0] ?? '#VALUE!' }); i += m?.[0].length ?? 1; continue; }
    const two = s.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '<>') { out.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/^&=<>(),:%;'.includes(c)) { out.push({ t: 'op', v: c === ';' ? ',' : c }); i++; continue; }
    // a range through several sheets: Jan:Mar!B2 or 'Q1 a':'Q1 c'!B2 (the same cells on each sheet from the first to the last)
    const d3 = /^(?:'((?:[^']|''){1,62})'|([A-Za-z_][\w.]*)):(?:'((?:[^']|''){1,62})'|([A-Za-z_][\w.]*))!(\$?[A-Za-z]{1,3}\$?\d+)/.exec(s.slice(i));
    if (d3) { out.push({ t: 'ref', v: d3[5], sheet: (d3[1] ?? d3[2]).replace(/''/g, "'"), sheet2: (d3[3] ?? d3[4]).replace(/''/g, "'") }); i += d3[0].length; continue; }
    // sheet-qualified reference: 'My sheet'!A1 or Sheet2!A1
    let m = /^'((?:[^']|''){1,62})'!(\$?[A-Za-z]{1,3}\$?\d+)/.exec(s.slice(i)) ?? /^([A-Za-z_][\w.]*)!(\$?[A-Za-z]{1,3}\$?\d+)/.exec(s.slice(i));
    if (m) { out.push({ t: 'ref', v: m[2], sheet: m[1].replace(/''/g, "'") }); i += m[0].length; continue; }
    m = /^\$?[A-Za-z]{1,3}\$?\d+(?![\w(])/.exec(s.slice(i));
    if (m) { out.push({ t: 'ref', v: m[0] }); i += m[0].length; continue; }
    m = /^[A-Za-z_][\w.]*/.exec(s.slice(i));
    if (m) { const u = m[0].toUpperCase(); out.push(u === 'TRUE' || u === 'FALSE' ? { t: 'bool', v: u === 'TRUE' } : { t: 'name', v: u }); i += m[0].length; continue; }
    throw ERR.val;
  }
  return out;
}

type Node = { k: 'lit'; v: Val } | { k: 'ref'; r: number; c: number; sheet?: string } | { k: 'range'; a: { r: number; c: number }; b: { r: number; c: number }; sheet?: string; sheet2?: string; whole?: 'col' | 'row' } | { k: 'nm'; name: string } | { k: 'fn'; name: string; args: Node[] } | { k: 'bin'; op: string; a: Node; b: Node } | { k: 'un'; op: string; a: Node };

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
      a = { k: 'bin', op: tk.v, a, b: expr(prec[tk.v] + (tk.v === '^' ? 0 : 1)) };
    }
  };
  const unary = (): Node => {
    if (isOp('-') || isOp('+')) { const op = (next() as { v: string }).v; return { k: 'un', op, a: unary() }; }
    let a = primary();
    while (isOp('%')) { next(); a = { k: 'bin', op: '/', a, b: { k: 'lit', v: 100 } }; }
    return a;
  };
  const primary = (): Node => {
    const tk = next();
    if (!tk) throw ERR.val;
    // whole rows (2:5) and whole columns (A:C, as names to the reader)
    const colNo = (x: string) => [...x.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    if (tk.t === 'num' && Number.isInteger(tk.v) && (tk.v as number) >= 1 && isOp(':')) { const save = i; next(); const e = next(); if (e?.t === 'num' && Number.isInteger(e.v) && (e.v as number) >= 1) return { k: 'range', a: { r: (tk.v as number) - 1, c: 0 }, b: { r: (e.v as number) - 1, c: 0 }, whole: 'row' }; i = save; }
    if (tk.t === 'name' && /^[A-Z]{1,3}$/i.test(tk.v) && isOp(':')) { const save = i; next(); const e = next(); if (e?.t === 'name' && /^[A-Z]{1,3}$/i.test(e.v)) return { k: 'range', a: { r: 0, c: colNo(tk.v) }, b: { r: 0, c: colNo(e.v) }, whole: 'col' }; i = save; }
    if (tk.t === 'num' || tk.t === 'str' || tk.t === 'bool') return { k: 'lit', v: tk.v };
    if (tk.t === 'err') return { k: 'lit', v: new Err(tk.v) };
    if (tk.t === 'ref') {
      const a = parseRef(tk.v);
      if (!a) throw ERR.ref;
      if (isOp(':')) { next(); const e = next(); const b = e?.t === 'ref' ? parseRef(e.v) : null; if (!b) throw ERR.ref; return { k: 'range', a, b, sheet: tk.sheet, sheet2: tk.sheet2 }; }
      if (tk.sheet2) return { k: 'range', a, b: a, sheet: tk.sheet, sheet2: tk.sheet2 };
      return { k: 'ref', ...a, sheet: tk.sheet };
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
const num = (v: Val): number | Err => (v instanceof Err ? v : v === null || v === '' ? 0 : typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'number' ? v : Number.isFinite(Number(v)) ? Number(v) : ERR.val);
const str = (v: Val) => (v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v));

/** Turns a cell's raw text into a value: numbers, booleans, percentages, otherwise text. */
export function literal(raw: string): Val {
  const t = raw.trim();
  if (t === '') return null;
  if (/^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(t) || /^-?\.\d+$/.test(t)) return Number(t.replace(/,/g, ''));
  if (/^-?(\d+\.?\d*|\.\d+)e[+-]?\d+$/i.test(t) && Number.isFinite(Number(t))) return Number(t);
  if (/^-?\d+(\.\d+)?%$/.test(t)) return Number(t.slice(0, -1)) / 100;
  if (/^(true|false)$/i.test(t)) return /^true$/i.test(t);
  // an error value as Excel writes it (a cell kept from an .xlsx: #DIV/0!) is that error, so formulas pass it on
  const err = Object.values(ERR).find(e => e.code === t.toUpperCase()); if (err) return err;
  // a typed date (2024-01-31, or with a time) is a date: a day number, as in Excel, so =A1+1 is the next day
  const d = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
  if (d) {
    const [y, mo, da, h = '0', mi = '0', se = '0'] = d.slice(1).map(x => x ?? '0');
    const ms = Date.UTC(+y, +mo - 1, +da, +h, +mi, +se), back = new Date(ms);
    if (back.getUTCMonth() === +mo - 1 && back.getUTCDate() === +da) { const n = (ms - Date.UTC(1899, 11, 30)) / 86400000; return n < 61 ? n - 1 : n; }
  }
  return raw;
}

/** Functions that take errors in their ranges as they are (they count them, or ask about them). */
const ERROR_OK = new Set(['ISERROR', 'ISERR', 'ISNA', 'IFNA', 'IFERROR', 'ERROR.TYPE', 'COUNT', 'COUNTA', 'COUNTBLANK', 'COUNTIF', 'COUNTIFS', 'ROWS', 'COLUMNS', 'AGGREGATE']);

/** The most cells one range may cover. */
export const MAX_RANGE_CELLS = 2_000_000;

export class Calc {
  private cache = new Map<string, Val>();
  private busy = new Set<string>();
  /** names being worked out (a name that stands for itself is an error, not a hang) and their parsed forms */
  private naming = new Set<string>();
  private parsed = new Map<string, Node | Err>();
  constructor(private book: Book) {}
  reset() { this.cache.clear(); }

  value(sheet: string, r: number, c: number): Val {
    const key = `${sheet}!${r},${c}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    if (this.busy.has(key)) return ERR.circ;
    const raw = this.book.raw(sheet, r, c);
    // a cell formatted as Text shows what was typed, even =A1 (as in Excel): imported text that starts with = is
    // kept this way so it is never run as a formula
    const text = raw !== '' && !!this.book.text?.(sheet, r, c);
    if (text || !raw.startsWith('=') || raw.length < 2) { const v = text ? raw : literal(raw); this.cache.set(key, v); return v; }
    this.busy.add(key);
    let v: Val;
    try {
      let n = this.parsed.get(raw);
      if (!n) { try { n = parse(raw.slice(1)); } catch (e) { n = e instanceof Err ? e : ERR.val; } this.parsed.set(raw, n); }
      v = n instanceof Err ? n : this.eval(n, sheet);
      if (Array.isArray(v)) v = this.one(v as Val[][], n as Node, sheet, r, c);
    } catch (e) { v = e instanceof Err ? e : ERR.val; }
    this.busy.delete(key);
    this.cache.set(key, v);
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

  private range(n: Extract<Node, { k: 'range' }>, sheet: string): Val[][] {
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
    if (n.whole) { const ext = this.book.extent?.(s) ?? { rows: 2000, cols: 200 }; n = n.whole === 'col' ? { ...n, a: { r: 0, c: n.a.c }, b: { r: Math.max(0, ext.rows - 1), c: n.b.c } } : { ...n, a: { r: n.a.r, c: 0 }, b: { r: n.b.r, c: Math.max(0, ext.cols - 1) } }; }
    // a range so big that reading it would freeze the app (=SUM(A1:XFD1048576)) is refused; real sheets in PDFBrick are
    // far smaller than this
    if ((Math.abs(n.a.r - n.b.r) + 1) * (Math.abs(n.a.c - n.b.c) + 1) > MAX_RANGE_CELLS) throw ERR.num;
    const out: Val[][] = [];
    for (let r = Math.min(n.a.r, n.b.r); r <= Math.max(n.a.r, n.b.r); r++) { const row: Val[] = []; for (let c = Math.min(n.a.c, n.b.c); c <= Math.max(n.a.c, n.b.c); c++) row.push(this.value(s, r, c)); out.push(row); }
    return out;
  }

  private eval(n: Node, sheet: string): Val {
    switch (n.k) {
      case 'lit': return n.v;
      case 'ref': { const s = this.sheetName(n.sheet, sheet); if (s === null) return ERR.ref; return this.value(s, n.r, n.c); }
      case 'range': return this.range(n, sheet) as unknown as Val;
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
      case 'fn': {
        if (n.name === 'IF') {
          const c = this.eval(n.args[0], sheet); if (c instanceof Err) return c;
          // as Excel: text "TRUE"/"FALSE" counts as the truth value, other text is #VALUE!
          let t: boolean;
          if (typeof c === 'string') { if (/^true$/i.test(c.trim())) t = true; else if (/^false$/i.test(c.trim())) t = false; else if (c === '') t = false; else return ERR.val; }
          else t = !!c && c !== 0;
          return this.eval(n.args[t ? 1 : 2] ?? { k: 'lit', v: false }, sheet);
        }
        if (n.name === 'IFERROR') { const v = this.eval(n.args[0], sheet); return v instanceof Err ? this.eval(n.args[1] ?? { k: 'lit', v: '' }, sheet) : v; }
        const fn = (F as unknown as Record<string, unknown>)[n.name] ?? (F as unknown as Record<string, Record<string, unknown>>)[n.name.split('.')[0]]?.[n.name.split('.')[1]];
        if (typeof fn !== 'function') return ERR.name;
        const args = n.args.map(a => { const v = this.eval(a, sheet); return v instanceof Err ? v : v; });
        // an error inside a range counts too (=SUM over a #DIV/0! cell is #DIV/0!, and a sum over itself is circular),
        // except for the functions made to look at errors or to count
        const inRange = ERROR_OK.has(n.name) ? undefined : args.find(a => Array.isArray(a)) && (args.flat(2) as unknown[]).find(v => v instanceof Err);
        const bad = args.find(a => a instanceof Err) ?? inRange;
        if (bad && !['ISERROR', 'ISERR', 'ISNA', 'IFNA', 'ERROR.TYPE'].includes(n.name)) return bad as Err;
        try {
          const r = (fn as (...a: unknown[]) => unknown)(...args.map(a => (a instanceof Err ? new Error(a.code) : a)));
          if (r instanceof Error) return new Err(r.message?.startsWith('#') ? r.message : '#VALUE!');
          if (r instanceof Date) return excelDate(r);
          if (typeof r === 'number' && !Number.isFinite(r)) return ERR.num;
          return (r as Val) ?? null;
        } catch { return ERR.val; }
      }
    }
  }
}

/** Functions whose answer is a date. */
const DATE_FNS = new Set(['DATE', 'TODAY', 'NOW', 'EDATE', 'EOMONTH', 'DATEVALUE', 'WORKDAY', 'WORKDAY.INTL']);

/** Dates are numbers of days as in Excel: 1 is 1900-01-01. Excel counts a 29 February 1900 that never was (serial 60),
 *  so serials before 1 March 1900 sit one day later than a plain day count from 1899-12-30. */
export const excelDate = (d: Date) => { const n = (d.getTime() - Date.UTC(1899, 11, 30)) / 86400000 - d.getTimezoneOffset() / 1440; return n < 61 ? n - 1 : n; };
export const fromExcelDate = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.round((n < 60 ? n + 1 : n) * 86400000));

export type NumFmt = 'general' | 'number' | 'currency' | 'percent' | 'date' | 'text';
/** cur: the currency's ISO code for 'currency' cells (a receipt in euros shows €); none means the app's default. */
/** The format a cell shows in: its own, or a date for a typed date (2024-01-31) whose format is still General. */
export const cellFmt = (raw: unknown, fmt?: NumFmt): NumFmt | undefined =>
  (!fmt || fmt === 'general') && typeof raw === 'string' && /^\s*\d{4}-\d{2}-\d{2}([ T]\d{1,2}:\d{2}(:\d{2})?)?\s*$/.test(raw) ? 'date' : fmt;

export function show(v: Val, fmt: NumFmt = 'general', cur?: string): string {
  if (v instanceof Err) return v.code;
  if (v === null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') {
    if (fmt === 'number') return v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (fmt === 'currency') { try { return v.toLocaleString(undefined, { style: 'currency', currency: cur || 'CAD', currencyDisplay: 'narrowSymbol' }); } catch { return v.toLocaleString(undefined, { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol' }); } }
    if (fmt === 'percent') return `${(v * 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
    // a day number before 1900 or after the year 9999 is no date: it shows #####, as in Excel, rather than breaking
    if (fmt === 'date') { const d = fromExcelDate(v); return v >= 0 && v < 2_958_466 && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '#####'; }
    // a very small number shows in E notation, not as 0
    if (!Number.isInteger(v) && v !== 0 && Math.abs(v) < 1e-9) return v.toExponential(2).toUpperCase();
    return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e10) / 1e10);
  }
  return v;
}
