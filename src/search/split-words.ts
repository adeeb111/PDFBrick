// Words broken over two lines by a hyphen. PDFium gives such a word as "exam" U+FFFE "ple": the hyphen and the line
// end become one U+FFFE character (a non-character), so "example" was never found, indexed, spoken or compared whole.

/** The marker PDFium puts where a line-end hyphen split a word. */
export const SPLIT = '￾';

/** The text with split words joined (the marker, and "-" before a line end inside a word, taken out). */
export function joinSplitWords(text: string): string {
  return text.replace(/￾(?:\r?\n)?/g, '').replace(/(\p{L})-\r?\n(?=\p{Ll})/gu, '$1');
}

/** The text with split words joined and each line ending a plain "\n" (so ^ and $ work in a regular expression),
 *  with where each character of it came from in the text given: `at[k]` is the index in `text` of character k. */
export function joinedWithMap(text: string): { text: string; at: number[] } {
  let out = '';
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === SPLIT) { if (text[i + 1] === '\r') i++; if (text[i + 1] === '\n') i++; continue; }
    if (c === '\r' && text[i + 1] === '\n') continue;
    out += c; at.push(i);
  }
  return { text: out, at };
}
