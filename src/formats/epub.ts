// EPUB books into a Write document: the chapters in reading order (the spine), headings, paragraphs, lists and quotes.
// Pictures are left out (named in their place) so a long book stays light; scripts and styles are never kept.
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from './zip';

const MAX_TEXT = 3_000_000;

export function epubToHtml(bytes: Uint8Array): { title: string; html: string; chapters: number; cut: boolean; missing: number } {
  const z = safeUnzip(bytes);
  const text = (p: string) => (z[p] ? strFromU8(z[p]) : '');
  const xml = (s: string) => parseSafeXml(s);
  const opfPath = /full-path="([^"]+)"/.exec(text('META-INF/container.xml'))?.[1];
  if (!opfPath || !z[opfPath]) throw new Error('This EPUB has no package file, so its chapters cannot be found.');
  const opf = xml(text(opfPath)), base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  if (opf.querySelector('encryption') || z['META-INF/encryption.xml'] && /EncryptedData/.test(text('META-INF/encryption.xml'))) throw new Error('This book is protected (DRM), so it cannot be opened.');
  const title = opf.getElementsByTagName('dc:title')[0]?.textContent?.trim() || opf.getElementsByTagName('title')[0]?.textContent?.trim() || 'Book';
  const items = new Map(Array.from(opf.getElementsByTagName('item')).map(i => [i.getAttribute('id') ?? '', i.getAttribute('href') ?? '']));
  const order = Array.from(opf.getElementsByTagName('itemref')).map(r => items.get(r.getAttribute('idref') ?? '')).filter((h): h is string => !!h);
  let total = 0, cut = false, chapters = 0, missing = 0;
  const parts: string[] = [];
  for (const href of order) {
    // a bad %-escape in one name, or a path with several ../, costs that chapter at most, and is counted
    let path = base + href.split('#')[0];
    try { path = decodeURIComponent(path); } catch { /* used as written */ }
    for (let before = ''; before !== path;) { before = path; path = path.replace(/[^/]+\/\.\.\//, ''); }
    const src = text(path);
    if (!src) { missing++; continue; }
    const doc = new DOMParser().parseFromString(src, 'text/html');
    // a picture drawn inside an SVG (as covers often are) is named like any other picture, before the SVG goes
    doc.querySelectorAll('svg').forEach(e => { if (e.querySelector('image')) e.replaceWith(doc.createTextNode('[picture]')); });
    doc.querySelectorAll('script, style, nav[epub\\:type="toc"], svg').forEach(e => e.remove());
    doc.querySelectorAll('img, image').forEach(e => e.replaceWith(doc.createTextNode(e.getAttribute('alt') ? `[picture: ${e.getAttribute('alt')}]` : '[picture]')));
    const body = doc.body?.innerHTML ?? '';
    // a chapter with nothing to show is still one of the book's chapters: counted, so the count matches the book
    if (!body.trim()) { chapters++; continue; }
    if (total + body.length > MAX_TEXT) { cut = true; break; }
    total += body.length; chapters++;
    parts.push(body);
  }
  return { title, html: parts.join('<p><br></p>'), chapters, cut, missing };
}
