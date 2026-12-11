/* A Write document read as the plain writing Doc to Diagram reads (# title, ## headings, 1. steps, - points, | rows).
   Write gives the Title and Heading 1 the same <h1>, so the Title (data-style="title") is the #, Heading 1 the ##,
   Heading 2 the ### and so on: each heading then sits under the one above it. Only what the reader sees is read:
   text deleted with track changes, hidden text, footnote marks and a table of contents are left out, and the Code
   style is kept as code, which is never read as steps. */

const SKIP = 'del[data-rev], [data-hid], sup[data-fn], [data-toc], script, style, template';

/** The writing in `html` (a Write document's body, or a part of it). `title` starts it as its # line when the
 *  document has no Title of its own. */
export function docTextFromHtml(html: string, title = ''): string {
  const box = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
  for (const el of [...box.querySelectorAll(SKIP)]) el.remove();
  /* a line break inside a paragraph is a new line */
  for (const br of [...box.querySelectorAll('br')]) br.replaceWith('\n');
  const out: string[] = [];
  const said = (el: Element) => (el.textContent ?? '').replace(/[ \t ]+/g, ' ').split('\n').map(s => s.trim()).filter(Boolean);
  const one = (el: Element) => said(el).join(' ');
  let code: string[] = [];
  /* the fence is longer than any run of ` in the code, so a ``` written in a Code paragraph does not end it */
  const flush = () => {
    if (!code.length) return;
    const fence = '`'.repeat(Math.max(3, ...code.map(c => Math.max(0, ...(c.match(/`+/g) ?? []).map(r => r.length + 1)))));
    out.push(fence, ...code, fence); code = [];
  };
  const row = (tr: Element) => { const cells = [...tr.children].map(td => one(td).replace(/\|/g, '/')); if (cells.some(Boolean)) out.push(`| ${cells.join(' | ')} |`); };
  const list = (el: Element, depth: number) => {
    const ordered = el.tagName === 'OL';
    let n = Math.max(1, Number(el.getAttribute('start')) || 1);
    for (const li of [...el.children]) {
      if (li.tagName !== 'LI') { if (/^(UL|OL)$/.test(li.tagName)) list(li, depth + 1); continue; }
      const own = [...li.childNodes].filter(x => !(x instanceof Element && /^(UL|OL)$/.test(x.tagName))).map(x => x.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
      if (own) out.push(`${'  '.repeat(depth)}${ordered ? `${n}.` : '-'} ${own}`);
      n++;
      for (const sub of li.children) if (/^(UL|OL)$/.test(sub.tagName)) list(sub, depth + 1);
    }
  };
  /* a part of the document can start inside a paragraph, a list or a table: loose text, items and rows are read too */
  let loose = '';
  const looseOut = () => { const t = loose.replace(/[ \t\u00a0]+/g, ' ').split('\n').map(x => x.trim()).filter(Boolean); out.push(...t); loose = ''; };
  const INLINE = /^(span|a|b|i|u|em|strong|mark|sub|sup|s|code|small|font|abbr|q|time)$/;
  const walk = (el: Element) => {
    for (const node of [...el.childNodes]) {
      if (!(node instanceof Element)) { if (node.nodeType === 3 && (node.textContent ?? '').trim()) { flush(); loose += node.textContent; } else if (node.nodeType === 3) loose += node.textContent ?? ''; continue; }
      const c = node, tag = c.tagName.toLowerCase(), style = c.getAttribute('data-style') ?? '';
      if (INLINE.test(tag) && style !== 'code') { if ((c.textContent ?? '').trim()) flush(); loose += c.textContent ?? ''; continue; }
      looseOut();
      if (style === 'code' || tag === 'pre') { code.push(...(c.textContent ?? '').split('\n')); continue; }
      flush();
      if (/^h[1-6]$/.test(tag)) {
        const s = one(c);
        if (!s) continue;
        const level = style === 'title' ? 1 : Math.min(6, Number(tag[1]) + 1);
        out.push(`${'#'.repeat(level)} ${s}`);
      } else if (tag === 'ul' || tag === 'ol') list(c, 0);
      else if (tag === 'li') { const box1 = el.ownerDocument.createElement('ul'); box1.append(c.cloneNode(true)); list(box1, 0); }
      else if (tag === 'tr') row(c);
      else if (tag === 'table' || tag === 'tbody' || tag === 'thead') {
        const rows = c.querySelectorAll('tr');
        if (rows.length) rows.forEach(row); else out.push(...said(c));
      } else if (/^(div|section|article|blockquote|figure|header|footer|main|aside)$/.test(tag)) walk(c);
      else out.push(...said(c));
    }
    looseOut(); flush();
  };
  walk(box);
  if (title && !out.some(l => /^#\s/.test(l))) out.unshift(`# ${title}`);
  return out.join('\n');
}
