// Bookmarks through PDFium (pdf-lib has no outline API).
import { PdfZoomMode, type PdfBookmarkObject, type PdfLinkTarget } from '@embedpdf/models';
import type { Renderer } from '../engine/pdfium';

export interface FlatMark { title: string; page: number; level: number }

export const pageOf = (t?: PdfLinkTarget): number => {
  if (!t) return -1;
  if (t.type === 'destination') return t.destination.pageIndex;
  const a = t.action as { destination?: { pageIndex: number } };
  return a.destination?.pageIndex ?? -1;
};

export function flatten(list: PdfBookmarkObject[], level = 0, out: FlatMark[] = []): FlatMark[] {
  for (const b of list) { out.push({ title: b.title, page: pageOf(b.target), level }); if (b.children?.length) flatten(b.children, level + 1, out); }
  return out;
}

export function nest(flat: FlatMark[]): PdfBookmarkObject[] {
  const root: PdfBookmarkObject[] = [], stack: { level: number; kids: PdfBookmarkObject[] }[] = [{ level: -1, kids: root }];
  for (const m of flat) {
    const b: PdfBookmarkObject = { title: m.title, target: m.page >= 0 ? { type: 'destination', destination: { pageIndex: m.page, zoom: { mode: PdfZoomMode.FitPage }, view: [] } as never } : undefined, children: [] };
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
