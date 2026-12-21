// Highlight annotations from boxes on the pages as shown: real /Highlight markup (QuadPoints, a colour, an appearance
// made by the same code that draws comments for printing, place.ts), so every reader shows and lists them.
import { PDFDocument, PDFName, PDFArray, PDFString } from 'pdf-lib';
import { shownToPdf } from './pages-tools';
import { appearance } from './place';
import type { Area } from './area';

export const COLOURS: Record<string, [number, number, number]> = { yellow: [1, 0.92, 0.23], green: [0.56, 0.93, 0.56], pink: [1, 0.6, 0.8], blue: [0.6, 0.8, 1] };

/** The file with a highlight over each box (one annotation a box); `note` becomes its comment. */
export async function addHighlights(bytes: Uint8Array, boxes: Map<number, Area[]>, colour: string, note = ''): Promise<{ bytes: Uint8Array; n: number }> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false }), c = COLOURS[colour] ?? COLOURS.yellow;
  let n = 0;
  for (const [i, list] of boxes) {
    const page = doc.getPage(i), cb = page.getCropBox(), turn = ((page.getRotation().angle % 360) + 360) % 360;
    let annots = page.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) { annots = doc.context.obj([]); page.node.set(PDFName.of('Annots'), annots); }
    for (const b of list) {
      const r = shownToPdf(cb, turn, b.x, b.y, b.w, b.h), [l, bt, rt, tp] = [r.x, r.y, r.x + r.width, r.y + r.height];
      const a = doc.context.obj({ Type: 'Annot', Subtype: 'Highlight', Rect: [l, bt, rt, tp], QuadPoints: [l, tp, rt, tp, l, bt, rt, bt], C: c, F: 4, CA: 1, P: page.ref, ...(note ? { Contents: PDFString.of(note) } : {}) });
      appearance(doc, a);
      (annots as PDFArray).push(doc.context.register(a));
      n++;
    }
  }
  return { bytes: await doc.save(), n };
}
