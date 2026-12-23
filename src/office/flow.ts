// Word-style documents in PDFBrick. The whole body is one flowing text box on page 0; when it is
// put into the PDF it is laid out once and cut into pages at line boundaries, so text never
// splits across a page edge. The editable body stays in the PDF, so PDFBrick reopens it as a document.
import { uriString } from '../core/info-date';
import { PDFDocument, type PDFDict as PDFDictT } from 'pdf-lib';
import { emptyPage, HF_KEYS, type DPage, type DFrame, type HFSet, type DNoteText, type PageFmt } from '../draw/model';
import type { Prim } from '../draw/display';
import type { Operation } from '../core/controller';
import { saveDrawingsOp, type TextLayout } from '../draw/pdf';
import { layoutPages } from '../text/layout';
import { firstNumbers } from './docx-lists';
import { uid, flowFrame } from '../draw/model';
import { STYLES } from '../text/word';
import { visibleBox } from '../core/page-size';
import { t } from '../i18n/i18n';

export const PAPER = { a4: [595.28, 841.89], letter: [612, 792] } as const;

/* (kept in draw/model, so a check of whether a page is written text does not bring in the layout) */
export { flowFrame };

/** A flowing document's page size in points, turned when it is landscape. */
export const flowSize = (f?: { paper?: keyof typeof PAPER; landscape?: boolean }): [number, number] => { const [w, h] = PAPER[f?.paper ?? 'a4']; return f?.landscape ? [h, w] : [w, h]; };

export function blankDocument(paper: keyof typeof PAPER = 'a4', html?: string, landscape = false): { pdf: Promise<Uint8Array>; page: DPage } {
  const [W, H] = flowSize({ paper, landscape }), m = 72;
  const frame: DFrame = { id: uid('TF:'), x: m, y: m, w: W - 2 * m, h: 20, html: html ?? `<p data-style="normal" style="${STYLES[0].css}"><br></p>`, flow: { margin: m, numbers: false, paper, ...(landscape ? { landscape } : {}) } };
  const pdf = (async () => { const d = await PDFDocument.create(); d.addPage([W, H]); d.setTitle('Document'); return d.save(); })();
  return { pdf, page: { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [frame], covers: [] } };
}

const top = (p: Prim) => (p.t === 'run' ? p.y - p.size * 0.95 : 'y' in p ? (p as { y: number }).y : 0);
const bottom = (p: Prim) => (p.t === 'run' ? p.y + p.size * 0.3 : p.t === 'rect' || p.t === 'image' ? p.y + p.h : top(p));

/** The first place in a sorted list where `past` holds (its length when none does). */
function firstAt<T>(list: T[], past: (x: T) => boolean): number {
  let a = 0, b = list.length;
  while (a < b) { const m = (a + b) >> 1; if (past(list[m])) b = m; else a = m + 1; }
  return a;
}

/** Cuts a laid-out body into pages: returns per page the primitives moved into place. */
export function paginate(prims: Prim[], start: number, contentH: number | ((page: number) => number)): Prim[][] {
  // the text's height on each page (less on a page with footnotes)
  const H = typeof contentH === 'number' ? () => contentH : (i: number) => Math.max(36, contentH(i)), full = H(0);
  const forced = prims.filter(p => p.id === '__break').map(p => (p as { y: number }).y).sort((a, b) => a - b);
  // tables whose heading row repeats on each page they run onto: where they start and end, and the row's height
  const reps = prims.filter(p => p.id.startsWith('__rep:')).map(p => { const q = p as { x: number; y: number; w: number; h: number }; return { x: q.x, w: q.w, top: q.y, bottom: q.y + q.h, head: Number(p.id.slice(6)) || 0 }; }).filter(r => r.head > 0 && r.head < full * 0.85);
  prims = prims.filter(p => p.id !== '__break' && !p.id.startsWith('__rep:'));
  /* the heading a page starting at y repeats (the table it starts inside, past its heading) */
  const repAt = (y: number) => reps.find(r => y > r.top + r.head + 0.5 && y < r.bottom - 0.5);
  // a picture taller than a page is shrunk to fit one (it cannot be split), and pictures count as lines: a page
  // ends before a picture that does not fit on it, rather than cutting the picture off
  prims = prims.map(p => (p.t === 'image' && p.h > full ? { ...p, w: p.w * (full / p.h), h: full } : p));
  const lines = prims.filter(p => p.t === 'run' || p.t === 'image').map(p => ({ t: top(p), b: bottom(p) })).sort((a, b) => a.t - b.t);
  const end = prims.reduce((e, p) => Math.max(e, bottom(p)), start);
  const breaks = [start];
  /* room taken on each page by a repeated heading */
  const room = (i: number) => Math.max(36, H(i) - (i ? repAt(breaks[i])?.head ?? 0 : 0));
  while (breaks[breaks.length - 1] + room(breaks.length - 1) < end - 0.5 || forced.some(y => y > breaks[breaks.length - 1] + 1 && y < end)) {
    const s = breaks[breaks.length - 1], h = room(breaks.length - 1);
    const f = forced.find(y => y > s + 1 && y < s + h);
    if (f !== undefined) { breaks.push(f); continue; }
    const limit = s + h;
    // last line that fits completely; a line taller than a page is cut where it must be
    /* (only the lines from this page's top to its limit are looked at: a long document has hundreds of thousands) */
    let fit = -Infinity;
    for (let i = firstAt(lines, l => l.t >= s - 0.5); i < lines.length && lines[i].t <= limit; i++) if (lines[i].b <= limit && lines[i].b > fit) fit = lines[i].b;
    let br = fit > -Infinity ? fit : limit;
    const from = br - 0.5, nextTop = lines[firstAt(lines, l => l.t > from)]?.t;
    if (nextTop !== undefined && nextTop < limit && nextTop > br) br = nextTop;
    /* a page never ends inside a repeated heading: the table then starts on the next page, heading and all */
    const inHeading = reps.find(r => br > r.top + 0.5 && br <= r.top + r.head + 0.5 && r.top > s + 1);
    if (inHeading) br = inHeading.top;
    breaks.push(br > s + 1 ? br : limit);
    /* (a page count no document reaches: something far too tall is cut off rather than freezing the app) */
    if (breaks.length > 5000) break;
  }
  const pages: Prim[][] = breaks.map(() => []);
  /* the room a repeated heading takes at the top of each page */
  const heads = breaks.map((b, i) => (i ? repAt(b)?.head ?? 0 : 0));
  const shift = (p: Prim, dy: number): Prim => ({ ...p, y: (p as { y: number }).y + dy } as Prim);
  for (const p of prims) {
    if (p.t === 'rect') {
      // backgrounds and borders that cross a page edge are split into both pages
      for (let i = Math.max(0, firstAt(breaks, b => b > p.y) - 1); i < breaks.length && breaks[i] <= p.y + Math.max(0, p.h); i++) {
        const s = breaks[i], e = breaks[i + 1] ?? Infinity, y1 = Math.max(p.y, s), y2 = Math.min(p.y + p.h, e);
        if (y2 - y1 > 0.01 || (p.h < 0.01 && p.y >= s && p.y < e)) pages[i].push({ ...p, y: y1 - s + start + heads[i], h: Math.max(p.h < 0.01 ? p.h : 0, y2 - y1) });
      }
      continue;
    }
    // a word goes with its line: by its baseline (a raised small mark, such as a note's number, starts higher than its
    // line does)
    const t = p.t === 'run' ? p.y - p.size * 0.5 : top(p);
    const i = Math.max(0, firstAt(breaks, b => t < b - 0.5) - 1);
    pages[i].push(shift(p, start - breaks[i] + heads[i]));
  }
  // the repeated headings: a copy of the table's heading row at the top of each page it runs onto, the rest of the
  // page moved down under it (above)
  const ofHead = new Map<(typeof reps)[number], Prim[]>();
  if (reps.length) breaks.forEach((b, i) => {
    const r = i ? repAt(b) : undefined; if (!r) return;
    /* the heading row's own words and lines (not text beside the table), without its note marks and heading outlines,
       which belong to the first copy only */
    const inHead = (p: Prim) => { const y = p.t === 'run' ? p.y - p.size * 0.5 : top(p), x = 'x' in p ? (p as { x: number }).x : r.x; return y >= r.top - 0.5 && y < r.top + r.head - 0.5 && x >= r.x - 0.5 && x <= r.x + r.w + 0.5 && !/^__(fn|pf):/.test(p.id); };
    const own = ofHead.get(r) ?? prims.filter(inHead); ofHead.set(r, own);
    for (const p of own) pages[i].push(p.t === 'rect' ? { ...p, y: p.y - r.top + start, h: Math.min(p.h, r.top + r.head - p.y) } : p.t === 'run' && p.outline ? { ...shift(p, start - r.top), outline: undefined } as Prim : shift(p, start - r.top));
  });
  return pages;
}

/** The page map with the document's text box given other text (its contents made again, which is also what is
 *  stored, so the document keeps its up-to-date contents). */
const withFrameHtml = (pages: Map<number, DPage>, id: string, html: string) => new Map([...pages].map(([i, p]) => [i, i ? p : { ...p, frames: p.frames.map(x => (x.id === id ? { ...x, html } : x)) }]));
/** The page each heading a cross-reference points at was on when the document was last laid out (by the document's
 *  text box, then by the heading's name): the editor shows references' pages from it. */
export const lastHeadingPages = new Map<string, Map<string, string>>();
/** A heading's words, leaving out cross-references in it (one to itself would repeat). */
const headText = (h: Element) => { const c = h.cloneNode(true) as Element; c.querySelectorAll('span[data-xref]').forEach(x => x.remove()); return (c.textContent ?? '').replace(/\s+/g, ' ').trim(); };
/** A heading's level: 1 to 3 here, and Word's own 4 to 9, shown here as 3. */
const levelOf = (h: Element) => Number((h.tagName === 'H3' && /[4-9]$/.exec((h as HTMLElement).dataset.pstyle ?? '')?.[0]) || h.tagName[1]);
/** The text with each contents block made from its headings (h1 to h3 outside the block), and each cross-reference
 *  filled in. Contents blocks:: a line per heading, set in
 *  by its level, with its page number on the right (`pages`: each heading's, in order; none yet: blank). */
export function contents(html: string, pages: (string | number)[] = [], refPages?: Map<string, string | number>): string {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const heads = [...d.body.querySelectorAll('h1,h2,h3')].filter(h => !h.closest('[data-toc]') && (h.textContent ?? '').trim());
  const esc2 = (x: string) => x.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
  const rows = heads.map((h, i) => `<tr><td style="padding:1px 0 1px ${(levelOf(h) - 1) * 16}px">${esc2(headText(h))}</td><td style="text-align:right;width:40px;padding:1px 0">${pages[i] ?? ''}</td></tr>`).join('');
  for (const box of d.body.querySelectorAll<HTMLElement>('div[data-toc]')) box.innerHTML = rows ? `<table style="width:100%;border-collapse:collapse"><tbody>${rows}</tbody></table>` : '<p><br></p>';
  /* cross-references: the words of the heading they point at, or the page it is on */
  for (const x of d.body.querySelectorAll<HTMLElement>('span[data-xref]')) {
    const i = heads.findIndex(h => (h as HTMLElement).dataset.hid === x.dataset.xref);
    x.textContent = i < 0 ? t('(heading not found)') : x.dataset.show === 'page' ? String(refPages?.get(x.dataset.xref!) ?? pages[i] ?? '#') : headText(heads[i]);
  }
  return d.body.innerHTML;
}

/** A section mark's paper (data-sect="letter-land"): its page size in points. */
const sectSize = (v: string | undefined, fallback: [number, number]): [number, number] => {
  const m = /^(a4|letter)(-land)?$/.exec(v ?? ''); return m ? flowSize({ paper: m[1] as keyof typeof PAPER, landscape: !!m[2] }) : fallback;
};
/** The text cut into sections where a paragraph starts another paper or the other way up (data-sect, from a Word
 *  file's section breaks): each section's text and page size. One section when there is no mark. */
export function sections(html: string, first: [number, number]): { html: string; size: [number, number]; sid?: string }[] {
  if (!/data-sect=/.test(html)) return [{ html, size: first }];
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'), out: { html: string; size: [number, number]; sid?: string }[] = [{ html: '', size: first }];
  for (const el of [...d.body.childNodes]) {
    const mark = el.nodeType === 1 ? (el as HTMLElement).dataset.sect : undefined;
    /* a section's own settings are found by the id its first paragraph carries */
    const only = mark && (el as HTMLElement).dataset.so && el.nextSibling && !(el as HTMLElement).querySelector('img') && !(el.textContent ?? '').trim();
    const sid = el.nodeType === 1 && /^[\w-]{1,40}$/.test((el as HTMLElement).dataset.sid ?? '') ? (el as HTMLElement).dataset.sid : undefined;
    if (mark && out[out.length - 1].html) out.push({ html: '', size: sectSize(mark, first), ...(sid ? { sid } : {}) });
    else if (mark) { out[out.length - 1].size = sectSize(mark, first); if (sid && out.length > 1) out[out.length - 1].sid = sid; }
    /* (a paragraph that only marks the start, before a list or a table, takes no line) */
    if (only) continue;
    out[out.length - 1].html += el.nodeType === 1 ? (el as HTMLElement).outerHTML : el.nodeType === 3 ? (el.textContent ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!)) : '';
  }
  return out;
}

/** A page's four margins: the document's margin on the left, and on the other sides its own when the file set them
 *  (Word keeps each side's). */
export type Margins = { l: number; r: number; t: number; b: number };
export function marginsOf(flow: NonNullable<DFrame['flow']>): Margins {
  const m = flow.margin, s = flow.sides;
  return { l: m, t: s?.[0] ?? m, r: s?.[1] ?? m, b: s?.[2] ?? m };
}

/** Where a page number in the text is: the number its page shows, how many pages the document and its section have. */
type FieldAt = { page: string; pages: number; sec: number };
/** The text's own page numbers filled in, in order. */
export function bodyFields(html: string, at: FieldAt[]): string {
  if (!at.length || !/data-field=/.test(html)) return html;
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  d.body.querySelectorAll<HTMLElement>('[data-field]').forEach((e, i) => { if (at[i]) e.textContent = fieldShown(e.dataset.field ?? '', at[i].page, at[i].pages, at[i].sec); });
  return d.body.innerHTML;
}
const fieldShown = (kind: string, page: string | number, pages: number, sec: number) => (kind === 'pages' ? String(pages) : kind === 'secpages' ? String(sec) : kind === 'page' ? String(page) : '');

/** The operation that writes a flowing document into the PDF: as many pages as it needs, each section on its own
 *  paper. */
export async function documentOp(pages: Map<number, DPage>, mode: 'editable' | 'flatten', paper: { w: number; h: number }, tocMade = false, cols?: { n: number; gap: number }): Promise<Operation & { headingPages?: string[]; refPages?: Map<string, string>; fieldPages?: FieldAt[]; pageLabels?: string[] }> {
  const p0 = pages.get(0)!, f = flowFrame(p0)!, M = marginsOf(f.flow!);
  // a table of contents is made from the headings; their page numbers are known once the text is laid out, so the
  // document is laid out twice when it has one (the numbers do not change the contents' height)
  if (!tocMade && /data-toc=|data-xref=|data-field=/.test(f.html)) {
    const first = await documentOp(withFrameHtml(pages, f.id, contents(f.html)), mode, paper, true, cols);
    return documentOp(withFrameHtml(pages, f.id, bodyFields(contents(f.html, first.headingPages ?? [], first.refPages), first.fieldPages ?? [])), mode, paper, true, cols);
  }
  // the text as it is laid out: note marks numbered in order, endnotes after the text
  const notes = withNotes(f.html, f.flow!.notes ?? []);
  const secs = sections(firstNumbers(notes.html), [paper.w, paper.h]);
  // each section's margins, headers and page numbers: its own, or those of the section before it
  const own = f.flow!.sects ?? {}, hf0 = f.flow!.hf;
  const per: { M: Margins; hf?: HFSet; start?: number; fmt: PageFmt }[] = [];
  secs.forEach((sc, k) => {
    const prev = per[k - 1], o = k && sc.sid ? own[sc.sid] : undefined;
    const Mk = o?.margins ? { l: o.margins[0], t: o.margins[1], r: o.margins[2], b: o.margins[3] } : prev?.M ?? M;
    /* (a first page of its own is a section's own setting, as in Word: one going on with the headers before has none) */
    const goOn = prev?.hf?.titlePg ? { ...prev.hf, titlePg: undefined } : prev?.hf;
    /* a section's own headers: each kind it has none of goes on from the section before (Word's link to previous) */
    const ownHf = o?.hf ? { ...o.hf, ...Object.fromEntries(HF_KEYS.filter(kk => !o.hf![kk] && goOn?.[kk]).map(kk => [kk, goOn![kk]])) } : undefined;
    /* (a section that names no number style counts 1 2 3, as in Word) */
    per.push({ M: Mk, hf: k ? ownHf ?? goOn : hf0, start: k ? o?.start : f.flow!.pageStart, fmt: (k ? o?.fmt : f.flow!.pageFmt) ?? 'decimal' });
  });
  // each section laid out across its own width (the first in the document's own text box)
  const ids = secs.map((_, k) => (k ? `SECT:${k}` : f.id));
  /* columns (Publish's layouts): the text is laid out one column wide, then each page takes n column-heights side by side */
  const nCol = cols && cols.n > 1 ? Math.min(4, Math.floor(cols.n)) : 1, gap = cols?.gap ?? 18;
  const colW = (w: number) => (nCol > 1 ? (w - gap * (nCol - 1)) / nCol : w);
  const extra: DFrame[] = secs.slice(1).map((sc, k) => ({ id: ids[k + 1], x: per[k + 1].M.l, y: per[k + 1].M.t, w: colW(sc.size[0] - per[k + 1].M.l - per[k + 1].M.r), h: 20, html: sc.html }));
  const shown = notes.html === f.html && !extra.length && nCol === 1 ? pages : new Map([...pages].map(([i, p]) => [i, i ? p : { ...p, frames: [...p.frames.map(x => (x.id === f.id ? { ...x, html: secs[0].html, w: colW(secs[0].size[0] - M.l - M.r) } : x)), ...extra] }]));
  const layout: TextLayout = await layoutPages(shown);
  // a header or footer taller than its margin pushes the text in, as Word does (worked out once for each set)
  const insets = new Map<HFSet | undefined, { t: number; b: number }>();
  const cut: Prim[][] = [], sizes: { w: number; h: number }[] = [], info: { hf?: HFSet; M: Margins; label: string; first: boolean; n: number; sec: number }[] = [];
  const fieldPages: FieldAt[] = [];
  let num = 0;
  for (let k = 0; k < secs.length; k++) {
    const size = { w: secs[k].size[0], h: secs[k].size[1] }, P = per[k];
    if (!insets.has(P.hf)) insets.set(P.hf, P.hf ? await hfInset(P.hf, size.w - P.M.l - P.M.r, P.M, layout.fonts) : { t: 0, b: 0 });
    const one = await footnotes((layout.frames.get(ids[k]) ?? []).map(p => (k && !p.id.startsWith('__') ? { ...p, id: f.id } as Prim : p)), notes.foot, k ? P.M.t : f.y, size, P.M, f.id, layout.fonts, insets.get(P.hf));
    const part = nCol > 1 ? sideBySide(one, nCol, colW(size.w - P.M.l - P.M.r) + gap) : one;
    if (P.start !== undefined) num = P.start - 1;
    const fields: FieldAt[] = [];
    part.forEach((pr, j) => {
      num++; const label = pageLabel(num, P.fmt);
      for (const p of pr) if (p.id.startsWith('__pf:')) fields[Number(p.id.slice(5))] = { page: label, pages: 0, sec: part.length };
      cut.push(pr.filter(p => !p.id.startsWith('__pf:'))); sizes.push(size); info.push({ hf: P.hf, M: P.M, label, first: j === 0, n: num, sec: part.length });
    });
    for (const x of fields) fieldPages.push(x);
    layout.frames.delete(ids[k]);
  }
  // headers and footers, then page numbers: part of the art, so a later save replaces them instead of adding more
  if (info.some(x => x.hf)) await headersAndFooters(cut, info, sizes, f.id, layout.fonts);
  // page numbers on the pages that have no footer of their own (a first page's or even page's footer counts)
  if (f.flow!.numbers) cut.forEach((pr, i) => { const x = info[i]; if (!filled((x.hf ? hfFor(x.hf, i, x.first, x.n).footer : undefined)?.html)) pr.push({ t: 'text', id: f.id, x: sizes[i].w / 2, y: sizes[i].h - x.M.b / 2, s: x.label, size: 9, color: '#5B6270', anchor: 'middle' }); });
  layout.frames.set(f.id, cut[0]);
  layout.pageArt = new Map(cut.slice(1).map((pr, k) => [k + 1, pr]));
  // the page each heading is on (for a table of contents)
  for (const x of fieldPages) if (x) x.pages = cut.length;
  const headingPages: string[] = [];
  const refPages = new Map<string, string>();
  /* (the number as the page shows it: iv, sections that start again counted as they do) */
  cut.forEach((pr, i) => { const n = info[i].label; for (const p of pr) if (p.t === 'run' && p.outline) { headingPages.push(n); if (p.outline.hid && !refPages.has(p.outline.hid)) refPages.set(p.outline.hid, n); } });
  lastHeadingPages.delete(f.id); lastHeadingPages.set(f.id, refPages);
  /* (the last few documents' are enough) */
  if (lastHeadingPages.size > 30) lastHeadingPages.delete(lastHeadingPages.keys().next().value!);
  return {
    headingPages, refPages, fieldPages, pageLabels: info.map(x => x.label),
    kind: 'document-save', label: t('Laid out the document'),
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      while (doc.getPageCount() > cut.length) doc.removePage(doc.getPageCount() - 1);
      while (doc.getPageCount() < cut.length) doc.addPage([paper.w, paper.h]);
      // each page the size of its section's paper
      /* (the size it shows: setSize changed only the media box, so a cropped page kept its old size) */
      const { showsAt, setShownSize } = await import('../core/page-size');
      doc.getPages().forEach((pg, i) => { const z = sizes[i]; if (z && !showsAt(pg, z.w, z.h)) setShownSize(pg, z.w, z.h); });
      // the page colour goes on every page, new ones included (white takes it off)
      (await import('../core/page-color')).setPageColor(doc, f.flow!.bg ?? null);
      /* (flattened, every page laid out here is one drawn on: a page past the first that the drawing map does not list
         yet, as in a book built in one go, is not taken for one that should have stayed as it was) */
      const drawnOn = mode === 'flatten' && cut.length > pages.size ? new Map([...[...Array(cut.length).keys()].map(i => [i, pages.get(i) ?? emptyPage()] as [number, DPage])]) : pages;
      const saved = await saveDrawingsOp(drawnOn, mode, layout).run(await doc.save());
      return linksAndBookmarks(saved, cut, sizes.map(z => z.h), f.html);
    },
  };
}

/** Column pages put side by side: every n pages of one-column text become one page, each next column moved right. */
export function sideBySide(pages: Prim[][], n: number, step: number): Prim[][] {
  const move = (p: Prim, dx: number): Prim => {
    if (!dx) return p;
    if (p.t === 'ellipse') return { ...p, cx: p.cx + dx };
    if (p.t === 'poly') return { ...p, pts: p.pts.map(q => ({ ...q, x: q.x + dx })), ...(p.holes ? { holes: p.holes.map(h => h.map(q => ({ ...q, x: q.x + dx }))) } : {}) };
    return { ...p, x: (p as { x: number }).x + dx } as Prim;
  };
  const out: Prim[][] = [];
  for (let i = 0; i < pages.length; i += n) out.push(pages.slice(i, i + n).flatMap((pr, j) => pr.map(p => move(p, j * step))));
  return out;
}

/** The text with its note marks numbered (footnotes and endnotes each from 1, in the order they come) and its endnotes
 *  after it; `foot`: the footnotes the text refers to, in order, with their numbers. */
export function withNotes(html: string, notes: DNoteText[]): { html: string; foot: { id: string; n: number; html: string }[] } {
  if (!notes.length || !/data-fn=/.test(html)) return { html, foot: [] };
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'), byId = new Map(notes.map(n => [n.id, n]));
  const foot: { id: string; n: number; html: string }[] = [], end: { n: number; html: string }[] = [], seen = new Map<string, number>();
  for (const sup of d.body.querySelectorAll<HTMLElement>('sup[data-fn]')) {
    const n = byId.get(sup.dataset.fn ?? ''); if (!n) continue;
    const list = n.end ? end : foot;
    let num = seen.get(n.id);
    if (num === undefined) { num = list.length + 1; seen.set(n.id, num); (list as { id?: string; n: number; html: string }[]).push({ id: n.id, n: num, html: n.html }); }
    sup.textContent = String(num);
  }
  let out = d.body.innerHTML;
  if (end.length) out += `<p data-style="normal" style="margin:18px 0 6px;width:30%;border-top:0.75px solid #8E95A1"><br></p>${end.map(e => noteHtml(e.html, e.n, 10)).join('')}`;
  return { html: out, foot };
}
/** A note's text with its number before it, in small type. */
const noteHtml = (html: string, n: number, size: number) => {
  const small = html.replace(/font-size:\s*[\d.]+px/g, `font-size:${size}px`);
  const marked = small.replace(/^(\s*<(p|h[1-6]|li|div)\b[^>]*>)/, `$1<sup>${n}</sup> `);
  return marked === small ? `<p style="font-size:${size}px;margin:0"><sup>${n}</sup> ${small}</p>` : marked;
};

/** The body cut into pages with each page's footnotes at its foot: a page with notes holds less text, so the cut is
 *  made again until every note is on the page of its mark (a few rounds at most). */
async function footnotes(prims: Prim[], foot: { id: string; n: number; html: string }[], start0: number, paper: { w: number; h: number }, M: Margins, id: string, fonts: TextLayout['fonts'], inset = { t: 0, b: 0 }): Promise<Prim[][]> {
  // the text starts below a tall header and ends above a tall footer
  const m = M.l, contentH = paper.h - M.t - M.b - inset.t - inset.b, marks = (pr: Prim[]) => pr.filter(p => p.id.startsWith('__fn:'));
  const start = start0 + inset.t;
  if (inset.t) prims = prims.map(p => ('y' in p ? { ...p, y: (p as { y: number }).y + inset.t } as Prim : p));
  const strip = (pages: Prim[][]) => pages.map(pr => pr.filter(p => !p.id.startsWith('__fn:')));
  if (!foot.length) return strip(paginate(prims, start, contentH));
  // each note laid out once, across the text's width
  const page = emptyPage();
  foot.forEach(n => page.frames.push({ id: `FN:${n.id}`, x: m, y: 0, w: paper.w - M.l - M.r, h: 20, html: noteHtml(n.html, n.n, 9) }));
  const laid = await layoutPages(new Map([[0, page]]));
  for (const [k, v] of laid.fonts) fonts.set(k, v);
  // notes never take more than most of a page: the rest of a long note, or of a long list of them, goes on at the next
  // page's foot
  const GAP = 12, most = contentH * 0.7, parts = new Map<string, string[]>();
  const box = new Map(foot.flatMap(n => {
    // measured by its words and pictures (not by the empty space a paragraph's margin leaves after it)
    const pr = laid.frames.get(`FN:${n.id}`) ?? [], ink = pr.filter(p => p.t === 'run' || p.t === 'image');
    const t = ink.length ? Math.min(...ink.map(top)) : 0, b = ink.length ? Math.max(...ink.map(bottom)) : 0;
    /* a note taller than that: cut between its lines */
    const cuts = [t], lines = ink.map(p => ({ t: top(p), b: bottom(p) })).sort((p, q) => p.t - q.t);
    while (b - cuts[cuts.length - 1] > most - GAP - 2 && cuts.length < 500) {
      const s = cuts[cuts.length - 1], over = lines.filter(l => l.b > s + most - GAP - 2 && l.t > s + 0.5);
      if (!over.length) break;
      cuts.push(Math.min(...over.map(l => l.t)));
    }
    const at = (p: Prim) => (p.t === 'run' ? p.y - p.size * 0.5 : top(p));
    const made = cuts.map((s, k): [string, { pr: Prim[]; t: number; h: number }] => {
      const e = cuts[k + 1] ?? Infinity, own = cuts.length === 1 ? pr : pr.filter(p => at(p) >= (k ? s : -Infinity) && at(p) < e), low = own.filter(p => p.t === 'run' || p.t === 'image').map(bottom);
      return [k ? `${n.id}~${k}` : n.id, { pr: own, t: s, h: Math.max(0, (cuts.length === 1 ? b : Math.max(s, ...low)) - s) }];
    });
    parts.set(n.id, made.map(m => m[0]));
    return made;
  }));
  const room = (ids: string[]) => (ids.length ? GAP + ids.reduce((a, i) => a + (box.get(i)?.h ?? 0) + 2, 0) : 0);
  let need: number[] = [], cut: Prim[][] = [], on: string[][] = [];
  /* which notes each page's foot holds: the notes carried over from the page before first, then its own, as many as
     fit in the room it may take; the rest are carried on */
  const share = (own: string[][]) => {
    const feet: string[][] = []; let carry: string[] = [];
    own.forEach(ids => {
      const all = [...carry, ...ids]; carry = [];
      let h = GAP; const here: string[] = [];
      for (const n of all) { const bh = (box.get(n)?.h ?? 0) + 2; if (here.length && h + bh > most) { carry = all.slice(here.length); break; } here.push(n); h += bh; }
      feet.push(here);
    });
    return { feet, carry };
  };
  for (let round = 0; round < 40; round++) {
    cut = paginate(prims, start, i => contentH - (need[i] ?? 0));
    on = cut.map(pr => [...new Set(marks(pr).map(p => p.id.slice(5)))].flatMap(i => parts.get(i) ?? []));
    // the room a page keeps for notes only grows from round to round, so a line whose note does not fit moves to the
    // next page with its note instead of going back and forth (and so the rounds come to an end)
    const feet = share(on).feet;
    const next = feet.map((ids, i) => Math.min(most, Math.max(room(ids), need[i] ?? 0)));
    if (next.length === need.length && next.every((v, i) => v === need[i])) break;
    need = next;
  }
  cut = strip(cut);
  // notes still carried after the last page of text: pages of their own, holding only notes
  let { feet, carry } = share(on);
  for (let guard = 0; carry.length && guard < 200; guard++) {
    cut.push([]); on.push([]); need.push(0);
    ({ feet, carry } = share(on));
  }
  // each page's notes from the top of the room it kept; a line taller than the room is cut at the page's bottom margin
  // rather than drawn over the text
  feet.forEach((ids, i) => {
    if (!ids.length) return;
    const floor = paper.h - M.b - inset.b, top0 = floor - Math.min(most, Math.max(need[i] ?? 0, room(ids))) + GAP;
    let y = top0;
    cut[i].push({ t: 'rect', id, x: m, y: y - GAP / 2, w: 144, h: 0.5, r: 0, stroke: '#8E95A1', fill: '#8E95A1', sw: 0 });
    for (const n of ids) {
      const b = box.get(n)!;
      /* a note's heading is not one of the document's headings (contents, bookmarks) */
      cut[i].push(...b.pr.filter(p => (p as { y: number }).y - b.t + y <= floor + 2).map(p => ({ ...p, id, y: (p as { y: number }).y + y - b.t, ...('outline' in p ? { outline: undefined } : {}) } as Prim)));
      y += b.h + 2;
    }
  });
  return cut;
}

/** Rich text with something in it (words or a picture), not only empty paragraphs. */
const filled = (html?: string) => !!html && (/<img\b/i.test(html) || /data-field=/.test(html) || !!html.replace(/<[^>]+>/g, '').replace(/&nbsp;|\s/g, ''));
/** A header's or footer's text for one page: its page-number fields filled in. */
export function fillFields(html: string, page: number | string, pages: number, sec = pages): string {
  if (!/data-field=/.test(html)) return html;
  // on the parsed text, never by cutting the markup (an attribute's value could hold "</span>")
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const e of d.body.querySelectorAll<HTMLElement>('[data-field]')) e.textContent = fieldShown(e.dataset.field ?? '', page, pages, sec);
  return d.body.innerHTML;
}
/** A page number as a section writes it: 4, iv, IV, d or D (letters go on as aa, bb… past z, as in Word). */
export function pageLabel(n: number, fmt: PageFmt = 'decimal'): string {
  if (fmt === 'decimal' || n < 1) return String(n);
  if (fmt === 'lowerLetter' || fmt === 'upperLetter') { const ch = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26)); return fmt === 'upperLetter' ? ch.toUpperCase() : ch; }
  if (n >= 4000) return String(n);
  let out = '', v = n;
  for (const [k, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as [number, string][]) while (v >= k) { out += r; v -= k; }
  return fmt === 'upperRoman' ? out.toUpperCase() : out;
}
/** Which header and footer page i (0-based) has: the first page's, an even page's, or the usual ones. */
export function hfFor(hf: HFSet, i: number, first = i === 0, n = i + 1) {
  /* the first page of its section, and pages numbered even (Word goes by the number, not the place) */
  if (hf.titlePg && first) return { header: hf.firstHeader, footer: hf.firstFooter };
  if (hf.evenOdd && n % 2 === 0) return { header: hf.evenHeader, footer: hf.evenFooter };
  return { header: hf.header, footer: hf.footer };
}

/** How far the text moves in for the tallest header (down) and footer (up): what they need beyond their margin. */
export async function hfInset(hf: HFSet, w: number, M: Margins, fonts: TextLayout['fonts']): Promise<{ t: number; b: number }> {
  const page = emptyPage(), parts: [string, boolean][] = [];
  for (const k of ['header', 'firstHeader', 'evenHeader', 'footer', 'firstFooter', 'evenFooter'] as const) {
    const html = hf[k]?.html; if (!filled(html)) continue;
    page.frames.push({ id: `HFM:${k}`, x: 0, y: 0, w, h: 20, html: fillFields(html!, 88, 88) }); parts.push([`HFM:${k}`, /Footer$|^footer$/.test(k)]);
  }
  if (!parts.length) return { t: 0, b: 0 };
  const laid = await layoutPages(new Map([[0, page]]));
  for (const [k, v] of laid.fonts) fonts.set(k, v);
  /* (a header is drawn from its top: an empty line above its words takes its room too, or the text ran into it) */
  const height = (id: string, foot: boolean) => { const pr = (laid.frames.get(id) ?? []).filter(p => p.t === 'run' || p.t === 'image' || p.t === 'rect'); return pr.length ? Math.max(...pr.map(bottom)) - (foot ? Math.min(...pr.map(top)) : 0) : 0; };
  const GAP = 6;
  const t = Math.max(0, ...parts.filter(p => !p[1]).map(p => (hf.top ?? M.t / 2) + height(p[0], false) + GAP - M.t));
  const b = Math.max(0, ...parts.filter(p => p[1]).map(p => (hf.bottom ?? M.b / 2) + height(p[0], true) + GAP - M.b));
  return { t, b };
}

/** Draws each page's header in its top margin and its footer in its bottom margin, laid out across the text width. */
async function headersAndFooters(cut: Prim[][], info: { hf?: HFSet; M: Margins; label: string; first: boolean; n: number; sec: number }[], sizes: { w: number; h: number }[], id: string, fonts: TextLayout['fonts']) {
  const page = emptyPage(), at: { i: number; foot: boolean; fid: string }[] = [], n = cut.length;
  cut.forEach((_, i) => {
    const { hf, M, label } = info[i]; if (!hf) return;
    const v = hfFor(hf, i, info[i].first, info[i].n);
    for (const [part, foot] of [[v.header, false], [v.footer, true]] as const) {
      if (!filled(part?.html)) continue;
      const fid = `HF:${i}:${foot ? 'f' : 'h'}`;
      at.push({ i, foot, fid });
      page.frames.push({ id: fid, x: M.l, y: foot ? 0 : hf.top ?? M.t / 2, w: sizes[i].w - M.l - M.r, h: 20, html: fillFields(part!.html, label, n, info[i].sec) });
    }
  });
  if (!at.length) return;
  const laid = await layoutPages(new Map([[0, page]]));
  // their fonts go into the PDF with the text's (a header in another script than the body)
  for (const [k, v] of laid.fonts) fonts.set(k, v);
  for (const a of at) {
    let prims = laid.frames.get(a.fid) ?? [];
    // a footer sits with its last line its distance above the page's bottom edge
    if (a.foot && prims.length) { const { hf, M } = info[a.i]; const dy = sizes[a.i].h - (hf!.bottom ?? M.b / 2) - Math.max(...prims.map(bottom)); prims = prims.map(p => ({ ...p, y: (p as { y: number }).y + dy } as Prim)); }
    /* a heading in a header is not one of the document's headings (contents, bookmarks) */
    cut[a.i].push(...prims.map(p => ({ ...p, id, ...('outline' in p ? { outline: undefined } : {}) } as Prim)));
  }
}

/** The document's links (each <a href> a link over its words), its bookmarks (from the h1 to h3 headings) and its
 *  title (the first heading, when the file was given none of its own). Earlier ones PDFBrick made are replaced. */
export async function linksAndBookmarks(bytes: Uint8Array, cut: Prim[][], Hs: number | number[], html: string): Promise<Uint8Array> {
  const Hof = (i: number) => (typeof Hs === 'number' ? Hs : Hs[i] ?? Hs[0]);
  const { PDFName, PDFArray, PDFDict, PDFHexString } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { updateMetadata: false }), all = doc.getPages(), ctx = doc.context;
  const heads: { page: number; y: number; level: number; title: string }[] = [];
  cut.forEach((prims, i) => {
    const page = all[i]; if (!page) return;
    /* (from the corner of the page as it shows, its crop box, where the drawings are placed too) */
    const c = visibleBox(page), x0 = c.x, H = c.y + Hof(i);
    const links: { href: string; x1: number; x2: number; y1: number; y2: number }[] = [];
    for (const p of prims) {
      if (p.t !== 'run') continue;
      if (p.outline) heads.push({ page: i, y: p.y - p.size, ...p.outline });
      if (!p.href) continue;
      const last = links[links.length - 1], y1 = p.y - p.size * 0.95, y2 = p.y + p.size * 0.3, x2 = p.x + (p.w ?? p.size * p.s.length * 0.5);
      // words of one link on one line make one area
      if (last && last.href === p.href && Math.abs(last.y1 - y1) < 1) { last.x2 = Math.max(last.x2, x2); continue; }
      links.push({ href: p.href, x1: p.x, x2, y1, y2 });
    }
    const old = page.node.lookup(PDFName.of('Annots'));
    const keep = old instanceof PDFArray ? old.asArray().filter(r => { const a = ctx.lookup(r); return !(a instanceof PDFDict && a.get(PDFName.of('PDFBrickWebLink'))); }) : [];
    const made = links.map(l => ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0], PDFBrickWebLink: true, Rect: [x0 + l.x1, H - l.y2, x0 + l.x2, H - l.y1], A: { S: 'URI', URI: uriString(l.href) } })));
    if (keep.length || made.length) page.node.set(PDFName.of('Annots'), ctx.obj([...keep, ...made]));
    else if (old) page.node.delete(PDFName.of('Annots'));
  });
  // bookmarks: PDFBrick's own are made again; an outline from somewhere else is left as it is
  const outlines = doc.catalog.lookup(PDFName.of('Outlines'));
  const ours = !(outlines instanceof PDFDict) || !!outlines.get(PDFName.of('PDFBrickOutline'));
  if (ours) {
    doc.catalog.delete(PDFName.of('Outlines'));
    if (heads.length) {
      const root = ctx.obj({ Type: 'Outlines', PDFBrickOutline: true }) as PDFDictT, rootRef = ctx.register(root);
      type Node = { ref: ReturnType<typeof ctx.register>; dict: PDFDictT; level: number; kids: Node[] };
      const top: Node = { ref: rootRef, dict: root, level: 0, kids: [] }, stack: Node[] = [top];
      for (const h of heads) {
        while (stack.length > 1 && stack[stack.length - 1].level >= h.level) stack.pop();
        const parent = stack[stack.length - 1];
        const dict = ctx.obj({ Title: PDFHexString.fromText(h.title), Parent: parent.ref, Dest: [all[h.page].ref, PDFName.of('XYZ'), visibleBox(all[h.page]).x, Math.round(visibleBox(all[h.page]).y + Hof(h.page) - h.y), null] }) as PDFDictT;
        const node: Node = { ref: ctx.register(dict), dict, level: h.level, kids: [] };
        parent.kids.push(node); stack.push(node);
      }
      const link = (n: Node): number => {
        n.kids.forEach((k, i) => { if (i) k.dict.set(PDFName.of('Prev'), n.kids[i - 1].ref); if (i + 1 < n.kids.length) k.dict.set(PDFName.of('Next'), n.kids[i + 1].ref); });
        let count = n.kids.length;
        for (const k of n.kids) count += link(k);
        if (n.kids.length) { n.dict.set(PDFName.of('First'), n.kids[0].ref); n.dict.set(PDFName.of('Last'), n.kids[n.kids.length - 1].ref); n.dict.set(PDFName.of('Count'), ctx.obj(count)); }
        return count;
      };
      link(top);
      doc.catalog.set(PDFName.of('Outlines'), rootRef);
    }
  }
  // the title readers show: the file's own, else the first heading (a book's, a message's subject)
  const first = heads[0]?.title ?? /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html)?.[1]?.replace(/<[^>]+>/g, '').trim();
  const now = doc.getTitle();
  if (first && (!now || now === 'Document')) doc.setTitle(first);
  return doc.save();
}
