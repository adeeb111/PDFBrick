/* A book put together as one Write document, so Write's own page engine lays it out (contents, cross-references,
   footnotes, headers and page numbers all keep working): the title page and contents, each chapter as its own
   section (starting a page, with its running heads), figures, tables and equations numbered by chapter (2.1, 2.2),
   every chapter's citations as one set of works with one reference list, and the index.
   Type is set here: the layout's font, size, leading and letter spacing on the text, headings on the same baseline
   grid (their heights whole multiples of the leading), justified text with hyphens. */
import { colName } from '../office/formula';
import type { DSource, DNoteText, DSect, HFSet } from '../draw/model';
import { LAYOUTS, type Book, type Chapter } from './book';
import { readCiteField, citeField } from '../research/cite-field';
import { cleanRef, flipName, people, refTag, type Ref } from '../research/ref';
import { styleCtx, STYLES } from '../research/styles';
import { bibParagraphs, refreshCitations } from '../research/write-cite';

export interface Assembled { html: string; sources: DSource[]; notes: DNoteText[]; sects: Record<string, DSect>; hf?: HFSet; margins: [number, number, number, number]; titles: string[] }
export interface Words { contents: string; references: string; index: string; appendix: string; by: string }

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const FONT = { serif: "'Noto Serif', Georgia, serif", sans: "'Noto Sans', Arial, sans-serif" };

/** Same work (by DOI, else title, names and year), so two chapters citing it share one entry. */
const families = (r: Ref) => people((r.author ?? '').split(';').map(flipName).join(';')).map(p => p.family.toLowerCase()).join('|');
const sameWork = (a: Ref, b: Ref) => (a.doi && b.doi ? a.doi.toLowerCase() === b.doi.toLowerCase() : a.title.toLowerCase() === b.title.toLowerCase() && families(a) === families(b) && a.year === b.year);

/** Every chapter's sources as one list: a work cited in two chapters is one entry; two different works that happen to
 *  share a tag get a new one, and that chapter's citations are rewritten to it. */
export function mergeSources(chapters: Chapter[]): { sources: Ref[]; rename: Map<string, Map<string, string>> } {
  const out: Ref[] = [], rename = new Map<string, Map<string, string>>();
  for (const c of chapters) {
    const m = new Map<string, string>();
    for (const s of c.sources) {
      const r = cleanRef(s); if (!r) continue;
      const same = out.find(o => sameWork(o, r));
      if (same) { if (same.tag !== r.tag) m.set(r.tag, same.tag); continue; }
      if (out.some(o => o.tag === r.tag)) { const tag = refTag(r, out.map(o => o.tag)); m.set(r.tag, tag); out.push({ ...r, tag }); continue; }
      out.push(r);
    }
    if (m.size) rename.set(c.id, m);
  }
  return { sources: out, rename };
}

/** A chapter's text made ready for the book: its tags renamed, its notes' ids made its own, its first heading taken as
 *  the chapter's title (the book writes it with the number), its other main headings one level down, its figures,
 *  tables and equations numbered within the chapter. */
export function prepareChapter(c: Chapter, label: string, rename: Map<string, string> | undefined, doc: Document): { html: string; title: string; notes: DNoteText[] } {
  const box = doc.createElement('div'); box.innerHTML = c.html;
  /* a chapter's own reference list goes: the book has one, for every chapter */
  box.querySelectorAll('[data-bib]').forEach(el => el.remove());
  if (rename?.size) box.querySelectorAll<HTMLElement>('[data-cite]').forEach(el => { const items = readCiteField(el.dataset.cite ?? '').map(i => ({ ...i, tag: rename.get(i.tag) ?? i.tag })); if (items.length) el.dataset.cite = citeField(items); });
  /* note ids unique across the book; a note's citations take the book's tags too */
  const notes = (c.notes ?? []).map(n => {
    if (!rename?.size || !n.html.includes('data-cite')) return { ...n, id: `${c.id}-${n.id}`.slice(0, 40) };
    const nb = doc.createElement('div'); nb.innerHTML = n.html;
    nb.querySelectorAll<HTMLElement>('[data-cite]').forEach(el => { const items = readCiteField(el.dataset.cite ?? '').map(i => ({ ...i, tag: rename.get(i.tag) ?? i.tag })); if (items.length) el.dataset.cite = citeField(items); });
    return { ...n, html: nb.innerHTML, id: `${c.id}-${n.id}`.slice(0, 40) };
  });
  box.querySelectorAll<HTMLElement>('[data-fn]').forEach(el => { el.dataset.fn = `${c.id}-${el.dataset.fn}`.slice(0, 40); });
  /* the chapter's own title: its first main heading, else the book's name for it */
  const first = box.querySelector('h1');
  let title = c.title;
  if (first && box.firstElementChild === first) { title = first.textContent?.trim() || title; first.remove(); }
  box.querySelectorAll('h1').forEach(h => { const h2 = doc.createElement('h2'); h2.innerHTML = h.innerHTML; for (const a of [...h.attributes]) if (a.name !== 'data-style') h2.setAttribute(a.name, a.value); h2.dataset.style = 'h2'; h.replaceWith(h2); });
  /* captions: "Table 3: …" becomes "Table 2.3: …" (counted per kind within the chapter) */
  const count = new Map<string, number>();
  box.querySelectorAll<HTMLElement>('[data-caption]').forEach(p => {
    const m = /^(\S+)\s+\d+([.:]?)(.*)$/s.exec(p.textContent ?? ''); if (!m) return;
    const n = (count.get(m[1]) ?? 0) + 1; count.set(m[1], n);
    /* only the number changes: links, italics and bold in the caption stay */
    let from = /^\S+\s+/.exec(p.textContent ?? '')![0].length, cut = /^\d+/.exec((p.textContent ?? '').slice(from))![0].length, put = `${label}.${n}`;
    const walk = doc.createTreeWalker(p, 4);
    for (let q = walk.nextNode() as Text | null; q && cut > 0; q = walk.nextNode() as Text | null) {
      const len = q.data.length; if (from >= len) { from -= len; continue; }
      const take = Math.min(cut, len - from); q.data = q.data.slice(0, from) + put + q.data.slice(from + take); put = ''; cut -= take; from = 0;
    }
  });
  /* numbered equations: (2.1), (2.2) */
  let eq = 0;
  box.querySelectorAll<HTMLElement>('[data-eqno]').forEach(s => { s.textContent = `(${label}.${++eq})`; });
  return { html: box.innerHTML, title, notes };
}

/** The type the layout sets, on every paragraph and heading (inline, as Write keeps its styles). */
function setType(html: string, b: Book, doc: Document): string {
  const T = b.type, box = doc.createElement('div'); box.innerHTML = html;
  const lead = T.leading;
  const body = `font-family:${FONT[T.font]};font-size:${T.size}pt;line-height:${lead}pt;letter-spacing:${T.tracking}em;text-align:justify;hyphens:auto;font-variant-ligatures:${T.ligatures ? 'common-ligatures' : 'none'};margin:0 0 ${T.grid ? 0 : lead / 2}pt`;
  /* headings on the grid: a line-height and space above and below that add up to whole lines */
  const head = (scale: number, above: number) => { const size = Math.round(T.size * scale * 2) / 2, lines = Math.max(1, Math.ceil((size * 1.2) / lead)); return `font-family:${FONT[T.font]};font-size:${size}pt;line-height:${lines * lead}pt;margin:${above * lead}pt 0 ${T.grid ? 0 : lead / 2}pt;letter-spacing:0;font-weight:700;text-align:left`; };
  box.querySelectorAll<HTMLElement>('p, li').forEach(p => {
    if (p.dataset.caption || p.dataset.style === 'caption') { p.setAttribute('style', `font-family:${FONT[T.font]};font-size:${Math.max(7, T.size - 1.5)}pt;line-height:${lead}pt;font-style:italic;margin:0 0 ${T.grid ? lead : lead / 2}pt`); return; }
    if (p.dataset.bib === '1') { p.setAttribute('style', `${body};text-align:left;margin-left:24pt;text-indent:-24pt`); return; }
    if (p.closest('[data-toc]') || p.dataset.keep) return;
    const own = p.getAttribute('style') ?? '', align = /text-align:\s*(center|right)/.exec(own)?.[0];
    p.setAttribute('style', `${body}${align ? `;${align}` : ''}`);
  });
  box.querySelectorAll<HTMLElement>('h1').forEach(h => { if (!h.dataset.keep) h.setAttribute('style', head(2, 2)); });
  box.querySelectorAll<HTMLElement>('h2').forEach(h => h.setAttribute('style', head(1.35, 1)));
  box.querySelectorAll<HTMLElement>('h3').forEach(h => h.setAttribute('style', head(1.1, 1)));
  return box.innerHTML;
}

/** The works cited, in the order a reader meets them: a footnote's or endnote's citations where its mark is. */
export function citeOrder(html: string, notes: DNoteText[]): string[] {
  const byId = new Map(notes.map(n => [n.id, n])), order: string[] = [], seen = new Set<string>();
  const scan = (h: string, depth: number) => {
    for (const m of h.matchAll(/data-cite="([^"]*)"|data-fn="([^"]*)"/g)) {
      if (m[1] !== undefined) { for (const it of readCiteField(m[1])) if (!order.includes(it.tag)) order.push(it.tag); continue; }
      const n = byId.get(m[2]);
      if (n && depth < 2 && !seen.has(n.id)) { seen.add(n.id); scan(n.html, depth + 1); }
    }
  };
  scan(html, 0);
  for (const n of notes) if (!seen.has(n.id)) scan(n.html, 1);
  return order;
}

/** Every citation in the text and its notes written in the book's style, numbered as a reader meets them (each note is
 *  set beside its mark while this is done); the notes keep their refreshed text. */
export function refreshWithNotes(box: HTMLElement, notes: DNoteText[], sources: DSource[], style: Book['style']) {
  const doc = box.ownerDocument, byId = new Map(notes.map(n => [n.id, n])), placed: [DNoteText, HTMLElement][] = [];
  box.querySelectorAll<HTMLElement>('[data-fn]').forEach(m => {
    const n = byId.get(m.dataset.fn ?? ''); if (!n || placed.some(([x]) => x === n)) return;
    const a = doc.createElement('div'); a.innerHTML = n.html; m.after(a); placed.push([n, a]);
  });
  for (const n of notes) if (!placed.some(([x]) => x === n)) { const a = doc.createElement('div'); a.innerHTML = n.html; box.append(a); placed.push([n, a]); }
  refreshCitations(box, sources, style);
  for (const [n, a] of placed) { n.html = a.innerHTML; a.remove(); }
}

/** The whole book as one document's text, with its sources, notes, sections and running heads. */
export function assemble(b: Book, chapters: Chapter[], w: Words, indexHtml = ''): Assembled {
  const doc = document.implementation.createHTMLDocument('book');
  const { sources, rename } = mergeSources(chapters);
  const parts: string[] = [], notes: DNoteText[] = [], sects: Record<string, DSect> = {}, titles: string[] = [];
  const pageField = (align: string) => `<p style="text-align:${align};font-size:8.5pt;color:#5B6270;margin:0"><span data-field="page">#</span></p>`;
  const runHead = (text: string, align: 'left' | 'right') => `<p style="text-align:${align};font-size:8pt;color:#5B6270;margin:0;font-family:${FONT[b.type.font]}">${esc(text)}</p>`;
  /* headers for a part of the book: running heads (book title on even pages, the part's on odd ones), none on its
     opening page; page numbers at the foot */
  const hfFor = (part: string): HFSet => (!LAYOUTS[b.layout].heads
    ? { footer: { html: pageField('center') } }
    : { titlePg: true, evenOdd: true, header: { html: runHead(part, 'right') }, evenHeader: { html: runHead(b.title, 'left') }, footer: { html: pageField('center') }, evenFooter: { html: pageField('center') }, firstFooter: { html: pageField('center') } });
  const sect = (sid: string, s: DSect) => { sects[sid] = s; return `<p data-sect="same" data-sid="${sid}" data-so="1"><br></p>`; };
  /* front: a title page and the contents, numbered i, ii, iii */
  if (b.front.title) parts.push(`<p data-keep="1" style="text-align:center;font-family:${FONT[b.type.font]};font-size:${b.type.size * 2.6}pt;line-height:1.2;font-weight:700;margin:${Math.round(b.paper.h * 0.25)}pt 0 18pt">${esc(b.title)}</p>${b.subtitle ? `<p data-keep="1" style="text-align:center;font-family:${FONT[b.type.font]};font-size:${b.type.size * 1.4}pt;margin:0 0 36pt;color:#3F4652">${esc(b.subtitle)}</p>` : ''}${b.author ? `<p data-keep="1" style="text-align:center;font-family:${FONT[b.type.font]};font-size:${b.type.size * 1.2}pt;margin:0">${esc(b.author)}</p>` : ''}`);
  if (b.front.contents) parts.push(`${b.front.title ? sect('front2', { start: 1, fmt: 'lowerRoman' }) : ''}<p data-keep="1" style="font-family:${FONT[b.type.font]};font-size:${b.type.size * 2}pt;line-height:1.2;margin:0 0 18pt">${esc(w.contents)}</p><div data-toc="1"></div>`);
  /* the chapters, each a section of its own */
  let n = 0, app = 0;
  chapters.forEach((c, k) => {
    if (c.kind === 'blank') { parts.push(sect(`ch${k}`, { hf: {} })); parts.push('<p><br></p>'); return; }
    const label = c.kind === 'appendix' ? colName(app++) : String(++n);
    const p = prepareChapter(c, label, rename.get(c.id), doc);
    const name = c.kind === 'appendix' ? `${w.appendix} ${label} · ${p.title}` : `${label} · ${p.title}`;
    titles.push(p.title);
    notes.push(...p.notes);
    parts.push(sect(`ch${k}`, { ...(k === 0 ? { start: 1, fmt: 'decimal' } : {}), hf: hfFor(name) }));
    parts.push(`<h1 data-style="h1">${esc(c.kind === 'appendix' ? `${w.appendix} ${label}` : label)}&ensp;${esc(p.title)}</h1>${p.html}`);
  });
  /* the back: one reference list for the whole book, in the citations' order for a numbered style, and the index */
  const body = parts.join('');
  const order = citeOrder(body, notes);
  if (b.back.refs && sources.length) {
    const ctx = styleCtx(b.style, sources, order);
    const heading = STYLES.find(s => s.id === b.style)?.heading ?? w.references;
    parts.push(sect('refs', { hf: hfFor(heading) }), `<h1 data-style="h1">${esc(heading)}</h1>`, bibParagraphs(ctx, order));
  }
  if (b.back.index && indexHtml) parts.push(sect('index', { hf: hfFor(w.index) }), `<h1 data-style="h1">${esc(w.index)}</h1>`, indexHtml);
  /* every citation written in the book's style, numbered in the order the book cites (IEEE) */
  const all = doc.createElement('div'); all.innerHTML = parts.join('');
  refreshWithNotes(all, notes, sources, b.style);
  return { html: setType(all.innerHTML, b, doc), sources, notes, sects, margins: LAYOUTS[b.layout].margins, titles };
}
