// A page colour (Adeeb 2026-11-29): a full-page fill put first in each page's content, so it sits under everything
// (the page's own text, a watermark, PDFBrick's drawings). The fills it adds are listed in the catalog, so changing
// the colour replaces them and "White" removes them; printing can leave them out to save ink.
import { PDFDocument, PDFName, PDFArray, PDFRef, PDFRawStream } from 'pdf-lib';
import { OperationError } from './controller';
import { t } from '../i18n/i18n';

const BG = PDFName.of('PDFBrickPageColor');

export const PAGE_COLORS: [string, string][] = [
  ['#FBF6EC', 'Cream'], ['#F3F4F6', 'Light grey'], ['#EEF3FA', 'Light blue'], ['#EEF6EF', 'Light green'], ['#FBEFEC', 'Light rose'],
];

function strip(doc: PDFDocument) {
  const arr = doc.catalog.lookup(BG);
  if (!(arr instanceof PDFArray)) return;
  const items = arr.asArray();
  for (let k = 0; k + 1 < items.length; k += 2) {
    const pageRef = items[k], streamRef = items[k + 1];
    if (!(pageRef instanceof PDFRef) || !(streamRef instanceof PDFRef)) continue;
    const page = doc.getPages().find(p => p.ref.toString() === pageRef.toString());
    const contents = page?.node.get(PDFName.of('Contents'));
    if (contents instanceof PDFArray) for (let j = contents.size() - 1; j >= 0; j--) { const x = contents.get(j); if (x instanceof PDFRef && x.toString() === streamRef.toString()) contents.remove(j); }
    doc.context.delete(streamRef);
  }
  doc.catalog.delete(BG);
}

export function hasPageColor(doc: PDFDocument) { return doc.catalog.lookup(BG) instanceof PDFArray; }

/** Sets every page's colour (`null`: back to plain white). */
export function setPageColor(doc: PDFDocument, color: string | null) {
  // checked before anything changes: a colour that is not #RRGGBB would write "NaN" into every page
  if (color && !/^#[0-9a-f]{6}$/i.test(color)) throw new OperationError(t('{colour} is not a colour (use #RRGGBB).', { colour: color }));
  strip(doc);
  if (!color) return;
  const n = parseInt(color.slice(1), 16), rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => (v / 255).toFixed(3)).join(' ');
  const pairs: PDFRef[] = [];
  for (const page of doc.getPages()) {
    const b = page.getMediaBox();
    const body = `q ${rgb} rg ${b.x} ${b.y} ${b.width} ${b.height} re f Q\n`;
    const ref = doc.context.register(PDFRawStream.of(doc.context.obj({}), new TextEncoder().encode(body)));
    const c = page.node.get(PDFName.of('Contents'));
    if (c instanceof PDFArray) c.insert(0, ref);
    else page.node.set(PDFName.of('Contents'), doc.context.obj(c ? [ref, c] : [ref]));
    pairs.push(page.ref, ref);
  }
  doc.catalog.set(BG, doc.context.obj(pairs));
}

export async function withPageColor(bytes: Uint8Array, color: string | null) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  if (!color && !hasPageColor(doc)) return bytes;
  setPageColor(doc, color);
  return doc.save();
}
