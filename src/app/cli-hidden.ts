// Where the words the person hides from AI stand in a text, for the page side: pictures of pages, searches, changes and
// redactions made for an AI app. The same rule as src-tauri/src/hidden.rs, which puts the marks in every answer: amounts
// however they are written, a name with _ - or nothing between its words or in two cells, one cut off by "…". Both are
// held to one list of cases (SAME_CASES there, tests/round4-agent.test.ts).

export interface Place { at: number; end: number; /** which of the words */ n: number }
interface Folded { c: string[]; /** where each letter stands in the text, and where it ends */ at: number[]; to: number[]; /** as written */ was: string[] }

const CUT = '\u2026', PART = 3;
const UNSEEN = /[\u00ad\u034f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ufe00-\ufe0f\ufffe\u115f\u1160\u3164\uffa0\u{e0000}-\u{e007f}]|(?!\s)\p{Cc}/u;
const accent = (c: string) => c >= '\u0300' && c <= '\u036f';
const SAME: [RegExp, string][] = [[/[\u2018-\u201b\u02bc\u2032\u00b4]/, "'"], [/[\u201c-\u201f\u00ab\u00bb\u2033]/, '"'], [/[\u2010-\u2015\u2212]/, '-']];
/** The letters in one form for comparing: small, joined and wide letters and accents apart, one kind of quote and dash. */
function folded(s: string): Folded {
  const f: Folded = { c: [], at: [], to: [], was: [] };
  const put = (c: string, at: number, to: number, was: string) => { f.c.push(c); f.at.push(at); f.to.push(to); f.was.push(was); };
  for (let i = 0; i < s.length;) {
    const x = String.fromCodePoint(s.codePointAt(i)!), at = i, code = x.charCodeAt(0); i += x.length;
    if (code >= 32 && code < 127) { put(x.toLowerCase(), at, i, x); continue; }
    if (UNSEEN.test(x)) { if (/[\u00ad\ufffe\u0002]/.test(x)) while (/[\r\n]/.test(s[i] ?? '')) i++; continue; }
    const same = SAME.find(([r]) => r.test(x));
    if (x === CUT || /\s/.test(x)) put(x, at, i, x); else if (same) put(same[1], at, i, x); else if (/[\u00df\u1e9e]/.test(x)) { put('s', at, i, x); put('s', at, i, x); } else if (x === '\u03c2') put('\u03c3', at, i, x);
    else for (const y of x.toLowerCase().normalize('NFKD').toLowerCase()) put(y, at, i, x);
  }
  /* (two accents on one letter, in either order) */
  for (let a = 0; a < f.c.length; a++) if (accent(f.c[a])) { let b = a; while (b < f.c.length && accent(f.c[b])) b++; if (b > a + 1) f.c.splice(a, b - a, ...f.c.slice(a, b).sort()); a = b; }
  return f;
}
const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c), digit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9' && c.length === 1;
const letter = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c), gap = (c: string | undefined) => isSpace(c) || c === '-' || c === '_';
const ENTITY: [string, string][] = [['&', '&amp;'], ['<', '&lt;'], ['>', '&gt;'], ['"', '&quot;']];
/** The letter written at `a` as a web page or an address may write it (&amp;, &#65;, %41, %C3%AB), in the form for comparing,
 *  and how long that is. */
function entity(c: string[], a: number): [string[], number] | undefined {
  const letters = (x: string, n: number): [string[], number] | undefined => { const l = folded(x).c; return l.length ? [l, n] : undefined; };
  if (c[a] === '%') {
    const s = c.slice(a, a + 12).join(''), b = parseInt(s.slice(1, 3), 16), n = b > 0x20 && b < 0x7f ? 1 : b >= 0xc2 && b < 0xe0 ? 2 : b >= 0xe0 && b < 0xf0 ? 3 : b >= 0xf0 && b < 0xf5 ? 4 : 0;
    const hex = n ? new RegExp(`^(?:%[0-9a-f]{2}){${n}}`).exec(s)?.[0] : undefined; if (!hex) return undefined;
    try { return letters(decodeURIComponent(hex), 3 * n); } catch { return undefined; }
  }
  if (c[a] !== '&') return undefined;
  const m = c[a + 1] === '#' ? /^&#(?:x([0-9a-f]{1,8})|(\d{1,8}));/.exec(c.slice(a, a + 12).join('')) : null;
  if (m) { const n = m[1] ? parseInt(m[1], 16) : Number(m[2]); return n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? letters(String.fromCodePoint(n), m[0].length) : undefined; }
  const e = ENTITY.find(([, x]) => [...x].every((y, i) => c[a + i] === y)); return e && [[e[0]], e[1].length];
}
function space(c: string[], a: number): number {
  let e = a, any = false;
  for (;;) {
    if (isSpace(c[e])) { e++; any = true; } else if (c[e] === '*') e++;
    else if (c[e] === '\\' && 'nrt'.includes(c[e + 1] ?? '-')) { e += 2; any = true; }
    else if (c[e] === '%' && c[e + 1] === '2' && c[e + 2] === '0') { e += 3; any = true; }
    else return any ? e - a : 0;
  }
}
/** What stands for a space in a file name, an address, or between two cells. */
function joint(c: string[], a: number): number {
  const sign = (x: string | undefined) => x !== undefined && '_-.+'.includes(x); let e = a; while (e < a + 6 && (sign(c[e]) || (c[e] === '\\' && sign(c[e + 1])))) e++;
  if (e > a) return e - a;
  const round = (k: number) => { while ([' ', '\t', '*', '"'].includes(c[k])) k++; return k; };
  e = round(a); return ['|', ',', ';'].includes(c[e]) ? round(e + 1) - a : 0;
}
const capital = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();
const newWord = (f: Folded, k: number) => { const p = f.was[k - 1], q = f.was[k]; return p !== undefined && q !== undefined && ((capital(q) && !capital(p)) || /\p{N}/u.test(p) !== /\p{N}/u.test(q)); };
/** Whether letters with something else than a space between the words, or nothing, are the name ("willow" is a tree,
 *  willow@ a person). */
function isName(f: Folded, i: number, e: number, cut: boolean, bare: boolean): boolean {
  const { c } = f, edge = (k: number) => k === 0 || !letter(c[k]) || !letter(c[k - 1]) || newWord(f, k), alone = edge(i) && (cut || edge(e)); if (!bare) return alone;
  const long = e - i; if (alone && long >= 10) return true; if (long < (alone ? 5 : 8)) return false;
  const out = (x: string) => /[\s"'<>()[\]{},;|]/.test(x); let a = i, b = e; while (a > 0 && i - a < 100 && !out(c[a - 1])) a--; while (b < c.length && b - e < 100 && !out(c[b])) b++;
  return /[@_#]|:\/\/|\.\p{L}/u.test(c.slice(a, b).join(''));
}
function fits(f: Folded, i: number, w: string[], from = 0): number {
  const { c } = f; let a = i, b = from, other = false, bare = false;
  while (b < w.length) {
    if (b - from >= PART) { let e = a; while (isSpace(c[e])) e++; if (c[e] === '[') e++; if (c[a] === CUT || (e > a && c[e - 1] === '[' && c[e] === CUT)) return !other || isName(f, i, a, true, bare) ? a : -1; }
    if (isSpace(w[b])) { const n = space(c, a); if (n && joint(c, a) <= n) { a += n; while (isSpace(w[b])) b++; continue; } }
    if (b > from && gap(w[b])) {
      let e = a; while (c[e] === '*' || c[e] === '\\') e++;
      if (isSpace(w[b]) || c[e] !== w[b]) {
        while (gap(w[b])) b++;
        const n = Math.max(space(c, a), joint(c, a)); if (b >= w.length || a + n >= c.length) return -1;
        if (!n) { if (c[a] !== w[b] || (/\p{N}/u.test(c[a - 1]) && /\p{N}/u.test(c[a]))) return -1; if (!newWord(f, a)) bare = true; }
        other = true; a += n; continue;
      }
    }
    if (a > i) {
      if (c[a - 1] === '-' && c[a] !== w[b]) while (c[a] === '\r' || c[a] === '\n') a++;
      if (c[a] === '-' && w[b] !== '-' && (c[a + 1] === '\r' || c[a + 1] === '\n')) { a++; while (isSpace(c[a])) a++; }
      while (c[a] !== w[b] && (c[a] === '*' || c[a] === '\\')) a++;
    }
    if (a >= c.length) return -1;
    const en = entity(c, a); if (en && en[0].every((x, k) => w[b + k] === x)) { a += en[1]; b += en[0].length - 1; } else if (c[a] === w[b]) a++; else return -1;
    b++;
  }
  return !other || isName(f, i, a, false, bare) ? a : -1;
}
/** Where a name set wide ends, "T a r n  H o l l o w": a space after each letter. */
function wide(c: string[], i: number, w: string[]): number {
  if (!isSpace(c[i + 1]) || letter(c[i - 1]) || w.filter(x => !gap(x)).length < 4) return -1;
  let a = i, parted = false;
  for (const [k, x] of w.entries()) {
    if (gap(x)) { parted = true; continue; } if (!letter(x)) return -1;
    if (k) { let n = 0; while (isSpace(c[a])) { a++; n++; } if (!n || n > (parted ? 4 : 1)) return -1; }
    if (c[a++] !== x) return -1; parted = false;
  }
  return letter(c[a]) ? -1 : a;
}
/** A number's value however it is written: 1450, 1,450.00, 1.450,00 and 1 450 are one. */
function values(s: string): string[] {
  const out: string[] = []; if (!/^[\d.,'\s]+$/.test(s)) return out;
  const plain = (w: string, p: string) => `${w.replace(/^0+/, '') || '0'}.${p.replace(/0+$/, '')}`;
  const grouped = (w: string) => { const signs = w.match(/[.,'\s]/g) ?? [], g = w.split(/[.,'\s]/); return signs.every(x => x === signs[0]) && g[0] && (g.length === 1 || (g[0].length < 4 && g[g.length - 1].length === 3 && g.slice(1).every(x => x.length === 3 || x.length === 2))) ? g.join('') : null; };
  const all = grouped(s); if (all) out.push(plain(all, ''));
  const k = Math.max(s.lastIndexOf('.'), s.lastIndexOf(',')); if (k >= 0 && /^\d+$/.test(s.slice(k + 1)) && !s.slice(0, k).includes(s[k])) { const w = grouped(s.slice(0, k)); if (w) out.push(plain(w, s.slice(k + 1))); }
  return out;
}
function sumOf(w: string): string[] | null {
  const m = /^(\D*)(\d(?:.*\d)?)(\D*)$/su.exec(w); if (!m) return null;
  const side = (s: string) => { const l = [...s.replace(/\s/g, '')]; return l.length < 5 && l.filter(x => /\p{L}/u.test(x)).length < 4 && !l.some(x => /[%/#:_]/.test(x)); };
  if (!side(m[1]) || !side(m[3]) || /^0(?![.,])/.test(m[2]) || m[2].replace(/\D/g, '').length < 3) return null;
  const v = values(m[2]); return v.length ? v : null;
}
function numberAt(c: string[], i: number): { end: number; v: string[] } | null {
  if (!digit(c[i]) || digit(c[i - 1]) || (['.', ',', "'"].includes(c[i - 1]) && digit(c[i - 2]))) return null;
  let e = i, s = '';
  for (;;) { const x = c[e]; if (digit(x) || (([',', '.', "'"].includes(x) || ([' ', '\u00a0', '\u202f'].includes(x) && !digit(c[e + 4]) && [1, 2, 3].every(k => digit(c[e + k])))) && digit(c[e + 1]))) { s += x; e++; } else break; }
  const v = values(s); if (v.length) return { end: e, v };
  const k = s.search(/\s/), first = k > 0 ? values(s.slice(0, k)) : []; return first.length ? { end: i + k, v: first } : null;
}

/** Finds every place in a text where one of the words stands. */
export function placesIn(words: string[]): (text: string) => Place[] {
  const list = words.map((w, n) => ({ n, w: folded(w).c, long: [...w].length })).filter(x => x.w.length).sort((a, b) => b.long - a.long), sums = words.flatMap((w, n) => { const v = sumOf(w); return v ? [{ n, v }] : []; });
  const by = new Map<string, typeof list>(); for (const x of list) by.set(x.w[0], [...(by.get(x.w[0]) ?? []), x]);
  if (!list.length) return () => [];
  return text => {
    const f = folded(text), { c } = f, out: Place[] = [];
    for (let i = 0; i < c.length;) {
      const mark = c[i] === '[' ? /^\[hidden \d{1,4}(?: (?:lower|upper|title|other))?\]/.exec(text.slice(f.at[i], f.at[i] + 24)) : null;
      if (mark) { const to = f.at[i] + mark[0].length; while (i < c.length && f.at[i] < to) i++; continue; }
      let n = -1, e = -1;
      for (const x of by.get(entity(c, i)?.[0][0] ?? c[i]) ?? []) { e = fits(f, i, x.w); if (e < 0) e = wide(c, i, x.w); if (e >= 0) { n = x.n; break; } }
      if (n < 0 && c[i - 1] === CUT) out2: for (const x of list) for (let b = 1; b <= x.w.length - PART; b++) { e = fits(f, i, x.w, b); if (e >= 0) { n = x.n; break out2; } }
      if (n < 0 && sums.length) { const m = numberAt(c, i), s = m && sums.find(q => q.v.some(v => m.v.includes(v))); if (s) { n = s.n; e = m.end; } }
      if (n < 0 || e <= i) { i++; continue; }
      while (e < c.length && accent(c[e])) e++;
      const at = f.at[i], end = f.to[e - 1]; out.push({ at, end, n }); i = e; while (i < c.length && f.at[i] < end) i++;
    }
    return out;
  };
}
/** Whether the letters from `at` on, `len` of them, take in a part of a hidden word and not all of it (as hidden-part.ts
 *  tells it, in every way the word may be written). */
export function partOf(words: string[]): (text: string, at: number, len: number) => boolean {
  if (!words.length) return () => false;
  const find = placesIn(words); let last: string | null = null, found: Place[] = [];
  return (text, at, len) => { if (text !== last) { last = text; found = find(text); } return found.some(p => at < p.end && at + len > p.at && !(at <= p.at && at + len >= p.end)); };
}
