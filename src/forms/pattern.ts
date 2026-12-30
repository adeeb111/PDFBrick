// Pattern rules ("what this field accepts") match the whole answer. A pattern comes inside the PDF, from whoever made
// the form, and the browser's own matcher can take minutes or longer on some patterns ((a+)+$ on 30 letters freezes
// the window). So patterns are matched here instead, by following every way through the pattern at once, one letter at
// a time: the time grows with the answer's length times the pattern's size, never more.
//
// What patterns can use: letters, . (any letter but a line break), [abc] [^a-z] classes, \d \w \s \D \W \S, escaped
// marks (\. \( \\ ...), \n \t \r, groups ( ) and (?: ), | for either, the counts * + ? {n} {n,} {n,m} (a ? after a
// count is accepted and changes nothing for a whole-answer match), and ^ $. Anything else (back references,
// look-ahead) cannot be checked and the rule is passed over, as a pattern that does not read is.

type Test = (c: string) => boolean;
type Ast =
  | { t: 'chr'; test: Test } | { t: 'seq'; items: Ast[] } | { t: 'alt'; items: Ast[] }
  | { t: 'rep'; a: Ast; min: number; max: number } | { t: 'bol' } | { t: 'eol' };

class Unsupported extends Error {}

/** Limits: counts above this are refused, and so is a pattern that grows past MAX_STATES when its counts are written out. */
const MAX_COUNT = 1000, MAX_STATES = 20000;

const isDigit: Test = c => c >= '0' && c <= '9';
const isWord: Test = c => /\w/.test(c);
const isSpace: Test = c => /\s/.test(c);
const not = (t: Test): Test => c => !t(c);

function parsePattern(pattern: string): Ast {
  /* (by whole characters, as the answer is read: an emoji is one, not two halves) */
  const src = [...pattern], count = (at: number) => src.slice(at, src.indexOf('}', at) + 1).join('');
  let i = 0;
  const peek = () => src[i];
  /* the letter after a backslash */
  const escape = (): Test => {
    const c = src[i++];
    if (c === undefined) throw new Unsupported();
    switch (c) {
      case 'd': return isDigit; case 'D': return not(isDigit);
      case 'w': return isWord; case 'W': return not(isWord);
      case 's': return isSpace; case 'S': return not(isSpace);
      case 'n': return x => x === '\n'; case 't': return x => x === '\t'; case 'r': return x => x === '\r';
      case 'f': return x => x === '\f'; case 'v': return x => x === '\v';
    }
    if (/[A-Za-z0-9]/.test(c)) throw new Unsupported();
    return x => x === c;
  };
  const cls = (): Test => {
    const neg = peek() === '^'; if (neg) i++;
    const parts: Test[] = [], named: Record<string, string> = { n: '\n', t: '\t', r: '\r', f: '\f', v: '\v' };
    while (i < src.length && peek() !== ']') {
      let lo: string | null = null, t: Test;
      if (peek() === '\\') { i++; const at = src[i]; t = escape(); if (!/[dDwWsS]/.test(at)) lo = named[at] ?? at; }
      else { lo = src[i++]; t = x => x === lo; }
      if (lo !== null && peek() === '-' && src[i + 1] !== undefined && src[i + 1] !== ']') {
        i++;
        let hi = src[i++];
        if (hi === '\\') { hi = src[i++]; if (hi === undefined || /[A-Za-z0-9]/.test(hi)) throw new Unsupported(); }
        const a = lo, b = hi;
        /* (from a later letter to an earlier one is a mistake, as the browser's matcher says: nothing could match it) */
        const from = a.codePointAt(0)!, to = b.codePointAt(0)!;
        if (from > to) throw new Unsupported();
        t = x => x.codePointAt(0)! >= from && x.codePointAt(0)! <= to;
      }
      parts.push(t);
    }
    if (peek() !== ']') throw new Unsupported();
    i++;
    return neg ? c => !parts.some(p => p(c)) : c => parts.some(p => p(c));
  };
  const alt = (): Ast => {
    const items = [seq()];
    while (peek() === '|') { i++; items.push(seq()); }
    return items.length === 1 ? items[0] : { t: 'alt', items };
  };
  const seq = (): Ast => {
    const items: Ast[] = [];
    while (i < src.length && peek() !== '|' && peek() !== ')') items.push(counted(atom()));
    return { t: 'seq', items };
  };
  const atom = (): Ast => {
    const c = src[i++];
    if (c === '(') {
      if (peek() === '?') { if (src[i + 1] !== ':') throw new Unsupported(); i += 2; }
      const a = alt();
      if (peek() !== ')') throw new Unsupported();
      i++;
      return a;
    }
    if (c === '[') return { t: 'chr', test: cls() };
    if (c === '\\') return { t: 'chr', test: escape() };
    if (c === '.') return { t: 'chr', test: x => x !== '\n' && x !== '\r' };
    if (c === '^') return { t: 'bol' };
    if (c === '$') return { t: 'eol' };
    /* a count with nothing before it is not a pattern (as in the browser's matcher) */
    if (c === '*' || c === '+' || c === '?') throw new Unsupported();
    if (c === '{' && /^\d+(,\d*)?\}/.test(count(i))) throw new Unsupported();
    return { t: 'chr', test: x => x === c };
  };
  const counted = (a: Ast): Ast => {
    for (;;) {
      const c = peek();
      let min: number, max: number;
      if (c === '*') { min = 0; max = Infinity; i++; }
      else if (c === '+') { min = 1; max = Infinity; i++; }
      else if (c === '?') { min = 0; max = 1; i++; }
      else if (c === '{') {
        const m = /^\{(\d+)(,(\d*))?\}/.exec(count(i));
        if (!m) return a;
        min = Number(m[1]); max = m[2] === undefined ? min : m[3] === '' ? Infinity : Number(m[3]);
        if (min > MAX_COUNT || (max !== Infinity && (max > MAX_COUNT || max < min))) throw new Unsupported();
        i += m[0].length;
      }
      else return a;
      if (peek() === '?') i++;
      a = { t: 'rep', a, min, max };
    }
  };
  const a = alt();
  if (i < src.length) throw new Unsupported();
  return a;
}

/* the pattern as a list of steps: a letter test, a fork (two ways on), or an edge check (^ $), each with where it goes */
type State = { k: 'chr'; test: Test; out: number } | { k: 'fork'; a: number; b: number } | { k: 'bol' | 'eol'; out: number } | { k: 'end' };

function compile(ast: Ast): State[] {
  const states: State[] = [];
  const add = (s: State) => { if (states.length >= MAX_STATES) throw new Unsupported(); states.push(s); return states.length - 1; };
  /* builds the steps for `a` so they lead on to `next`; returns where they start */
  const build = (a: Ast, next: number): number => {
    switch (a.t) {
      case 'chr': return add({ k: 'chr', test: a.test, out: next });
      case 'bol': return add({ k: 'bol', out: next });
      case 'eol': return add({ k: 'eol', out: next });
      case 'seq': { let at = next; for (let j = a.items.length - 1; j >= 0; j--) at = build(a.items[j], at); return at; }
      case 'alt': { const starts = a.items.map(x => build(x, next)); return starts.reduceRight((b, s) => add({ k: 'fork', a: s, b })); }
      case 'rep': {
        let at = next;
        if (a.max === Infinity) {
          const loop = add({ k: 'fork', a: -1, b: next });
          (states[loop] as { a: number }).a = build(a.a, loop);
          at = loop;
        } else {
          /* each optional copy: take it and go on to the next one, or skip the rest */
          for (let j = a.max - a.min; j > 0; j--) { const take = build(a.a, at); at = add({ k: 'fork', a: take, b: next }); }
        }
        for (let j = 0; j < a.min; j++) at = build(a.a, at);
        return at;
      }
    }
  };
  const end = add({ k: 'end' });
  const start = build(ast, end);
  states.push({ k: 'fork', a: start, b: start });
  return states;
}

/** Whether the whole of `text` matches `pattern`, or null when the pattern cannot be read or uses what is not
 *  supported here (the rule is then passed over). */
export function matchWhole(pattern: string, text: string): boolean | null {
  let states: State[];
  try { states = compile(parsePattern(pattern)); } catch (e) { if (e instanceof Unsupported || e instanceof RangeError) return null; throw e; }
  const start = states.length - 1, chars = [...text];
  /* (an answer this long for a pattern this large is not looked at: it would keep the window busy) */
  if (states.length * chars.length > 50_000_000) return null;
  const seen = new Uint32Array(states.length);
  let round = 0;
  const reach = (from: number[], pos: number) => {
    const out: number[] = [], stack = [...from]; round++;
    while (stack.length) {
      const s = stack.pop()!;
      if (seen[s] === round) continue;
      seen[s] = round;
      const st = states[s];
      if (st.k === 'fork') { stack.push(st.b, st.a); }
      else if (st.k === 'bol') { if (pos === 0) stack.push(st.out); }
      else if (st.k === 'eol') { if (pos === chars.length) stack.push(st.out); }
      else out.push(s);
    }
    return out;
  };
  let now = reach([start], 0);
  for (let p = 0; p < chars.length && now.length; p++) {
    const next: number[] = [];
    for (const s of now) { const st = states[s]; if (st.k === 'chr' && st.test(chars[p])) next.push(st.out); }
    now = reach(next, p + 1);
  }
  return now.some(s => states[s].k === 'end');
}
