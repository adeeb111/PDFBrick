// Bookmarks through PDFium (pdf-lib has no outline API).
import { PdfZoomMode, PdfActionType, type PdfBookmarkObject, type PdfLinkTarget, type PdfDestinationObject } from '@embedpdf/models';
import type { Renderer } from '../engine/pdfium';

/** A bookmark in a flat list. `target` is its own target when it opens no page here (a web address, a file to open,
 *  an action): kept, so saving an edit does not strip it. `dest` is where on its page it opens (view and zoom), kept
 *  while the bookmark stays on that page. */
export interface FlatMark { title: string; page: number; level: number; target?: PdfLinkTarget; dest?: PdfDestinationObject }

/** A target the engine can write back: a web address or a file to open (pages are written from `page`). */
export const keepable = (t?: PdfLinkTarget): boolean =>
  !!t && t.type === 'action' && (t.action.type === PdfActionType.URI || t.action.type === PdfActionType.LaunchAppOrOpenFile);

/** Bookmarks whose target (another file's page, an action the engine cannot write) would be lost on saving. */
export const unkeepable = (flat: FlatMark[]) => flat.filter(m => m.page < 0 && m.target && !keepable(m.target));

/** What a bookmark with no page here opens, in a few words. */
export const targetText = (t?: PdfLinkTarget): string =>
  t?.type === 'action' && t.action.type === PdfActionType.URI ? t.action.uri
    : t?.type === 'action' && t.action.type === PdfActionType.LaunchAppOrOpenFile ? t.action.path : 'An action';

/** The place in this file a target opens: a destination, or a go-to action's destination. */
const destOf = (t?: PdfLinkTarget): PdfDestinationObject | undefined =>
  !t ? undefined : t.type === 'destination' ? t.destination : (t.action as { destination?: PdfDestinationObject }).destination;

export const pageOf = (t?: PdfLinkTarget): number => destOf(t)?.pageIndex ?? -1;

/* (an outline nested deeper than this, made by a broken or hostile writer, is read to this depth, as carry.ts reads it) */
const DEEPEST = 50;

export function flatten(list: PdfBookmarkObject[], level = 0, out: FlatMark[] = []): FlatMark[] {
  if (level >= DEEPEST) return out;
  for (const b of list) {
    const page = pageOf(b.target);
    const dest = destOf(b.target);
    out.push({ title: b.title, page, level, ...(page < 0 && b.target ? { target: b.target } : {}), ...(page >= 0 && dest ? { dest } : {}) });
    if (b.children?.length) flatten(b.children, level + 1, out);
  }
  return out;
}

export function nest(flat: FlatMark[]): PdfBookmarkObject[] {
  const root: PdfBookmarkObject[] = [], stack: { level: number; kids: PdfBookmarkObject[] }[] = [{ level: -1, kids: root }];
  for (const m of flat) {
    // a page here (where on it the bookmark opened, kept while its page is the same; a new or moved one shows the whole
    // page), or the bookmark's own link kept as it was; a target the engine cannot write is left off rather than
    // failing the whole save (the editor asks first)
    const target: PdfLinkTarget | undefined = m.page >= 0
      ? { type: 'destination', destination: m.dest && m.dest.pageIndex === m.page ? m.dest : { pageIndex: m.page, zoom: { mode: PdfZoomMode.FitPage }, view: [] } as never }
      : keepable(m.target) ? m.target : undefined;
    const b: PdfBookmarkObject = { title: m.title, target, children: [] };
    while (stack.length > 1 && stack[stack.length - 1].level >= m.level) stack.pop();
    stack[stack.length - 1].kids.push(b);
    stack.push({ level: m.level, kids: b.children! });
  }
  return root;
}

type Run = { text: string; fontSize: number; rect: { origin: { x: number; y: number }; size: { width: number; height: number } } };

/** Headings on one page: text clearly larger than the page's body text. Pieces of one heading are joined, whether
 *  they sit on one line ("3." and "Results" written as two pieces) or run over onto the next lines, so each heading is
 *  one bookmark with all its words. */
export function headingsOn(runs: Run[], page: number): FlatMark[] {
  const all = runs.filter(r => r.text.trim());
  const sized = all.filter(r => r.text.trim().length > 2);
  if (!sized.length) return [];
  const body = sized.map(r => r.fontSize).sort((a, b) => a - b)[Math.floor(sized.length / 2)];
  const groups: { runs: Run[]; size: number }[] = [];
  let open: { runs: Run[]; size: number } | null = null;
  for (const r of all) {
    if (r.fontSize <= body * 1.25) { open = null; continue; }
    const last = open?.runs[open.runs.length - 1];
    const dy = last ? Math.abs(r.rect.origin.y - last.rect.origin.y) : Infinity;
    // the same size, on the same line or the line right below
    if (open && last && Math.abs(r.fontSize - open.size) < 0.5 && dy <= r.fontSize * 1.8) open.runs.push(r);
    else groups.push(open = { runs: [r], size: r.fontSize });
  }
  const out: FlatMark[] = [];
  for (const g of groups) {
    let title = '';
    g.runs.forEach((r, k) => {
      const prev = g.runs[k - 1], t = r.text.trim();
      // a space between pieces, except inside a word drawn in two pieces on the same line
      const sameLine = prev && Math.abs(r.rect.origin.y - prev.rect.origin.y) < r.fontSize * 0.5;
      const touching = sameLine && r.rect.origin.x - (prev.rect.origin.x + prev.rect.size.width) < r.fontSize * 0.15;
      title += !prev ? t : touching ? t : ` ${t}`;
    });
    title = title.replace(/\s+/g, ' ').trim();
    if (title.length > 2) out.push({ title: title.slice(0, 120), page, level: g.size > body * 1.6 ? 0 : 1 });
  }
  return out;
}

export async function readMarks(r: Renderer, bytes: Uint8Array): Promise<FlatMark[]> {
  return r.withDoc(bytes, async (e, doc) => flatten((await e.getBookmarks(doc).toPromise()).bookmarks));
}

export async function writeMarks(r: Renderer, bytes: Uint8Array, flat: FlatMark[]): Promise<Uint8Array> {
  return r.withDoc(bytes, async (e, doc) => {
    await e.deleteBookmarks(doc).toPromise().catch(() => false);
    if (flat.length) await e.setBookmarks(doc, nest(flat)).toPromise();
    return new Uint8Array(await e.saveAsCopy(doc).toPromise());
  });
}
