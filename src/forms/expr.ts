// Formulas for form fields: calculated totals, and conditions for showing a field. A small language of its own, read
// and worked out here, never run as code, so a form cannot do anything but arithmetic and comparison:
//   Qty * Price            [Unit price] * 1.13        SUM(Line1, Line2, Line3)
//   IF(Total > 1000, Total * 0.05, 0)                ROUND(Subtotal * 0.13, 2)
// Field names with spaces go in square brackets (brackets inside a name are fine when they pair up: [form1[0].Qty[0]]). Numbers may be typed with a $ before them;
// a comma always separates a function's values (SUM(1,234) adds 1 and 234), so numbers in a formula have no thousands commas.
import { t } from '../i18n/i18n';

export type Node =
  | { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'ref'; name: string }
  | { t: 'un'; op: '-' | '+'; a: Node } | { t: 'bin'; op: string; a: Node; b: Node } | { t: 'call'; fn: string; args: Node[] };
type Tok = { k: 'num'; v: number } | { k: 'str'; v: string } | { k: 'id'; v: string } | { k: 'op'; v: string };

export class FormulaError extends Error {}

// the messages a formula's reader shows; made here because the reader below names its tokens t
const endsTooSoon = () => t('The formula ends too soon.');
const outOfPlace = (v: string | number) => t('"{v}" is out of place.', { v });

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    /* a $ before a number is only how it is written ($1.13 is 1.13) */
    if (c === '$' && /^\$\s?[0-9.]/.test(src.slice(i, i + 3))) { i++; continue; }
    if (/[0-9.]/.test(c)) { const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i)); if (!m) throw new FormulaError(t('Not a number at "{at}"', { at: src.slice(i, i + 8) })); out.push({ k: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
    if (c === '"') { const end = src.indexOf('"', i + 1); if (end < 0) throw new FormulaError(t('A text in quotes is not closed.')); out.push({ k: 'str', v: src.slice(i + 1, end) }); i = end + 1; continue; }
    if (c === '[') {
      // brackets inside a name pair up, so names forms from XML designers use (form1[0].Qty[0]) can be written
      let end = i + 1, depth = 1;
      for (; end < src.length; end++) { if (src[end] === '[') depth++; else if (src[end] === ']' && --depth === 0) break; }
      if (depth) throw new FormulaError(t('A [field name] is not closed.'));
      out.push({ k: 'id', v: src.slice(i + 1, end).trim() }); i = end + 1; continue;
    }
    if (/[A-Za-z_]/.test(c)) { const m = /^[A-Za-z_][\w.]*/.exec(src.slice(i))!; out.push({ k: 'id', v: m[0] }); i += m[0].length; continue; }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '<>', '!='].includes(two)) { out.push({ k: 'op', v: two === '!=' ? '<>' : two }); i += 2; continue; }
    if ('+-*/^(),<>=&%'.includes(c)) { out.push({ k: 'op', v: c }); i++; continue; }
    throw new FormulaError(t('"{c}" cannot be used in a formula.', { c }));
  }
  return out;
}

const FNS = new Set(['SUM', 'AVG', 'AVERAGE', 'MIN', 'MAX', 'ROUND', 'ABS', 'IF', 'AND', 'OR', 'NOT', 'COUNT', 'PRODUCT']);
const expected = (v: string) => t('Expected "{v}".', { v });
const notAFunction = (name: string) => t('{name} is not a formula function. These are: {list}.', { name, list: [...FNS].join(', ') });

/** Reads a formula. Throws FormulaError with a plain message when it cannot. */
export function parse(src: string): Node {
  const toks = lex(src);
  let p = 0;
  const peek = () => toks[p], eat = (v?: string) => { const t = toks[p]; if (!t || (v !== undefined && !(t.k === 'op' && t.v === v))) throw new FormulaError(v ? expected(v) : endsTooSoon()); p++; return t; };
  const isOp = (v: string) => peek()?.k === 'op' && (peek() as { v: string }).v === v;
  const compare = (): Node => {
    let a = concat();
    while (peek()?.k === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes((peek() as { v: string }).v)) { const op = (eat() as { v: string }).v; a = { t: 'bin', op, a, b: concat() }; }
    return a;
  };
  const concat = (): Node => { let a = add(); while (isOp('&')) { eat(); a = { t: 'bin', op: '&', a, b: add() }; } return a; };
  const add = (): Node => { let a = mul(); while (isOp('+') || isOp('-')) { const op = (eat() as { v: string }).v; a = { t: 'bin', op, a, b: mul() }; } return a; };
  const mul = (): Node => { let a = pow(); while (isOp('*') || isOp('/')) { const op = (eat() as { v: string }).v; a = { t: 'bin', op, a, b: pow() }; } return a; };
  /* (left to right, as in spreadsheets: 2^3^2 is 64) */
  const pow = (): Node => { let a = unary(); while (isOp('^')) { eat(); a = { t: 'bin', op: '^', a, b: unary() }; } return a; };
  const unary = (): Node => { if (isOp('-') || isOp('+')) { const op = (eat() as { v: string }).v as '-' | '+'; return { t: 'un', op, a: unary() }; } return postfix(); };
  const postfix = (): Node => { const a = atom(); if (isOp('%')) { eat(); return { t: 'bin', op: '/', a, b: { t: 'num', v: 100 } }; } return a; };
  const atom = (): Node => {
    const t = peek(); if (!t) throw new FormulaError(endsTooSoon());
    if (t.k === 'num') { p++; return { t: 'num', v: t.v }; }
    if (t.k === 'str') { p++; return { t: 'str', v: t.v }; }
    if (t.k === 'op' && t.v === '(') { p++; const e = compare(); eat(')'); return e; }
    if (t.k === 'id') {
      p++;
      if (isOp('(')) {
        const fn = t.v.toUpperCase();
        if (!FNS.has(fn)) throw new FormulaError(notAFunction(t.v));
        eat('('); const args: Node[] = [];
        if (!isOp(')')) { args.push(compare()); while (isOp(',')) { eat(); args.push(compare()); } }
        eat(')');
        return { t: 'call', fn, args };
      }
      if (/^(true|false)$/i.test(t.v)) return { t: 'num', v: /^true$/i.test(t.v) ? 1 : 0 };
      return { t: 'ref', name: t.v };
    }
    throw new FormulaError(outOfPlace((t as { v: string }).v));
  };
  const e = compare();
  if (p < toks.length) throw new FormulaError(outOfPlace((toks[p] as { v: string | number }).v));
  return e;
}

/** A formula with a field's new name wherever it read the old one (any case; text in quotes is left alone). */
export function renameRef(src: string, from: string, to: string): string {
  const plain = /^[A-Za-z_][\w.]*$/.test(to) && !/^(true|false)$/i.test(to);
  let out = '';
  for (let i = 0; i < src.length;) {
    let j = i + 1, name: string | null = null;
    if (src[i] === '"') { j = src.indexOf('"', i + 1) + 1 || src.length; }
    else if (src[i] === '[') { let d = 1; for (; j < src.length && d; j++) { if (src[j] === '[') d++; else if (src[j] === ']') d--; } name = src.slice(i + 1, j - 1).trim(); }
    else if (/[A-Za-z_]/.test(src[i])) { j = i + /^[\w.]+/.exec(src.slice(i))![0].length; if (!/^\s*\(/.test(src.slice(j))) name = src.slice(i, j); }
    else if (/[0-9.]/.test(src[i])) j = i + /^[\w.]+/.exec(src.slice(i))![0].length;
    out += name !== null && name.toLowerCase() === from.toLowerCase() ? (plain ? to : `[${to}]`) : src.slice(i, j);
    i = j;
  }
  return out;
}

/** The field names a formula reads. */
export function refs(n: Node, out = new Set<string>()): Set<string> {
  if (n.t === 'ref') out.add(n.name);
  else if (n.t === 'un') refs(n.a, out);
  else if (n.t === 'bin') { refs(n.a, out); refs(n.b, out); }
  else if (n.t === 'call') n.args.forEach(a => refs(a, out));
  return out;
}

/** A number as people type it, or null when the text is not one: $1,234.56, 1.234,56 and 1 234,56 (a decimal comma),
 *  (12) or 12- for -12, 5% for 0.05, 1'234 and 1,23,456 grouped. With both marks the last one is the decimal point; a lone comma is a thousands mark only
 *  before groups of three digits (1,234). Only plain decimal digits count: 0x10, 1e3 and Infinity are text. */
export const parseNum = (v: string | number): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  /* (apostrophes group thousands too, as in 1'234.56) */
  let t = String(v).replace(/[$€£¥\s  '\u2019]/g, '').replace(/^\((.*)\)$/, '-$1');
  /* an accounting negative with its minus after it (1.234,56-) */
  if (/^[^+-].*-$/.test(t)) t = `-${t.slice(0, -1)}`;
  const pct = t.endsWith('%');
  if (pct) t = t.slice(0, -1);
  const dot = t.lastIndexOf('.'), comma = t.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) {
    // the marks must make sense: thousands marks of one kind, then a single decimal mark of the other
    if (comma > dot ? !/^[+-]?\d{1,3}(\.\d{3})*,\d*$/.test(t) : !/^[+-]?(\d{1,3}(,\d{3})*|\d{1,2}(,\d{2})+,\d{3})\.\d*$/.test(t)) return null;
    t = comma > dot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  }
  else if (comma >= 0) t = /^[+-]?(?!0+,)(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})+,\d{3})$/.test(t) ? t.replace(/,/g, '') : /^[^,]*,[^,]*$/.test(t) ? t.replace(',', '.') : '';
  else if (/^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(t)) t = t.replace(/\./g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const n = Number(t) / (pct ? 100 : 1);
  return Number.isFinite(n) ? n : null;
};

/** A typed answer as a number: "$1,250.50" is 1250.5; empty or text is 0. */
export const toNum = (v: string | number) => parseNum(v) ?? 0;

/** Whether a value counts as true in IF, AND, OR, NOT and "show when": a number other than 0, or any text other than
 *  no, off and false. A ticked box holds "yes", so it is true. */
export const truthy = (v: string | number) => {
  const n = parseNum(v);
  if (n !== null) return n !== 0;
  const s = String(v).trim().toLowerCase();
  return s !== '' && !['no', 'off', 'false'].includes(s);
};

/** A division by zero is an error for that field (shown as such), not a quiet 0 that looks like a real answer. */
const divZero = (): never => { throw new FormulaError(t('Divides by zero.')); };

/** To 15 digits, as Excel compares: 0.1 + 0.2 is 0.3. */
const tidy = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(15)) : x);
export function evaluate(n: Node, get: (name: string) => string): number | string {
  const num = (x: Node) => toNum(evaluate(x, get));
  switch (n.t) {
    case 'num': return n.v;
    case 'str': return n.v;
    case 'ref': return get(n.name);
    case 'un': return n.op === '-' ? -num(n.a) : num(n.a);
    case 'bin': {
      if (n.op === '&') return `${evaluate(n.a, get)}${evaluate(n.b, get)}`;
      if (['=', '<>', '<', '>', '<=', '>='].includes(n.op)) {
        const a = evaluate(n.a, get), b = evaluate(n.b, get);
        // numbers compare as numbers (an empty field is 0 next to a number, as in spreadsheets); otherwise as text,
        // ignoring case
        const isNum = (x: string | number) => parseNum(x) !== null, empty = (x: string | number) => String(x).trim() === '';
        const numeric = [a, b].every(x => isNum(x) || empty(x)) && [a, b].some(isNum);
        const [x, y] = numeric ? [tidy(toNum(a)), tidy(toNum(b))] : [String(a).trim().toLowerCase(), String(b).trim().toLowerCase()];
        const r = n.op === '=' ? x === y : n.op === '<>' ? x !== y : n.op === '<' ? x < y : n.op === '>' ? x > y : n.op === '<=' ? x <= y : x >= y;
        return r ? 1 : 0;
      }
      const a = num(n.a), b = num(n.b);
      return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : n.op === '/' ? (b === 0 ? divZero() : a / b) : a ** b;
    }
    case 'call': {
      const vs = () => n.args.map(num);
      /* the values that are numbers: text, and a field left empty, are not counted in an average, a minimum or a
         maximum, as in spreadsheets (AVG(10, "x") is 10) */
      const nums = () => n.args.map(a => parseNum(evaluate(a, get))).filter((x): x is number => x !== null);
      switch (n.fn) {
        case 'SUM': return vs().reduce((s, x) => s + x, 0);
        case 'PRODUCT': { const v = nums(); return v.length ? v.reduce((s, x) => s * x, 1) : 0; }
        case 'AVG': case 'AVERAGE': { const v = nums(); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0; }
        /* of nothing (no values given) the answer is 0, not Infinity */
        case 'MIN': { const v = nums(); return v.length ? Math.min(...v) : 0; }
        case 'MAX': { const v = nums(); return v.length ? Math.max(...v) : 0; }
        case 'COUNT': return n.args.filter(a => String(evaluate(a, get)).trim() !== '').length;
        case 'ROUND': {
          // halves away from zero, on the decimal value people see: 1.005 is 1.01 (not the 1.00499... the computer
          // holds), -2.5 is -3; negative places round to tens, hundreds..., as in spreadsheets
          // past 15 places a number has no more digits to round (a double holds about 15), so it stays as it is
          const [x, d = 0] = vs(), places = Math.round(d);
          if (places > 15) return x;
          // negative places divide (by 10, 100…) so the size of the step stays exact: ROUND(x, -15) is whole quadrillions
          if (places < 0) { const k = 10 ** Math.min(308, -places); return Math.sign(x) * Math.round(Number((Math.abs(x) / k).toPrecision(15))) * k; }
          const k = 10 ** places;
          return Math.sign(x) * Math.round(Number((Math.abs(x) * k).toPrecision(15))) / k;
        }
        case 'ABS': return Math.abs(vs()[0] ?? 0);
        case 'IF': if (!n.args.length || (!n.args[1] && truthy(evaluate(n.args[0], get)))) throw new FormulaError(t('IF needs a condition and an answer, as in IF(Total > 100, 5, 0).'));
          return truthy(evaluate(n.args[0], get)) ? evaluate(n.args[1], get) : (n.args[2] ? evaluate(n.args[2], get) : '');
        case 'AND': return n.args.every(a => truthy(evaluate(a, get))) ? 1 : 0;
        case 'OR': return n.args.some(a => truthy(evaluate(a, get))) ? 1 : 0;
        case 'NOT': return n.args[0] && truthy(evaluate(n.args[0], get)) ? 0 : 1;
      }
    }
  }
  return 0;
}

/** Works out every calculated field, in an order where each one's inputs come first. A loop (A uses B, B uses A)
 *  is reported, not run. */
/** Limits for formulas that come inside a PDF from anyone: enough for any real form, small enough that a crafted file
 *  cannot freeze the app or run it out of stack. */
export const LIMITS = { formulas: 500, length: 2000 };

export function calculate(formulas: Record<string, string>, values: Record<string, string>): { values: Record<string, string>; errors: Record<string, string> } {
  const out = { ...values }, errors: Record<string, string> = {}, trees = new Map<string, Node>();
  for (const [n, [f, src]] of Object.entries(formulas).entries()) {
    if (n >= LIMITS.formulas) { errors[f] = t('Not worked out: this form has more than {n} formulas.', { n: LIMITS.formulas }); continue; }
    if (src.length > LIMITS.length) { errors[f] = t('Too long to work out (over {n} characters).', { n: LIMITS.length }); continue; }
    /* very deep brackets run the parser out of stack; that is an error for this field, not a crash */
    try { trees.set(f, parse(src)); } catch (e) { errors[f] = e instanceof RangeError ? t('Too deeply nested to work out.') : (e as Error).message; }
  }
  // names are matched ignoring case, as values are, so [total] waits for the field Total to be worked out
  const formulaOf = new Map([...trees.keys()].map(k => [k.toLowerCase(), k]));
  const order: string[] = [], state = new Map<string, 1 | 2>();
  const visit = (name: string, path: string[]) => {
    const f = trees.has(name) ? name : formulaOf.get(name.toLowerCase()) ?? name;
    if (state.get(f) === 2 || !trees.has(f)) return;
    if (state.get(f) === 1) {
      /* every field in the loop is reported, not only the one it came back to: the others would be worked out from
         an empty value and look right */
      const ring = [...path.slice(path.indexOf(f)), f], said = t('Goes round in a loop: {path}.', { path: [...path, f].join(' → ') });
      for (const g of ring) errors[g] ??= said;
      return;
    }
    state.set(f, 1);
    for (const r of refs(trees.get(f)!)) visit(r, [...path, f]);
    state.set(f, 2); order.push(f);
  };
  for (const f of trees.keys()) visit(f, []);
  const lower = new Map([...Object.keys(out), ...trees.keys()].map(k => [k.toLowerCase(), k]));
  const get = (name: string) => out[name] ?? out[lower.get(name.toLowerCase()) ?? ''] ?? '';
  for (const f of order) {
    if (errors[f]) continue;
    /* a field that uses one that could not be worked out has no answer either (its mistake is said again here) */
    const bad = [...refs(trees.get(f)!)].map(r => (trees.has(r) ? r : formulaOf.get(r.toLowerCase()) ?? r)).find(r => errors[r]);
    if (bad) { errors[f] = errors[bad]; out[f] = ''; continue; }
    let v: number | string;
    try { v = evaluate(trees.get(f)!, get); } catch (e) { errors[f] = (e as Error).message; out[f] = ''; continue; }
    /* (a number too large to write, or none at all, is not an answer) */
    if (typeof v === 'number' && !Number.isFinite(v)) { errors[f] = t('The result is not a number that can be written.'); out[f] = ''; continue; }
    /* written in plain digits: 2^70 as 1180591620717411303424, never 1.18e+21, which the next formula reads as text (0) */
    out[f] = typeof v === 'number' ? ((Math.abs(v) < 1e15 ? Math.round(v * 1e6) / 1e6 : v) || 0).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 6 }) : v;
  }
  return { values: out, errors };
}
