// The Terminal's shell, in the spirit of AdeeboShell: a small bash. Pipes, ; && ||, redirects (> >> < 2> 2>&1),
// variables and ${…} forms, $(…) and `…`, $((…)), quotes and escapes, * ? [] globs, if/elif/else, for, while, until,
// case, functions, { } and ( ). Commands are PDFBrick's own text tools working on a small file system: /files holds
// the open documents (read as their text, read-only) and ~ (/home) holds your own notes and outputs, kept on this
// device. Nothing here runs a Windows program or reaches the network. No page or app state: the app passes in a
// file system and its own commands, so all of this is tested on its own.

export interface Vfs {
  /** names in a folder (folders end with /), or null when it is not a folder */
  list(dir: string): Promise<string[] | null>;
  read(path: string): Promise<string | null>;
  /** false when the place is read-only */
  write(path: string, text: string, append?: boolean): Promise<boolean>;
  remove(path: string, recursive?: boolean): Promise<boolean>;
  mkdir(path: string): Promise<boolean>;
  isDir(path: string): Promise<boolean>;
  /** bytes and when changed, for ls -l and stat */
  info(path: string): Promise<{ size: number; time: number } | null>;
  /** Why a write here was not made, in words (optional). */
  whyNot?(path: string): string;
}
/** `feed` is what is left of the input for `read`: shared by every command fed from one pipe or `< file`, so each
 *  `read` in a `while read` loop takes the next line. */
export interface Io { stdin: string | null; out(s: string): void; err(s: string): void; feed?: { rest: string }; /** the output is read by a command or kept in a file, not shown: ls then writes one name a line */ piped?: boolean; /** what is piped in is not whole: a command before it could not read a file, or failed */ bad?: boolean }
/** A command the app adds (the PDF ones). Returns the exit code. */
export type AppCmd = (args: string[], io: Io, sh: Shell) => Promise<number>;

export class ShError extends Error {}

/** The nearest name, for "Did you mean…?": at most two letters off (one for short names), else none. */
export function closest(word: string, names: string[]): string | null {
  const w = word.toLowerCase(); let best: string | null = null, bestD = w.length <= 4 ? 2 : 3;
  for (const n of new Set(names)) {
    const x = n.toLowerCase(); if (Math.abs(x.length - w.length) >= bestD) continue;
    const row = Array.from({ length: x.length + 1 }, (_, i) => i);
    for (let i = 1; i <= w.length; i++) {
      let prev = row[0]; row[0] = i;
      for (let j = 1; j <= x.length; j++) { const t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (w[i - 1] === x[j - 1] ? 0 : 1)); prev = t; }
    }
    if (row[x.length] < bestD) { bestD = row[x.length]; best = n; }
  }
  return best;
}
/** Ends a script or a line. `failed`: set -e ended it, not the word exit (the Terminal's window then stays open). */
class Exit { constructor(public code: number, public failed = false) {} }
class Flow { constructor(public kind: 'break' | 'continue' | 'return', public n = 1, public code = 0) {} }

// ---------------------------------------------------------------- tokens
/* at: where the token starts in the line, so (( is told from ( ( */
/* fd: a number written right before a < or > (3>) */
type Tok = { t: 'w'; v: string; at?: number; fd?: string } | { t: 'op'; v: string; at?: number; fd?: string };
const REDIRS = ['>|', '1>&2', '1>&1', '2>&1', '2>&2', '>&2', '>&1', '&>>', '1>>', '2>>', '&>', '1>', '2>', '>>', '>', '<'];
const OPS = ['&&', '||', ';;', ...REDIRS, '|', ';', '&', '(', ')', '\n'];

/** A file name written for the shell: characters the shell reads specially get a backslash (Tab completion). */
export const shellEscape = (name: string) => name.replace(/([\s'"\\$`|;&()<>*?[\]#!{}~=])/g, '\\$1');
/** The other way: what a word typed so far names, backslashes taken off. */
export const shellUnescape = (word: string) => word.replace(/\\(.)/g, '$1');

export function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0, w = '', inWord = false, from = 0;
  const push = () => { if (inWord) out.push({ t: 'w', v: w, at: from }); w = ''; inWord = false; };
  while (i < src.length) {
    const c = src[i];
    if (!inWord) from = i;
    if (c === '\\' && src[i + 1] === '\n') { i += 2; continue; }
    if (c === "'") { const e = src.indexOf("'", i + 1); if (e < 0) throw new ShError('a quote (\') is not closed'); w += src.slice(i, e + 1); inWord = true; i = e + 1; continue; }
    if (c === '"') { const e = closeDq(src, i); w += src.slice(i, e + 1); inWord = true; i = e + 1; continue; }
    if (c === '\\') { w += src.slice(i, i + 2); inWord = true; i += 2; continue; }
    if (c === '$' && src[i + 1] === '(') { const e = closeParen(src, i + 1); w += src.slice(i, e + 1); inWord = true; i = e + 1; continue; }
    if (c === '$' && src[i + 1] === '{') { const e = closeBrace(src, i + 1); w += src.slice(i, e + 1); inWord = true; i = e + 1; continue; }
    if (c === '`') { const e = src.indexOf('`', i + 1); if (e < 0) throw new ShError('a ` is not closed'); w += src.slice(i, e + 1); inWord = true; i = e + 1; continue; }
    if (c === '#' && !inWord) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { push(); i++; continue; }
    // 1>, 2> and 2>&1 only as their own word
    const op = OPS.find(o => src.startsWith(o, i) && (!/^[12]/.test(o) || !inWord));
    if (op) { const fd = inWord && /^[<>]/.test(op) && /^\d+$/.test(w) ? w : undefined; push(); out.push({ t: 'op', v: op, at: i, fd }); i += op.length; continue; }
    w += c; inWord = true; i++;
  }
  push();
  return out;
}
function closeDq(s: string, i: number): number {
  for (let k = i + 1; k < s.length; k++) {
    if (s[k] === '\\') { k++; continue; }
    if (s[k] === '$' && s[k + 1] === '(') { k = closeParen(s, k + 1); continue; }
    // a quoted default inside ${…} ("${x:-"d"}") does not end the outer quotes
    if (s[k] === '$' && s[k + 1] === '{') { k = closeBrace(s, k + 1); continue; }
    if (s[k] === '"') return k;
  }
  throw new ShError('a quote (") is not closed');
}
/** The } that closes the ${ at open, past any double quotes inside it (an ' there is a plain letter: "${x:-it's}"). */
function closeBrace(s: string, open: number): number {
  for (let k = open + 1; k < s.length; k++) {
    if (s[k] === '\\') { k++; continue; }
    if (s[k] === '"') { k = closeDq(s, k); continue; }
    if (s[k] === '}') return k;
  }
  throw new ShError('a ${ is not closed');
}
/** Double quotes taken off a ${…} default ("d" in ${x:-"d"}); escaped ones stay for dq to read. */
function unDq(s: string): string {
  let r = '';
  for (let k = 0; k < s.length; k++) { if (s[k] === '\\') { r += s.slice(k, k + 2); k++; continue; } if (s[k] !== '"') r += s[k]; }
  return r;
}
function closeParen(s: string, open: number): number {
  let d = 0;
  for (let k = open; k < s.length; k++) {
    const c = s[k];
    if (c === "'") { k = s.indexOf("'", k + 1); if (k < 0) break; continue; }
    if (c === '"') { k = closeDq(s, k); continue; }
    if (c === '\\') { k++; continue; }
    if (c === '(') d++; else if (c === ')' && --d === 0) return k;
  }
  throw new ShError('a $( is not closed');
}

// ---------------------------------------------------------------- tree
type Redir = { op: string; to: string };
type Node =
  | { k: 'cmd'; words: string[]; assigns: string[]; redirs: Redir[] }
  | { k: 'pipe'; parts: Node[]; not: boolean }
  | { k: 'and'; a: Node; b: Node } | { k: 'or'; a: Node; b: Node }
  | { k: 'list'; items: Node[] }
  | { k: 'if'; arms: { cond: Node; body: Node }[]; else?: Node; redirs: Redir[] }
  | { k: 'for'; v: string; items: string[] | null; body: Node; redirs: Redir[] }
  | { k: 'while'; cond: Node; body: Node; until: boolean; redirs: Redir[] }
  | { k: 'case'; word: string; arms: { pats: string[]; body: Node }[]; redirs: Redir[] }
  | { k: 'group'; body: Node; sub: boolean; redirs: Redir[] }
  | { k: 'func'; name: string; body: Node }
  | { k: 'time'; body: Node; posix: boolean }
  | { k: 'arith'; expr: string; redirs: Redir[] }
  | { k: 'cfor'; init: string; cond: string; step: string; body: Node; redirs: Redir[] };

/** What a word holds that is read later: the commands of each $( ) and ` `, and the inside of each ${ }. */
function inside(w: string): { subs: string[]; forms: string[] } {
  const subs: string[] = [], forms: string[] = [];
  const scan = (s: string, dq: boolean) => {
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '\\') { i++; continue; }
      if (c === "'" && !dq) { const e = s.indexOf("'", i + 1); if (e < 0) return; i = e; continue; }
      if (c === '"' && !dq) { const e = closeDq(s, i); scan(s.slice(i + 1, e), true); i = e; continue; }
      if (c === '`') { const e = s.indexOf('`', i + 1); if (e < 0) return; subs.push(s.slice(i + 1, e)); i = e; continue; }
      if (c !== '$') continue;
      if (s[i + 1] === '(') { const e = closeParen(s, i + 1); if (s[i + 2] !== '(') subs.push(s.slice(i + 2, e)); i = e; }
      else if (s[i + 1] === '{') { const e = closeBrace(s, i + 1), f = s.slice(i + 2, e); forms.push(f); scan(f, true); i = e; }
    }
  };
  scan(w, false);
  return { subs, forms };
}
/** The forms of ${ } known here (the name, then what is done with it). */
const FORM = /^([A-Za-z_]\w*|[0-9@*#?])(?::?([-=+?])(.*)|(#{1,2}|%{1,2})(.*)|\/(\/?)((?:\\.|[^/\\])*)\/?(.*)|:(-?\d+)(?::(-?\d+))?)?$/s;
const knownForm = (f: string) => /^#([A-Za-z_]\w*|[0-9@*#?])$/.test(f) || f === '#' || FORM.test(f);
/** Every command of a line, with the words it was written with (those in $( ) too). */
function* commandsOf(n: Node): Generator<Extract<Node, { k: 'cmd' }>> {
  const within = function* (words: string[]) { for (const w of words) for (const s of inside(w).subs) yield* commandsOf(parse(s)); };
  switch (n.k) {
    case 'cmd': yield n; yield* within([...n.words, ...n.assigns, ...n.redirs.map(r => r.to)]); return;
    case 'pipe': for (const p of n.parts) yield* commandsOf(p); return;
    case 'and': case 'or': yield* commandsOf(n.a); yield* commandsOf(n.b); return;
    case 'list': for (const x of n.items) yield* commandsOf(x); return;
    case 'if': for (const a of n.arms) { yield* commandsOf(a.cond); yield* commandsOf(a.body); } if (n.else) yield* commandsOf(n.else); return;
    case 'for': yield* within(n.items ?? []); yield* commandsOf(n.body); return;
    case 'while': yield* commandsOf(n.cond); yield* commandsOf(n.body); return;
    case 'case': yield* within([n.word]); for (const a of n.arms) yield* commandsOf(a.body); return;
    case 'group': case 'func': case 'time': case 'cfor': yield* commandsOf(n.body); return;
    case 'arith': return;
  }
}
/** A word as it is typed, or null when only running the line says what it is ($x, $( ), *, {a,b}). */
function plainWord(w: string): string | null {
  if (w === '[' || w === '[[') return w;
  let r = '';
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if (c === "'") { const e = w.indexOf("'", i + 1); r += w.slice(i + 1, e); i = e; }
    else if (c === '"') { const e = closeDq(w, i), s = w.slice(i + 1, e); if (/[$`]/.test(s.replace(/\\[^]/g, ''))) return null; r += s.replace(/\\([$`"\\])/g, '$1').replace(/\\\n/g, ''); i = e; }
    else if (c === '\\') r += w[++i] ?? '';
    else if (/[$`*?[{~]/.test(c)) return null;
    else r += c;
  }
  return r;
}

const RESERVED = new Set(['then', 'elif', 'else', 'fi', 'do', 'done', 'esac', '}', 'in']);

export function parse(src: string): Node {
  const t = lex(src); let i = 0;
  /* what is inside $( ) and ${ } is read now too: found wrong only when it was reached, the first half of a line had run */
  for (const x of t) if (x.t === 'w' && /[$`]/.test(x.v)) {
    const { subs, forms } = inside(x.v);
    for (const f of forms) if (!knownForm(f)) throw new ShError(`\${${f}}: not a form this shell knows`);
    for (const s of subs) parse(s);
  }
  const peek = () => t[i], isW = (v: string) => t[i]?.t === 'w' && t[i].v === v, isOp = (v: string) => t[i]?.t === 'op' && t[i].v === v;
  const skipNl = () => { while (isOp('\n') || isOp(';')) i++; };
  const expectW = (v: string) => { if (!isW(v)) throw new ShError(`expected "${v}"${peek() ? ` near "${peek()!.v.replace('\n', '\\n')}"` : ' at the end'}`); i++; };
  const list = (stop: string[]): Node => {
    const items: Node[] = [];
    for (;;) {
      while (isOp('\n') || isOp(';') || isOp('&')) i++;
      if (!peek() || (peek()!.t === 'w' && stop.includes(peek()!.v)) || isOp(')') || isOp(';;')) break;
      items.push(andOr());
      /* one command ends at ; & or a new line. echo a (1).txt was read as two commands, and the first one ran */
      const x = peek();
      if (!x || isOp('\n') || isOp(';') || isOp('&') || isOp(')') || isOp(';;') || (x.t === 'w' && stop.includes(x.v))) continue;
      throw new ShError(x.v === '(' ? 'a ( in the middle of a command: put a name with brackets in quotes, "report (1).txt" (lists, a=(x y), are not known here)' : `"${x.v}" was not expected here: a ; is missing before it`);
    }
    return items.length === 1 ? items[0] : { k: 'list', items };
  };
  const andOr = (): Node => {
    let a = pipeline();
    for (;;) {
      if (isOp('&&')) { i++; skipNlOnly(); a = { k: 'and', a, b: pipeline() }; }
      else if (isOp('||')) { i++; skipNlOnly(); a = { k: 'or', a, b: pipeline() }; }
      else return a;
    }
  };
  const skipNlOnly = () => { while (isOp('\n')) i++; };
  const pipeline = (): Node => {
    // time is a word of the language, as in bash: it times the whole pipeline after it (time a | b), not only a
    if (isW('time') && t[i + 1]?.t === 'w') {
      i++; const posix = isW('-p'); if (posix) i++;
      if (peek()?.t === 'w') return { k: 'time', body: pipeline(), posix };
      i -= posix ? 2 : 1;
    }
    let not = false; if (isW('!')) { not = true; i++; }
    const parts = [command()];
    while (isOp('|')) { i++; skipNlOnly(); parts.push(command()); }
    return parts.length === 1 && !not ? parts[0] : { k: 'pipe', parts, not };
  };
  const redirs = (): Redir[] => {
    const r: Redir[] = [];
    while (peek()?.t === 'op' && REDIRS.includes(peek()!.v)) {
      /* (3> f: read as the word 3 and a >, it wrote a 3 into the file; in (( 3>5 )) it is a sum, and never comes here) */
      const { fd, v } = t[i]; if (fd) throw new ShError(`${fd}${v[0]} is not known here: only 1> (the output) and 2> (the errors) are; put a space before ${v[0]} if ${fd} is a word`);
      /* (1> is >, and 1>&2 is >&2) */
      const op = t[i++].v.replace(/^1/, '');
      if (/&\d$/.test(op)) { r.push({ op, to: '' }); continue; }
      const w = t[i]; if (!w || w.t !== 'w') throw new ShError(w?.v === op && op === '<' ? '<< is not known here: use printf \'line 1\\nline 2\\n\' | command' : w?.v === '(' ? `${op}( ) is not known here: keep the output in a file first, then give its name` : w?.v === '&' ? `${op}& goes only to 1 or 2, as in 2>&1` : `say where ${op} goes`);
      i++; r.push({ op, to: w.v });
    }
    return r;
  };
  /* (( … )): the text between, when the two ( are written together; i is left after the )) */
  const doubleParen = (): string | null => {
    const a = t[i], b = t[i + 1];
    if (a?.t !== 'op' || a.v !== '(' || b?.t !== 'op' || b.v !== '(' || a.at === undefined || b.at !== a.at + 1) return null;
    let depth = 0, k = a.at + 2;
    for (; k < src.length; k++) { if (src[k] === '(') depth++; else if (src[k] === ')') { if (depth) depth--; else break; } }
    if (src[k + 1] !== ')') return null;
    const text = src.slice(a.at + 2, k);
    while (i < t.length && (t[i].at ?? 0) <= k + 1) i++;
    return text;
  };
  /* [[ … ]]: && || ( ) < > inside belong to the test, not to the line */
  const doubleSquare = (): string[] => {
    const words = [t[i++].v];
    for (;;) {
      const x = t[i++];
      if (!x || (x.t === 'op' && /^[;&]/.test(x.v) && x.v !== '&&')) throw new ShError('a [[ is not closed with ]]');
      if (x.v === '\n') continue;
      words.push(x.v);
      if (x.t === 'w' && x.v === ']]') return words;
      const at = t[i]?.at;
      if (x.v !== '=~' || at === undefined) continue;
      /* a regular expression runs to the next blank that is not inside its own ( ): ^(a|b)$ is one word */
      let e = at, depth = 0;
      for (; e < src.length && (depth > 0 || !/\s/.test(src[e])); e++) {
        if (src[e] === '\\') e++;
        else if (src[e] === "'") e = src.indexOf("'", e + 1);
        else if (src[e] === '"') e = closeDq(src, e);
        else if (src[e] === '(') depth++; else if (src[e] === ')') depth--;
      }
      words.push(src.slice(at, e));
      while (i < t.length && (t[i].at ?? 0) < e) i++;
    }
  };
  const command = (): Node => {
    const w = peek();
    const ar = doubleParen();
    if (ar !== null) return { k: 'arith', expr: ar, redirs: redirs() };
    if (w?.t === 'op' && w.v === '(') { i++; const body = list([]); if (!isOp(')')) throw new ShError('a ( is not closed'); i++; return { k: 'group', body, sub: true, redirs: redirs() }; }
    if (w?.t === 'w') {
      if (w.v === '[[') return { k: 'cmd', words: doubleSquare(), assigns: [], redirs: redirs() };
      if (w.v === '{') { i++; const body = list(['}']); expectW('}'); return { k: 'group', body, sub: false, redirs: redirs() }; }
      if (w.v === 'if') {
        i++; const arms: { cond: Node; body: Node }[] = []; let els: Node | undefined;
        for (;;) {
          const cond = list(['then']); expectW('then'); const body = list(['elif', 'else', 'fi']); arms.push({ cond, body });
          if (isW('elif')) { i++; continue; }
          if (isW('else')) { i++; els = list(['fi']); }
          expectW('fi'); break;
        }
        return { k: 'if', arms, else: els, redirs: redirs() };
      }
      if (w.v === 'for') {
        i++;
        // for ((i = 0; i < 3; i++)): three sums, as in bash
        const c = doubleParen();
        if (c !== null) {
          const parts = c.split(';'); if (parts.length !== 3) throw new ShError('for (( )) takes three parts: for ((i = 0; i < 3; i++))');
          skipNl(); expectW('do'); const body = list(['done']); expectW('done');
          return { k: 'cfor', init: parts[0], cond: parts[1], step: parts[2], body, redirs: redirs() };
        }
        const v = t[i++]; if (v?.t !== 'w' || !/^[A-Za-z_]\w*$/.test(v.v)) throw new ShError('for needs a name: for x in a b c; do …; done');
        let items: string[] | null = null;
        skipNlOnly();
        if (isW('in')) { i++; items = []; /* (a do with a ; or a new line and another do after it is one of the words: for x in do; do …) */
          const word = () => { let k = i + 1; while (t[k]?.t === 'op' && /^[;\n]$/.test(t[k].v)) k++; return k > i + 1 && t[k]?.t === 'w' && t[k].v === 'do'; };
          while (peek()?.t === 'w' && (!isW('do') || word())) items.push(t[i++].v); }
        skipNl(); expectW('do'); const body = list(['done']); expectW('done');
        return { k: 'for', v: v.v, items, body, redirs: redirs() };
      }
      if (w.v === 'while' || w.v === 'until') {
        i++; const cond = list(['do']); expectW('do'); const body = list(['done']); expectW('done');
        return { k: 'while', cond, body, until: w.v === 'until', redirs: redirs() };
      }
      if (w.v === 'case') {
        i++; const word = t[i++]; if (word?.t !== 'w') throw new ShError('case needs a word'); skipNlOnly(); expectW('in');
        const arms: { pats: string[]; body: Node }[] = [];
        for (;;) {
          skipNl(); if (isW('esac')) { i++; break; }
          if (isOp('(')) i++;
          const pats: string[] = [];
          for (;;) { const p = t[i++]; if (p?.t !== 'w') throw new ShError('case: a pattern is missing'); pats.push(p.v); if (isOp('|')) { i++; continue; } break; }
          if (!isOp(')')) throw new ShError('case: write each pattern as  pat) commands ;;'); i++;
          const body = list(['esac']); arms.push({ pats, body });
          if (isOp(';;')) i++; else if (!isW('esac')) throw new ShError('case: end each choice with ;;');
        }
        return { k: 'case', word: word.v, arms, redirs: redirs() };
      }
      // name() { … }
      if (/^[A-Za-z_][\w-]*$/.test(w.v) && t[i + 1]?.t === 'op' && t[i + 1].v === '(' && t[i + 2]?.t === 'op' && t[i + 2].v === ')') {
        i += 3; skipNlOnly(); return { k: 'func', name: w.v, body: command() };
      }
      if (w.v === 'function' && t[i + 1]?.t === 'w') {
        const name = t[i + 1].v; i += 2; if (isOp('(') && t[i + 1]?.t === 'op' && t[i + 1].v === ')') i += 2; skipNlOnly(); return { k: 'func', name, body: command() };
      }
    }
    const words: string[] = [], assigns: string[] = [], rs: Redir[] = [];
    for (;;) {
      rs.push(...redirs());
      const x = peek();
      if (!x || x.t !== 'w') break;
      if (!words.length && RESERVED.has(x.v)) break;
      if (!words.length && /^[A-Za-z_]\w*\+?=/.test(x.v)) { assigns.push(x.v); i++; continue; }
      if (!words.length && /^[A-Za-z_]\w*\[[^\]]*\]\+?=/.test(x.v)) throw new ShError(`${x.v}: lists are not known here; use a variable for each value`);
      words.push(x.v); i++;
    }
    if (!words.length && !assigns.length && !rs.length) throw new ShError(peek() ? `unexpected "${peek()!.v.replace('\n', '\\n')}"` : 'a command is missing');
    return { k: 'cmd', words, assigns, redirs: rs };
  };
  const n = list([]);
  if (i < t.length) throw new ShError(`unexpected "${t[i].v.replace('\n', '\\n')}"`);
  return n;
}

// ---------------------------------------------------------------- the shell
export const LIMITS = { steps: 200_000, output: 4_000_000, time: 60_000 };
/** Text past LIMITS.output anywhere: a pipe, a $( ), a variable or a word. */
const TOO_BIG = 'stopped: more than 4 MB of text (output, a pipe, $( ) or a variable)';
type Builtin = (a: string[], io: Io, sh: Shell) => Promise<number> | number;

export class Shell {
  vars = new Map<string, string>([['HOME', '/home'], ['PATH', '/bin'], ['SHELL', '/bin/sh'], ['USER', 'you'], ['PS1', '$ ']]);
  exported = new Set(['HOME', 'PATH', 'SHELL', 'USER']);
  funcs = new Map<string, Node>();
  aliases = new Map<string, string>([['ll', 'ls -l'], ['la', 'ls -a'], ['l', 'ls']]);
  args: string[] = [];
  /** For each function running, the variables it made local (local x) and what they were before it. */
  locals: Map<string, string | undefined>[] = [];
  cwd = '/files';
  oldpwd = '/files';
  last = 0;
  /** What $0 is: sh, or the script's name. */
  arg0 = 'sh';
  /** set -e, set -u, set -C and set -o pipefail. */
  on = { e: false, u: false, C: false, pipefail: false };
  /** Above 0 where set -e does not count a failure: the test of an if or while, the left side of && and ||, after !. */
  private excused = 0;
  /** Files that could not be read and commands that failed with an error, counted: what they write is not whole. */
  faults = 0;
  /** Times a command read piped text that was not whole. */
  halves = 0;
  /** Set when a line typed at the prompt ran exit: the Terminal closes, as a shell window does. */
  exited = false;
  history: string[] = [];
  stop = false;
  private steps = 0;
  /** Where errors of $( ) go: the screen of the line being run. */
  private errOut: (s: string) => void = () => undefined;
  private started = 0;
  private written = 0;

  constructor(public fs: Vfs, public app: Record<string, { cmd: AppCmd; help: string; usage: string }> = {}) {}

  /** Runs a line (or a script). Output goes to io; returns the exit code. */
  /** `sourced`: an exit in it ends the script that reads it too. */
  async run(src: string, io: Io, sourced = false): Promise<number> {
    // a script run from a script (source, sh) shares the line's step, time and output budget: resetting it there let
    // a file that sources itself run forever
    const top = this.depth === 0;
    if (!top && this.depth >= 64) throw new ShError('stopped: scripts run each other too deeply');
    if (top) { this.stop = false; this.steps = 0; this.started = Date.now(); this.written = 0; }
    const guarded: Io = top ? { stdin: io.stdin, feed: io.feed ?? (io.stdin !== null ? { rest: io.stdin } : undefined), piped: io.piped, out: s => this.emit(s, io.out), err: s => this.emit(s, io.err) } : io;
    if (top) { this.errOut = guarded.err; this.excused = 0; }
    this.depth++;
    try { const tree = parse(src); this.vet(tree); this.last = await this.exec(tree, guarded); }
    catch (e) {
      if (e instanceof Exit) { if (sourced && !top) throw e; this.last = e.code; if (top && !e.failed) this.exited = true; return e.code; }
      if (e instanceof Flow) {
        if (!top) { this.last = e.code; return e.code; }
        guarded.err(`${e.kind}: ${e.kind === 'return' ? 'only in a function or a script' : 'only in a loop (for, while, until)'}\n`); return this.last = 1;
      }
      if (!top && e instanceof ShError && /^stopped|^\^C/.test(e.message)) throw e;   /* a stop ends the whole line */
      guarded.err(`${(e as Error).message}\n`); this.last = e instanceof ShError ? 2 : 1;
    } finally { this.depth--; }
    return this.last;
  }
  /** Runs a script as a shell of its own (sh file, sh -c): what it sets, its cd and its set -e end with it. */
  async child(src: string, args: string[], name: string, on: Partial<Shell['on']>, io: Io): Promise<number> {
    const saved = this.keep(), excused = this.excused;
    this.excused = 0; this.args = args; this.arg0 = name; this.on = { e: false, u: false, C: false, pipefail: false, ...on };
    try { return await this.run(src, io); } finally { this.restore(saved); this.excused = excused; }
  }
  private depth = 0;
  /** The whole line, looked through before any of it runs: an option, a test or a sed or awk script that is not known
   *  is said, and nothing is done. Only words written out are looked at; the rest is checked by the command itself. */
  private vet(tree: Node) {
    const all = [...commandsOf(tree)], own = new Set([...this.funcs.keys(), ...funcNames(tree)]);
    for (const c of all) {
      const name = plainWord(c.words[0] ?? ''), look = name && !own.has(name) && !this.aliases.has(name) ? CHECKS[name] : undefined;
      if (!look) continue;
      try { look(c.words.slice(1).map(plainWord), this); }
      catch (e) { const m = (e as Error).message.replace(/^stopped: /, ''); throw new ShError(`${m.startsWith(`${name}: `) ? '' : `${name}: `}${m}${all.length > 1 ? ' (nothing was run)' : ''}`); }
    }
  }
  private emit(s: string, to: (s: string) => void) {
    this.written += s.length;
    if (this.written > LIMITS.output) throw new ShError('stopped: more than 4 MB of output');
    to(s);
  }
  /** What is left of this line's budget (steps and time), for work run elsewhere (awk in its worker). */
  budget() { return { steps: Math.max(0, LIMITS.steps - this.steps), ms: Math.max(0, LIMITS.time - (Date.now() - this.started)) }; }
  /** Whether the line was stopped (Ctrl+C). */
  get stopped() { return this.stop; }
  /* the window is given a moment every 40 ms of a long line (a loop of commands), so it keeps drawing and Windows
     never sees it as not responding */
  private breath = 0;
  tick() {
    if (this.stop) throw new ShError('^C');
    if (++this.steps > LIMITS.steps) throw new ShError('stopped: it ran too many steps (a loop that never ends?)');
    if (Date.now() - this.started > LIMITS.time) throw new ShError('stopped: it ran for more than a minute');
  }
  /** The full path of a name, by its letters alone. An empty name ("$unset") is no path: it was read as the folder one
   *  is in, and rm -r "" deleted all of it. A command that takes a file asks at() or unfit(), which look too. */
  path(p: string): string {
    if (p === '') return '';
    /* (a ~ typed in quotes is refused by unfit; here it is the app's own way to write /home) */
    if (p === '~' || p.startsWith('~/')) p = '/home' + p.slice(1);
    const parts = p.startsWith('/') ? [] : this.cwd.split('/').filter(Boolean);
    for (const seg of p.split('/')) { if (!seg || seg === '.') continue; if (seg === '..') parts.pop(); else parts.push(seg); }
    return '/' + parts.join('/');
  }
  /** Why at() gave no path, for the message. */
  wrong = '';
  /** What is wrong with a name as it is written, or '': an empty one, one with a part before its last / that is no
   *  folder, and one that ends in / where no folder is. bash and GNU's tools refuse these; read as if the / were not
   *  there, mv a.txt b.txt old/ (no old) left only the last file. fresh: a folder about to be made may end in /. */
  async unfit(p: string, fresh = false): Promise<string> {
    if (!p) return 'No such file or directory';
    if (p === '/dev/null') return '';
    /* (in quotes it is a plain letter in bash, and rm -r "~/x" is not rm -r ~/x) */
    if (/^~(\/|$)/.test(p)) return 'a ~ in quotes is not your folder: write ~/name without quotes round the ~';
    if (fresh) p = p.replace(/(.)\/+$/, '$1');
    const cuts = [...p.matchAll(/\/+/g)].map(m => p.slice(0, m.index + m[0].length));
    for (const dir of cuts) {
      const at = this.path(dir);
      if (await this.fs.isDir(at)) continue;
      /* (an open document may have a / in its name) */
      if (at.startsWith('/files/') && dir !== p) return '';
      return (await this.fs.info(at)) !== null ? 'Not a directory' : 'No such file or directory';
    }
    return '';
  }
  /** The full path of a file's name, or '' (which no file has) when the name is not a fit one; wrong says why. */
  async at(p: string, fresh = false): Promise<string> { this.wrong = await this.unfit(p, fresh); return this.wrong ? '' : this.path(p); }

  private async exec(n: Node, io: Io): Promise<number> {
    const r = this.last = await this.step(n, io);
    /* set -e: a command that fails ends the script, except where its failure is what is asked about */
    if (r !== 0 && this.on.e && !this.excused && (n.k === 'cmd' || n.k === 'arith' || (n.k === 'pipe' && !n.not) || (n.k === 'group' && n.sub))) throw new Exit(r, true);
    return r;
  }
  /** Runs a part whose failure is an answer, not a mistake (set -e lets it pass). */
  private async asked(n: Node, io: Io): Promise<number> { this.excused++; try { return await this.exec(n, io); } finally { this.excused--; } }
  /** Runs a part as a shell of its own, as ( ) and each part of a pipe are: what it sets, its cd and its exit stay in it. */
  private async apart(n: Node, io: Io): Promise<number> {
    const saved = this.keep();
    try { return await this.exec(n, io); }
    catch (e) { if (e instanceof Exit || e instanceof Flow) return e.code; throw e; }
    finally { this.restore(saved); }
  }
  private async step(n: Node, io: Io): Promise<number> {
    this.tick();
    if (Date.now() - this.breath > 40) { this.breath = Date.now(); await new Promise(r => setTimeout(r, 0)); }
    switch (n.k) {
      case 'list': { let r = 0; for (const x of n.items) r = await this.exec(x, io); return r; }
      case 'and': { const a = await this.asked(n.a, io); return a === 0 ? this.exec(n.b, io) : a; }
      case 'or': { const a = await this.asked(n.a, io); return a !== 0 ? this.exec(n.b, io) : a; }
      case 'pipe': {
        if (n.parts.length === 1) return (await this.asked(n.parts[0], io)) === 0 ? 1 : 0;
        let input: string | null = null, r = 0, worst = 0;
        const was = this.last, faults = this.faults, halves = this.halves;
        if (n.not) this.excused++;
        try {
        for (let k = 0; k < n.parts.length; k++) {
          const lastOne = k === n.parts.length - 1;
          let buf = '';
          // what goes down a pipe counts against the same 4 MB as what reaches the screen
          this.last = was;
          r = await this.apart(n.parts[k], { ...(k === 0 ? { stdin: io.stdin, feed: io.feed, bad: io.bad } : { stdin: input, feed: { rest: input ?? '' }, bad: this.faults > faults || this.halves > halves }), out: lastOne ? io.out : s => { buf += s; if (buf.length > LIMITS.output) throw new ShError(TOO_BIG); }, err: io.err, piped: !lastOne || io.piped });
          input = buf; if (r) worst = r;
        }
        } finally { if (n.not) this.excused--; }
        if (this.on.pipefail) r = worst;
        return n.not ? (r === 0 ? 1 : 0) : r;
      }
      case 'func': this.funcs.set(n.name, n.body); return 0;
      case 'group': return this.withRedirs(n.redirs, io, async io2 => {
        // a subshell: exit ends only the subshell, its code is the group's
        return n.sub ? this.apart(n.body, io2) : this.exec(n.body, io2);
      });
      case 'if': return this.withRedirs(n.redirs, io, async io2 => {
        for (const arm of n.arms) if ((await this.asked(arm.cond, io2)) === 0) return this.exec(arm.body, io2);
        return n.else ? this.exec(n.else, io2) : 0;
      });
      case 'for': return this.withRedirs(n.redirs, io, async io2 => {
        const items = n.items ? await this.words(n.items) : [...this.args];
        let r = 0;
        for (const it of items) {
          this.tick(); this.vars.set(n.v, it);
          try { r = await this.exec(n.body, io2); }
          catch (e) { if (e instanceof Flow && e.kind !== 'return') { if (e.n > 1) { e.n--; throw e; } if (e.kind === 'break') break; continue; } throw e; }
        }
        return r;
      });
      case 'while': return this.withRedirs(n.redirs, io, async io2 => {
        let r = 0;
        for (;;) {
          this.tick();
          const c = await this.asked(n.cond, io2);
          if ((c === 0) === n.until) break;
          try { r = await this.exec(n.body, io2); }
          catch (e) { if (e instanceof Flow && e.kind !== 'return') { if (e.n > 1) { e.n--; throw e; } if (e.kind === 'break') break; continue; } throw e; }
        }
        return r;
      });
      case 'case': return this.withRedirs(n.redirs, io, async io2 => {
        const w = (await this.words([n.word], false)).join(' ');
        for (const arm of n.arms) for (const p of arm.pats) {
          /* (a quoted * is a plain one: "*") echo … took every word) */
          const pat = (await this.expand(p)).map(x => (x.q ? plainGlob(x.s) : x.s)).join('');
          if (globRe(pat).test(w)) return this.exec(arm.body, io2);
        }
        return 0;
      });
      case 'cmd': return this.simple(n, io);
      // (( x += 1 )): the sum is worked out; it succeeds when it is not 0
      case 'arith': return this.withRedirs(n.redirs, io, async () => ((await this.arith(n.expr)) ? 0 : 1));
      case 'cfor': return this.withRedirs(n.redirs, io, async io2 => {
        let r = 0;
        if (n.init.trim()) await this.arith(n.init);
        for (;;) {
          this.tick();
          if (n.cond.trim() && !(await this.arith(n.cond))) break;
          try { r = await this.exec(n.body, io2); }
          catch (e) { if (e instanceof Flow && e.kind !== 'return') { if (e.n > 1) { e.n--; throw e; } if (e.kind === 'break') break; } else throw e; }
          if (n.step.trim()) await this.arith(n.step);
        }
        return r;
      });
      case 'time': { const t0 = performance.now(); try { return await this.exec(n.body, io); } finally { io.err(timeTaken(performance.now() - t0, n.posix)); } }
    }
  }

  /** `half`: whether the command could not read all it needed. What it wrote is then not kept: sort missing.txt > all.txt
   *  leaves all.txt as it was, where bash empties it. */
  private async withRedirs(rs: Redir[], io: Io, fn: (io: Io) => Promise<number>, half?: () => boolean): Promise<number> {
    if (!rs.length) return fn(io);
    let stdin = io.stdin, out = io.out, err = io.err, feed = io.feed, piped = io.piped, bad = io.bad;
    const files: { path: string; append: boolean; buf: string[]; errs: boolean; shown: string }[] = [], byErr = new Map<(s: string) => void, typeof files[number]>();
    for (const r of rs) {
      if (r.op === '2>&1') { err = out; const f = byErr.get(out); if (f) f.errs = true; continue; }
      if (r.op === '>&2') { out = err; piped = false; continue; }
      if (/&\d$/.test(r.op)) continue;
      /* one name only: $f with a blank in it, or a * that stands for several files, is no place to write to */
      const named = await this.words([r.to]), target = named[0] ?? '';
      if (named.length > 1 || (/[*?]/.test(target) && !/["'\\$`]/.test(r.to))) { this.faults++; io.err(`${r.to}: ${named.length > 1 ? 'stands for more than one name' : 'no file matches it'}: write one name after ${r.op}, in double quotes if it has blanks\n`); return 1; }
      if (r.op === '<') { const at = await this.at(target), t = await this.fs.read(at); if (t === null) { this.faults++; io.err(`${target || "''"}: ${at || /No such/.test(this.wrong) ? 'no such file' : this.wrong}\n`); return 1; } stdin = t; feed = { rest: t }; bad = false; continue; }   /* a failed command: || and if can still recover */
      if (!r.op.startsWith('2')) piped = true;
      if (target === '/dev/null') { if (/^>[>|]?$/.test(r.op)) out = () => undefined; else if (r.op.startsWith('&')) out = err = () => undefined; else err = () => undefined; continue; }
      /* a place that cannot be written is said before the command runs, as bash does: rm a.txt > "" deletes nothing */
      const to = await this.at(target), no = !to ? this.wrong : await this.fs.isDir(to) ? 'it is a folder' : !/^\/(home|mnt)\//.test(to) ? this.fs.whyNot?.(to) ?? 'read-only here (write to ~, your own folder)' : '';
      if (no) { io.err(`${target || "''"}: not written: ${no}\n`); return 1; }
      if (this.on.C && r.op !== '>|' && !r.op.endsWith('>>') && await this.fs.info(to) !== null) { io.err(`${target}: not written: it is already there, and set -C keeps files from being replaced (>| replaces it)\n`); return 1; }
      const f = { path: to, append: r.op.endsWith('>>'), buf: [] as string[], errs: !/^>/.test(r.op), shown: target };
      files.push(f);
      const sink = (s: string) => { f.buf.push(s); };
      byErr.set(sink, f);
      if (/^>[>|]?$/.test(r.op)) out = sink; else if (r.op.startsWith('&')) out = err = sink; else err = sink;
    }
    let code = 1;
    try { code = await fn({ stdin, out, err, feed, piped, bad }); }
    finally {
      for (const f of files) if (!f.errs && half?.()) { io.err(`${f.shown}: not written: something it needed could not be read, or it ended with an error\n`); code ||= 1; }
      else if (!(await this.fs.write(f.path, f.buf.join(''), f.append))) { io.err(`${f.path}: not written: ${this.fs.whyNot?.(f.path) ?? (f.path.startsWith('/home') ? 'no such folder, or ~ is full' : 'read-only here (write to ~, your own folder)')}\n`); code = 1; }
    }
    return code;
  }

  private async simple(n: Extract<Node, { k: 'cmd' }>, io: Io): Promise<number> {
    /* x=$(command): the code is the command's, so x=$(…) || … sees that it failed */
    this.captured = 0;
    /* (counted from before its words are filled in: echo "$(cat missing.txt)" > all.txt keeps all.txt too) */
    const faults = this.faults, halves = this.halves;
    for (const a of n.assigns) if (!n.words.length) await this.assign(a);
    if (!n.words.length) { const c = this.captured; return this.withRedirs(n.redirs, io, async () => c); }
    let words = n.words[0] === '[[' ? await this.testWords(n.words) : await this.words(n.words);
    // words that all came out empty ("$unset" > f): the assignments and redirections still happen
    if (!words.length) { for (const a of n.assigns) await this.assign(a); const c = this.captured; return this.withRedirs(n.redirs, io, async () => c); }
    // an alias is replaced by what it stands for, once (an alias that names itself, ls='ls -l', runs the command)
    const al = this.expanding.has(words[0]) ? undefined : this.aliases.get(words[0]);
    let line: string | null = null;
    if (al) {
      // one with | ; > and the like is run as the line it stands for, the words typed after it added at its end
      // (quoted, so they are not read again); otherwise its words simply come first
      if (lex(al).some(t => t.t === 'op')) line = `${al} ${words.slice(1).map(w => `'${w.replace(/'/g, `'\\''`)}'`).join(' ')}`;
      else words = [...(await this.words(lex(al).filter(t => t.t === 'w').map(t => t.v))), ...words.slice(1)];
    }
    const saved: [string, string | undefined][] = [];
    for (const a of n.assigns) { const k = a.split('=')[0].replace(/\+$/, ''); saved.push([k, this.vars.get(k)]); await this.assign(a); }
    const name = words[0];
    /* (a command that runs others, and a function, may go on after one that failed: all of what it wrote is kept) */
    const half = this.funcs.has(name) || RUNS.has(name) || name === 'xargs' ? undefined : () => this.faults > faults || this.halves > halves;
    try {
      return await this.withRedirs(n.redirs, io, async io2 => {
        if (line === null) return this.call(words[0], words.slice(1), io2);
        this.expanding.add(name);
        try { return await this.exec(parse(line), io2); } finally { this.expanding.delete(name); }
      }, half);
    }
    finally { for (const [k, v] of saved) if (v === undefined) this.vars.delete(k); else this.vars.set(k, v); }
  }

  /** Set by $( ): how the last one of this command ended. */
  private captured = 0;
  /** What a command reads: the part of the input the commands before it left (read h; sort: sort gets the other lines). */
  private rest(io: Io): Io {
    const feed = io.feed, sh = this; if (!feed && !io.bad) return io;
    let text: string | null | undefined;
    return { out: io.out, err: io.err, piped: io.piped, feed, bad: io.bad, get stdin() { if (text === undefined) { if (io.bad) sh.halves++; if (feed) { text = feed.rest; feed.rest = ''; } else text = io.stdin; } return text; } };
  }
  async call(name: string, args: string[], io: Io): Promise<number> {
    const fn = this.funcs.get(name);
    if (fn) {
      const saved = this.args; this.args = args;
      this.locals.push(new Map());
      try { return await this.exec(fn, io); }
      catch (e) { if (e instanceof Flow && e.kind === 'return') return e.code; throw e; }
      finally {
        this.args = saved;
        // the function's local variables go back to what they were before it ran
        for (const [k, v] of this.locals.pop()!) if (v === undefined) this.vars.delete(k); else this.vars.set(k, v);
      }
    }
    const b = BUILTINS[name];
    if (b) { try { return await b(args, RUNS.has(name) ? io : this.rest(io), this); } catch (e) { if (e instanceof Exit || e instanceof Flow || (e instanceof ShError && /^(\^C|stopped)/.test(e.message))) throw e; this.faults++; io.err(`${name}: ${(e as Error).message}\n`); return 1; } }
    const a = this.app[name];
    if (a) { try { return await a.cmd(args, this.rest(io), this); } catch (e) { this.faults++; io.err(`${name}: ${(e as Error).message}\n`); return 1; } }
    this.faults++;
    const near = closest(name, [...Object.keys(BUILTINS), ...Object.keys(this.app), ...this.funcs.keys()]);
    io.err(`${name}: command not found.${near ? ` Did you mean ${near}?` : ''} Type help to see the commands.\n`);
    return 127;
  }

  /** Aliases being run as a line, so one that names itself is not run again inside itself. */
  private expanding = new Set<string>();

  private async assign(a: string) {
    const m = /^([A-Za-z_]\w*)(\+?)=(.*)$/s.exec(a)!;
    const v = (await this.words([m[3]], false)).join(' ');
    const next = m[2] ? (this.vars.get(m[1]) ?? '') + v : v;
    // x="$x$x" in a loop doubles a variable each time: it stops at the size the screen may take, not at memory's end
    if (next.length > LIMITS.output) throw new ShError(TOO_BIG);
    this.vars.set(m[1], next);
  }

  // ---------------------------------------------------------------- expansion
  /** The words of a [[ … ]]: each stays one word, never split and never taken for file names. What follows == or != is
   *  a pattern and what follows =~ a regular expression; the quoted part of either stands for itself. */
  private async testWords(raw: string[]): Promise<string[]> {
    const out: string[] = [];
    for (const [k, w] of raw.entries()) {
      if (/^(&&|\|\||[()<>!]|\[\[|\]\])$/.test(w)) { out.push(w); continue; }
      const parts = await this.expand(w), was = k > 2 ? raw[k - 1] : '';
      const quote = /^(==?|!=)$/.test(was) ? plainGlob : was === '=~' ? (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') : (s: string) => s;
      out.push(parts.map(p => (p.q ? quote(p.s) : p.s)).join(''));
    }
    return out;
  }
  /** Words as the command gets them: quotes taken off, $… and $(…) filled in, unquoted results split and globbed. */
  async words(raw: string[], split = true): Promise<string[]> {
    const out: string[] = [];
    for (const w of split ? raw.flatMap(braces) : raw) {
      // "$@" is each argument as a word of its own (none when there are none), not all of them joined into one
      if (split && (w === '"$@"' || w === '"${@}"')) { out.push(...this.args); continue; }
      const parts = await this.expand(w);
      if (!split) { out.push(parts.map(p => p.s).join('')); continue; }
      // split unquoted pieces on whitespace, keep quoted pieces whole
      let cur: string[] = [], pat: string[] = [], has = false, glob = false;
      const words: { w: string; pat: string; glob: boolean }[] = [];
      /* (beside the word, the pattern it is when it names files: a quoted * there is a plain one) */
      const add = (s: string, q: boolean) => { cur.push(s); pat.push(q ? plainGlob(s) : s.replace(/\\/g, '\\\\')); has = true; if (!q && /[*?[]/.test(s)) glob = true; };
      const end = () => { words.push({ w: cur.join(''), pat: pat.join(''), glob }); cur = []; pat = []; has = false; glob = false; };
      /* (IFS as set: its spaces part words, any other sign of it ends a word, an empty one too) */
      const ifs = this.vars.get('IFS');
      const own = (s: string) => {
        const at = (x: string) => { if (x) add(x, false); }, soft = (c: string) => ' \t\n'.includes(c) && ifs!.includes(c);
        for (let k = 0; k < s.length;) {
          let e = k; while (e < s.length && !ifs!.includes(s[e])) e++;
          at(s.slice(k, e)); if (e >= s.length) return;
          k = e; while (k < s.length && soft(s[k])) k++;
          const hard = k < s.length && ifs!.includes(s[k]); if (hard) { k++; while (k < s.length && soft(s[k])) k++; }
          if (has || hard) end();
        }
      };
      for (const p of parts) {
        if (p.q) { add(p.s, true); continue; }
        if (!p.exp) { add(p.s, false); continue; }
        if (ifs !== undefined && ifs !== ' \t\n') { own(p.s); continue; }
        const bits = p.s.split(/[ \t\n]+/);
        bits.forEach((b, k) => { if (k > 0 && has) end(); if (b) add(b, false); });
      }
      if (has || parts.every(p => p.q)) end();
      for (const x of words) {
        if (x.glob) { const g = await this.glob(x.pat); if (g.length) { out.push(...g); continue; } }
        out.push(x.w);
      }
    }
    return out;
  }
  /** The names a pattern stands for, written as the pattern is (../*.txt gives ../a.txt), one part after the other: a
   *  part before a / must be a folder that is there, and a pattern that ends in / stands for folders only. */
  private async glob(pat: string): Promise<string[]> {
    const segs = pat.split('/');
    let found = [{ shown: '', at: this.cwd }];
    for (let k = 0; k < segs.length; k++) {
      const s = segs[k], next: typeof found = [];
      for (const d of found) {
        if (!s && !k) { next.push({ shown: '/', at: '/' }); continue; }
        if (k && !(await this.fs.isDir(d.at))) continue;
        const pre = !d.shown || d.shown.endsWith('/') ? d.shown : `${d.shown}/`;
        if (!s) { next.push({ shown: pre, at: d.at }); continue; }
        const under = (n: string) => `${d.at === '/' ? '' : d.at}/${n}`;
        if (!/[*?[]/.test(s.replace(/\\./g, ''))) {
          const n = s.replace(/\\(.)/g, '$1'), at = n === '.' ? d.at : n === '..' ? d.at.replace(/\/[^/]*$/, '') || '/' : under(n);
          if (k < segs.length - 1 || (await this.fs.isDir(at)) || (await this.fs.read(at)) !== null) next.push({ shown: pre + n, at });
          continue;
        }
        const re = globRe(s);
        for (const x of (await this.fs.list(d.at)) ?? []) { const n = x.replace(/\/$/, ''); if (re.test(n) && (s.startsWith('.') || !n.startsWith('.'))) next.push({ shown: pre + n, at: under(n) }); }
      }
      found = next;
    }
    /* (in the order of the letters' codes, capitals first, as ls lists them) */
    return found.map(x => x.shown).sort();
  }

  /** One word into pieces: q = quoted (never split or globbed), exp = came from an expansion (split when unquoted). */
  private async expand(w: string): Promise<{ s: string; q: boolean; exp: boolean }[]> {
    const out: { s: string; q: boolean; exp: boolean }[] = [];
    let i = 0;
    if (w === '~' || w.startsWith('~/')) { out.push({ s: '/home', q: true, exp: false }); i = 1; }
    let lit = '';
    const flushLit = () => { if (lit) { out.push({ s: lit, q: false, exp: false }); lit = ''; } };
    while (i < w.length) {
      const c = w[i];
      if (c === "'") { flushLit(); const e = w.indexOf("'", i + 1); out.push({ s: w.slice(i + 1, e), q: true, exp: false }); i = e + 1; continue; }
      if (c === '"') { flushLit(); const e = closeDq(w, i); out.push({ s: await this.dq(w.slice(i + 1, e)), q: true, exp: false }); i = e + 1; continue; }
      if (c === '\\') { flushLit(); out.push({ s: w[i + 1] ?? '', q: true, exp: false }); i += 2; continue; }
      // $'a\tb': quoted, with its backslash escapes read (\n \t \\ \xHH \0NNN)
      if (c === '$' && w[i + 1] === "'") { flushLit(); const e = w.indexOf("'", i + 2); out.push({ s: cEscapes(w.slice(i + 2, e < 0 ? undefined : e)), q: true, exp: false }); i = e < 0 ? w.length : e + 1; continue; }
      if (c === '$' || c === '`') { const r = await this.dollar(w, i); if (r) { flushLit(); out.push({ s: r.s, q: false, exp: true }); i = r.end; continue; } }
      lit += c; i++;
    }
    flushLit();
    // the pieces are counted before they are joined into one word ("$x$x$x…" of a large x)
    if (out.reduce((n, p) => n + p.s.length, 0) > LIMITS.output) throw new ShError(TOO_BIG);
    if (!out.length) out.push({ s: '', q: false, exp: true });
    return out;
  }
  private async dq(s: string): Promise<string> {
    let r = '', i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '\\' && '$`"\\\n'.includes(s[i + 1] ?? '')) { r += s[i + 1]; i += 2; continue; }
      if (c === '$' || c === '`') { const d = await this.dollar(s, i); if (d) { r += d.s; if (r.length > LIMITS.output) throw new ShError(TOO_BIG); i = d.end; continue; } }
      r += c; i++;
    }
    return r;
  }
  private async dollar(s: string, i: number): Promise<{ s: string; end: number } | null> {
    if (s[i] === '`') { const e = s.indexOf('`', i + 1); return { s: await this.capture(s.slice(i + 1, e)), end: e + 1 }; }
    const n = s[i + 1];
    if (n === '(' && s[i + 2] === '(') { const e = closeParen(s, i + 1); return { s: String(await this.arith(s.slice(i + 3, e - 1))), end: e + 1 }; }
    if (n === '(') { const e = closeParen(s, i + 1); return { s: await this.capture(s.slice(i + 2, e)), end: e + 1 }; }
    if (n === '{') { const e = closeBrace(s, i + 1); return { s: await this.brace(s.slice(i + 2, e)), end: e + 1 }; }
    if (n !== undefined && /[?#$@*0-9!]/.test(n)) return { s: this.special(n), end: i + 2 };
    const m = /^[A-Za-z_]\w*/.exec(s.slice(i + 1));
    if (m) return { s: this.get(m[0]), end: i + 1 + m[0].length };
    return null;
  }
  private special(n: string): string {
    if (n === '?') return String(this.last);
    if (n === '#') return String(this.args.length);
    if (n === '$') return '1';
    if (n === '@' || n === '*') return this.args.join(' ');
    if (n === '0') return this.arg0;
    if (n === '!') return '';
    if (this.args[Number(n) - 1] === undefined) this.unset(n);
    return this.args[Number(n) - 1] ?? '';
  }
  private async brace(e: string): Promise<string> {
    // ${#@} and ${#*} count the arguments, as $# does
    if (e === '#@' || e === '#*') return String(this.args.length);
    if (e.startsWith('#')) return String((this.get(e.slice(1))).length);
    const m = FORM.exec(e);
    if (!m) throw new ShError(`\${${e}}: not a form this shell knows`);
    /* (${1:-x}: an argument not given is not set) */
    const name = m[1], set = /^[1-9]$/.test(name) ? this.args[Number(name) - 1] !== undefined : this.vars.has(name) || /^[0@*#?]$/.test(name);
    const v = !set && m[2] ? '' : this.get(name);
    if (m[2]) {
      const empty = e.includes(`${name}:`) ? v === '' : !set, w = await this.dq(unDq(m[3]));
      if (m[2] === '-') return empty ? w : v;
      if (m[2] === '=') { if (empty) { this.vars.set(name, w); return w; } return v; }
      if (m[2] === '+') return empty ? '' : w;
      if (m[2] === '?') { if (empty) throw new ShError(`${name}: ${w || 'not set'}`); return v; }
    }
    if (m[4]) {
      const src = globRe(await this.dq(m[5]), false).source;
      if (m[4] === '#') return v.replace(new RegExp(`^${src.replace(/\.\*/g, '.*?')}`), '');
      if (m[4] === '##') return v.replace(new RegExp(`^${src}`), '');
      if (m[4] === '%') { for (let k = v.length; k >= 0; k--) if (new RegExp(`^${src}$`).test(v.slice(k))) return v.slice(0, k); return v; }
      for (let k = 0; k <= v.length; k++) if (new RegExp(`^${src}$`).test(v.slice(k))) return v.slice(0, k);
      return v;
    }
    if (m[7] !== undefined && e.includes('/')) { const find = globRe(await this.dq(m[7]), false).source, rep = await this.dq(m[8] ?? ''); return v.replace(new RegExp(find, m[6] ? 'g' : ''), () => rep); }
    if (m[9] !== undefined) {
      const off = Number(m[9]), len = m[10] !== undefined ? Number(m[10]) : undefined, st = off < 0 ? Math.max(0, v.length + off) : off;
      if (len === undefined) return v.slice(st);
      // a negative length counts back from the end: ${x:1:-1} is all but the first and last
      if (len < 0) { const end = v.length + len; if (end < st) throw new ShError(`\${${e}}: the length ends before the start`); return v.slice(st, end); }
      return v.slice(st, st + len);
    }
    return v;
  }
  get(name: string): string { if (/^[0-9@*#?]$/.test(name)) return this.special(name); const v = this.vars.get(name); if (v === undefined) this.unset(name); return v ?? ''; }
  /** set -u: a variable that was never set ends the script (a mistyped name is not an empty one). */
  private unset(name: string) { if (this.on.u) throw new ShError(`stopped: $${name} is not set (set -u)`); }

  /** $(…): its output, trailing newlines taken off. Variables changed inside stay inside. */
  async capture(src: string): Promise<string> {
    let buf = '';
    const saved = this.keep(), excused = this.excused;
    /* (as in bash, set -e does not go into $( ); how it ends is what x=$( ) ends with) */
    this.on.e = false;
    // $( ) runs as a subshell: an exit inside it ends only it; its errors still reach the screen
    try { this.last = await this.exec(parse(src), { stdin: null, piped: true, out: s => { buf += s; if (buf.length > LIMITS.output) throw new ShError(TOO_BIG); }, err: s => this.errOut(s) }); }
    catch (e) { if (e instanceof Exit) this.last = e.code; else throw e; }
    finally { this.restore(saved); this.excused = excused; }
    this.captured = this.last;
    return buf.replace(/\n+$/, '');
  }
  /** What a subshell may change and must give back: variables, functions, aliases, exports and folders. */
  keep() { return { args: this.args, arg0: this.arg0, on: { ...this.on }, vars: new Map(this.vars), funcs: new Map(this.funcs), aliases: new Map(this.aliases), exported: new Set(this.exported), cwd: this.cwd, oldpwd: this.oldpwd }; }
  restore(k: ReturnType<Shell['keep']>) { this.args = k.args; this.arg0 = k.arg0; this.on = k.on; this.vars = k.vars; this.funcs = k.funcs; this.aliases = k.aliases; this.exported = k.exported; this.cwd = k.cwd; this.oldpwd = k.oldpwd; }

  // ---------------------------------------------------------------- arithmetic
  async arith(src: string): Promise<bigint> {
    const text = await this.dq(src);
    return arith(text, n => intOf(this.get(n)), (n, v) => this.vars.set(n, String(v)));
  }
}

/** A variable's value in a sum: a whole number to its last digit; anything that is no number is 0. */
export const intOf = (v: string | undefined): bigint => (/^\s*[-+]?\d+\s*$/.test(v ?? '') ? BigInt.asIntN(64, BigInt(v!)) : Number.isFinite(Number(v ?? 0)) ? BigInt(Math.trunc(Number(v ?? 0))) : 0n);
/** Integer arithmetic as in $(( )), in 64 bits as bash has it: + - * / % **, comparisons, && || !, ?:, = += -= *= /=, ++ --, ( ). */
export function arith(src: string, get: (n: string) => bigint, set: (n: string, v: bigint) => void): bigint {
  const t = src.match(/0[xX][0-9a-fA-F]+|\d+|[A-Za-z_]\w*|\*\*|<<|>>|<=|>=|==|!=|&&|\|\||\+\+|--|[+\-*/%]=|[-+*/%()<>!?:=&|^~,]/g) ?? [];
  let i = 0;
  const peek = () => t[i], eat = (v: string) => { if (t[i] === v) { i++; return true; } return false; };
  const P: Record<string, number> = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10, '**': 11 };
  const wrap = (x: bigint) => BigInt.asIntN(64, x), yes = (x: boolean) => (x ? 1n : 0n);
  const power = (a: bigint, b: bigint) => { if (b < 0n) { if (dead) return 0n; throw new ShError('a power below 0'); } let v = 1n; for (; b > 0n; b >>= 1n) { if (b & 1n) v = wrap(v * a); a = wrap(a * a); } return v; };
  // inside the side of && || ?: that is not taken: read for its shape, but nothing is set and nothing fails
  let dead = 0;
  const put = (n: string, v: bigint) => { if (!dead) set(n, v); };
  const bin = (op: string, a: bigint, b: bigint): bigint => {
    switch (op) {
      case '+': return wrap(a + b); case '-': return wrap(a - b); case '*': return wrap(a * b);
      case '/': if (!b) { if (dead) return 0n; throw new ShError('division by 0'); } return wrap(a / b);
      case '%': if (!b) { if (dead) return 0n; throw new ShError('division by 0'); } return a % b;
      case '**': return power(a, b); case '<<': return wrap(a << (b & 63n)); case '>>': return a >> (b & 63n);
      case '<': return yes(a < b); case '>': return yes(a > b); case '<=': return yes(a <= b); case '>=': return yes(a >= b);
      case '==': return yes(a === b); case '!=': return yes(a !== b); case '&': return a & b; case '|': return a | b; case '^': return a ^ b;
      case '&&': return yes(!!a && !!b); case '||': return yes(!!a || !!b);
    }
    return 0n;
  };
  const unary = (): bigint => {
    if (eat('-')) return wrap(-unary()); if (eat('+')) return unary(); if (eat('!')) return yes(!unary()); if (eat('~')) return ~unary();
    if (peek() === '++' || peek() === '--') { const op = t[i++], n = t[i++]; const v = get(n) + (op === '++' ? 1n : -1n); put(n, v); return v; }
    if (eat('(')) { const v = expr(); if (!eat(')')) throw new ShError('a ( is not closed'); return v; }
    const x = t[i++];
    if (x === undefined) throw new ShError('a number is missing');
    // 0x10 is hex and 010 octal, as in bash
    if (/^0[xX]/.test(x)) return wrap(BigInt(x));
    if (/^0\d+$/.test(x)) { if (/[89]/.test(x)) throw new ShError(`${x}: not an octal number`); return wrap(BigInt(`0o${x.slice(1)}`)); }
    if (/^\d+$/.test(x)) return wrap(BigInt(x));
    if (/^[A-Za-z_]/.test(x)) {
      if (peek() === '++' || peek() === '--') { const op = t[i++], v = get(x); put(x, v + (op === '++' ? 1n : -1n)); return v; }
      if (peek() === '=' ) { i++; const v = expr(); put(x, v); return v; }
      if (/^[+\-*/%]=$/.test(peek() ?? '')) { const op = t[i++][0], v = bin(op, get(x), expr()); put(x, v); return v; }
      return get(x);
    }
    throw new ShError(`"${x}" is not a number`);
  };
  const binary = (min: number): bigint => {
    let a = unary();
    for (;;) {
      const op = peek();
      if (op === undefined || !(op in P) || P[op] < min) return a;
      i++;
      // && and || stop early: the right side is not worked out when the left decides
      const skip = (op === '&&' && !a) || (op === '||' && !!a);
      if (skip) dead++;
      const b = binary(op === '**' ? P[op] : P[op] + 1);
      if (skip) { dead--; a = op === '||' ? 1n : 0n; continue; }
      a = bin(op, a, b);
    }
  };
  const expr = (): bigint => {
    const c = binary(1);
    if (eat('?')) {
      // only the side chosen is worked out
      if (!c) dead++; const a = expr(); if (!c) dead--;
      if (!eat(':')) throw new ShError('?: is missing its :');
      if (c) dead++; const b = expr(); if (c) dead--;
      return c ? a : b;
    }
    return c;
  };
  if (!t.length) return 0n;
  let v = expr();
  while (eat(',')) v = expr();
  if (i < t.length) throw new ShError(`"${t[i]}" was not expected`);
  return v;
}

/** The backslash escapes of $'…', as bash reads them. */
function cEscapes(s: string): string {
  const one: Record<string, string> = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', e: '\x1b', f: '\f', v: '\v', '\\': '\\', "'": "'", '"': '"' };
  return s.replace(/\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|.)/g, (m, c: string) => (c[0] === 'x' && c.length > 1 ? String.fromCharCode(parseInt(c.slice(1), 16)) : /^[0-7]+$/.test(c) ? String.fromCharCode(parseInt(c, 8)) : one[c] ?? m));
}

/** Brace expansion, as bash does it before anything else: a{b,c}d is abd acd, {1..5} is 1 2 3 4 5, {a..e} a to e,
 *  {01..10} keeps the zeros, {1..10..3} counts by 3; nested and side by side too. A { } in quotes, ${…}, or one
 *  with neither a comma nor .. ({} {x}) stays as it is. */
export function braces(w: string): string[] {
  let q = '';
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if (q) { if (c === '\\' && q === '"') i++; else if (c === q) q = ''; continue; }
    if (c === "'" || c === '"') { q = c; continue; }
    if (c === '\\') { i++; continue; }
    if (c !== '{' || w[i - 1] === '$') continue;
    // the } that closes it, and the commas at its own level
    let depth = 0, k = i + 1, qq = '';
    const commas: number[] = [];
    for (; k < w.length; k++) {
      const d = w[k];
      if (qq) { if (d === '\\' && qq === '"') k++; else if (d === qq) qq = ''; continue; }
      if (d === "'" || d === '"') { qq = d; continue; }
      if (d === '\\') { k++; continue; }
      if (d === '{') depth++;
      else if (d === '}') { if (!depth) break; depth--; }
      else if (d === ',' && !depth) commas.push(k);
    }
    if (k >= w.length) return [w];
    const pre = w.slice(0, i), inner = w.slice(i + 1, k), post = w.slice(k + 1);
    let items: string[] | null = null;
    if (commas.length) { items = []; let from = i + 1; for (const c2 of [...commas, k]) { items.push(w.slice(from, c2)); from = c2 + 1; } }
    else {
      const m = /^(-?\d+)\.\.(-?\d+)(?:\.\.(-?\d+))?$/.exec(inner) ?? /^([a-zA-Z])\.\.([a-zA-Z])(?:\.\.(-?\d+))?$/.exec(inner);
      if (m) {
        const num = /\d/.test(m[1]), a = num ? Number(m[1]) : m[1].charCodeAt(0), b = num ? Number(m[2]) : m[2].charCodeAt(0);
        // {01..10}: as wide as the wider end, with zeros in front
        const step = Math.abs(Number(m[3] ?? 1)) || 1, width = num && (/^-?0\d/.test(m[1]) || /^-?0\d/.test(m[2])) ? Math.max(m[1].length, m[2].length) : 0;
        if (Math.abs(b - a) / step > 100_000) throw new ShError(`{${inner}}: more than 100,000 words`);
        items = [];
        for (let v = a; a <= b ? v <= b : v >= b; v += a <= b ? step : -step) items.push(num ? (width ? `${v < 0 ? '-' : ''}${String(Math.abs(v)).padStart(width - (v < 0 ? 1 : 0), '0')}` : String(v)) : String.fromCharCode(v));
      }
    }
    // not a brace expansion: it stays, and one later in the word may still be
    if (!items) return braces(w.slice(k + 1)).map(r => w.slice(0, k + 1) + r);
    return items.flatMap(x => braces(pre + x + post));
  }
  return [w];
}

const CLASSES: Record<string, string> = { digit: '0-9', alpha: 'A-Za-z', alnum: 'A-Za-z0-9', upper: 'A-Z', lower: 'a-z', space: ' \t\n\r\f\v', blank: ' \t', xdigit: '0-9A-Fa-f' };
/** Text as a pattern that matches only itself. */
const plainGlob = (s: string) => s.replace(/[*?[\]\\]/g, '\\$&');
/** A shell pattern (* ? [abc] [!a-z]) as a regular expression for the whole name. */
export function globRe(p: string, anchor = true): RegExp {
  let r = '';
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '*') r += '.*';
    else if (c === '?') r += '.';
    /* ([[:digit:]]: the ] of a class in it is not the end) */
    else if (c === '[') { const m = /^\[[!^]?\]?(?:\[:\w+:\]|[^\]])*\]/.exec(p.slice(i)), e = m ? i + m[0].length - 1 : -1; if (e < 0) { r += '\\['; continue; } let cls = p.slice(i + 1, e).replace(/\[:(\w+):\]/g, (x, n: string) => CLASSES[n] ?? x); if (cls[0] === '!') cls = '^' + cls.slice(1); r += `[${cls.replace(/[\\\]]/g, '\\$&')}]`; i = e; }
    else if (c === '\\' && i + 1 < p.length) { r += p[++i].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'); }
    else r += c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  }
  return new RegExp(anchor ? `^${r}$` : r, 's');
}

/** How long a timed command took: time's own line, or POSIX's (time -p). */
export const timeTaken = (ms: number, posix: boolean) => (posix ? `real ${(ms / 1000).toFixed(2)}\nuser 0.00\nsys 0.00\n` : `\nreal ${(ms / 1000).toFixed(3)}s\n`);

// builtins are filled in by builtins.ts (kept apart: the shell above is the language, they are the commands)
export const BUILTINS: Record<string, Builtin> = {};
export const HELP: Record<string, [string, string]> = {};
/** What is looked at before a line runs: a command's words (null where only running says what they are); throws when
 *  the command would not take them. Filled in by builtins.ts. */
export const CHECKS: Record<string, (words: (string | null)[], sh: Shell) => void> = {};
/** Commands that run others with the input they were given: they hand it on whole, and read none of it themselves. */
const RUNS = new Set(['read', 'source', '.', 'sh', 'bash', 'time', 'egrep', 'fgrep']);
/** The functions a line makes. */
function funcNames(n: Node): string[] {
  switch (n.k) {
    case 'func': return [n.name, ...funcNames(n.body)];
    case 'list': return n.items.flatMap(funcNames);
    case 'and': case 'or': return [...funcNames(n.a), ...funcNames(n.b)];
    case 'if': return [...n.arms.flatMap(a => [...funcNames(a.cond), ...funcNames(a.body)]), ...(n.else ? funcNames(n.else) : [])];
    case 'group': case 'for': case 'while': case 'cfor': case 'time': return funcNames(n.body);
    default: return [];
  }
}
export function builtin(names: string | string[], usage: string, help: string, fn: Builtin) {
  for (const n of Array.isArray(names) ? names : [names]) { BUILTINS[n] = fn; HELP[n] = [usage, help]; }
}
export { Exit, Flow };
