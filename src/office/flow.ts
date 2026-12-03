// Word-style documents in PDFBrick. The whole body is one flowing text box on page 0; when it is
// put into the PDF it is laid out once and cut into pages at line boundaries, so text never
// splits across a page edge. The editable body stays in the PDF, so PDFBrick reopens it as a document.
import { PDFDocument, type PDFDict as PDFDictT } from 'pdf-lib';
import { emptyPage, type DPage, type DFrame, type HFSet } from '../draw/model';
import type { Prim } from '../draw/display';
import type { Operation } from '../core/controller';
import { saveDrawingsOp, type TextLayout } from '../draw/pdf';
import { layoutPages } from '../text/layout';
import { uid } from '../draw/model';
import { STYLES } from '../text/word';
import { t } from '../i18n/i18n';

export const PAPER = { a4: [595.28, 841.89], letter: [612, 792] } as const;

export const flowFrame = (p: DPage | undefined): DFrame | undefined => p?.frames.find(f => f.flow);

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

/** Cuts a laid-out body into pages: returns per page the primitives moved into place. */
export function paginate(prims: Prim[], start: number, contentH: number): Prim[][] {
  const forced = prims.filter(p => p.id === '__break').map(p => (p as { y: number }).y).sort((a, b) => a - b);
  prims = prims.filter(p => p.id !== '__break');
  // a picture taller than a page is shrunk to fit one (it cannot be split), and pictures count as lines: a page
  // ends before a picture that does not fit on it, rather than cutting the picture off
  prims = prims.map(p => (p.t === 'image' && p.h > contentH ? { ...p, w: p.w * (contentH / p.h), h: contentH } : p));
  const lines = prims.filter(p => p.t === 'run' || p.t === 'image').map(p => ({ t: top(p), b: bottom(p) })).sort((a, b) => a.t - b.t);
  const end = Math.max(start, ...prims.map(bottom));
  const breaks = [start];
  while (breaks[breaks.length - 1] + contentH < end - 0.5 || forced.some(y => y > breaks[breaks.length - 1] + 1 && y < end)) {
    const s = breaks[breaks.length - 1];
    const f = forced.find(y => y > s + 1 && y < s + contentH);
    if (f !== undefined) { breaks.push(f); continue; }
    const limit = s + contentH;
    // last line that fits completely; a line taller than a page is cut where it must be
    const fit = lines.filter(l => l.t >= s - 0.5 && l.b <= limit).map(l => l.b);
    const nextTop = lines.find(l => l.t > (fit.length ? Math.max(...fit) : limit) - 0.5)?.t;
    let br = fit.length ? Math.max(...fit) : limit;
    if (nextTop !== undefined && nextTop < limit && nextTop > br) br = nextTop;
    breaks.push(br > s + 1 ? br : limit);
  }
  const pages: Prim[][] = breaks.map(() => []);
  const shift = (p: Prim, dy: number): Prim => ({ ...p, y: (p as { y: number }).y + dy } as Prim);
  for (const p of prims) {
    if (p.t === 'rect') {
      // backgrounds and borders that cross a page edge are split into both pages
      breaks.forEach((s, i) => {
        const e = breaks[i + 1] ?? Infinity, y1 = Math.max(p.y, s), y2 = Math.min(p.y + p.h, e);
        if (y2 - y1 > 0.01 || (p.h < 0.01 && p.y >= s && p.y < e)) pages[i].push({ ...p, y: y1 - s + start, h: Math.max(p.h < 0.01 ? p.h : 0, y2 - y1) });
      });
      continue;
    }
    const t = top(p);
    let i = breaks.length - 1;
    while (i > 0 && t < breaks[i] - 0.5) i--;
    pages[i].push(shift(p, start - breaks[i]));
  }
  return pages;
}

/** The operation that writes a flowing document into the PDF: as many pages as it needs. */
export async function documentOp(pages: Map<number, DPage>, mode: 'editable' | 'flatten', paper: { w: number; h: number }): Promise<Operation> {
  const layout: TextLayout = await layoutPages(pages);
  const p0 = pages.get(0)!, f = flowFrame(p0)!, m = f.flow!.margin;
  const cut = paginate(layout.frames.get(f.id) ?? [], f.y, paper.h - 2 * m);
  // headers and footers, then page numbers: part of the art, so a later save replaces them instead of adding more
  const hf = f.flow!.hf;
  if (hf) await headersAndFooters(cut, hf, paper, m, f.id);
  if (f.flow!.numbers && !filled(hf?.footer?.html)) cut.forEach((pr, i) => pr.push({ t: 'text', id: f.id, x: paper.w / 2, y: paper.h - m / 2, s: String(i + 1), size: 9, color: '#5B6270', anchor: 'middle' }));
  layout.frames.set(f.id, cut[0]);
  layout.pageArt = new Map(cut.slice(1).map((pr, k) => [k + 1, pr]));
  return {
    kind: 'document-save', label: t('Laid out the document'),
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      while (doc.getPageCount() > cut.length) doc.removePage(doc.getPageCount() - 1);
      while (doc.getPageCount() < cut.length) doc.addPage([paper.w, paper.h]);
      // the page colour goes on every page, new ones included (white takes it off)
      (await import('../core/page-color')).setPageColor(doc, f.flow!.bg ?? null);
      const saved = await saveDrawingsOp(pages, mode, layout).run(await doc.save());
      return linksAndBookmarks(saved, cut, paper.h, f.html);
    },
  };
}

/** Rich text with something in it (words or a picture), not only empty paragraphs. */
const filled = (html?: string) => !!html && (/<img\b/i.test(html) || /data-field=/.test(html) || !!html.replace(/<[^>]+>/g, '').replace(/&nbsp;|\s/g, ''));
/** A header's or footer's text for one page: its page-number fields filled in. */
export const fillFields = (html: string, page: number, pages: number) => html
  .replace(/<span\b[^>]*data-field="page"[^>]*>[\s\S]*?<\/span>/g, String(page))
  .replace(/<span\b[^>]*data-field="pages"[^>]*>[\s\S]*?<\/span>/g, String(pages));
/** Which header and footer page i (0-based) has: the first page's, an even page's, or the usual ones. */
export function hfFor(hf: HFSet, i: number) {
  if (hf.titlePg && i === 0) return { header: hf.firstHeader, footer: hf.firstFooter };
  if (hf.evenOdd && i % 2 === 1) return { header: hf.evenHeader, footer: hf.evenFooter };
  return { header: hf.header, footer: hf.footer };
}

/** Draws each page's header in its top margin and its footer in its bottom margin, laid out across the text width. */
async function headersAndFooters(cut: Prim[][], hf: HFSet, paper: { w: number; h: number }, m: number, id: string) {
  const page = emptyPage(), at: { i: number; foot: boolean; fid: string }[] = [], n = cut.length;
  cut.forEach((_, i) => {
    const v = hfFor(hf, i);
    for (const [part, foot] of [[v.header, false], [v.footer, true]] as const) {
      if (!filled(part?.html)) continue;
      const fid = `HF:${i}:${foot ? 'f' : 'h'}`;
      at.push({ i, foot, fid });
      page.frames.push({ id: fid, x: m, y: foot ? 0 : hf.top ?? m / 2, w: paper.w - 2 * m, h: 20, html: fillFields(part!.html, i + 1, n) });
    }
  });
  if (!at.length) return;
  const laid = await layoutPages(new Map([[0, page]]));
  for (const a of at) {
    let prims = laid.frames.get(a.fid) ?? [];
    // a footer sits with its last line its distance above the page's bottom edge
    if (a.foot && prims.length) { const dy = paper.h - (hf.bottom ?? m / 2) - Math.max(...prims.map(bottom)); prims = prims.map(p => ({ ...p, y: (p as { y: number }).y + dy } as Prim)); }
    cut[a.i].push(...prims.map(p => ({ ...p, id } as Prim)));
  }
}

/** The document's links (each <a href> a link over its words), its bookmarks (from the h1 to h3 headings) and its
 *  title (the first heading, when the file was given none of its own). Earlier ones PDFBrick made are replaced. */
export async function linksAndBookmarks(bytes: Uint8Array, cut: Prim[][], H: number, html: string): Promise<Uint8Array> {
  const { PDFName, PDFArray, PDFDict, PDFHexString, PDFString } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { updateMetadata: false }), all = doc.getPages(), ctx = doc.context;
  const heads: { page: number; y: number; level: number; title: string }[] = [];
  cut.forEach((prims, i) => {
    const page = all[i]; if (!page) return;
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
    const made = links.map(l => ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0], PDFBrickWebLink: true, Rect: [l.x1, H - l.y2, l.x2, H - l.y1], A: { S: 'URI', URI: PDFString.of(l.href) } })));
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
        const dict = ctx.obj({ Title: PDFHexString.fromText(h.title), Parent: parent.ref, Dest: [all[h.page].ref, PDFName.of('XYZ'), 0, Math.round(H - h.y), null] }) as PDFDictT;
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
