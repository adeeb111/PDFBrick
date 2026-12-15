// Words broken over two lines by a hyphen. PDFium gives such a word as "exam" U+FFFE "ple": the hyphen and the line
// end become one U+FFFE character (a non-character), so "example" was never found, indexed, spoken or compared whole.

/** The marker PDFium puts where a line-end hyphen split a word. */
export const SPLIT = '￾';

/** A line-end hyphen inside a word: a letter, "-", a line end ("\n", "\r\n" or a lone "\r"), and a small letter. */
export const HYPHEN_BREAK = /(\p{L})-(?:\r\n|\r|\n)(?=\p{Ll})/u;

/** The text with split words joined (the marker, and "-" before a line end inside a word, taken out). */
export function joinSplitWords(text: string): string {
  return text.replace(/￾(?:\r\n|\r|\n)?/g, '').replace(new RegExp(HYPHEN_BREAK.source, 'gu'), '$1');
}

/** The text with split words joined and each line ending a plain "\n" (so ^ and $ work in a regular expression),
 *  with where each character of it came from in the text given: `at[k]` is the index in `text` of character k.
 *  `hyphens`: a word broken by a plain "-" at a line end is joined too (for finding words, not for patterns). */
export function joinedWithMap(text: string, hyphens = false): { text: string; at: number[] } {
  let out = '';
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === SPLIT) { if (text[i + 1] === '\r') i++; if (text[i + 1] === '\n') i++; continue; }
    if (c === '\r' && text[i + 1] === '\n') continue;
    if (hyphens && c === '-' && /\p{L}/u.test(text[i - 1] ?? '')) {
      const end = text[i + 1] === '\r' && text[i + 2] === '\n' ? 2 : text[i + 1] === '\r' || text[i + 1] === '\n' ? 1 : 0;
      if (end && /\p{Ll}/u.test(text[i + 1 + end] ?? '')) { i += end; continue; }
    }
    /* (a lone carriage return is a line end too) */
    out += c === '\r' ? '\n' : c; at.push(i);
  }
  return { text: out, at };
}

/** A piece of the page's text runs across a split word: the engine's marker, or a line-end "-" inside a word. */
export const crossesSplit = (piece: string) => piece.includes(SPLIT) || HYPHEN_BREAK.test(piece);
