// Text made comparable for finding words. The same word can be stored in more than one way: "é" as one character or as
// "e" and an accent, a Bengali vowel sign as one or two characters, an Arabic letter in a PDF as its shaped form, "fi"
// as a ligature, a full-width "ＡＢＣ"; and a soft hyphen or a zero-width joiner can sit inside a word unseen.
// NFKC makes each one way, and the invisible marks go, so a word typed is found however the file wrote it.

const INVISIBLE = /[­​-‍⁠﻿]/g;

/** The text in one form for comparing (letters as written; case is left to the search). */
export const fold = (s: string): string => s.normalize('NFKC').replace(INVISIBLE, '');
