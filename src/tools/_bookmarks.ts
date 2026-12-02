// Bookmarks through PDFium (pdf-lib has no outline API).
import { PdfZoomMode, PdfActionType, type PdfBookmarkObject, type PdfLinkTarget } from '@embedpdf/models';
import type { Renderer } from '../engine/pdfium';

/** A bookmark in a flat list. `target` is its own target when it opens no page here (a web address, a file to open,
 *  an action): kept, so saving an edit does not strip it. */
export interface FlatMark { title: string; page: number; level: number; target?: PdfLinkTarget }

/** A target the engine can write back: a web address or a file to open (pages are written from `page`). */
export const keepable = (t?: PdfLinkTarget): boolean =>
  !!t && t.type === 'action' && (t.action.type === PdfActionType.URI || t.action.type === PdfActionType.LaunchAppOrOpenFile);

/** Bookmarks whose target (another file's page, an action the engine cannot write) would be lost on saving. */
export const unkeepable = (flat: FlatMark[]) => flat.filter(m => m.page < 0 && m.target && !keepable(m.target));

/** What a bookmark with no page here opens, in a few words. */
export const targetText = (t?: PdfLinkTarget): string =>
  t?.type === 'action' && t.action.type === PdfActionType.URI ? t.action.uri
    : t?.type === 'action' && t.action.type === PdfActionType.LaunchAppOrOpenFile ? t.action.path : 'An action';

export const pageOf = (t?: PdfLinkTarget): number => {
  if (!t) return -1;
  if (t.type === 'destination') return t.destination.pageIndex;
  const a = t.action as { destination?: { pageIndex: number } };
  return a.destination?.pageIndex ?? -1;
};

export function flatten(list: PdfBookmarkObject[], level = 0, out: FlatMark[] = []): FlatMark[] {
  for (const b of list) {
    const page = pageOf(b.target);
    out.push({ title: b.title, page, level, ...(page < 0 && b.target ? { target: b.target } : {}) });
    if (b.children?.length) flatten(b.children, level + 1, out);
  }
  return out;
}

export function nest(flat: FlatMark[]): PdfBookmarkObject[] {
  const root: PdfBookmarkObject[] = [], stack: { level: number; kids: PdfBookmarkObject[] }[] = [{ level: -1, kids: root }];
  for (const m of flat) {
    // a page here, or the bookmark's own link kept as it was; a target the engine cannot write is left off rather
    // than failing the whole save (the editor asks first)
    const target: PdfLinkTarget | undefined = m.page >= 0 ? { type: 'destination', destination: { pageIndex: m.page, zoom: { mode: PdfZoomMode.FitPage }, view: [] } as never }
      : keepable(m.target) ? m.target : undefined;
    const b: PdfBookmarkObject = { title: m.title, target, children: [] };
    while (stack.length > 1 && stack[stack.length - 1].level >= m.level) stack.pop();
    stack[stack.length - 1].kids.push(b);
    stack.push({ level: m.level, kids: b.children! });
  }
  return root;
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
