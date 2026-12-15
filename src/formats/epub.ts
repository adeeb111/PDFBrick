// EPUB books into a Write document: the chapters in reading order (the spine), headings, paragraphs, lists and quotes.
// Pictures are left out (named in their place) so a long book stays light; scripts and styles are never kept.
import { strFromU8 } from 'fflate';
import { safeUnzip, parseSafeXml } from './zip';
import { t } from '../i18n/i18n';

const MAX_TEXT = 3_000_000;
/** A self-closed element that HTML does not know as empty (<title/>, <script src="x.js"/>, <a id="p1"/>). */
const SELF_CLOSED = /<(?!(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)[\s/>])([A-Za-z][\w:.-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/>/g;

export function epubToHtml(bytes: Uint8Array): { title: string; html: string; chapters: number; cut: boolean; missing: number } {
  const z = safeUnzip(bytes);
  const text = (p: string) => (z[p] ? strFromU8(z[p]) : '');
  const xml = (s: string) => parseSafeXml(s);
  const opfPath = /full-path\s*=\s*(["'])([^"']+)\1/.exec(text('META-INF/container.xml'))?.[2];
  if (!opfPath || !z[opfPath]) throw new Error(t('This EPUB has no package file, so its chapters cannot be found.'));
  const opf = xml(text(opfPath)), base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  // fonts scrambled so they cannot be copied out of the book (IDPF and Adobe font obfuscation) are listed in the same
  // file as DRM, but leave the text plain: only something else encrypted is a locked book
  const locked = [...text('META-INF/encryption.xml').matchAll(/<(?:[\w-]+:)?EncryptedData\b[\s\S]*?(?:<\/(?:[\w-]+:)?EncryptedData>|$)/g)]
    .some(m => !/Algorithm\s*=\s*["'](?:http:\/\/www\.idpf\.org\/2008\/embedding|http:\/\/ns\.adobe\.com\/pdf\/enc#RC)["']/.test(m[0]));
  if (opf.querySelector('encryption') || locked) throw new Error(t('This book is protected (DRM), so it cannot be opened.'));
  const title = opf.getElementsByTagName('dc:title')[0]?.textContent?.trim() || opf.getElementsByTagName('title')[0]?.textContent?.trim() || 'Book';
  const items = new Map(Array.from(opf.getElementsByTagName('item')).map(i => [i.getAttribute('id') ?? '', i.getAttribute('href') ?? '']));
  const order = Array.from(opf.getElementsByTagName('itemref')).map(r => items.get(r.getAttribute('idref') ?? '')).filter((h): h is string => !!h);
  let total = 0, cut = false, chapters = 0, missing = 0;
  const parts: string[] = [];
  for (const href of order) {
    // a bad %-escape in one name, or a path with several ../, costs that chapter at most, and is counted
    let path = base + href.split('#')[0];
    try { path = decodeURIComponent(path); } catch { /* used as written */ }
    for (let before = ''; before !== path;) { before = path; path = path.replace(/(^|\/)\.\//, '$1').replace(/[^/]+\/\.\.\//, ''); }
    /* an href from the root (/Text/ch1.xhtml) is looked for at the root of the book, then beside the package file */
    if (href.startsWith('/')) { const bare = path.slice(base.length).replace(/^\/+/, ''); path = z[bare] ? bare : base + bare; }
    const src = text(path);
    if (!src) { missing++; continue; }
    // chapters are XHTML, where <title/> and <script src="x.js"/> are closed; the HTML parser would read them as
    // opened and swallow the rest of the chapter, so they are written as pairs first
    const doc = new DOMParser().parseFromString(src.replace(SELF_CLOSED, '<$1$2></$1>'), 'text/html');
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
  return { title, html: parts.join('<p><br></p>'), chapters, cut, missing };
}
