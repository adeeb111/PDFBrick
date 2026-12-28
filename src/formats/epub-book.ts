// An EPUB book taken apart: its title and its chapters in reading order (the spine), as they are written in the file. No
// window needed: epub.ts makes a document of them, the kit (kit/src/read.ts) and the search read their words.
import { safeUnzip } from './zip';
import { all, parseXml, type El } from './xmlite';
import { markupText } from '../search/extract';
import { t } from '../i18n/say';

/** A self-closed element that HTML does not know as empty (<title/>, <script src="x.js"/>, <a id="p1"/>). */
const SELF_CLOSED = /<(?!(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)[\s/>])([A-Za-z][\w:.-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/>/g;

// fonts scrambled so they cannot be copied out of the book (IDPF and Adobe font obfuscation) are listed in the same
// file as DRM, but leave the text plain: only something else encrypted is a locked book
/** Whether a book is locked (DRM), by its META-INF/encryption.xml. */
export const bookLocked = (xml: string) => [...xml.matchAll(/<(?:[\w-]+:)?EncryptedData\b[\s\S]*?(?:<\/(?:[\w-]+:)?EncryptedData>|$)/g)]
  .some(m => !/Algorithm\s*=\s*["'](?:http:\/\/www\.idpf\.org\/2008\/embedding|http:\/\/ns\.adobe\.com\/pdf\/enc#RC)["']/.test(m[0]));

/** `chapters`: each one's XHTML, with its closed empty elements as pairs (an HTML reader would take <title/> as opened
 *  and swallow the rest of the chapter); null for one listed in the book but missing from it. */
export function bookOf(bytes: Uint8Array): { title: string; chapters: () => Generator<string | null> } {
  const z = safeUnzip(bytes);
  const text = (p: string) => (z[p] ? markupText(z[p]) : '');
  const opfPath = /full-path\s*=\s*(["'])([^"']+)\1/.exec(text('META-INF/container.xml'))?.[2];
  if (!opfPath || !z[opfPath]) throw new Error(t('This EPUB has no package file, so its chapters cannot be found.'));
  const opf = packageOf(text(opfPath)), base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  if (bookLocked(text('META-INF/encryption.xml')) || all(opf, 'encryption').length) throw new Error(t('This book is protected (DRM), so it cannot be opened.'));
  const title = all(opf, 'title')[0]?.text.trim() || 'Book';
  const items = new Map(all(opf, 'item').map(i => [i.attrs.id ?? '', i.attrs.href ?? '']));
  const order = all(opf, 'itemref').map(r => items.get(r.attrs.idref ?? ''));
  return { title, chapters: function* () {
    for (const href of order) {
      if (!href) { yield null; continue; }
      // a bad %-escape in one name, or a path with several ../, costs that chapter at most, and is counted
      let path = base + href.split('#')[0];
      try { path = decodeURIComponent(path); } catch { /* used as written */ }
      for (let before = ''; before !== path;) { before = path; path = path.replace(/(^|\/)\.\//, '$1').replace(/[^/]+\/\.\.\//, ''); }
      /* an href from the root (/Text/ch1.xhtml) is looked for at the root of the book, then beside the package file */
      if (href.startsWith('/')) { const bare = path.slice(base.length).replace(/^\/+/, ''); path = z[bare] ? bare : base + bare; }
      yield text(path).replace(SELF_CLOSED, '<$1$2></$1>') || null;
    }
  } };
}
function packageOf(src: string): El {
  if (/<!ENTITY/i.test(src)) throw new Error(t('it declares its own XML entities, which PDFBrick does not read'));
  let root: El; try { root = parseXml(src); } catch { throw new Error(t('part of it is damaged (not well-formed XML)')); }
  if (root.unclosed || (src.trim() && !root.kids.length)) throw new Error(t('part of it is damaged (not well-formed XML)'));
  return root;
}
/** The words drawn in an SVG picture (a page laid out as a picture has all of them there). */
function svgWords(svg: string): string {
  const out: string[] = [];
  for (let i = svg.search(/<text[\s>]/i); i >= 0;) { const to = svg.indexOf('</text', i); out.push(svg.slice(i, to < 0 ? undefined : to).replace(/<[^>]*>/g, ' ')); const next = to < 0 ? -1 : svg.slice(to).search(/<text[\s>]/i); i = next < 0 ? -1 : to + next; }
  return out.length ? `<p>${out.join('</p><p>')}</p>` : '';
}
/** What of a chapter is its text: no contents list, a picture named in its place, as epub.ts shows it. */
export function chapterWords(src: string): string {
  const body = /<body\b[^>]*>/i.exec(src), from = body ? body.index + body[0].length : 0, to = src.search(/<\/body\s*>/i);
  const alt = (tag: string) => { const a = /\salt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag), s = a?.[1] ?? a?.[2]; return s ? `[picture: ${s}]` : '[picture]'; };
  return src.slice(from, to > from ? to : undefined).replace(/<svg\b[\s\S]*?<\/svg\s*>/gi, m => `${/<image\b/i.test(m) ? '[picture]' : ''}${svgWords(m)}`)
    .replace(/<nav\b[^>]*epub:type\s*=\s*["']toc["'][^>]*>[\s\S]*?<\/nav\s*>/gi, '').replace(/<(?:img|image)\b[^>]*>/gi, alt);
}
