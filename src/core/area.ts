// An area given in words (x,y,width,height from the top left of the page as it is shown, in mm, points or percent of
// the page), as a box in points on each page named: what crop --box and redact --box take, for the Terminal and agents.
import { PDFDocument } from 'pdf-lib';
import { parsePages } from '../app/form';

const MM = 72 / 25.4;
export type Area = { x: number; y: number; w: number; h: number };

/** Each page's size as shown (its crop box, turned), in points. */
export async function shownSizes(bytes: Uint8Array): Promise<{ w: number; h: number }[]> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  return doc.getPages().map(p => { const b = p.getCropBox(), turned = ((p.getRotation().angle % 360) + 360) % 360 % 180 !== 0; return turned ? { w: b.height, h: b.width } : { w: b.width, h: b.height }; });
}

/** The area on each page named (all when none is), in points of the page as shown. Throws a plain message for a box
 *  written wrongly or one that falls off a page. */
export async function areaOnPages(bytes: Uint8Array, box: string, unit: string, pages: string): Promise<Map<number, Area>> {
  const n = box.split(/[,\s]+/).filter(Boolean).map(Number);
  if (n.length !== 4 || n.some(x => !Number.isFinite(x) || x < 0) || !n[2] || !n[3]) throw new Error('--box is x,y,width,height from the page\'s top left, for example --box 20,30,80,15');
  if (!['mm', 'pt', '%'].includes(unit)) throw new Error('--unit is mm, pt or %');
  const sizes = await shownSizes(bytes), out = new Map<number, Area>();
  for (const i of parsePages(pages, sizes.length)) {
    const s = sizes[i], [x, y, w, h] = unit === '%' ? [n[0] * s.w / 100, n[1] * s.h / 100, n[2] * s.w / 100, n[3] * s.h / 100] : unit === 'mm' ? n.map(v => v * MM) : n;
    if (x >= s.w || y >= s.h) throw new Error(`the area starts off page ${i + 1} (${Math.round(s.w / MM)} × ${Math.round(s.h / MM)} mm)`);
    out.set(i, { x, y, w: Math.min(w, s.w - x), h: Math.min(h, s.h - y) });
  }
  return out;
}
