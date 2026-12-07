// A word of an Indic script, Burmese or Khmer read for certain from the shapes drawn for it. Such a word's shapes are
// not its letters one for one: signs are drawn before their letters, letters join into one shape, an "r" goes above.
// With the whole font (its tables that join letters), the letters each shape can stand for are known, and a word made
// of them is tried by shaping it: when that gives the very shapes on the page, in their order, it is the word shown.
// Nothing is guessed: a word that cannot be found so is left to be read by eye.
import { lettersOfFont } from './glyph-map';
import { joinParts, readingOrderOf } from './repair';

type HB = typeof import('harfbuzzjs');
export interface Prover { /** the word drawn with these glyphs; null when it is not found. `until`: no more than this many pieces of text shaped so far */ word(ids: number[], until?: number): string | null; /** how many pieces of text were shaped so far */ used(): number; /** whether a glyph is a space */ space(id: number): boolean }

const VIRAMA = /[्্੍્୍்్್്්္្]/, SIGN = /\p{M}/u;
/* signs that come last in a syllable: the nasal signs and the visarga */
const LAST = /[ऀ-ःঁ-ঃਁ-ਃੰઁ-ઃଁ-ଃஂఀ-ఃಁ-ಃംഃංඃំះ]/;
const JOINED = /[ऀ-෿က-႟ក-៿]/;
const DOTTED = /◌/;

/* how unlike writing a piece of a word is: lower is tried first, and what no writer types is left out */
function odd(s: string): number {
  const c = [...s];
  if (SIGN.test(c[0]) || DOTTED.test(s)) return Infinity;
  let n = 0;
  for (let i = 1; i < c.length; i++) {
    const a = c[i - 1], b = c[i];
    if (a === b && SIGN.test(a)) return Infinity;
    /* a virama after a vowel sign or a nasal sign */
    if (VIRAMA.test(b) && SIGN.test(a) && !/[़়਼઼଼಼]/.test(a)) return Infinity;
    if (VIRAMA.test(a) && SIGN.test(b)) return Infinity;
    if (LAST.test(a) && SIGN.test(b)) n += 2;
    /* a letter after a sign starts a syllable of its own: found as a piece of its own, not in this one */
    if (!SIGN.test(b) && !VIRAMA.test(a)) n += 1;
  }
  return n;
}

function* orders<T>(a: T[]): Generator<T[]> {
  if (a.length < 2) { yield a; return; }
  for (let i = 0; i < a.length; i++) for (const r of orders([...a.slice(0, i), ...a.slice(i + 1)])) yield [a[i], ...r];
}

const made = new WeakMap<Uint8Array, Promise<Prover | null>>();
/** The prover for a whole font (its file's bytes; the first face of a collection). */
export function proverOf(font: Uint8Array): Promise<Prover | null> {
  let p = made.get(font);
  if (!p) { p = make(font).catch(() => null); made.set(font, p); }
  return p;
}

async function make(bytes: Uint8Array): Promise<Prover | null> {
  const H: HB = await import('harfbuzzjs'), font = new H.Font(new H.Face(new H.Blob(bytes), 0));
  const also = new Map<number, Set<string>>(), names = lettersOfFont(bytes, also);
  const shaped = new Map<string, string>();
  /* (work is counted, not timed: a slow computer reads a page as a fast one does) */
  let tries = 0, used = 0;
  const shape = (t: string) => {
    let s = shaped.get(t);
    if (s === undefined) {
      used++;
      const b = new H.Buffer(); b.addText(t); b.guessSegmentProperties(); H.shape(font, b);
      s = b.getGlyphInfosAndPositions().map(g => g.codepoint).join(); if (shaped.size > 50_000) shaped.clear(); shaped.set(t, s);
    }
    return s;
  };
  const sp = Number(shape(' '));
  /* a glyph the tables do not lead to (one put only beside some others): found by shaping the script's syllables until
     it comes up, and taking away what the other glyphs of that syllable stand for */
  const learnt = new Map<number, string[]>();
  /* the script of the word being read (its block of 128 letters) */
  let script = 0, spent = 0;
  const learn = (g: number): string[] => {
    const had = learnt.get(g); if (had) return had;
    /* (a word with no letter named says no script; and a font is studied only so long in all) */
    if (!script || spent > 40_000) return [];
    const l = [...new Set([...names.values()].filter(s => [...s].length === 1 && JOINED.test(s) && s.codePointAt(0)! >> 7 === script))].sort();
    /* (r first: most shapes put only beside others come with it) */
    const ra = (s: string) => (/[रরਰરରரరರരර]/.test(s) ? 0 : 1);
    const L = l.filter(s => /\p{Lo}/u.test(s)).sort((a, b) => ra(a) - ra(b)), M = l.filter(s => /\p{M}/u.test(s) && !VIRAMA.test(s) && !LAST.test(s)), v = l.filter(s => VIRAMA.test(s)), out: string[] = [];
    const see = (t: string) => {
      const ids = shape(t).split(',').map(Number); if (!ids.includes(g)) return false;
      let rest = [...t.normalize('NFD')];
      for (const o of ids) if (o !== g) for (const c of [...(names.get(o) ?? '').normalize('NFD')]) { const i = rest.indexOf(c); if (i >= 0) rest.splice(i, 1); }
      /* (nothing left: a stroke that only makes a sign longer, as Noto's i over a wide letter) */
      const s = rest.join('').normalize('NFC'); if (!out.includes(s)) out.push(s);
      return out.length >= 3;
    };
    /* what is likeliest to bring such a shape first: a letter and a sign, r above those, a nasal sign on those, two
       letters joined, two and a sign; given up a while after the last find */
    const from = used, N = l.filter(s => LAST.test(s)).slice(0, 3), R = L.filter(s => !ra(s)).slice(0, 1);
    function* likely(): Generator<string> {
      for (const a of L) for (const m of M) yield a + m;
      for (const r of R) for (const k of v) for (const b of L) for (const m of M) yield r + k + b + m;
      for (const a of L) for (const b of L) for (const k of v) yield a + k + b;
      for (const m of M) for (const n of N) for (const a of L) yield a + m + n;
      for (const a of L) for (const b of L) for (const k of v) for (const m of M) yield a + k + b + m;
    }
    let found = 0, at = from;
    for (const t of likely()) {
      if (see(t)) break;
      if (out.length > found) { found = out.length; at = used; }
      if (used - at > (found ? 2500 : 16_000)) break;
    }
    spent += used - from;
    learnt.set(g, out); return out;
  };
  /* the letters a glyph can stand for, the likeliest first; a letter joined to the one before it, its virama either side */
  const choices = (g: number): string[] => {
    let all = [names.get(g), ...(also.get(g) ?? [])].filter((s): s is string => !!s);
    /* (not named for sure: what shaping shows first) */
    if (!names.get(g)) all = [...new Set([...learn(g), ...all])];
    const out = new Set<string>();
    for (const s of all) {
      out.add(s);
      const c = [...s]; if (c.length === 2 && VIRAMA.test(c[0]) !== VIRAMA.test(c[1])) out.add(c[1] + c[0]);
      for (let i = 2; i < c.length; i++) if (VIRAMA.test(c[i]) && !SIGN.test(c[i - 1]) && !SIGN.test(c[i - 2]) && (i + 1 === c.length || SIGN.test(c[i + 1]))) out.add([...c.slice(0, i - 1), c[i], c[i - 1], ...c.slice(i + 1)].join(''));
    }
    return [...out].slice(0, 8);
  };
  const pieces = new Map<string, string[]>();
  /* what a few glyphs together can be, in every order of them */
  const candidates = (ids: number[]): string[] => {
    const k = ids.join(), had = pieces.get(k); if (had) return had;
    let sets: string[][] = [[]];
    for (const g of ids) { const c = choices(g); if (!c.length) { sets = []; break; } sets = sets.flatMap(s => c.map(x => [...s, x])).slice(0, 48); }
    const out = new Map<string, number>(), put = (s: string, n: number) => { const j = joinParts(s), o = odd(j) + n; if (o < 8 && !(out.get(j)! <= o)) out.set(j, o); };
    for (const s of sets) {
      put(readingOrderOf(s.join('')), 0);
      /* (Khmer's vowels in two parts: the part before the letter is named with the one after it) */
      if (s.includes('េ') && s.some(x => /[ើ-ៀោៅ]/.test(x))) for (const o of orders(s.filter((_x, i) => i !== s.indexOf('េ')).slice(0, 5))) put(o.join(''), 0.2);
      /* (a letter and its sign drawn as one, with letters joined below drawn after them) */
      const apart = s.flatMap(x => { const c = [...x]; return c.length === 2 && !SIGN.test(c[0]) && SIGN.test(c[1]) && !VIRAMA.test(c[1]) ? c : [x]; });
      if (apart.length > s.length && apart.length <= 5) for (const o of orders(apart)) put(o.join(''), 0.7);
      if (ids.length <= 5) for (const o of orders(s)) put(o.join(''), 0.5); else put(s.join(''), 0.5);
    }
    const l = [...out].sort((a, b) => a[1] - b[1]).map(x => x[0]).slice(0, 160);
    if (pieces.size > 20_000) pieces.clear();
    pieces.set(k, l); return l;
  };
  const words = new Map<string, string | null>();
  /* the spelling writers use, where two are drawn alike: Odia's wa joined below; Bengali's b and r joined, which Assamese
     has letters of its own for (kept in a word with such a letter standing alone); Marathi's eyelash r */
  const usual = (w: string, want: string) => {
    let o = w.replace(/୍ଵ/g, '୍ୱ').replace(/र्‍/g, 'ऱ्');
    if (!/(^|[^্])[ৰৱ](?!্)/.test(o)) o = o.replace(/্ৱ/g, '্ব').replace(/ৰ্/g, 'র্').replace(/্ৰ/g, '্র');
    return o !== w && shape(o) === want ? o : w;
  };
  return {
    space: id => id === sp, used: () => used,
    word(ids, until = Infinity) {
      const want = ids.join(); if (words.has(want)) return words.get(want)!;
      if (ids.length > 60) return null;
      script = (ids.map(g => names.get(g) ?? '').join('').match(JOINED)?.[0].codePointAt(0) ?? 0) >> 7;
      const at = ids.map((_, i) => ids.slice(0, i + 1).join()), start = tries;
      let late = false;
      const go = (i: number, text: string): string | null => {
        if (i === ids.length) return text;
        for (let n = 1; n <= 7 && i + n <= ids.length; n++) for (const c of candidates(ids.slice(i, i + n))) {
          if (tries - start > 4000 || used > until) { late = true; return null; }
          tries++;
          if (shape(text + c) !== at[i + n - 1]) continue;
          const r = go(i + n, text + c); if (r !== null || late) return r;
        }
        return null;
      };
      const found = go(0, ''), w = found === null ? null : usual(found, want);
      /* (one given up for want of time is tried again another time) */
      if (!late || tries - start > 4000) words.set(want, w);
      return w;
    },
  };
}
