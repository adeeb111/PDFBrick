// A page's size as it is shown. A page may set /UserUnit (PDF 1.6): each of its units is that many points, so a
// 612 x 792 page with /UserUnit 2 shows and prints at 1224 x 1584. pdf-lib's sizes are the boxes' own numbers.
import { PDFName, PDFNumber, type PDFPage } from 'pdf-lib';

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
