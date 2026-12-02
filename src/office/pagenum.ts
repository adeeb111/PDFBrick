// Word's page numbers: a footer PDFBrick writes for them is read back as the setting, not as a footer that is lost.

/** A header or footer that holds a page number and nothing else (as PDFBrick writes one): page numbers, not a footer
 *  that is lost. */
export function isPageNumberPart(xml: string): boolean {
  if (!/<w:instrText[^>]*>\s*PAGE\b|w:instr="\s*PAGE\b/.test(xml)) return false;
  const words = [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(m => m[1]).join(' ');
  return /^\s*(page\s*)?\d*\s*((of|\/)\s*\d*)?\s*$/i.test(words) && !/<w:(drawing|pict|tbl)\b/.test(xml);
}
