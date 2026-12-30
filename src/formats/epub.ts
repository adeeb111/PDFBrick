// EPUB books into a Write document: the chapters in reading order (the spine), headings, paragraphs, lists and quotes.
// Pictures are left out (named in their place) so a long book stays light; scripts and styles are never kept.
import { bookOf } from './epub-book';

const MAX_TEXT = 3_000_000;
/** Letters of chapters looked at in all, what is not shown included: a book may name one empty chapter a million times. */
const MAX_SEEN = 60_000_000;

export function epubToHtml(bytes: Uint8Array): { title: string; html: string; chapters: number; cut: boolean; missing: number } {
  const book = bookOf(bytes);
  let total = 0, looked = 0, cut = false, chapters = 0, missing = 0;
  const parts: string[] = [];
  for (const src of book.chapters()) {
    if (src === null) { missing++; continue; }
    if ((looked += src.length) > MAX_SEEN) { cut = true; break; }
    const doc = new DOMParser().parseFromString(src, 'text/html');
    // a picture drawn inside an SVG (as covers often are) is named like any other picture, before the SVG goes
    doc.querySelectorAll('svg').forEach(e => { if (e.querySelector('image')) e.replaceWith(doc.createTextNode('[picture]')); });
    doc.querySelectorAll('script, style, nav[epub\\:type="toc"], svg').forEach(e => e.remove());
    doc.querySelectorAll('img, image').forEach(e => e.replaceWith(doc.createTextNode(e.getAttribute('alt') ? `[picture: ${e.getAttribute('alt')}]` : '[picture]')));
    const body = doc.body?.innerHTML ?? '';
    // a chapter with nothing to show is not counted as opened
    if (!body.trim()) continue;
    if (total + body.length > MAX_TEXT) { cut = true; break; }
    total += body.length; chapters++;
    parts.push(body);
  }
  return { title: book.title, html: parts.join('<p><br></p>'), chapters, cut, missing };
}
