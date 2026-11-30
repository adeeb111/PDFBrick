// Word-style documents in PDFBrick. The whole body is one flowing text box on page 0; when it is
// put into the PDF it is laid out once and cut into pages at line boundaries, so text never
// splits across a page edge. The editable body stays in the PDF, so PDFBrick reopens it as a document.
import { PDFDocument } from 'pdf-lib';
import type { DPage, DFrame } from '../draw/model';
import type { Prim } from '../draw/display';
import type { Operation } from '../core/controller';
import { saveDrawingsOp, type TextLayout } from '../draw/pdf';
import { layoutPages } from '../text/layout';
import { uid } from '../draw/model';
import { STYLES } from '../text/word';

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
  // page numbers are part of the art, so a later save replaces them instead of adding more
  if (f.flow!.numbers) cut.forEach((pr, i) => pr.push({ t: 'text', id: f.id, x: paper.w / 2, y: paper.h - m / 2, s: String(i + 1), size: 9, color: '#5B6270', anchor: 'middle' }));
  layout.frames.set(f.id, cut[0]);
  layout.pageArt = new Map(cut.slice(1).map((pr, k) => [k + 1, pr]));
  return {
    kind: 'document-save', label: 'Laid out the document',
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      while (doc.getPageCount() > cut.length) doc.removePage(doc.getPageCount() - 1);
      while (doc.getPageCount() < cut.length) doc.addPage([paper.w, paper.h]);
      // the page colour goes on every page, new ones included (white takes it off)
      (await import('../core/page-color')).setPageColor(doc, f.flow!.bg ?? null);
      return saveDrawingsOp(pages, mode, layout).run(await doc.save());
    },
  };
}
