// A deck's hidden slides (PowerPoint's Hide slide) are left out of what goes out: the PDF made with Save as, Share and
// Print. The deck itself keeps them; a PDF a person keeps working in is saved with every page.
import { controller, decks } from '../app/state';
import { drawings } from '../draw/store';
import { originOf } from './origin';

/** Whether the document is a deck (made as one here, or read from a PowerPoint file): its notes layer is then the
 *  speaker's notes, which go with the deck and are never drawn on its slides in a PDF. A deck's PDF opened again is one
 *  too: by the mark its save leaves (readDeckMark), or, saved before there was one, by its slides' title and text
 *  placeholders or the deck's design, which only slides have. */
export function isDeck(docId: string): boolean {
  return decks.has(docId) || originOf(docId)?.kind === 'pptx' || [...drawings.allPages(docId).values()].some(p => !!p.slide || !!p.theme || p.frames?.some(f => !!f.ph));
}

/** The hidden slides of a document, as page indexes; none when every slide is hidden (PowerPoint then shows them all). */
export function hiddenSlides(docId: string): number[] {
  const n = controller.current(docId).pageCount, out = [...Array(n).keys()].filter(i => drawings.allPages(docId).get(i)?.hidden);
  return out.length < n ? out : [];
}

/** The document as a PDF without its hidden slides: the slides laid into the pages, and nothing of a hidden one left
 *  in the file (neither its page nor the copy kept for editing). The document itself is not changed. */
export async function withoutHidden(docId: string, hidden: number[]): Promise<Uint8Array> {
  const all = new Map(drawings.allPages(docId)), bytes = controller.current(docId).bytes;
  const [{ saveDrawingsOp }, { layoutPages }, { deletePages }, { PDFDocument, PDFDict, PDFName }, { collectGarbage }] = await Promise.all([import('../draw/pdf'), import('../text/layout'), import('../core/ops'), import('pdf-lib'), import('../core/gc')]);
  const gone = new Set(hidden), signal = new AbortController().signal;
  const flat = await saveDrawingsOp(all, 'flatten', await layoutPages(all), [], { slides: true }).run(bytes, signal);
  const pages = (await PDFDocument.load(flat, { updateMetadata: false })).getPages(), refs = hidden.map(i => pages[i].ref);
  const doc = await PDFDocument.load(await deletePages([...gone]).run(flat, signal), { updateMetadata: false });
  /* (a link to a hidden slide would keep its page in the file: the page is emptied, so only the dead link is left) */
  for (const r of refs) { const p = doc.context.lookup(r); if (p instanceof PDFDict) for (const k of ['Contents', 'Resources', 'Annots', 'PieceInfo', 'Metadata', 'Thumb']) p.delete(PDFName.of(k)); }
  collectGarbage(doc);
  return doc.save();
}
