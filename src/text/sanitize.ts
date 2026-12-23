// Rich text that goes into text boxes (typed, pasted from Word/Excel/web, or read from a PDF)
// is cleaned to a small, safe set of tags and styles. No scripts, events or remote images. Web and mail links are kept
// as links so they survive Word and Markdown, but they are never followed inside PDFBrick (see main.ts).
const TAGS = new Set(['P', 'H1', 'H2', 'H3', 'DIV', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'INS', 'SUB', 'SUP', 'BR',
  'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'BLOCKQUOTE', 'PRE', 'CODE', 'IMG', 'FONT', 'COL', 'COLGROUP', 'A']);
const DROP_WITH_CONTENT = new Set(['SCRIPT', 'STYLE', 'TITLE', 'META', 'LINK', 'HEAD', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE', 'XML', 'O:P']);
const STYLES = ['font-family', 'font-size', 'font-weight', 'font-style', 'text-decoration-line', 'text-decoration-style', 'text-decoration', 'color', 'background-color',
  'text-align', 'line-height', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right',
  'border-top', 'border-bottom', 'border-left', 'border-right', 'border-collapse', 'width', 'vertical-align', 'letter-spacing', 'text-indent',
  'list-style-type', 'text-transform', 'white-space', 'font-variant-caps', 'font-variant', 'tab-size', 'height', 'table-layout', 'float'];
const ATTRS = new Set(['style', 'data-style', 'data-code', 'data-break', 'data-shade', 'data-header', 'data-banded', 'data-field', 'data-prompt', 'data-fn', 'data-sect', 'data-rev', 'data-author', 'data-date', 'data-c', 'data-txbx', 'data-toc', 'data-pstyle', 'data-tstyle', 'data-hid', 'data-xref', 'data-show', 'data-check', 'data-bd', 'data-repeat', 'data-fit', 'data-caption', 'data-sid', 'data-hrule', 'data-wrap', 'data-was', 'data-mk', 'data-cols', 'data-cc', 'data-cc-items', 'data-cc-on', 'data-cc-title', 'data-cc-tag', 'data-cc-fmt', 'data-eq', 'data-cite', 'data-ev', 'data-bib', 'data-tex', 'data-eqn', 'data-eqno', 'data-chart', 'data-ox', 'data-bm', 'data-grid', 'data-fl', 'data-ref', 'data-rs', 'data-lvt', 'data-so', 'data-instr', 'data-live', 'data-lfp', 'lang', 'colspan', 'rowspan', 'src', 'alt', 'width', 'dir', 'start']);

/** keepLinks: web and mail links stay (Word and Markdown); everywhere else (mail, the web, PDFs) they become text. */
export function sanitizeHtml(html: string, keepLinks = false): string {
  const doc = new DOMParser().parseFromString(`<body>${dropHandlers(html)}</body>`, 'text/html');
  links = keepLinks;
  clean(doc.body);
  /* the place-holder Write puts after a footnote mark, so typing there is the browser's own (and Ctrl+Z takes it
     back), is not kept */
  for (const sup of doc.body.querySelectorAll('sup[data-fn]')) { const n = sup.nextSibling; if (n?.nodeType === 3 && (n as Text).data.includes('\u200b')) (n as Text).data = (n as Text).data.replace(/\u200b/g, ''); }
  return doc.body.innerHTML;
}

/** on…= attributes (onerror, onload) are taken out of the markup before it is parsed: the browser checks them against
 *  the page's security policy as soon as it reads them, even in a document that never runs, and logs an error. */
/* (a tag is read once, quoted values and all, and never longer than 4000 characters, so a long run of unclosed tags
   takes no time; a handler this misses is still taken out by the allow-list below) */
const TAG = /<[a-zA-Z](?:[^<>"']|"[^"]*"|'[^']*'){0,4000}>/g;
/* ((?<!\s): tried once for a run of spaces, not once for each of them: 80,000 spaces took seconds) */
const HANDLER = /(?<!\s)\s+on[a-z0-9_-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?(?=[\s/>])/gi;
export function dropHandlers(html: string): string {
  return /\son/i.test(html) ? html.replace(TAG, tag => tag.replace(HANDLER, '')) : html;
}

let links = false;
/** An element's children moved into a fragment: one argument however many there are (spreading 150,000 children into
 *  replaceWith or append overflows the call stack). */
export function kids(el: Node): DocumentFragment {
  const f = (el.ownerDocument ?? (el as Document)).createDocumentFragment();
  while (el.firstChild) f.appendChild(el.firstChild);
  return f;
}
/* markup nested past this comes in as its plain text, so a deep file still opens */
const DEEP = 300;
function flatText(el: Element): string { let s = ''; const st: Node[] = [el]; while (st.length) { const x = st.pop()!; if (x.nodeType === 3) s += x.nodeValue ?? ''; else st.push(...[...x.childNodes].reverse()); } return s; }
function clean(el: Element, depth = 0) {
  if (depth > DEEP) { const s = flatText(el); while (el.firstChild) el.firstChild.remove(); el.append(s); return; }
  for (const child of [...el.children]) {
    const tag = child.tagName.toUpperCase();
    if (DROP_WITH_CONTENT.has(tag) || tag.includes(':')) { child.remove(); continue; }
    if (!TAGS.has(tag)) { clean(child, depth + 1); child.replaceWith(kids(child)); continue; }
    if (tag === 'FONT') { /* old Word/execCommand markup → span with styles */
      const span = el.ownerDocument.createElement('span');
      const f = child.getAttribute('face'), c = child.getAttribute('color');
      if (f) span.style.fontFamily = f;
      if (c) span.style.color = c;
      span.append(kids(child)); child.replaceWith(span); clean(span, depth + 1); keepStyles(span); continue;
    }
    if (tag === 'A') {
      const href = child.getAttribute('href') ?? '';
      if (!links || !/^(?:(https?:\/\/|mailto:)[^\s"<>]+|#page=[1-9]\d{0,4}|#[\p{L}_][\p{L}\p{M}\p{N}_.-]{0,39})$/iu.test(href)) { clean(child, depth + 1); child.replaceWith(kids(child)); continue; }
      for (const a of [...child.attributes]) if (a.name.toLowerCase() !== 'href') child.removeAttribute(a.name);
      clean(child, depth + 1); continue;
    }
    if (tag === 'IMG' && !/^data:image\/(png|jpeg);base64,/.test(child.getAttribute('src') || '')) { child.remove(); continue; }
    // src and alt belong to pictures only
    for (const a of [...child.attributes]) { const n = a.name.toLowerCase(); if (!ATTRS.has(n) || ((n === 'src' || n === 'alt') && tag !== 'IMG')) child.removeAttribute(a.name); }
    keepStyles(child as HTMLElement);
    clean(child, depth + 1);
  }
  // comments and processing instructions
  for (const n of [...el.childNodes]) if (n.nodeType === Node.COMMENT_NODE || n.nodeType === Node.PROCESSING_INSTRUCTION_NODE) n.remove();
}

/* the most each may come to, in px (as near as needed: an em as 16, a window's hundredth as 10) */
const LONGEST: Record<string, number> = { width: 5000, 'font-size': 1000, 'line-height': 2000, height: 2000, 'margin-top': 2000, 'margin-bottom': 2000, 'padding-top': 2000, 'padding-bottom': 2000 };
const UNIT: Record<string, number> = { px: 1, pt: 1, pc: 16, in: 96, cm: 37.8, mm: 3.78, q: 0.95, em: 16, rem: 16, ex: 8, ch: 8, vw: 10, vh: 10, vmin: 10, vmax: 10 };
function tooLong(k: string, v: string): boolean {
  if (/^[a-z-]+$/i.test(v)) return false;
  /* (a sum, calc() or clamp(), can come to anything) */
  const m = /^([-+]?[\d.]+(?:e[-+]?\d+)?)([a-z%]*)$/i.exec(v); if (!m) return true;
  const unit = m[2].toLowerCase(), one = unit === '%' ? (k === 'font-size' || k === 'line-height' ? 0.16 : 10) : unit ? UNIT[unit] ?? 10 : k === 'line-height' ? 16 : 1;
  return !(Math.abs(Number(m[1])) * one <= LONGEST[k]);
}

function keepStyles(el: HTMLElement) {
  const st = el.style;
  if (!st || !el.getAttribute('style')) return;
  const keep: string[] = [];
  for (const k of STYLES) {
    const v = st.getPropertyValue(k);
    if (!v || /url\(|expression|javascript:/i.test(v)) continue;
    /* lengths that would push the text pages away (a row a million points tall) are kept to a page or two */
    if (/^(height|margin-top|margin-bottom|padding-top|padding-bottom|line-height)$/.test(k) && !/^-?[\d.]+(px|pt|em|%)?$|^normal$|^auto$/.test(v.trim())) continue;
    /* (nor is text larger than any page, or a box wider than any, whatever the unit) */
    if (LONGEST[k] && tooLong(k, v.trim())) continue;
    if (k === 'float' && !/^(left|right|none)$/.test(v.trim())) continue;
    keep.push(`${k}:${v}`);
  }
  if (keep.length) el.setAttribute('style', keep.join(';')); else el.removeAttribute('style');
}
