// Mark all finds words in the page text as PDFium reads it. Two things it cannot mark are said instead: the same word
// split over two lines, hyphenated, or written with joined letters (a ligature), which the page search misses; and the
// word in places that are not page text at all (bookmarks, comments, form answers, alternate text, properties), which
// redacting the page does not touch.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFHexString, PDFRawStream } from 'pdf-lib';
import { t } from '../i18n/i18n';

/** Text reduced to what a reader sees as the word: no line breaks or spaces, no hyphen at a line end, no accents
 *  or marks a ligature leaves behind, joined letters (fi) written out, lower case. */
export function skeleton(s: string): string {
  return s.normalize('NFKC').toLowerCase()
    .replace(/[-‐­￾]\s*[\r\n]+/g, '')
    .replace(/[­￾´˜ˆ¨`]/g, '')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, '');
}

const count = (hay: string, needle: string) => { let n = 0; for (let i = hay.indexOf(needle); needle && i >= 0; i = hay.indexOf(needle, i + needle.length)) n++; return n; };

/** How many times the words appear in a page's text once line breaks, hyphens and ligatures are set aside. */
export const looseCount = (pageText: string, words: string) => count(skeleton(pageText), skeleton(words));

/** Where else in the file the words are, outside the page text: kinds of place, each named once. */
export async function foundElsewhere(bytes: Uint8Array, words: string): Promise<string[]> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false });
  const want = skeleton(words), found = new Set<string>();
  if (!want) return [];
  const has = (o: unknown) => (o instanceof PDFString || o instanceof PDFHexString) && skeleton(o.decodeText()).includes(want);
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  if (info instanceof PDFDict && info.entries().some(([, v]) => has(v))) found.add(t('document properties'));
  const xmp = doc.catalog.lookup(PDFName.of('Metadata'));
  if (xmp instanceof PDFRawStream && skeleton(new TextDecoder().decode(xmp.contents)).includes(want)) found.add(t('document properties'));
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    if (!(o instanceof PDFDict)) continue;
    const st = o.get(PDFName.of('Subtype'))?.toString(), type = o.get(PDFName.of('Type'))?.toString();
    if (has(o.lookup(PDFName.of('Title'))) && (o.get(PDFName.of('Parent')) || o.get(PDFName.of('Dest')) || o.get(PDFName.of('A'))) && !st) found.add(t('bookmarks'));
    if (has(o.lookup(PDFName.of('Alt'))) || has(o.lookup(PDFName.of('ActualText')))) found.add(t('alternate text of pictures or parts'));
    if (st && st !== '/Widget' && (has(o.lookup(PDFName.of('Contents'))) || has(o.lookup(PDFName.of('RC'))))) found.add(t('comments'));
    if ((o.get(PDFName.of('FT')) || (o.get(PDFName.of('T')) && type !== '/Annot')) &&(has(o.lookup(PDFName.of('V'))) || has(o.lookup(PDFName.of('TU'))))) found.add(t('form answers'));
    const v = o.lookup(PDFName.of('V'));
    if (v instanceof PDFArray && v.asArray().some(has)) found.add(t('form answers'));
  }
  return [...found];
}
