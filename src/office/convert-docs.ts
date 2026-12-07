// Between Write, Slides, Notes and web pages: a document's (or a note's, or a web page's) headings become slides with
// the lines under each as its points; a deck becomes a handout, a heading a slide with its words and its speaker notes.
// The first of these is how PDFBrick's views hand work to one another, so a talk need not be typed twice.
import type { DPage, DFrame } from '../draw/model';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** The outline of some HTML: each heading with the lines under it (paragraphs and list items). */
export function outline(html: string, fallback: string): { title: string; points: string[] }[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: { title: string; points: string[] }[] = [];
  const walk = (el: Element) => {
    for (const c of [...el.children]) {
      const tag = c.tagName.toLowerCase();
      if (/^h[1-3]$/.test(tag)) { const tt = clean(c.textContent ?? ''); if (tt) out.push({ title: tt, points: [] }); continue; }
      if (tag === 'p' || tag === 'li' || /^h[4-6]$/.test(tag) || tag === 'blockquote') { const tx = clean(c.textContent ?? ''); if (tx) { if (!out.length) out.push({ title: fallback, points: [] }); out[out.length - 1].points.push(tx); } continue; }
      if (tag === 'script' || tag === 'style' || tag === 'nav' || tag === 'table') continue;
      walk(c);
    }
  };
  walk(doc.body);
  return out;
}

/** Slides from an outline: a title slide, then a slide a heading (one with many lines goes on over more slides,
 *  at most six points each, each point kept short). */
export function slidesFrom(parts: { title: string; points: string[] }[], name: string, id: () => string, size = { w: 960, h: 540 }): DPage[] {
  const page = (frames: DFrame[]): DPage => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames });
  const first = parts.length && !parts[0].points.length ? parts.shift()!.title : name;
  const out: DPage[] = [page([
    { id: id(), ph: 'ctrTitle', x: 80, y: size.h * 0.34, w: size.w - 160, h: 70, html: `<p data-style="title" style="font-size:44px;line-height:1.05;margin:0;text-align:center;color:#16181D">${esc(cut(first, 90))}</p>` },
  ])];
  for (const p of parts) {
    const chunks = p.points.length ? Array.from({ length: Math.ceil(p.points.length / 6) }, (_, i) => p.points.slice(i * 6, i * 6 + 6)) : [[]];
    chunks.forEach((pts, i) => out.push(page([
      { id: id(), ph: 'title', x: 60, y: 36, w: size.w - 120, h: 60, html: `<p data-style="title" style="font-size:32px;line-height:1.1;margin:0;color:#16181D">${esc(cut(p.title, 80))}${i ? ` <span style="color:#5B6270">(${i + 1})</span>` : ''}</p>` },
      ...(pts.length ? [{ id: id(), ph: 'body:1', x: 60, y: 120, w: size.w - 120, h: size.h - 170, html: `<ul style="font-size:22px;line-height:1.35;margin:0;color:#3F4652">${pts.map(x => `<li>${esc(cut(x, 140))}</li>`).join('')}</ul>` }] : []),
    ])));
  }
  return out;
}

/** A handout of a deck: each slide's title as a heading, its words, and its speaker notes. */
export function handout(pages: DPage[], name: string, words: { slide: (n: number) => string; notes: string }): string {
  const text = (html: string) => clean(new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '');
  const parts = pages.map((p, i) => {
    const title = p.frames.find(f => /title/i.test(f.ph ?? '')), rest = p.frames.filter(f => f !== title);
    const head = (title && text(title.html)) || words.slide(i + 1);
    const body = rest.map(f => new DOMParser().parseFromString(f.html, 'text/html').body.innerHTML).join('') + p.texts.map(x => `<p>${esc(x.text)}</p>`).join('');
    const notes = p.notes.map(n => n.text).filter(Boolean);
    return `<h2>${esc(head)}</h2>${body}${notes.length ? `<p style="color:#5B6270"><b>${esc(words.notes)}</b> ${esc(notes.join(' '))}</p>` : ''}`;
  });
  return `<h1>${esc(name)}</h1>${parts.join('')}`;
}
