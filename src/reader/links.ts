// The reading view's links on pages that are shown turned (a page with /Rotate).

/**
 * A link's box on a turned page. The engine gives where the box's top-left corner on the unturned page lands on the
 * shown page, with the unturned width and height; once turned that corner is another one of the box, and a quarter
 * turn swaps width and height. Checked against EmbedPDF's convertPageRectToDeviceRect.
 */
export function turnedLink<T extends { x: number; y: number; w: number; h: number }>(a: T, rotation: number): T {
  const r = rotation & 3;
  if (r === 1) return { ...a, x: a.x - a.h, w: a.h, h: a.w };
  if (r === 2) return { ...a, x: a.x - a.w, y: a.y - a.h };
  if (r === 3) return { ...a, y: a.y - a.w, w: a.h, h: a.w };
  return a;
}
