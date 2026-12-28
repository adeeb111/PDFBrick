// How large a page's picture may be (the app's page view, engine/pdfium.ts; the kit's pages).

/** The most pixels one page picture may have. A page can claim any size (50,000 points square, or far more with a
 *  user unit): drawn at the scale asked, its thumbnail was 10,000 pixels square and its page view gigabytes. A
 *  picture drawn smaller than the page (a thumbnail or preview) gets 16 megapixels; one drawn at full size or more (the
 *  page view) gets 64, so an ordinary page at 400% on a sharp screen (about 55) is not made blurry. */
export const MAX_RENDER_PIXELS = 16_000_000;
export const MAX_VIEW_PIXELS = 64_000_000;

/** The scale to draw a page of w x h points at: the one asked, lowered until the picture fits its limit. The views
 *  size a picture by its page, not by its pixels, so a lower scale only makes a giant page less sharp. */
export function fitScale(w: number, h: number, scale: number): number {
  const area = w * h * scale * scale, max = scale < 1 ? MAX_RENDER_PIXELS : MAX_VIEW_PIXELS;
  return area > max ? Math.sqrt(max / w) / Math.sqrt(h) : scale;
}
