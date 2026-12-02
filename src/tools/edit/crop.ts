import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../app/form';

const MM = 72 / 25.4;

type Sides = { top: number; bottom: number; left: number; right: number };
/** Margins given for the page as it is shown, as margins on the page's own (unturned) sides: on a page turned 90°
 *  clockwise its shown top is its own left side. */
export function sidesInPdf(rot: number, s: Sides): Sides {
  if (rot === 90) return { left: s.top, top: s.right, right: s.bottom, bottom: s.left };
  if (rot === 180) return { left: s.right, right: s.left, top: s.bottom, bottom: s.top };
  if (rot === 270) return { right: s.top, bottom: s.right, left: s.bottom, top: s.left };
  return s;
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('Crop pages', [
    { k: 'select', id: 'mode', label: 'Crop', value: 'auto', options: [['auto', 'Trim white margins automatically'], ['manual', 'By the margins below']] },
    { k: 'number', id: 'top', label: 'Top', value: 10, min: 0, unit: 'mm' }, { k: 'number', id: 'bottom', label: 'Bottom', value: 10, min: 0, unit: 'mm' },
    { k: 'number', id: 'left', label: 'Left', value: 10, min: 0, unit: 'mm' }, { k: 'number', id: 'right', label: 'Right', value: 10, min: 0, unit: 'mm' },
    { k: 'number', id: 'pad', label: 'Space kept round the content (automatic)', value: 4, min: 0, unit: 'mm' },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total: rev.pageCount },
  ], 'Crop');
  if (!v) return;
  const pages = parsePages(String(v.pages), rev.pageCount);
  // automatic: find the drawn area of each page from its pixels (PDF space, bottom-left origin)
  const boxes = new Map<number, { l: number; b: number; r: number; t: number }>();
  if (v.mode === 'auto') await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    for (const i of pages) {
      const sc = 0.5, px = await ctx.renderer.pixels(e, doc, i, sc);
      let x1 = px.width, y1 = px.height, x2 = -1, y2 = -1;
      for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) {
        const o = (y * px.width + x) * 4;
        if (px.data[o] < 245 || px.data[o + 1] < 245 || px.data[o + 2] < 245) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; }
      }
      if (x2 >= 0) boxes.set(i, { l: x1 / sc, t: y1 / sc, r: (x2 + 1) / sc, b: (y2 + 1) / sc });
    }
  });
  const tooSmall: number[] = [];
  await ctx.controller.apply(id, {
    kind: 'crop', label: `Cropped ${pages.length} page${pages.length === 1 ? '' : 's'}`,
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      for (const i of pages) {
        const p = doc.getPage(i), mb = p.getMediaBox(), rot = ((p.getRotation().angle % 360) + 360) % 360;
        let l: number, b: number, r: number, t: number;
        if (v.mode === 'auto') {
          const bx = boxes.get(i); if (!bx) continue;
          const pad = Number(v.pad) * MM;
          // pixel box is in displayed orientation; map it back to unrotated PDF space
          const W = rot % 180 ? mb.height : mb.width, H = rot % 180 ? mb.width : mb.height;
          const d = { l: Math.max(0, bx.l - pad), t: Math.max(0, bx.t - pad), r: Math.min(W, bx.r + pad), b: Math.min(H, bx.b + pad) };
          if (rot === 0) ({ l, r } = d), (b = H - d.b), (t = H - d.t);
          else if (rot === 90) (l = d.t), (r = d.b), (b = d.l), (t = d.r);
          else if (rot === 180) (l = W - d.r), (r = W - d.l), (b = d.t), (t = d.b);
          else (l = H - d.b), (r = H - d.t), (b = W - d.r), (t = W - d.l);
          l += mb.x; r += mb.x; b += mb.y; t += mb.y;
        } else {
          const m = sidesInPdf(rot, { top: Number(v.top) * MM, bottom: Number(v.bottom) * MM, left: Number(v.left) * MM, right: Number(v.right) * MM });
          l = mb.x + m.left; r = mb.x + mb.width - m.right; b = mb.y + m.bottom; t = mb.y + mb.height - m.top;
        }
        // a page the margins would crop to nothing is left as it is and named; the others are still cropped
        if (r - l < 10 || t - b < 10) { tooSmall.push(i + 1); continue; }
        p.setCropBox(l, b, r - l, t - b);
      }
      return doc.save();
    },
  });
  ctx.toast(`Pages cropped. Nothing is deleted: Undo or a crop of 0 brings the margins back.${tooSmall.length ? ` Not cropped, the margins would leave nothing: page${tooSmall.length === 1 ? '' : 's'} ${tooSmall.slice(0, 8).join(', ')}${tooSmall.length > 8 ? '…' : ''}.` : ''}`, tooSmall.length ? 'bad' : undefined);
}
