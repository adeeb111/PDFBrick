// Between Write, Slides, Notes and web pages: a document's (or a note's, or a web page's) headings become slides with
// the lines under each as its points; a deck becomes a handout, a heading a slide with its words and its speaker notes.
// The first of these is how PDFBrick's views hand work to one another, so a talk need not be typed twice.
import type { DPage, DFrame } from '../draw/model';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export interface Part { title: string; points: string[]; /** the tables under the heading */ tables?: string[][][] }
/** A table's cells, a cell over several columns or rows said once (the others are empty). */
function tableRows(tb: Element): string[][] {
  const rows = [...tb.querySelectorAll('tr')].filter(r => r.closest('table') === tb), out: string[][] = rows.map(() => []);
  rows.forEach((r, i) => {
    let c = 0;
    for (const cell of [...r.children].filter(x => /^t[hd]$/i.test(x.tagName))) {
      while (out[i][c] !== undefined) c++;
      const n = (k: string) => Math.max(1, Math.min(200, Number(cell.getAttribute(k)) || 1));
      for (let y = 0; y < n('rowspan') && i + y < out.length; y++) for (let x = 0; x < n('colspan'); x++) out[i + y][c + x] = x || y ? '' : clean(cell.textContent ?? '');
      c += n('colspan');
    }
  });
  const w = Math.max(0, ...out.map(r => r.length));
  return w ? out.map(r => Array.from({ length: w }, (_, i) => r[i] ?? '')) : [];
}

/** The outline of some HTML: each heading with the lines (paragraphs and list items) and the tables under it. */
export function outline(html: string, fallback: string): Part[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: Part[] = [];
  const last = () => { if (!out.length) out.push({ title: fallback, points: [] }); return out[out.length - 1]; };
  const point = (s: string) => { const tx = clean(s); if (tx) last().points.push(tx); };
  const walk = (el: Element) => {
    for (const c of [...el.children]) {
      const tag = c.tagName.toLowerCase();
      if (/^h[1-3]$/.test(tag)) { const tt = clean(c.textContent ?? ''); if (tt) out.push({ title: tt, points: [] }); continue; }
      /* an item with a list of its own: its words, then each of theirs */
      if (tag === 'li' && c.querySelector('ul, ol, table')) { const own = c.cloneNode(true) as Element; own.querySelectorAll('ul, ol, table').forEach(x => x.remove()); point(own.textContent ?? ''); c.querySelectorAll(':scope > ul, :scope > ol, :scope > table').forEach(x => { const box = doc.createElement('div'); box.append(x.cloneNode(true)); walk(box); }); continue; }
      /* (a quotation holding headings, lists or a table is gone through like the rest) */
      if (tag === 'blockquote' && c.querySelector('h1, h2, h3, ul, ol, table')) { walk(c); continue; }
      if (tag === 'p' || tag === 'li' || /^h[4-6]$/.test(tag) || tag === 'blockquote' || tag === 'pre') { point(c.textContent ?? ''); continue; }
      if (tag === 'table') { const rows = tableRows(c); if (rows.length) { const p = last(); p.tables = [...p.tables ?? [], rows]; } continue; }
      if (tag === 'script' || tag === 'style' || tag === 'nav') continue;
      walk(c);
    }
  };
  walk(doc.body);
  return out;
}

const blank = (): DPage => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [], frames: [] });
const heading = (title: string, id: string, n: number, w: number): DFrame => ({ id, ph: 'title', x: 60, y: 36, w: w - 120, h: 60, html: `<p data-style="title" style="font-size:32px;line-height:1.1;margin:0;color:#16181D">${esc(cut(title, 80))}${n ? ` <span style="color:#5B6270">(${n + 1})</span>` : ''}</p>` });
/** Slides for a table: every row, over as many slides as it takes, the first row (its header) again on each. */
export function tableSlides(title: string, rows: string[][], uid: (p: 'TF:' | 'TB:') => string, from = 0, size = { w: 960, h: 540 }): DPage[] {
  const cols = Math.max(1, ...rows.map(r => r.length)), fs = cols > 8 ? 10 : 14, each = cols > 8 ? 18 : 13, head = rows.slice(0, 1), rest = rows.slice(1), out: DPage[] = [];
  for (let i = 0; i === 0 || i < rest.length; i += each) out.push({ ...blank(), frames: [heading(title, uid('TF:'), from + out.length, size.w)],
    tables: [{ id: uid('TB:'), x: 60, y: 110, cols: Array.from({ length: cols }, () => (size.w - 120) / cols), rows: [...head, ...rest.slice(i, i + each)].map(r => Array.from({ length: cols }, (_, c) => r[c] ?? '')), header: true, fs }] });
  return out;
}

/** Slides from an outline: a title slide, then a slide a heading (one with many lines goes on over more slides, at most
 *  six points each) and its tables. A point too long for a slide is shortened there, and stands whole in the slide's notes. */
export function slidesFrom(given: Part[], name: string, id: () => string, size = { w: 960, h: 540 }): DPage[] {
  const parts = [...given], uid = (p: string) => id().replace(/^\w+:/, () => p);
  const note = (texts: string[]) => (texts.length ? [{ id: uid('DN:'), text: texts.join('\n\n'), x: 10, y: 10 }] : []);
  const first = parts.length && !parts[0].points.length && !parts[0].tables?.length ? parts.shift()!.title : name;
  const long = (s: string, n: number) => (s.length > n ? [s] : []);
  const out: DPage[] = [{ ...blank(), notes: note(long(first, 90)), frames: [
    { id: id(), ph: 'ctrTitle', x: 80, y: size.h * 0.34, w: size.w - 160, h: 70, html: `<p data-style="title" style="font-size:44px;line-height:1.05;margin:0;text-align:center;color:#16181D">${esc(cut(first, 90))}</p>` },
  ] }];
  for (const p of parts) {
    const chunks = p.points.length ? Array.from({ length: Math.ceil(p.points.length / 6) }, (_, i) => p.points.slice(i * 6, i * 6 + 6)) : p.tables?.length ? [] : [[]];
    chunks.forEach((pts, i) => out.push({ ...blank(), notes: note([...(i ? [] : long(p.title, 80)), ...pts.flatMap(x => long(x, 140))]), frames: [
      heading(p.title, id(), i, size.w),
      ...(pts.length ? [{ id: id(), ph: 'body:1', x: 60, y: 120, w: size.w - 120, h: size.h - 170, html: `<ul style="font-size:22px;line-height:1.35;margin:0;color:#3F4652">${pts.map(x => `<li>${esc(cut(x, 140))}</li>`).join('')}</ul>` }] : []),
    ] }));
    let n = chunks.length;
    /* a heading with only tables under it: its first table slide carries the whole heading in its notes when the slide
       has to shorten it, as a slide of points would */
    for (const [k, tb] of (p.tables ?? []).entries()) {
      const s = tableSlides(p.title, tb, uid, n, size);
      if (!chunks.length && k === 0 && s[0] && p.title.length > 80) s[0] = { ...s[0], notes: note([p.title]) };
      n += s.length; out.push(...s);
    }
  }
  return out;
}

/** A handout of a deck: each slide's title as a heading, its words (text boxes, shapes' words and tables, top to bottom
 *  as on the slide), and its speaker notes. */
export function handout(pages: DPage[], name: string, words: { slide: (n: number) => string; notes: string }): string {
  const text = (html: string) => clean(new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '');
  const lines = (s: string) => s.split(/\r?\n/).filter(l => l.trim()).map(l => `<p>${esc(l)}</p>`).join('');
  const parts = pages.map((p, i) => {
    const title = p.frames.find(f => /title/i.test(f.ph ?? '')), shown = <T extends { hide?: boolean }>(l: T[] | undefined) => (l ?? []).filter(x => !x.hide);
    const head = (title && text(title.html)) || words.slide(i + 1);
    /* each piece with where its top-left is, so they read in the slide's order (a shape is placed by its centre) */
    const items: { y: number; x: number; html: string }[] = [
      ...shown(p.frames).filter(f => f !== title).map(f => ({ y: f.y, x: f.x, html: new DOMParser().parseFromString(f.html, 'text/html').body.innerHTML })),
      ...shown(p.texts).map(t => ({ y: t.y, x: t.x, html: `<p>${esc(t.text)}</p>` })),
      ...shown(p.boxes).filter(b => b.text.trim()).map(b => ({ y: b.y - b.h / 2, x: b.x - b.w / 2, html: lines(b.text) })),
      ...shown(p.tables).filter(t => t.rows.some(r => r.some(c => c.trim()))).map(t => ({ y: t.y, x: t.x, html: `<table>${t.rows.map((r, k) => `<tr>${r.map(c => (t.header && !k ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`).join('')}</table>` })),
    ];
    const body = items.map((x, k) => ({ ...x, k })).sort((a, b) => a.y - b.y || a.x - b.x || a.k - b.k).map(x => x.html).join('');
    const notes = p.notes.map(n => n.text).filter(Boolean);
    return `<h2>${esc(head)}</h2>${body}${notes.length ? `<p style="color:#5B6270"><b>${esc(words.notes)}</b> ${esc(notes.join(' '))}</p>` : ''}`;
  });
  return `<h1>${esc(name)}</h1>${parts.join('')}`;
}
