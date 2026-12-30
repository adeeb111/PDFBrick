// A page's size as it is shown. A page may set /UserUnit (PDF 1.6): each of its units is that many points, so a
// 612 x 792 page with /UserUnit 2 shows and prints at 1224 x 1584. pdf-lib's sizes are the boxes' own numbers.
import { PDFArray, PDFName, PDFNumber, type PDFDocument, type PDFPage } from 'pdf-lib';

/** How many points one of the page's units is: its /UserUnit, or 1 (not inherited from the page tree). */
export function userUnit(page: PDFPage): number {
  const u = page.node.lookupMaybe(PDFName.of('UserUnit'), PDFNumber)?.asNumber();
  return u !== undefined && Number.isFinite(u) && u > 0 && u <= 75000 ? u : 1;
}

/** The part of a page that shows, as PDFium draws it: the crop box, cut to the media box where it reaches past it. A box
 *  taken as written put drawings, and what Redact takes out, beside their place on such a page. A box may give its
 *  corners in any order: here x, y is always the lower left one, and the sizes are above zero. */
export function visibleBox(page: PDFPage): { x: number; y: number; width: number; height: number } {
  const span = (b: { x: number; y: number; width: number; height: number }) => ({ l: Math.min(b.x, b.x + b.width), r: Math.max(b.x, b.x + b.width), b: Math.min(b.y, b.y + b.height), t: Math.max(b.y, b.y + b.height) });
  const crop = page.getCropBox(), media = page.getMediaBox(), c = span(crop), m = span(media);
  if (c.l >= m.l && c.r <= m.r && c.b >= m.b && c.t <= m.t) return { x: c.l, y: c.b, width: c.r - c.l, height: c.t - c.b };
  const x = Math.max(c.l, m.l), y = Math.max(c.b, m.b), width = Math.min(c.r, m.r) - x, height = Math.min(c.t, m.t) - y;
  /* a crop box wholly outside the media box shows nothing: PDFium falls back to the media box */
  return width > 0 && height > 0 ? { x, y, width, height } : { x: m.l, y: m.b, width: m.r - m.l, height: m.t - m.b };
}

/** The size a page is shown at, in points: its crop box, turned with the page, times its user unit. */
export function shownSize(page: PDFPage): { w: number; h: number } {
  const { width, height } = visibleBox(page), u = userUnit(page), r = page.getRotation().angle % 180 !== 0;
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

// pdf-lib's getSize, getWidth, getHeight and setSize all work on the MediaBox, but a page shows (and is drawn on, see
// displayMatrix in draw/pdf.ts) as its crop box. On a cropped page the two differ, so a size read or set with them
// is the hidden media area's: the helpers here are what to use instead (tests/page-shown-box.test.ts keeps it so).

/** A new page is put into the page-tree branch beside it, and would be cut to a crop box written there: it gets its own,
 *  the whole of the size it was made with. */
export function ownCrop(page: PDFPage, [w, h]: [number, number]) { if (page.node.getInheritableAttribute(PDFName.of('CropBox'))) page.setCropBox(0, 0, w, h); }

/** A blank page put in at `at`, the size `like` shows at (its crop box, turned, times its user unit), so it shows as
 *  big as the page beside it and not as big as that page's hidden media area. */
export function insertPageLike(doc: PDFDocument, at: number, like: PDFPage): PDFPage {
  const { w, h } = shownSize(like);
  const page = doc.insertPage(at, [w, h]);
  ownCrop(page, [w, h]);
  return page;
}

/** Makes a page show at w x h (its own units, unturned): its media box and crop box both that size from the crop
 *  box's corner. pdf-lib's setSize changes only the media box, so a cropped page went on showing at its old size.
 *  The bleed, trim and art boxes, which framed the old size, are taken off. */
export function setShownSize(page: PDFPage, w: number, h: number): void {
  const c = visibleBox(page);
  page.setMediaBox(c.x, c.y, w, h);
  page.setCropBox(c.x, c.y, w, h);
  for (const k of ['BleedBox', 'TrimBox', 'ArtBox']) page.node.delete(PDFName.of(k));
}

/** Whether a page shows at w x h (its crop box, unturned, within half a point). */
export function showsAt(page: PDFPage, w: number, h: number): boolean {
  const c = visibleBox(page);
  return Math.abs(c.width - w) <= 0.5 && Math.abs(c.height - h) <= 0.5;
}

/** What a page shows (its crop box) scaled evenly to fit w x h and centred, the page then exactly w x h from 0,0.
 *  Returns the scale. Scaling from the media box instead moved a cropped page's content by its hidden margins and
 *  by another factor than the drawings on it, which are scaled from the size shown. */
export function fitShownTo(page: PDFPage, w: number, h: number): number {
  const c = visibleBox(page), k = Math.min(w / c.width, h / c.height);
  page.scaleContent(k, k);
  page.translateContent((w - c.width * k) / 2 - c.x * k, (h - c.height * k) / 2 - c.y * k);
  page.setMediaBox(0, 0, w, h);
  page.setCropBox(0, 0, w, h);
  for (const key of ['BleedBox', 'TrimBox', 'ArtBox']) page.node.delete(PDFName.of(key));
  return k;
}
