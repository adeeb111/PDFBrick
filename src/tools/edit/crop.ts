import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../app/form';
import { shownToPdf } from '../../core/pages-tools';
import { t, tn } from '../../i18n/i18n';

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
    { k: 'select', id: 'mode', label: 'Crop', value: 'auto', options: [['auto', 'Trim white margins automatically'], ['manual', 'By the margins below'], ['box', 'To the area below']] },
    { k: 'text', id: 'box', label: 'Area: x,y,width,height from the top left', value: '' },
    { k: 'select', id: 'unit', label: 'Unit of the area', value: 'mm', options: [['mm', 'mm'], ['pt', 'pt'], ['%', '%']] },
    { k: 'number', id: 'top', label: 'Top', value: 10, min: 0, unit: 'mm' }, { k: 'number', id: 'bottom', label: 'Bottom', value: 10, min: 0, unit: 'mm' },
    { k: 'number', id: 'left', label: 'Left', value: 10, min: 0, unit: 'mm' }, { k: 'number', id: 'right', label: 'Right', value: 10, min: 0, unit: 'mm' },
    { k: 'number', id: 'pad', label: 'Space kept round the content (automatic)', value: 4, min: 0, unit: 'mm' },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total: rev.pageCount },
  ], 'Crop');
  if (!v) return;
  /* (an area: the same box on each page named, in the page as shown, set by the engine Crop's ink trim uses) */
  if (v.mode === 'box' || String(v.box ?? '').trim()) {
    const [{ areaOnPages }, { cropTo }] = await Promise.all([import('../../core/area'), import('../../core/pages-tools')]);
    let areas: Awaited<ReturnType<typeof areaOnPages>>;
    try { areas = await areaOnPages(rev.bytes, String(v.box ?? ''), String(v.unit ?? 'mm'), String(v.pages ?? '')); } catch (e) { ctx.toast((e as Error).message, 'bad'); return; }
    const boxes = Array.from({ length: rev.pageCount }, (_, i) => areas.get(i) ?? null);
    let n = 0;
    await ctx.controller.apply(id, { kind: 'crop', label: tn(areas.size, 'Cropped {n} page', 'Cropped {n} pages'), async run(bytes) { const r = await cropTo(bytes, boxes, 0); n = r.cropped; return r.bytes; } });
    ctx.toast(n ? tn(n, 'Cropped {n} page to the area.', 'Cropped {n} pages to the area.') : t('No page was cropped.'), n ? undefined : 'bad');
    return;
  }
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
  let cropped = 0;
  await ctx.controller.apply(id, {
    kind: 'crop', label: tn(pages.length, 'Cropped {n} page', 'Cropped {n} pages'),
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      for (const i of pages) {
        // margins are for the page as shown, which is its crop box: measured from there, a cropped page is never un-cropped
        const p = doc.getPage(i), mb = p.getCropBox(), rot = ((p.getRotation().angle % 360) + 360) % 360;
        let l: number, b: number, r: number, t: number;
        if (v.mode === 'auto') {
          const bx = boxes.get(i); if (!bx) continue;
          const pad = Number(v.pad) * MM;
          // the pixel box is in the page as shown, which is its crop box (not always at 0,0), turned
          const cb = p.getCropBox(), W = rot % 180 ? cb.height : cb.width, H = rot % 180 ? cb.width : cb.height;
          const d = { l: Math.max(0, bx.l - pad), t: Math.max(0, bx.t - pad), r: Math.min(W, bx.r + pad), b: Math.min(H, bx.b + pad) };
          const box = shownToPdf(cb, rot, d.l, d.t, d.r - d.l, d.b - d.t);
          l = box.x; b = box.y; r = box.x + box.width; t = box.y + box.height;
        } else {
          const m = sidesInPdf(rot, { top: Number(v.top) * MM, bottom: Number(v.bottom) * MM, left: Number(v.left) * MM, right: Number(v.right) * MM });
          l = mb.x + m.left; r = mb.x + mb.width - m.right; b = mb.y + m.bottom; t = mb.y + mb.height - m.top;
        }
        // a page the margins would crop to nothing is left as it is and named; the others are still cropped
        if (r - l < 10 || t - b < 10) { tooSmall.push(i + 1); continue; }
        p.setCropBox(l, b, r - l, t - b);
        cropped++;
      }
      return doc.save();
    },
  });
  // nothing was cropped (blank pages, margins too large): the controller kept no change, and the toast says so
  const small = `${tooSmall.slice(0, 8).join(', ')}${tooSmall.length > 8 ? '…' : ''}`;
  if (!cropped) { ctx.toast(`${t('No page was cropped.')} ${tooSmall.length ? tn(tooSmall.length, 'The margins would leave nothing on page {pages}.', 'The margins would leave nothing on pages {pages}.', { pages: small }) : t('Automatic crop found nothing printed on the pages.')}`, 'bad'); return; }
  ctx.toast(`${t('Pages cropped. Nothing is deleted: Undo or a crop of 0 brings the margins back.')}${tooSmall.length ? ` ${tn(tooSmall.length, 'Not cropped, the margins would leave nothing: page {pages}.', 'Not cropped, the margins would leave nothing: pages {pages}.', { pages: small })}` : ''}`, tooSmall.length ? 'bad' : undefined);
}
