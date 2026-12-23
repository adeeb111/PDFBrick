// Markdown into a Write document: headings take Write's heading styles, code fences become
// code blocks with colours, and pictures (which would need the internet) become their names.
import { marked } from 'marked';
import { sanitizeHtml, dropHandlers, kids } from '../text/sanitize';
import { STYLES } from '../text/word';
import { codeHtml } from '../text/code';
import { cssStack } from '../text/fonts';
import { t } from '../i18n/i18n';

const css = (id: string) => STYLES.find(s => s.id === id)!.css;

/** The most levels of lists and quotes opened: the Markdown reader slows down much faster than the file grows (a list
 *  800 levels deep takes ten seconds, on the page), and no real document nests a hundred deep. */
export const MD_DEPTH = 100;

export async function markdownToHtml(md: string): Promise<string> {
  if (tooDeep(md)) throw new Error(t('it is nested too deeply to open here (lists or quotes more than {n} levels deep)', { n: MD_DEPTH }));
  return styleHtml(await marked.parse(footnotes(md.replace(/^\uFEFF/, '')), { gfm: true, async: true }), true);
}

/** GitHub's footnotes ("text[^1]" and a "[^1]: the note" line), which the Markdown reader does not know: each mark
 *  becomes its number raised, and the notes are listed under Notes at the end, in the order they are first used. */
export function footnotes(md: string): string {
  const defs = new Map<string, string>(), lines = md.split(/\r?\n/), keep: string[] = [];
  let fence = false, cur: string | null = null;
  for (const line of lines) {
    if (/^\s{0,3}(```|~~~)/.test(line)) fence = !fence;
    const d = fence ? null : /^\s{0,3}\[\^([^\]\s]+)\]:\s?(.*)$/.exec(line);
    if (d) { cur = d[1]; defs.set(cur, d[2]); continue; }
    // an indented line after a note goes on with it
    if (cur && !fence && /^(\s{2,}|\t)\S/.test(line)) { defs.set(cur, `${defs.get(cur)} ${line.trim()}`); continue; }
    cur = null; keep.push(line);
  }
  if (!defs.size) return md;
  const order: string[] = [];
  fence = false;
  const body = keep.map(line => {
    if (/^\s{0,3}(```|~~~)/.test(line)) fence = !fence;
    /* (a mark inside `code` is code, shown as written) */
    return fence ? line : line.replace(/(`+)[\s\S]*?\1|\[\^([^\]\s]+)\]/g, (all, tick: string | undefined, id: string) => { if (tick || !defs.has(id)) return all; if (!order.includes(id)) order.push(id); return `<sup>${order.indexOf(id) + 1}</sup>`; });
  }).join('\n');
  if (!order.length) return md;
  return `${body}\n\n---\n\n**Notes**\n\n${order.map((id, i) => `${i + 1}. ${defs.get(id)}`).join('\n')}\n`;
}

/** Quotes (>) more than MD_DEPTH deep, or a line indented as far as a list that deep (two spaces a level), outside
 *  code fences. */
function tooDeep(md: string): boolean {
  let fence = false;
  for (const line of md.split('\n')) {
    if (/^\s{0,3}(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    const quotes = (/^[ \t>]*/.exec(line)![0].match(/>/g) ?? []).length;
    const cols = [.../^[ \t]*/.exec(line)![0]].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0);
    if (quotes > MD_DEPTH || (cols > MD_DEPTH * 2 && /^[ \t]*([-*+]|\d+[.)])[ \t]/.test(line))) return true;
  }
  return false;
}

/** Plain HTML (from Markdown, a book or a reader of another format) in Write's styles: headings, quotes, code, tables. */
export async function styleHtml(raw: string, keepLinks = false): Promise<string> {
  const doc = new DOMParser().parseFromString(`<body>${dropHandlers(raw)}</body>`, 'text/html');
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
    if (tag && e.tagName.toLowerCase() !== tag) { el = doc.createElement(tag); el.append(kids(e)); e.replaceWith(el); }
    el.setAttribute('style', css(id)); el.dataset.style = id;
  });
  restyle('h1', 'h1'); restyle('h2', 'h2'); restyle('h3, h4, h5, h6', 'h3', 'h3');
  // a quote keeps what is in it: its paragraphs take the quote style, and a list or heading inside it stays a list or
  // heading, set in from the margin
  b.querySelectorAll('blockquote').forEach(q => {
    const parts = doc.createDocumentFragment();
    for (const n of [...q.childNodes]) {
      let el: HTMLElement;
      if (n.nodeType === 3) { if (!n.textContent!.trim()) continue; el = doc.createElement('p'); el.textContent = n.textContent!.trim(); }
      else if (n.nodeType === 1) el = n as HTMLElement;
      else continue;
      if (el.tagName === 'P') { el.setAttribute('style', css('quote')); el.dataset.style = 'quote'; }
      else if (el.tagName !== 'BLOCKQUOTE') el.setAttribute('style', [el.getAttribute('style') ?? '', 'margin-left:24px'].filter(Boolean).join(';'));
      parts.appendChild(el);
    }
    q.replaceWith(parts);
  });
  b.querySelectorAll<HTMLElement>('p').forEach(p => { if (!p.dataset.style) { p.setAttribute('style', [css('normal'), p.getAttribute('style') ?? ''].filter(Boolean).join(';')); p.dataset.style = 'normal'; } });
  b.querySelectorAll('code').forEach(c => { const s = doc.createElement('span'); s.textContent = c.textContent; s.setAttribute('style', `font-family:${cssStack('Noto Sans Mono').replace(/"/g, "'")};font-size:0.92em;background-color:#F3F4F6`); c.replaceWith(s); });
  // (a picture carried inside the file, as a mail message's own, stays; one that would need the internet is named)
  b.querySelectorAll('img').forEach(i => /^data:image\/(png|jpeg);base64,/.test(i.getAttribute('src') ?? '') || i.replaceWith(doc.createTextNode(i.getAttribute('alt') ? `[${i.getAttribute('alt')}]` : '')));
  // a dividing rule stays a dividing line (an empty paragraph with a line under it)
  b.querySelectorAll('hr').forEach(h => { const p = doc.createElement('p'); p.dataset.style = 'normal'; p.setAttribute('style', 'margin:0 0 12px;border-bottom:1px solid #C9CDD4;line-height:0.6'); p.append(doc.createElement('br')); h.replaceWith(p); });
  // (a column's alignment, | :---: | and | ---: |, comes as align="center" or "right" and is kept)
  b.querySelectorAll('table').forEach(t => { t.setAttribute('style', 'border-collapse:collapse;width:100%;margin:0 0 8px;font-size:10px'); t.querySelectorAll<HTMLElement>('td, th').forEach(c => { const al = /^(left|center|right)$/i.exec(c.getAttribute('align') ?? '')?.[1].toLowerCase(); c.setAttribute('style', `border:1px solid #C9CDD4;padding:3px 6px${c.tagName === 'TH' ? ';background-color:#F3F4F6;font-weight:700' : ''}${al ? `;text-align:${al}` : ''}`); }); });
  // a task list's boxes (- [x] done, - [ ] open) stay, as a filled or empty square before the item
  b.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(i => i.replaceWith(doc.createTextNode(i.hasAttribute('checked') ? '■' : '□')));
  return sanitizeHtml(b.innerHTML, keepLinks);
}
