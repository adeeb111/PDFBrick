// Text a PDF stores in a way that is not the text shown, mended cheaply before reading a line by eye (OCR), which is
// slow. Some makers write an Indic word's letters in the order they are drawn, not read: a vowel sign drawn before
// its letter comes first ("िदल्ली" for "दिल्ली", XeLaTeX and others), and the "r" drawn over a syllable comes after
// it ("कमीर्" for "कर्मी"). Such a page is put back in reading order here. What cannot be mended this way (letters the
// file's table gives wrongly, as Word does with Vrinda, or letters it cannot name) is left for the eye.

/* letters (not vowels standing alone) of the scripts with vowel signs drawn before their letter, and those signs */
const CONS = 'क-हक़-य़ॸ-ॿক-হৎড়-য়ৰৱਕ-ਹਖ਼-ਫ਼ક-હକ-ହଡ଼-ୟୱக-ஹക-ഺ';
const PRE = 'िিেৈਿિେୈெேைെേൈ';
const VIRAMA = '्্੍્୍்്', NUKTA = '़়਼઼଼';
/* a letter with its letters joined below it: क, क्ष, স্ত্র */
const CLUSTER = `[${CONS}][${NUKTA}]?(?:[${VIRAMA}][${CONS}][${NUKTA}]?)*`;
/* a sign drawn before its letter, where reading order cannot have it: at a word's start, or after another sign */
const DRAWN_FIRST = new RegExp(`(?:^|[\\s\\p{P}]|\\p{M})[${PRE}](?=${CLUSTER})`, 'gu');
/* the "r" drawn over a syllable, written after it: at a word's end */
const REPH_AFTER = /(?<=[\p{M}\p{L}])(?:र्|র্)(?=$|[\s\p{P}])/gu;

/** Whether a page's lines are in drawing order, not reading order (enough signs where reading order cannot have them). */
export function drawnOrder(lines: string[]): boolean {
  const text = lines.join('\n');
  return (text.match(DRAWN_FIRST) ?? []).length + (text.match(REPH_AFTER) ?? []).length >= 2;
}

/** A line in drawing order, put in reading order: each sign drawn first goes after its letter (and its joined letters),
 *  the "r" drawn over a syllable goes before it, and a vowel's two parts are made one again. */
export function readingOrderOf(t: string): string {
  let s = t.replace(new RegExp(`([${PRE}])(${CLUSTER})`, 'gu'), '$2$1');
  /* (the "r" over a syllable: before the syllable's letters; Hindi's ई is drawn as इ with that mark) */
  s = s.replace(/इर्(?=$|[\s\p{P}])/gu, 'ई');
  s = s.replace(new RegExp(`(${CLUSTER}\\p{M}*)(\\u0930\\u094D|\\u09B0\\u09CD)(?=$|[\\s\\p{P}])`, 'gu'), '$2$1');
  return s.normalize('NFC');
}

/** Letters a PDF gives as presentation forms or ligatures (ﬁ, Arabic's shaped letters): as plain letters. */
export function plainLetters(t: string): string {
  return /[ﬀ-ﬆﭐ-﷿ﹰ-﻾]/.test(t) ? t.replace(/[ﬀ-ﬆﭐ-﷿ﹰ-﻾]+/g, m => m.normalize('NFKC')) : t;
}

/* a sign that only goes on a letter, where no letter is: at a word's start, or doubled */
const STRAY = /(?:^|\s)(?![︀-️])\p{M}|((?![︀-️])\p{M})\1/gu;
/* a letter of another alphabet, a symbol or a stand-in inside a word of a script that joins: a shape the file could
   not name ("স্īŚপ্ন", "ய¥ல்") */
const ALIEN = /[֐-෿฀-໿][¡-ɏͰ-Ͽ�-]|[¡-ɏͰ-Ͽ�-][֐-෿฀-໿]|[�-]/u;

/** Whether a line's text still cannot be trusted as the text shown: letters the file could not name, signs with no
 *  letter, or shapes it names as letters of another alphabet inside a word. */
export function needsEye(t: string, unmapped = 0): boolean {
  return unmapped > 0 || ALIEN.test(t) || (t.match(STRAY) ?? []).length > 0;
}

/* a vowel sign right after another: never in reading order */
const SIGNS = '\u093E-\u094C\u09BE-\u09CC\u0A3E-\u0A4C\u0ABE-\u0ACC\u0B3E-\u0B4C\u0BBE-\u0BCC\u0C3E-\u0C4C\u0CBE-\u0CCC\u0D3E-\u0D4C';
const TWO_SIGNS = new RegExp(`[${SIGNS}][${SIGNS}]`, 'gu');

/** How many signs in an Indic text stand where reading order cannot have them. */
export function misplaced(lines: string[]): number {
  /* (a vowel's two parts are one sign) */
  return lines.reduce((n, t) => { const c = t.normalize('NFC'); return n + (c.match(STRAY) ?? []).length + (c.match(TWO_SIGNS) ?? []).length; }, 0);
}

/** A page's lines in reading order when they are in drawing order and putting them so leaves them sound; null when
 *  they are not, or when they stay unsound (a page whose letters are given wrongly too, as Word does with Vrinda: that
 *  page is read by eye). */
export function inReadingOrder(lines: string[]): string[] | null {
  if (!drawnOrder(lines)) return null;
  const out = lines.map(readingOrderOf), letters = lines.join('').match(/[\u0900-\u0DFF]/g)?.length ?? 0;
  return misplaced(out) <= Math.max(2, letters / 200) ? out : null;
}

/** A page's lines mended where they can be: plain letters, and reading order on a page written in drawing order. */
export function mendLines(lines: string[]): string[] {
  const plain = lines.map(plainLetters);
  /* (and a space PDFium puts before a vowel sign that goes on the letter before it) */
  return (inReadingOrder(plain) ?? plain).map(t => t.replace(/([\u0900-\u0DFF]) +(?=\p{M})/gu, '$1'));
}
