// A web page's markup made ready for Write, on the page side (it needs a DOM): read inertly (DOMParser runs nothing and
// fetches nothing), what a reader never sees as content taken out, its own data-* attributes dropped (they would read
// as Write's fields and boxes), definition lists and captions made into paragraphs, and its pictures kept, converted
// or counted, within a budget, so a small file that unpacks to huge pictures cannot freeze the window.
import { pictureSize } from './webpage';

export interface PageDoc { html: string; title: string; away: number; unshown: number; drawings: number }

/** Pictures a page may convert (GIF or WebP to PNG), and the pixels they may come to in all. */
export const MAX_CONVERT = 50, MAX_CONVERT_PIXELS = 60e6, MAX_PICTURE_PIXELS = 16e6;

const HIDDEN = 'script, style, noscript, template, iframe, object, embed, button, input, select, textarea, dialog:not([open]), [hidden], [aria-hidden="true"], [role="navigation"], [role="menu"], [role="menubar"]';
const invisible = (el: Element) => /(^|;)\s*(display\s*:\s*none|visibility\s*:\s*hidden)\s*(!\s*important\s*)?(;|$)/i.test(el.getAttribute('style') ?? '');

export async function pageDoc(markup: string, toPng: (src: string) => Promise<string | null> = asPng): Promise<PageDoc> {
  const d = new DOMParser().parseFromString(markup, 'text/html');
  const title = (d.querySelector('title')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  for (const el of [...d.querySelectorAll(HIDDEN)]) el.remove();
  for (const el of [...d.querySelectorAll('[style]')]) if (invisible(el)) el.remove();
  const body = d.body ?? d.documentElement;
  /* a site's menus go, unless they are all the page has (a saved table of contents) */
  const navs = [...body.querySelectorAll('nav')];
  if (navs.length) {
    const outside = (el: Node): boolean => [...el.childNodes].some(n => (n.nodeType === 3 ? !!n.nodeValue?.trim() : n.nodeType === 1 && n.nodeName !== 'NAV' && (n.nodeName === 'IMG' || outside(n))));
    if (outside(body)) navs.forEach(n => n.remove());
  }
  let drawings = body.querySelectorAll('svg').length;
  /* the page's own data-* attributes are its scripts' business, never Write's */
  for (const el of [body, ...body.querySelectorAll('*')]) for (const a of [...el.attributes]) if (a.name.startsWith('data-')) el.removeAttribute(a.name);
  /* a term and its meaning, a caption, a summary: each its own paragraph, as on the page */
  for (const el of [...body.querySelectorAll('dt, dd, figcaption, summary')]) {
    const p = d.createElement('p');
    if (el.tagName === 'DT') { const b = d.createElement('b'); while (el.firstChild) b.appendChild(el.firstChild); p.appendChild(b); }
    else while (el.firstChild) p.appendChild(el.firstChild);
    el.replaceWith(p);
  }
  let away = 0, unshown = 0, converted = 0, pixels = 0;
  for (const img of [...body.querySelectorAll('img')]) {
    let src = img.getAttribute('src') ?? '';
    /* a picture given only in srcset, its own or its <picture>'s */
    if (!src.startsWith('data:')) {
      const sets = [img, ...(img.parentElement?.tagName === 'PICTURE' ? img.parentElement.querySelectorAll('source') : [])].map(e => e.getAttribute('srcset') ?? '');
      const own = sets.map(s => /data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+/.exec(s)?.[0]).find(Boolean);
      if (own) { src = own; img.setAttribute('src', own); }
    }
    /* a 1×1 picture is a tracking pixel: nothing to miss */
    const tiny = (a: string) => !!img.getAttribute(a)?.trim() && Number(img.getAttribute(a)) <= 1;
    if (tiny('width') || tiny('height')) { img.remove(); continue; }
    const kind = /^data:image\/(png|jpeg|gif|webp);base64,/.exec(src)?.[1];
    /* (a drawing inside the file is not a picture kept outside it) */
    if (/^data:image\/svg/i.test(src)) { drawings++; img.remove(); continue; }
    if (!kind) { away++; img.remove(); continue; }
    const size = pictureSize(src);
    const px = size ? size.w * size.h : Infinity;
    if (!size || px > MAX_PICTURE_PIXELS) { unshown++; img.remove(); continue; }
    if (kind === 'gif' || kind === 'webp') {
      /* converting draws the picture on the page: within the budget only */
      if (converted >= MAX_CONVERT || pixels + px > MAX_CONVERT_PIXELS) { unshown++; img.remove(); continue; }
      converted++; pixels += px;
      const png = await toPng(src);
      if (!png) { unshown++; img.remove(); continue; }
      img.setAttribute('src', png);
    }
    /* at the size the page gave it, else its own, never wider than the page (as Word's pictures come in: a width in
       the style, which the document keeps) */
    const given = Number(img.getAttribute('width'));
    const w = given > 0 ? given : size.w;
    img.setAttribute('style', `width:${Math.max(1, Math.min(Math.round(w), 640))}px`);
  }
  const html = body.innerHTML;
  if (!body.textContent?.trim() && !body.querySelector('img')) return { html: '', title, away, unshown, drawings };
  return { html, title, away, unshown, drawings };
}

/** A GIF or WebP picture as a PNG: its first frame. */
async function asPng(src: string): Promise<string | null> {
  try {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    if (!c.width || !c.height || c.width * c.height > MAX_PICTURE_PIXELS) return null;
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c.toDataURL('image/png');
  } catch { return null; }
}
