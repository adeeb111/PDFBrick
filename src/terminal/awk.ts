// awk for the Terminal: patterns and actions, BEGIN and END, fields ($0 $1 … $NF), NR NF FNR FS OFS RS ORS, -F and -v,
// variables and arrays (for (k in a), delete, in), if/else, while, do, for, next, exit, print and printf (with > file,
// >> file and > "/dev/stderr"), the usual operators with ~ and !~, RS as a character or a regular expression, no
// getline and no print | "command" (both are reported, not skipped), and the string and number functions people reach for:
// length substr index split sub gsub match sprintf tolower toupper int sqrt exp log sin cos atan2 rand srand.

import { posixRe } from './parse';

export class AwkError extends Error {}
/** A regular expression as awk reads it ([[:alpha:]], \< and \>: parse.ts posixRe). */
const RX = (s: string, flags = '') => new RegExp(posixRe(s), flags);
type V = string | number;
type N =
  | { k: 'num'; v: number } | { k: 'str'; v: string } | { k: 're'; v: string }
  | { k: 'var'; n: string } | { k: 'field'; e: N } | { k: 'idx'; n: string; i: N[] }
  | { k: 'bin'; op: string; a: N; b: N } | { k: 'un'; op: string; a: N } | { k: 'post'; op: string; a: N } | { k: 'pre'; op: string; a: N }
  | { k: 'assign'; op: string; a: N; b: N } | { k: 'cond'; c: N; a: N; b: N } | { k: 'call'; n: string; args: N[] }
  | { k: 'in'; key: N[]; arr: string } | { k: 'match'; not: boolean; a: N; re: N } | { k: 'group'; e: N } | { k: 'concat'; a: N; b: N };
type S =
  | { k: 'expr'; e: N } | { k: 'print'; args: N[]; printf: boolean; to?: { op: string; e: N } } | { k: 'block'; body: S[] }
  | { k: 'if'; c: N; a: S; b?: S } | { k: 'while'; c: N; body: S } | { k: 'do'; c: N; body: S }
  | { k: 'for'; init?: S; c?: N; step?: S; body: S } | { k: 'forin'; v: string; arr: string; body: S }
  | { k: 'next' } | { k: 'nextfile' } | { k: 'exit'; e?: N } | { k: 'break' } | { k: 'continue' } | { k: 'delete'; n: string; i?: N[] } | { k: 'getline' };
type Rule = { pat?: N; pat2?: N; begin?: boolean; end?: boolean; body?: S[] };

const KW = new Set(['BEGIN', 'END', 'if', 'else', 'while', 'for', 'do', 'in', 'next', 'nextfile', 'exit', 'break', 'continue', 'delete', 'print', 'printf', 'getline', 'function', 'return']);
// awk's own functions are calls with or without a space before the ( (length ("abc") is 3); a function of the
// program's own needs the ( right after its name, as awk says
const BUILT_IN = new Set(['length', 'substr', 'index', 'split', 'sub', 'gsub', 'match', 'sprintf', 'tolower', 'toupper', 'int', 'sqrt', 'exp', 'log', 'sin', 'cos', 'atan2', 'rand', 'srand', 'systime']);
// escapes in a string: \ddd is octal; an unknown escape is the letter itself (\q is q), except where the string is
// likely a regular expression (\. \( \d \s …), where the backslash stays for the expression to read
const ESC: Record<string, string> = { n: '\n', t: '\t', r: '\r', '\\': '\\', '"': '"', '/': '/', a: '\x07', b: '\b', f: '\f', v: '\v' };
const KEEP_ESC = /[.[\]()*+?{}|^$dDsSwW-]/;
type T = { t: 'num' | 'str' | 're' | 'name' | 'func' | 'op' | 'nl' | 'kw'; v: string };

function lex(src: string): T[] {
  const out: T[] = []; let i = 0;
  const regexOk = () => { const l = out[out.length - 1]; return !l || (l.t === 'op' && !/^[)\]]$/.test(l.v) && l.v !== '$' && l.v !== '++' && l.v !== '--') || l.t === 'nl' || (l.t === 'kw' && l.v !== 'getline'); };
  while (i < src.length) {
    const c = src[i];
    if (c === '\\' && src[i + 1] === '\n') { i += 2; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '#') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '\n' || c === ';') { out.push({ t: 'nl', v: c }); i++; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) { const m = /^(0x[0-9a-f]+|(\d+(?:\.\d*)?|\.\d+)(e[+-]?\d+)?)/i.exec(src.slice(i))!; out.push({ t: 'num', v: m[0] }); i += m[0].length; continue; }
    if (c === '"') { let s = '', k = i + 1; for (; k < src.length && src[k] !== '"'; k++) { if (src[k] === '\\') { const e = src[++k] ?? ''; if (/[0-7]/.test(e)) { let o = e; while (o.length < 3 && /[0-7]/.test(src[k + 1] ?? '')) o += src[++k]; s += String.fromCharCode(parseInt(o, 8)); } else s += ESC[e] ?? (KEEP_ESC.test(e) ? `\\${e}` : e); } else s += src[k]; } if (k >= src.length) throw new AwkError('a string is not closed'); out.push({ t: 'str', v: s }); i = k + 1; continue; }
    if (c === '/' && regexOk()) { let s = '', k = i + 1; for (; k < src.length && src[k] !== '/'; k++) { if (src[k] === '\\' && src[k + 1] === '/') { s += '/'; k++; } else s += src[k]; } if (k >= src.length) throw new AwkError('a /regex/ is not closed'); out.push({ t: 're', v: s }); i = k + 1; continue; }
    const m = /^[A-Za-z_]\w*/.exec(src.slice(i));
    if (m) { i += m[0].length; out.push(KW.has(m[0]) ? { t: 'kw', v: m[0] } : src[i] === '(' || (BUILT_IN.has(m[0]) && /^[ \t]*\(/.test(src.slice(i))) ? { t: 'func', v: m[0] } : { t: 'name', v: m[0] }); continue; }
    const op = ['+=', '-=', '*=', '/=', '%=', '^=', '**', '++', '--', '==', '!=', '<=', '>=', '&&', '||', '!~', '>>'].find(o => src.startsWith(o, i)) ?? c;
    if (!'+-*/%^!<>=~?:,(){}[]$|&'.includes(op[0])) throw new AwkError(`"${c}" was not expected`);
    out.push({ t: 'op', v: op === '**' ? '^' : op }); i += op.length;
  }
  return out;
}

export function parseAwk(src: string): { rules: Rule[]; funcs: Map<string, { params: string[]; body: S[] }> } {
  const t = lex(src); let i = 0;
  const funcs = new Map<string, { params: string[]; body: S[] }>();
  const peek = () => t[i], is = (v: string) => t[i] && (t[i].t === 'op' || t[i].t === 'kw') && t[i].v === v;
  const eat = (v: string) => { if (is(v)) { i++; return true; } return false; };
  const need = (v: string) => { if (!eat(v)) throw new AwkError(`expected ${v}${t[i] ? ` near "${t[i].v}"` : ' at the end'}`); };
  const nls = () => { while (t[i]?.t === 'nl') i++; };
  const semis = () => { while (t[i]?.t === 'nl') i++; };
  // where a statement is, so next, break, continue and return are refused where they mean nothing (as gawk does),
  // instead of quietly ending the program
  let where: 'begin' | 'end' | 'main' | 'func' = 'main', loops = 0;
  const looped = <X>(f: () => X): X => { loops++; try { return f(); } finally { loops--; } };

  // expressions, lowest first
  const expr = (noIn = false): N => ternary(noIn);
  const ternary = (noIn: boolean): N => {
    const c = or(noIn);
    if (eat('?')) { const a = ternary(noIn); need(':'); const b = ternary(noIn); return { k: 'cond', c, a, b }; }
    if (peek()?.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '^='].includes(peek()!.v) && (c.k === 'var' || c.k === 'field' || c.k === 'idx')) { const op = t[i++].v; return { k: 'assign', op, a: c, b: ternary(noIn) }; }
    return c;
  };
  const or = (noIn: boolean): N => { let a = and(noIn); while (is('||')) { i++; nls(); a = { k: 'bin', op: '||', a, b: and(noIn) }; } return a; };
  const and = (noIn: boolean): N => { let a = inExpr(noIn); while (is('&&')) { i++; nls(); a = { k: 'bin', op: '&&', a, b: inExpr(noIn) }; } return a; };
  const inExpr = (noIn: boolean): N => { let a = match(noIn); while (!noIn && is('in')) { i++; const arr = t[i++]; a = { k: 'in', key: a.k === 'group' && 'list' in a ? [] : [a], arr: arr.v }; } return a; };
  const match = (noIn: boolean): N => { let a = compare(noIn); while (is('~') || is('!~')) { const not = t[i++].v === '!~'; a = { k: 'match', not, a, re: compare(noIn) }; } return a; };
  const compare = (noIn: boolean): N => {
    const a = concat(noIn);
    if (peek()?.t === 'op' && ['<', '<=', '>', '>=', '==', '!='].includes(peek()!.v) && !(printing && peek()!.v === '>')) { const op = t[i++].v; return { k: 'bin', op, a, b: concat(noIn) }; }
    return a;
  };
  const startsValue = () => { const x = peek(); if (!x) return false; if (x.t === 'num' || x.t === 'str' || x.t === 're' || x.t === 'name' || x.t === 'func') return true; return x.t === 'op' && ['$', '(', '!', '-', '+', '++', '--'].includes(x.v) && !(x.v === '-' || x.v === '+'); };
  const concat = (noIn: boolean): N => { let a = additive(); while (startsValue() && !(noIn && is('in'))) a = { k: 'concat', a, b: additive() }; return a; };
  const additive = (): N => { let a = mult(); while (is('+') || is('-')) { const op = t[i++].v; a = { k: 'bin', op, a, b: mult() }; } return a; };
  const mult = (): N => { let a = unary(); while (is('*') || is('/') || is('%')) { const op = t[i++].v; a = { k: 'bin', op, a, b: unary() }; } return a; };
  const unary = (): N => { if (is('!')) { i++; return { k: 'un', op: '!', a: unary() }; } if (is('-') || is('+')) { const op = t[i++].v; return { k: 'un', op, a: unary() }; } return power(); };
  const power = (): N => { const a = postfix(); if (is('^')) { i++; return { k: 'bin', op: '^', a, b: unary() }; } return a; };
  const postfix = (): N => { const a = primary(); if ((is('++') || is('--')) && (a.k === 'var' || a.k === 'field' || a.k === 'idx')) return { k: 'post', op: t[i++].v, a }; return a; };
  const primary = (): N => {
    const x = t[i++];
    if (!x) throw new AwkError('an expression is missing');
    if (x.t === 'num') return { k: 'num', v: Number(x.v) };
    if (x.t === 'str') return { k: 'str', v: x.v };
    if (x.t === 're') return { k: 're', v: x.v };
    if (x.t === 'op' && x.v === '$') return { k: 'field', e: primaryNoConcat() };
    if (x.t === 'op' && (x.v === '++' || x.v === '--')) return { k: 'pre', op: x.v, a: primary() };
    if (x.t === 'op' && x.v === '(') {
      const e = expr(); const list = [e]; while (eat(',')) list.push(expr());
      need(')');
      if (list.length > 1 && is('in')) { i++; return { k: 'in', key: list, arr: t[i++].v }; }
      return { k: 'group', e };
    }
    if (x.t === 'func') { i++; const args: N[] = []; if (!is(')')) { do { nls(); args.push(expr()); } while (eat(',')); } need(')'); return { k: 'call', n: x.v, args }; }
    if (x.t === 'name') {
      if (is('[')) { i++; const idx = [expr()]; while (eat(',')) idx.push(expr()); need(']'); return { k: 'idx', n: x.v, i: idx }; }
      if (x.v === 'length' && !is('(')) return { k: 'call', n: 'length', args: [] };
      return { k: 'var', n: x.v };
    }
    throw new AwkError(`"${x.v}" was not expected`);
  };
  const primaryNoConcat = (): N => { if (is('(')) return primary(); if (peek()?.t === 'num') return { k: 'num', v: Number(t[i++].v) }; if (peek()?.t === 'name') return primary(); if (is('$')) return primary(); throw new AwkError('$ needs a number or a name after it'); };

  let printing = false;
  const simple = (): S => {
    if (is('print') || is('printf')) {
      const pf = t[i++].v === 'printf'; printing = true;
      const args: N[] = [];
      try {
        const paren = is('(') && (() => { let d = 0, k = i; for (; k < t.length; k++) { if (t[k].v === '(') d++; else if (t[k].v === ')' && --d === 0) break; } const after = t[k + 1]; return !after || after.t === 'nl' || after.v === '}' || after.v === '>' || after.v === '>>' || after.v === '|'; })();
        if (paren) { i++; if (!is(')')) { do args.push(expr()); while (eat(',')); } need(')'); }
        else if (peek() && peek()!.t !== 'nl' && !is('}') && !is('>') && !is('>>') && !is('|')) { do args.push(expr()); while (eat(',')); }
      } finally { printing = false; }
      let to: { op: string; e: N } | undefined;
      if (is('>') || is('>>')) { const op = t[i++].v; to = { op, e: concat(false) }; }
      if (is('|')) throw new AwkError('print | "command" is not possible here: pipe awk\'s output on the command line instead (awk … | sort)');
      return { k: 'print', args, printf: pf, to };
    }
    if (eat('next')) { if (where === 'begin' || where === 'end') throw new AwkError('next cannot be used in BEGIN or END'); return { k: 'next' }; }
    if (eat('nextfile')) { if (where === 'begin' || where === 'end') throw new AwkError('nextfile cannot be used in BEGIN or END'); return { k: 'nextfile' }; }
    if (eat('exit')) return { k: 'exit', e: peek() && peek()!.t !== 'nl' && !is('}') ? expr() : undefined };
    if (eat('break')) { if (!loops) throw new AwkError('break is only for inside a loop'); return { k: 'break' }; }
    if (eat('continue')) { if (!loops) throw new AwkError('continue is only for inside a loop'); return { k: 'continue' }; }
    if (is('getline')) throw new AwkError('getline is not supported here yet (read the input with the main rules instead)');
    if (eat('delete')) { const n = t[i++].v; if (eat('[')) { const idx = [expr()]; while (eat(',')) idx.push(expr()); need(']'); return { k: 'delete', n, i: idx }; } return { k: 'delete', n }; }
    if (is('return') && where !== 'func') throw new AwkError('return is only for inside a function');
    if (eat('return')) { return { k: 'exit', e: peek() && peek()!.t !== 'nl' && !is('}') ? expr() : undefined, ret: true } as S; }
    return { k: 'expr', e: expr() };
  };
  const stmt = (): S => {
    nls();
    if (eat('{')) { const body = block(); return { k: 'block', body }; }
    if (eat('if')) { need('('); const c = expr(); need(')'); nls(); const a = stmt(); semisOpt(); let b: S | undefined; const save = i; nls(); if (eat('else')) { nls(); b = stmt(); } else i = save; return { k: 'if', c, a, b }; }
    if (eat('while')) { need('('); const c = expr(); need(')'); nls(); if (peek()?.t === 'nl' && peek()!.v === ';') { i++; return { k: 'while', c, body: { k: 'block', body: [] } }; } return { k: 'while', c, body: looped(stmt) }; }
    if (eat('do')) { nls(); const body = looped(stmt); nls(); need('while'); need('('); const c = expr(); need(')'); return { k: 'do', c, body }; }
    if (eat('for')) {
      need('(');
      if (peek()?.t === 'name' && t[i + 1]?.v === 'in' && t[i + 3]?.v === ')') { const v = t[i].v, arr = t[i + 2].v; i += 4; nls(); return { k: 'forin', v, arr, body: looped(stmt) }; }
      /* (the ; between its parts is read as an end of a line: lex) */
      const part = () => { if (t[i]?.v !== ';' || t[i].t !== 'nl') need(';'); i++; while (t[i]?.t === 'nl' && t[i].v !== ';') i++; }, none = () => t[i]?.t === 'nl';
      const init = none() ? undefined : simple(); part();
      const c = none() ? undefined : expr(); part();
      const step = is(')') ? undefined : simple(); need(')');
      /* (for (…); with nothing after it: an empty turn) */
      if (peek()?.t === 'nl' && peek()!.v === ';') { i++; return { k: 'for', init, c, step, body: { k: 'block', body: [] } }; }
      nls();
      return { k: 'for', init, c, step, body: looped(stmt) };
    }
    if (is(';')) { i++; return { k: 'block', body: [] }; }
    return simple();
  };
  const semisOpt = () => { if (t[i]?.t === 'nl' && t[i].v === ';') i++; };
  const block = (): S[] => { const body: S[] = []; for (;;) { semis(); if (eat('}')) return body; if (!peek()) throw new AwkError('a { is not closed'); body.push(stmt()); } };

  const rules: Rule[] = [];
  for (;;) {
    nls(); if (!peek()) break;
    if (eat('function')) { const name = t[i++].v; need('('); const params: string[] = []; if (!is(')')) { do params.push(t[i++].v); while (eat(',')); } need(')'); nls(); need('{'); where = 'func'; funcs.set(name, { params, body: block() }); continue; }
    if (eat('BEGIN')) { nls(); need('{'); where = 'begin'; rules.push({ begin: true, body: block() }); continue; }
    if (eat('END')) { nls(); need('{'); where = 'end'; rules.push({ end: true, body: block() }); continue; }
    where = 'main';
    let pat: N | undefined, pat2: N | undefined;
    if (!is('{')) { pat = expr(); if (eat(',')) pat2 = expr(); }
    if (eat('{')) rules.push({ pat, pat2, body: block() }); else rules.push({ pat, pat2 });
  }
  /* a function that is not there is found now, not at the first line that calls it (files may be half written by then) */
  const look = (x: unknown): void => {
    if (Array.isArray(x)) { x.forEach(look); return; }
    if (!x || typeof x !== 'object') return;
    const c = x as { k?: string; n?: string };
    if (c.k === 'call' && !BUILT_IN.has(c.n!) && !funcs.has(c.n!)) throw new AwkError(`${c.n}() is not a function awk knows`);
    Object.values(x).forEach(look);
  };
  look(rules); look([...funcs.values()].map(f => f.body));
  return { rules, funcs };
}

class Next {}
class NextFile {}
class ExitAwk { constructor(public code: number, public given = true) {} }
class Ret { constructor(public v: V) {} }
class Brk {}
class Cont {}

const num = (v: V): number => (typeof v === 'number' ? v : (Number(/^\s*[-+]?(\d+(?:\.\d*)?|\.\d+)(e[-+]?\d+)?/i.exec(v)?.[0] ?? 0)));
// a field that looks like a number is a String object marked numeric (a "strnum"): its text is kept as typed
const str = (v: V, fmt = '%.6g'): string => (typeof v === 'string' ? v : typeof v === 'object' ? String(v) : Number.isInteger(v) ? String(v) : sprintf(fmt, [v]));
/* a variable, array element or field that was never set: 0 beside a number and "" beside text */
const UNSET = Object.assign(new String(''), { numeric: true, unset: true }) as unknown as string;
const looksNum = (s: string) => /^\s*[-+]?(\d+(?:\.\d*)?|\.\d+)(e[-+]?\d+)?\s*$/i.test(s);

/** A number with so many decimals, as C writes it: toFixed takes an exact half away from zero (0.125 as 0.13), C to the
 *  even digit (0.12). Only a number that is exactly half way differs. */
function halfEven(n: number, d: number): string {
  const s = n.toFixed(d); if (!Number.isFinite(n) || d > 60 || Math.abs(n) >= 1e21) return s;
  /* (a double has at most 1074 binary places; 100 digits hold every half that d <= 60 can meet in practice) */
  const more = Math.abs(n).toFixed(100), dot = more.indexOf('.'), cut = more.slice(0, dot + 1 + d), rest = more.slice(dot + 1 + d);
  if (!/^50*$/.test(rest) || !/[02468]\.?$/.test(cut)) return s;
  return `${n < 0 ? '-' : ''}${cut.replace(/\.$/, '')}`;
}
/** The shell's printf %b: backslash escapes in the argument itself. */
const escapes = (s: string) => s.replace(/\\(n|t|r|\\|a|b|f|v|e|0[0-7]{0,3}|x[0-9a-fA-F]{1,2})/g, (_m, c: string) => ({ n: '\n', t: '\t', r: '\r', '\\': '\\', a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b' } as Record<string, string>)[c] ?? (c[0] === 'x' ? String.fromCharCode(parseInt(c.slice(1), 16)) : String.fromCharCode(parseInt(c, 8))));
/** printf's formats. `shell` adds the shell's own %b (escapes in the argument) and %q (quoted for the shell). */
/** A whole number as the shell's printf reads it, to its last digit: 0x1f, 010 (octal), 'A (the letter's code). Undefined for anything else. */
function shellInt(a: string): bigint | undefined { const ch = /^['"](.)/su.exec(a); if (ch) return BigInt(ch[1].codePointAt(0)!); const m = /^\s*([-+]?)(0x[\da-f]+|\d+)$/i.exec(a); if (!m) return undefined; const v = BigInt(/^0[0-7]+$/.test(m[2]) ? `0o${m[2].slice(1)}` : m[2]); return m[1] === '-' ? -v : v; }
export function sprintf(fmt: string, args: V[], shell = false): string {
  let k = 0;
  return fmt.replace(/%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d+))?([cdiouxXeEfgGsbq%])/g, (m: string, flags: string, w: string, p: string, c: string) => {
    if (c === '%') return '%';
    if ((c === 'b' || c === 'q') && !shell) return m;
    const w0 = w === '*' ? Math.trunc(num(args[k++] ?? 0)) : w ? Number(w) : 0, p0 = p === '*' ? Math.trunc(num(args[k++] ?? 0)) : p !== undefined ? Number(p) : undefined;
    // a negative width from * is left-justified; a negative precision from * is as if none was given (as C does)
    const fl = w0 < 0 ? flags + '-' : flags, width = Math.abs(w0), prec = p0 === undefined || p0 < 0 ? undefined : p0;
    const a = args[k++] ?? '';
    // toFixed and toExponential stop at 100 digits: past that the digits are zeros
    const fixed = (n: number, d: number) => (d <= 100 ? halfEven(n, d) : n.toFixed(100) + '0'.repeat(d - 100));
    const expo = (n: number, d: number) => (d <= 100 ? n.toExponential(d) : n.toExponential(100).replace('e', '0'.repeat(d - 100) + 'e'));
    let s: string;
    switch (c) {
      case 'd': case 'i': { const n = (shell && shellInt(str(a))) || Math.trunc(num(a)); s = String(n < 0 ? -n : n); if (prec !== undefined) s = s.padStart(prec, '0'); s = (n < 0 ? '-' : fl.includes('+') ? '+' : fl.includes(' ') ? ' ' : '') + s; break; }
      // unsigned, as C's 64-bit unsigned long: -1 is 18446744073709551615 (%u), ffffffffffffffff (%x)
      case 'o': case 'u': case 'x': case 'X': {
        const n = (shell && shellInt(str(a))) || Math.trunc(num(a)), base = c === 'o' ? 8 : c === 'u' ? 10 : 16;
        s = n < 0 && Number.isFinite(Number(n)) ? BigInt.asUintN(64, BigInt(n)).toString(base) : n.toString(base);
        if (prec !== undefined) s = s.padStart(prec, '0');
        if (fl.includes('#')) { if (c === 'o' && s[0] !== '0') s = '0' + s; else if (base === 16 && Number(n) !== 0) s = '0x' + s; }
        if (c === 'X') s = s.toUpperCase();
        break;
      }
      case 'b': s = escapes(str(a)); if (prec !== undefined) s = s.slice(0, prec); break;
      case 'q': { const t = str(a); s = /^[\w./:@%+=,-]+$/.test(t) ? t : `'${t.replace(/'/g, `'\\''`)}'`; break; }
      // a number (or a field that reads as one, $1 of 65) is a character code; any other text gives its first letter.
      // A code past Unicode's end wraps to its low byte, as C's char does
      case 'c': {
        if (a === UNSET) s = '';
        else if (typeof a === 'number' || (a as unknown as { numeric?: boolean }).numeric) { let n = Math.trunc(num(typeof a === 'number' ? a : String(a))); if (!(n >= 0 && n <= 0x10ffff)) n = ((n % 256) + 256) % 256 || 0; s = String.fromCodePoint(n); }
        else s = String(a).slice(0, 1);
        break;
      }
      case 'e': case 'E': s = expo(num(a), prec ?? 6).replace(/e([+-])(\d)$/, 'e$10$2'); if (c === 'E') s = s.toUpperCase(); break;
      case 'f': s = fixed(num(a), prec ?? 6); break;
      // %#g keeps its trailing zeros
      case 'g': case 'G': { const n = num(a), P = Math.min(100, prec === 0 ? 1 : prec ?? 6), keep = fl.includes('#'); const e = n === 0 ? 0 : Math.floor(Math.log10(Math.abs(n))); s = e < -4 || e >= P ? (keep ? n.toExponential(P - 1) : n.toExponential(P - 1).replace(/\.?0+e/, 'e')).replace(/e([+-])(\d)$/, 'e$10$2') : keep ? n.toPrecision(P) : String(Number(n.toPrecision(P))); if (c === 'G') s = s.toUpperCase(); break; }
      default: s = str(a); if (prec !== undefined) s = s.slice(0, prec);
    }
    // zeros go after the sign (and 0x): +0005, not 000+5; with a precision a whole number is not zero-padded (C's rule)
    const zeros = fl.includes('0') && /[diouxXeEfgG]/.test(c) && !(prec !== undefined && /[diouxX]/.test(c));
    if (width && s.length < width) {
      if (fl.includes('-')) s = s.padEnd(width);
      else if (zeros && /^[-+ ]?(0[xX])?[0-9a-fA-F.]/.test(s)) { const head = /^[-+ ]?(0[xX](?=.))?/.exec(s)![0]; s = head + s.slice(head.length).padStart(width - head.length, '0'); }
      else s = s.padStart(width);
    }
    return s;
  });
}

/** Runs an awk program over the input. `files` writes print > "name" output (`adds`: those written with >>). */
export function runAwk(src: string, input: { name: string; text: string }[], opt: { fs?: string; vars?: Record<string, string>; tick?: () => void } = {}): { out: string; err: string; files: Map<string, string>; adds: Set<string>; code: number } {
  const { rules, funcs } = parseAwk(src);
  const G = new Map<string, V>([['FS', opt.fs ?? ' '], ['OFS', ' '], ['ORS', '\n'], ['RS', '\n'], ['NR', 0], ['NF', 0], ['FNR', 0], ['FILENAME', ''], ['SUBSEP', '\x1c'], ['RSTART', 0], ['RLENGTH', -1], ['CONVFMT', '%.6g'], ['OFMT', '%.6g']]);
  const A = new Map<string, Map<string, V>>();
  let out = '', err = '', fields: string[] = [], rec = '';
  const files = new Map<string, string>(), adds = new Set<string>();
  const ranges = new Map<Rule, boolean>();
  let locals: Map<string, V | Map<string, V>>[] = [];
  let seed = 1;
  const tick = opt.tick ?? (() => undefined);

  const split = (s: string, fs: string): string[] => {
    if (fs === ' ') return s.trim() ? s.trim().split(/[ \t\n]+/) : [];
    if (s === '') return [];
    // one character (a backslash too) is that character, not an expression
    if (fs.length === 1) return s.split(fs);
    return s.split(RX(fs));
  };
  const setRec = (s: string) => { rec = s; fields = split(s, str(G.get('FS')!)); G.set('NF', fields.length); };
  const rebuild = () => { rec = fields.join(str(G.get('OFS')!)); };
  const arr = (n: string): Map<string, V> => {
    const l = locals[locals.length - 1]?.get(n);
    if (l instanceof Map) return l;
    let a = A.get(n); if (!a) { a = new Map(); A.set(n, a); } return a;
  };
  /* -v n=10 is a number beside a number, as a field that looks like one is */
  for (const [k, v] of Object.entries(opt.vars ?? {})) G.set(k, looksNum(v) ? (Object.assign(new String(v), { numeric: true }) as unknown as string) : v);
  // a number turned into text (joined to a string, or an array index) follows CONVFMT
  const cstr = (v: V) => str(v, str(G.get('CONVFMT')!));
  const key = (idx: N[]) => idx.map(e => cstr(ev(e))).join(str(G.get('SUBSEP')!));
  const getVar = (n: string): V => { const l = locals[locals.length - 1]; if (l?.has(n)) { const v = l.get(n)!; return v instanceof Map ? '' : v; } if (n === 'NF') return fields.length; return G.get(n) ?? UNSET; };
  const setVar = (n: string, v: V) => {
    const l = locals[locals.length - 1]; if (l?.has(n)) { l.set(n, v); return; }
    if (n === 'NF') { const k = Math.max(0, Math.trunc(num(v))); fields.length = k; for (let j = 0; j < k; j++) fields[j] ??= ''; rebuild(); }
    G.set(n, v);
  };
  const getField = (k: number): string => (k === 0 ? rec : fields[k - 1] ?? '');
  const setField = (k: number, v: string) => {
    if (k === 0) { setRec(v); return; }
    while (fields.length < k) fields.push('');
    fields[k - 1] = v; G.set('NF', fields.length); rebuild();
  };
  const lv = (e: N, v?: V): V => {
    if (e.k === 'var') { if (v !== undefined) setVar(e.n, v); return getVar(e.n); }
    if (e.k === 'field') { const k = Math.trunc(num(ev(e.e))); if (v !== undefined) setField(k, str(v)); return fieldVal(getField(k)); }
    if (e.k === 'idx') { const a = arr(e.n), kk = key(e.i); if (v !== undefined) a.set(kk, v); return a.get(kk) ?? UNSET; }
    throw new AwkError('this cannot be assigned to');
  };
  const fieldVal = (s: string): V => (looksNum(s) ? (Object.assign(new String(s), { numeric: true }) as unknown as string) : s);
  const isNumLike = (v: V) => typeof v === 'number' || ((v as unknown) instanceof String && (v as unknown as { numeric?: boolean }).numeric);
  const truthy = (v: V) => (typeof v === 'number' ? v !== 0 : isNumLike(v) ? num(String(v)) !== 0 : String(v) !== '');
  const re = (e: N): RegExp => RX(e.k === 're' ? e.v : str(ev(e)));

  const ev = (e: N): V => {
    switch (e.k) {
      case 'num': return e.v;
      case 'str': return e.v;
      case 're': return +RX(e.v).test(rec);
      case 'group': return ev(e.e);
      case 'var': return getVar(e.n);
      case 'field': { const k = Math.trunc(num(ev(e.e))); return k > fields.length ? UNSET : fieldVal(getField(k)); }
      case 'idx': { const a = arr(e.n), k = key(e.i); if (!a.has(k)) a.set(k, UNSET); return a.get(k)!; }
      case 'in': return +arr(e.arr).has(key(e.key));
      case 'match': { const s = String(ev(e.a)), r = re(e.re).test(s); return +(e.not ? !r : r); }
      case 'concat': return cstr(ev(e.a)) + cstr(ev(e.b));
      case 'cond': return truthy(ev(e.c)) ? ev(e.a) : ev(e.b);
      case 'un': { const v = ev(e.a); return e.op === '!' ? +!truthy(v) : e.op === '-' ? -num(String(v) === v ? v : v) : num(v); }
      case 'pre': { const v = num(lv(e.a)) + (e.op === '++' ? 1 : -1); lv(e.a, v); return v; }
      case 'post': { const v = num(lv(e.a)); lv(e.a, v + (e.op === '++' ? 1 : -1)); return v; }
      case 'assign': {
        const b = ev(e.b);
        // x = $1 keeps what $1 is: a number-looking field stays comparable as a number (x > 2 with x = "10" from input)
        if (e.op === '=') { lv(e.a, b); return b; }
        const a = num(lv(e.a)), y = num(b), op = e.op[0];
        const v = op === '+' ? a + y : op === '-' ? a - y : op === '*' ? a * y : op === '/' ? (y ? a / y : (() => { throw new AwkError('division by zero'); })()) : op === '%' ? a % y : a ** y;
        lv(e.a, v); return v;
      }
      case 'bin': {
        if (e.op === '&&') return +(truthy(ev(e.a)) && truthy(ev(e.b)));
        if (e.op === '||') return +(truthy(ev(e.a)) || truthy(ev(e.b)));
        const a = ev(e.a), b = ev(e.b);
        if (['<', '<=', '>', '>=', '==', '!='].includes(e.op)) {
          const bothNum = (isNumLike(a) || typeof a === 'number') && (isNumLike(b) || typeof b === 'number');
          const x: V = bothNum ? num(String(a) === a ? a : a) : str(a), y: V = bothNum ? num(String(b) === b ? b : b) : str(b);
          const r = e.op === '<' ? x < y : e.op === '<=' ? x <= y : e.op === '>' ? x > y : e.op === '>=' ? x >= y : e.op === '==' ? x === y : x !== y;
          return +r;
        }
        const x = num(String(a)), y = num(String(b));
        if (e.op === '+') return x + y; if (e.op === '-') return x - y; if (e.op === '*') return x * y;
        if (e.op === '/') { if (!y) throw new AwkError('division by zero'); return x / y; }
        if (e.op === '%') { if (!y) throw new AwkError('division by zero'); return x % y; }
        if (e.op === '^') return x ** y;
        throw new AwkError(`unknown operator ${e.op}`);
      }
      case 'call': return call(e.n, e.args);
    }
  };
  const call = (n: string, a: N[]): V => {
    const s = (k: number) => str(ev(a[k]));
    switch (n) {
      case 'length': return a.length ? (a[0].k === 'var' && (A.has(a[0].n) || locals[locals.length - 1]?.get(a[0].n) instanceof Map) ? arr(a[0].n).size : [...s(0)].length) : [...rec].length;
      case 'substr': { const t = s(0), m = Math.round(num(ev(a[1]))), l = a[2] ? Math.round(num(ev(a[2]))) : Infinity; const st = Math.max(1, m), en = Math.min(t.length + 1, m + l); return en > st ? t.slice(st - 1, en - 1) : ''; }
      case 'index': return s(0).indexOf(s(1)) + 1;
      case 'split': { if (a[1]?.k !== 'var') throw new AwkError('split: the second argument must be the name of an array'); const parts = split(s(0), a[2] ? (a[2].k === 're' ? a[2].v : s(2)) : str(G.get('FS')!)); const ar = arr((a[1] as { n: string }).n); ar.clear(); parts.forEach((p, k) => ar.set(String(k + 1), fieldVal(p))); return parts.length; }
      case 'sub': case 'gsub': {
        const r = RX(a[0].k === 're' ? a[0].v : s(0), n === 'gsub' ? 'g' : ''), target = a[2] ?? { k: 'field', e: { k: 'num', v: 0 } } as N, rep = s(1);
        let c = 0; const v = str(lv(target)).replace(r, m => { c++; return rep.replace(/\\\\|\\&|&/g, t => (t === '\\\\' ? '\\' : t === '\\&' ? '&' : m)); });
        if (c) lv(target, v); return c;
      }
      case 'match': { const m = RX(a[1].k === 're' ? a[1].v : s(1)).exec(s(0)); G.set('RSTART', m ? m.index + 1 : 0); G.set('RLENGTH', m ? m[0].length : -1); return m ? m.index + 1 : 0; }
      case 'sprintf': return sprintf(s(0), a.slice(1).map(ev));
      case 'tolower': return s(0).toLowerCase();
      case 'toupper': return s(0).toUpperCase();
      case 'int': return Math.trunc(num(ev(a[0])));
      case 'sqrt': return Math.sqrt(num(ev(a[0])));
      case 'exp': return Math.exp(num(ev(a[0])));
      case 'log': return Math.log(num(ev(a[0])));
      case 'sin': return Math.sin(num(ev(a[0])));
      case 'cos': return Math.cos(num(ev(a[0])));
      case 'atan2': return Math.atan2(num(ev(a[0])), num(ev(a[1])));
      case 'rand': { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
      case 'srand': { const o = seed; seed = a.length ? Math.trunc(num(ev(a[0]))) : Date.now() % 100000; return o; }
      case 'systime': return Math.floor(Date.now() / 1000);
    }
    const f = funcs.get(n);
    if (!f) throw new AwkError(`${n}() is not a function awk knows`);
    const frame = new Map<string, V | Map<string, V>>();
    // a variable never set (f(z), then z["k"] after) goes in as an array the function may fill, as awk passes it; if
    // the function leaves it empty it is not an array after all, so it can still be text later
    const fresh: string[] = [];
    f.params.forEach((p, k) => {
      const x = a[k], top = locals[locals.length - 1];
      if (x && x.k === 'var' && (A.has(x.n) || top?.get(x.n) instanceof Map)) frame.set(p, arr(x.n));
      else if (x && x.k === 'var' && !top?.has(x.n) && !G.has(x.n) && x.n !== 'NF') { fresh.push(x.n); frame.set(p, arr(x.n)); }
      else frame.set(p, x ? ev(x) : UNSET);
    });
    if (locals.length > 200) throw new AwkError('functions call each other too deeply');
    locals.push(frame);
    try { run(f.body); return ''; } catch (e) { if (e instanceof Ret) return e.v; throw e; } finally { locals.pop(); for (const v of fresh) if (!A.get(v)?.size) A.delete(v); }
  };
  const write = (to: { op: string; e: N } | undefined, s: string) => {
    if (!to) { out += s; return; }
    const name = str(ev(to.e));
    if (name === '/dev/stdout' || name === '-') { out += s; return; }
    if (name === '/dev/stderr') { err += s; return; }
    /* (>> adds to what the file already holds: the one who writes the files is told) */
    if (to.op === '>>' && !files.has(name)) adds.add(name);
    files.set(name, (files.get(name) ?? '') + s);
  };
  const run = (body: S[]) => { for (const s of body) exec(s); };
  const exec = (s: S) => {
    tick();
    switch (s.k) {
      case 'expr': ev(s.e); return;
      case 'block': run(s.body); return;
      case 'print': {
        if (s.printf) { if (!s.args.length) throw new AwkError('printf needs a format'); write(s.to, sprintf(str(ev(s.args[0])), s.args.slice(1).map(ev))); return; }
        const parts = s.args.length ? s.args.map(a => { const v = ev(a); return typeof v === 'number' ? str(v, str(G.get('OFMT')!)) : String(v); }) : [rec];
        write(s.to, parts.join(str(G.get('OFS')!)) + str(G.get('ORS')!)); return;
      }
      case 'if': if (truthy(ev(s.c))) exec(s.a); else if (s.b) exec(s.b); return;
      case 'while': while (truthy(ev(s.c))) { tick(); try { exec(s.body); } catch (e) { if (e instanceof Brk) break; if (e instanceof Cont) continue; throw e; } } return;
      case 'do': do { tick(); try { exec(s.body); } catch (e) { if (e instanceof Brk) break; if (e instanceof Cont) continue; throw e; } } while (truthy(ev(s.c))); return;
      case 'for': if (s.init) exec(s.init); while (!s.c || truthy(ev(s.c))) { tick(); try { exec(s.body); } catch (e) { if (e instanceof Brk) break; if (!(e instanceof Cont)) throw e; } if (s.step) exec(s.step); } return;
      case 'forin': for (const k of [...arr(s.arr).keys()]) { tick(); lv({ k: 'var', n: s.v }, k); try { exec(s.body); } catch (e) { if (e instanceof Brk) break; if (e instanceof Cont) continue; throw e; } } return;
      case 'next': throw new Next();
      case 'nextfile': throw new NextFile();
      case 'exit': if ((s as { ret?: boolean }).ret) throw new Ret(s.e ? ev(s.e) : ''); throw new ExitAwk(s.e ? Math.trunc(num(ev(s.e))) : 0, !!s.e);
      case 'break': throw new Brk();
      case 'continue': throw new Cont();
      case 'delete': if (s.i) arr(s.n).delete(key(s.i)); else arr(s.n).clear(); return;
      case 'getline': return;
    }
  };

  let code = 0, inEnd = false;
  // next reached from a function called in BEGIN or END: an error, as in gawk (not a quiet end that skips END)
  const special = (body: S[]) => { try { run(body); } catch (e) { if (e instanceof Next || e instanceof NextFile) throw new AwkError('next cannot be used in BEGIN or END'); throw e; } };
  try {
    for (const r of rules.filter(r => r.begin)) special(r.body!);
    const main = rules.filter(r => !r.begin && !r.end);
    if (main.length || rules.some(r => r.end)) {
      for (const f of input) {
        G.set('FILENAME', f.name); G.set('FNR', 0);
        const rs = str(G.get('RS')!);
        // RS of one character is that character; a longer one is a regular expression, as in gawk
        // RS="" is paragraph mode: blank lines before the first paragraph and after the last are not records
        const recs = rs === '' ? f.text.replace(/^\n+/, '').replace(/\n+$/, '').split(/\n\s*\n/) : f.text.split(rs === '\n' ? /\r?\n/ : rs.length > 1 ? RX(rs) : rs);
        if (recs.length && recs[recs.length - 1] === '') recs.pop();
        for (const line of recs) {
          tick();
          G.set('NR', num(G.get('NR')!) + 1); G.set('FNR', num(G.get('FNR')!) + 1); setRec(line);
          try {
            for (const r of main) {
              let hit: boolean;
              if (r.pat2) { const on = ranges.get(r) ?? false; if (!on) { hit = truthy(ev(r.pat!)); if (hit) ranges.set(r, !truthy(ev(r.pat2))); } else { hit = true; if (truthy(ev(r.pat2))) ranges.set(r, false); } }
              else hit = !r.pat || truthy(ev(r.pat));
              if (!hit) continue;
              if (r.body) run(r.body); else out += rec + str(G.get('ORS')!);
            }
          } catch (e) { if (e instanceof NextFile) break; if (!(e instanceof Next)) throw e; }
        }
      }
    }
    inEnd = true;
    for (const r of rules.filter(r => r.end)) special(r.body!);
  } catch (e) {
    // exit outside END: END still runs, once; exit inside END ends everything. A later exit with a code replaces the
    // earlier code; a bare exit keeps it (as gawk does)
    if (e instanceof ExitAwk) {
      if (e.given || !inEnd) code = e.code;
      if (!inEnd) { inEnd = true; try { for (const r of rules.filter(r => r.end)) special(r.body!); } catch (e2) { if (!(e2 instanceof ExitAwk)) throw e2; if (e2.given) code = e2.code; } }
    }
    else if (e instanceof Brk || e instanceof Cont || e instanceof Next || e instanceof NextFile) { /* outside a loop: nothing */ }
    else throw e;
  }
  return { out, err, files, adds, code };
}
