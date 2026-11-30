// Markdown into a Write document: headings take Write's heading styles, code fences become
// code blocks with colours, and pictures (which would need the internet) become their names.
import { marked } from 'marked';
import { sanitizeHtml } from '../text/sanitize';
import { STYLES } from '../text/word';
import { codeHtml } from '../text/code';
import { cssStack } from '../text/fonts';

const css = (id: string) => STYLES.find(s => s.id === id)!.css;

export async function markdownToHtml(md: string): Promise<string> {
  return styleHtml(await marked.parse(md.replace(/^\uFEFF/, ''), { gfm: true, async: true }), true);
}

/** Plain HTML (from Markdown, a book or a reader of another format) in Write's styles: headings, quotes, code, tables. */
export async function styleHtml(raw: string, keepLinks = false): Promise<string> {
  const doc = new DOMParser().parseFromString(`<body>${raw}</body>`, 'text/html');
  const b = doc.body;
  for (const pre of [...b.querySelectorAll('pre')]) {
    const code = pre.querySelector('code');
    const lang = /language-([\w+#-]+)/.exec(code?.className ?? '')?.[1] ?? 'auto';
    const tmp = doc.createElement('div');
    tmp.innerHTML = (await codeHtml((code ?? pre).textContent!.replace(/\n$/, ''), lang)).html;
    pre.replaceWith(tmp.firstElementChild!);
  }
  const restyle = (sel: string, id: string, tag?: string) => b.querySelectorAll<HTMLElement>(sel).forEach(e => {
    let el = e;
    if (tag && e.tagName.toLowerCase() !== tag) { el = doc.createElement(tag); el.append(...e.childNodes); e.replaceWith(el); }
    el.setAttribute('style', css(id)); el.dataset.style = id;
  });
  restyle('h1', 'h1'); restyle('h2', 'h2'); restyle('h3, h4, h5, h6', 'h3', 'h3');
  b.querySelectorAll('blockquote').forEach(q => { const p = doc.createElement('p'); p.textContent = q.textContent!.trim(); p.setAttribute('style', css('quote')); p.dataset.style = 'quote'; q.replaceWith(p); });
  b.querySelectorAll<HTMLElement>('p').forEach(p => { if (!p.dataset.style) { p.setAttribute('style', [css('normal'), p.getAttribute('style') ?? ''].filter(Boolean).join(';')); p.dataset.style = 'normal'; } });
  b.querySelectorAll('code').forEach(c => { const s = doc.createElement('span'); s.textContent = c.textContent; s.setAttribute('style', `font-family:${cssStack('Noto Sans Mono').replace(/"/g, "'")};font-size:0.92em;background-color:#F3F4F6`); c.replaceWith(s); });
  b.querySelectorAll('img').forEach(i => i.replaceWith(doc.createTextNode(i.getAttribute('alt') ? `[${i.getAttribute('alt')}]` : '')));
  b.querySelectorAll('hr').forEach(h => h.remove());
  b.querySelectorAll('table').forEach(t => { t.setAttribute('style', 'border-collapse:collapse;width:100%;margin:0 0 8px;font-size:10px'); t.querySelectorAll<HTMLElement>('td, th').forEach(c => c.setAttribute('style', `border:1px solid #C9CDD4;padding:3px 6px${c.tagName === 'TH' ? ';background-color:#F3F4F6;font-weight:700' : ''}`)); });
  return sanitizeHtml(b.innerHTML, keepLinks);
}
