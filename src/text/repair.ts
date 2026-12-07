// Text a PDF stores in a way that is not the text shown, mended cheaply before reading a line by eye (OCR), which is
// slow. Some makers write an Indic word's letters in the order they are drawn, not read: a vowel sign drawn before
// its letter comes first ("िदल्ली" for "दिल्ली", XeLaTeX and others), and the "r" drawn over a syllable comes after
// it ("कमीर्" for "कर्मी"). Such a page is put back in reading order here. What cannot be mended this way (letters the
// file's table gives wrongly, as Word does with Vrinda, or letters it cannot name) is left for the eye.

/* letters (not vowels standing alone) of the scripts with vowel signs drawn before their letter, and those signs */
const CONS = 'क-हक़-य़ॸ-ॿক-হৎড়-য়ৰৱਕ-ਹਖ਼-ਫ਼ક-હକ-ହଡ଼-ୟୱக-ஹക-ഺಕ-ಹක-ෆက-အဿក-អ';
const PRE = 'िিেৈਿિେୈெேைെേൈෙ-ෛေេ-ៃြ';
const VIRAMA = '्্੍્୍்്್්္្', NUKTA = '़়਼઼଼಼';
/* vowel signs (not nukta, virama or the nasal signs) */
const SIGNS = 'ा-ौা-ৌਾ-ੌા-ૌା-ୌா-ௌా-ౌಾ-ೌാ-ൌා-ුූ-ෟါ-ဲា-ៅ';
/* Burmese letters joined on (medials), which come before the e sign drawn first */
const MEDIAL = 'ျ-ှ';
/* a letter with its letters joined below it: क, क्ष, স্ত্র (a joiner may stand after the virama) */
const CLUSTER = `[${CONS}][${NUKTA}]?(?:[${VIRAMA}][‌‍]?[${CONS}][${NUKTA}]?){0,4}[${MEDIAL}]{0,3}`;
/* a sign drawn before its letter, where reading order cannot have it: at a word's start, or after a vowel sign */
const DRAWN_FIRST = new RegExp(`(?:^|[\\s\\p{P}]|[${SIGNS}])[${PRE}](?=${CLUSTER})`, 'gu');
const ALL_PRE = new RegExp(`[${PRE}]`, 'gu');
const WORD_FIRST = new RegExp(`(?:^|\\s)[${PRE}](?=${CLUSTER})`, 'gmu');
/* the "r" drawn over a syllable, written after it */
const REPH = '(?:र्|র্|ર્|ର୍)';
const RISKY = new RegExp(`${REPH}|[\u0901\u0902\u0981\u0982]`, 'u');
const REPH_END = new RegExp(`(?<=[\\p{M}\\p{L}])${REPH}(?=$|[\\s\\p{P}])`, 'gu');

/** Whether a page's lines are in drawing order, not reading order: signs drawn first where reading order cannot have
 *  them, enough of them and a good share of all such signs (a nukta letter's sign in correct text is not one). */
export function drawnOrder(lines: string[]): boolean {
  const text = lines.join('\n'), first = (text.match(DRAWN_FIRST) ?? []).length, all = (text.match(ALL_PRE) ?? []).length;
  /* (one at a word's start is enough: no word starts with such a sign) */
  const start = (text.match(WORD_FIRST) ?? []).length;
  if ((first < 2 && !start) || first < all * 0.25) return false;
  /* (rephs at a word's end count only beside those: a Sanskrit word may end in र्) */
  return start > 0 || first + (text.match(REPH_END) ?? []).length >= 2;
}

/* a vowel's parts as one sign, and nothing else recomposed (a nukta letter stays as the file has it) */
const PARTS: [RegExp, string][] = [
  [/ো/g, 'ো'], [/ৌ/g, 'ৌ'], [/ொ/g, 'ொ'], [/ோ/g, 'ோ'], [/ௌ/g, 'ௌ'],
  [/ൊ/g, 'ൊ'], [/ോ/g, 'ോ'], [/ൌ/g, 'ൌ'], [/ୋ/g, 'ୋ'], [/ୈ/g, 'ୈ'], [/ୌ/g, 'ୌ'],
  [/\u0DD9\u0DCF\u0DCA/g, '\u0DDD'], [/\u0DD9\u0DCF/g, '\u0DDC'], [/\u0DD9\u0DDF/g, '\u0DDE'], [/\u0DD9\u0DCA/g, '\u0DDA'],
  [/\u0CC6\u0CC2\u0CD5/g, '\u0CCB'], [/\u0CC6\u0CC2/g, '\u0CCA'], [/\u0CBF\u0CD5/g, '\u0CC0'], [/\u0CC6\u0CD5/g, '\u0CC7'], [/\u0CC6\u0CD6/g, '\u0CC8'],
  /* (Khmer's o and oe, drawn as the e sign with a sign after it) */
  [/\u17C1\u17B6/g, '\u17C4'], [/\u17C1\u17B8/g, '\u17BE'],
  /* (Hindi's ो and ौ drawn as ा with a sign above) */
  [/ा([ँं]?)े/g, 'ो$1'], [/ा([ँं]?)ै/g, 'ौ$1'],
];

/** A vowel sign written as its parts, as the one sign it is. */
export function joinParts(s: string): string { for (const [re, to] of PARTS) s = s.replace(re, to); return s; }

/** A line in drawing order, put in reading order: each sign drawn first goes after its letter (and its joined letters),
 *  the "r" drawn over a syllable goes before it, and a vowel's parts are made one again. */
export function readingOrderOf(t: string): string {
  /* (Burmese: the ra medial is drawn before its letter as well, and goes before the other medials and the e sign) */
  let s = t.replace(/(ေ?)ြ([က-အဿ](?:္[က-အ])?)([ျ-ှ]*)/gu, (_m, e: string, c: string, m: string) => `${e}${c}${[...m, 'ြ'].sort().join('')}`);
  s = s.replace(new RegExp(`([${PRE.replace('\u103C', '')}])(${CLUSTER})`, 'gu'), '$2$1');
  /* (Hindi's ई is drawn as इ with the reph's mark) */
  s = s.replace(/इर्/gu, 'ई');
  s = s.replace(new RegExp(`(${CLUSTER}[\\p{M}]{0,3})${'(' + REPH + ')'}`, 'gu'), '$2$1');
  s = joinParts(s);
  /* (a space PDFium puts before a vowel sign that goes on the letter before it) */
  return s.replace(/([ऀ-෿]) +(?=\p{M})/gu, '$1');
}

/** Letters a PDF gives as presentation forms or ligatures (ﬁ, Arabic's and Hebrew's shaped letters): as plain letters
 *  (not the word ligatures, ﷺ and the like, which stand for whole phrases). */
export function plainLetters(t: string): string {
  /* (a joiner before Sinhala's virama, as XeLaTeX gives it, joins nothing) */
  if (t.includes('\u200D\u0DCA')) t = t.replace(/\u200D(?=\u0DCA)/g, '');
  const re = /[ﬀ-ﬆיִ-ﭏﭐ-﷯ﷲﹰ-﻾]+/g;
  return re.test(t) ? t.replace(re, m => m.normalize('NFKC')) : t;
}

/* a sign that only goes on a letter, where no letter is: at a word's start, or doubled */
const STRAY = /(?:^|\s)(?![︀-️])\p{M}|((?![︀-️])\p{M})\1/gu;
/* a vowel sign right after another: never in reading order */
const TWO_SIGNS = new RegExp(`[${SIGNS}][${SIGNS}]`, 'gu');
/* a virama (Khmer's coeng) after a vowel sign: never in reading order either */
const SIGN_VIRAMA = new RegExp(`[${SIGNS}][${VIRAMA}]`, 'gu');

/** How many signs in an Indic text stand where reading order cannot have them. */
export function misplaced(lines: string[]): number {
  /* (a vowel's two parts are one sign) */
  return lines.reduce((n, t) => { const c = t.normalize('NFC'); return n + (c.match(STRAY) ?? []).length + (c.match(TWO_SIGNS) ?? []).length + (c.match(SIGN_VIRAMA) ?? []).length; }, 0);
}

/* a letter of another alphabet beside a word of a script that joins, or a symbol or stand-in inside such a word: a
   shape the file could not name ("স্īŚপ্ন", "ய¥ல்"); a degree sign or a quote mark beside a word is not */
const JOINS = '֐-෿฀-໿က-႟ក-៿', OTHER = 'À-ÖØ-öø-ɏͰ-Ͽ';
const W = `(?:(?=[${JOINS}])[\\p{L}\\p{M}])`;
const ALIEN = new RegExp(`${W}[${OTHER}]|[${OTHER}]${W}|${W}[\\p{S}\\uFFFD\\uE000-\\uF8FF]${W}|\\uFFFD`, 'u');

/** Whether a line's text still cannot be trusted as the text shown: letters the file could not name, signs with no
 *  letter, or shapes it names as letters of another alphabet inside a word. */
export function needsEye(t: string, unmapped = 0): boolean {
  return unmapped > 0 || ALIEN.test(t) || (t.match(STRAY) ?? []).length > 0 || (t.normalize('NFC').match(SIGN_VIRAMA) ?? []).length > 0;
}

/** A word of a page in drawing order put in reading order, when it shows that order itself and its place in it can be
 *  followed; else as it is. */
export function mendWord(s: string): string {
  DRAWN_FIRST.lastIndex = 0; RISKY.lastIndex = 0;
  const on = DRAWN_FIRST.test(s) && !RISKY.test(s), m = on ? readingOrderOf(s) : s;
  DRAWN_FIRST.lastIndex = 0; RISKY.lastIndex = 0;
  return misplaced([m]) ? s : m;
}

/** A page's lines in reading order when they are in drawing order: each line put so when that leaves it sound (no sign
 *  out of place, no reph or nasal sign whose place cannot be followed for sure), else left as drawn, for the eye to
 *  read (left: those lines). Null when the page is not in drawing order, or mending leaves it unsound (a page whose
 *  letters are given wrongly too, as Word does with Vrinda: that page is read by eye). */
export function inReadingOrder(lines: string[]): { lines: string[]; left: number[] } | null {
  if (!drawnOrder(lines)) return null;
  const left: number[] = [];
  /* (a line with a reph or a nasal sign is left: where XeLaTeX puts them, and the shapes it names for them, cannot be
     followed back for sure) */
  const out = lines.map((l, i) => {
    /* (only a line that shows drawing order itself is put in reading order; one that shows none is left as it is,
       and goes to the eye if it has a sign that could be drawn first) */
    DRAWN_FIRST.lastIndex = 0;
    const m = DRAWN_FIRST.test(l) ? readingOrderOf(l) : l;
    DRAWN_FIRST.lastIndex = 0;
    /* (one with a sign drawn first that did not move, on such a page, is not trusted either) */
    if (m === l) { if (ALL_PRE.test(l) || RISKY.test(l)) left.push(i); ALL_PRE.lastIndex = 0; return l; }
    if (misplaced([m]) || RISKY.test(l)) { left.push(i); return l; }
    return m;
  });
  return { lines: out, left };
}

/** A page's lines mended where they can be: plain letters, and reading order on a page written in drawing order;
 *  with the lines left for the eye. */
export function mendPage(lines: string[]): { lines: string[]; left: Set<number> } {
  const plain = lines.map(plainLetters), m = inReadingOrder(plain);
  /* (on a page in drawing order, every line of a script that joins is read by eye when opened: mending in order is
     a guess, and a line saved wrong is worse than a second's reading) */
  const left = new Set(m?.left ?? []);
  if (m) plain.forEach((l, i) => { if (/[\u0900-\u0DFF\u0E80-\u0EFF\u1000-\u109F\u1780-\u17FF]/.test(l)) left.add(i); });
  return { lines: m?.lines ?? plain, left };
}

/** A page's lines mended where they can be (mendPage). */
export function mendLines(lines: string[]): string[] { return mendPage(lines).lines; }
