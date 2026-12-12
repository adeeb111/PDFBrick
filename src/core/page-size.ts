// A page's size as it is shown. A page may set /UserUnit (PDF 1.6): each of its units is that many points, so a
// 612 x 792 page with /UserUnit 2 shows and prints at 1224 x 1584. pdf-lib's sizes are the boxes' own numbers.
import { PDFArray, PDFName, PDFNumber, type PDFPage } from 'pdf-lib';

/** How many points one of the page's units is: its /UserUnit, or 1 (not inherited from the page tree). */
export function userUnit(page: PDFPage): number {
  const u = page.node.lookupMaybe(PDFName.of('UserUnit'), PDFNumber)?.asNumber();
  return u !== undefined && Number.isFinite(u) && u > 0 && u <= 75000 ? u : 1;
}

/** The size a page is shown at, in points: its crop box, turned with the page, times its user unit. */
export function shownSize(page: PDFPage): { w: number; h: number } {
  const { width, height } = page.getCropBox(), u = userUnit(page), r = page.getRotation().angle % 180 !== 0;
  return r ? { w: height * u, h: width * u } : { w: width * u, h: height * u };
}

/** A page box read by hand: four numbers making a rectangle with some width and height, or undefined. */
function box(page: PDFPage, key: 'CropBox' | 'MediaBox'): { width: number; height: number } | undefined {
  const a = page.node.getInheritableAttribute(PDFName.of(key)), v = a ? page.doc.context.lookup(a) : undefined;
  if (!(v instanceof PDFArray) || v.size() !== 4) return undefined;
  const n = v.asArray().map(x => { const o = page.doc.context.lookup(x); return o instanceof PDFNumber ? o.asNumber() : NaN; });
  const width = Math.abs(n[2] - n[0]), height = Math.abs(n[3] - n[1]);
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { width, height } : undefined;
}

/** shownSize for a page that may be damaged: a page box that is not four numbers, or has no size, is passed over
 *  (the crop box for the media box, or the other way round), and with neither readable the page is taken as Letter,
 *  as readers do. `guessed` says neither box could be read. Never throws. */
export function shownSizeSafe(page: PDFPage): { w: number; h: number; guessed: boolean } {
  let b = box(page, 'CropBox') ?? box(page, 'MediaBox');
  const guessed = !b;
  b ??= { width: 612, height: 792 };
  let u = 1, r = false;
  try { u = userUnit(page); r = page.getRotation().angle % 180 !== 0; } catch { /* a damaged unit or turn: as stored */ }
  return r ? { w: b.height * u, h: b.width * u, guessed } : { w: b.width * u, h: b.height * u, guessed };
}
