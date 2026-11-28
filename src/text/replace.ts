// Find and replace in text made in PDFBrick: document bodies and text boxes (rich text),
// plain text items, notes, box labels and table cells. Tags and styling are never touched.
import type { DPage } from '../draw/model';

/** Replaces text inside rich text, node by node, so tags and styles stay as they are. */
export function replaceInHtml(html: string, find: RegExp, rep: string): { html: string; n: number } {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let n = 0;
  const walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const before = t.nodeValue ?? '';
    const after = before.replace(find, () => { n++; return rep; });
    if (after !== before) t.nodeValue = after;
  }
  return { html: doc.body.innerHTML, n };
}

/** Replaces in every text item on a page (in place). Returns how many matches were replaced. */
export function replaceInPage(p: DPage, find: RegExp, rep: string): number {
  let n = 0;
  const plain = (s: string) => s.replace(find, () => { n++; return rep; });
  for (const f of p.frames) { const r = replaceInHtml(f.html, find, rep); if (r.n) { f.html = r.html; n += r.n; } }
  for (const t of [...p.texts, ...p.boxes, ...p.notes] as { text: string }[]) t.text = plain(t.text);
  for (const t of p.tables) for (const row of t.rows) row.forEach((c, k) => { row[k] = plain(c); });
  return n;
}

/** Plain words to find (no pattern characters), as a find box expects. */
export const literal = (text: string, matchCase: boolean) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'g' : 'gi');
