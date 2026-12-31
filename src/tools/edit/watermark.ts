import { pngOrJpeg } from '../../core/photo';
import { PHOTO_ACCEPT } from '../../formats/registry';
import { drawPhoto } from '../../core/pages-more';
import { jpegOrientation, stripJpegMeta, turnsSideways } from '../../formats/photo-meta';
import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../core/page-range';
import { Stamper } from '../_text';
import { shownMatrix } from '../../draw/pdf';
import { userUnit } from '../../core/page-size';
import { t, tn } from '../../i18n/i18n';
import { watermarkPlaces } from '../choices';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), total = ctx.controller.current(id).pageCount;
  const v = await ctx.form('Add watermark', [
    { k: 'select', id: 'kind', label: 'Watermark', value: 'text', options: [['text', 'Text'], ['image', 'Picture (logo or stamp)']] },
    { k: 'text', id: 'text', label: 'Text', value: 'CONFIDENTIAL', placeholder: 'Any language works' },
    { k: 'number', id: 'size', label: 'Text size', value: 60, min: 6, max: 300, unit: 'pt' },
    { k: 'color', id: 'color', label: 'Colour', value: '#E5484D' },
    { k: 'range', id: 'opacity', label: 'Opacity', value: 25, min: 5, max: 100, unit: '%' },
    { k: 'select', id: 'layout', label: 'Placement', value: 'diagonal', options: watermarkPlaces() },
    { k: 'pages', id: 'pages', label: 'Pages', value: '', total },
  ], 'Add watermark');
  if (!v) return;
  if (v.kind === 'text' && !String(v.text ?? '').trim()) { ctx.toast(t('Type the watermark text first.'), 'bad'); return; }
  let pic: Uint8Array | null = null, picName = '';
  if (v.kind === 'image') { const f = (await ctx.pickFiles(PHOTO_ACCEPT, false))[0]; if (!f) return; try { pic = await pngOrJpeg(f.bytes); } catch (e) { ctx.toast(`${f.name}: ${(e as Error).message}`, 'bad'); return; } picName = f.name; }
  const pages = parsePages(String(v.pages), total);
  await ctx.controller.apply(id, { kind: 'watermark', label: tn(pages.length, 'Watermark on {n} page', 'Watermark on {n} pages'), run: bytes => applyWatermark(bytes, v, pages, pic, picName) });
  ctx.toast(t('Watermark added. Undo takes it away.'));
}

/** A PNG by its first bytes; the name decides only when the bytes say neither PNG nor JPEG. */
export function isPng(pic: Uint8Array, name: string) {
  if (pic[0] === 0x89 && pic[1] === 0x50 && pic[2] === 0x4e && pic[3] === 0x47) return true;
  if (pic[0] === 0xff && pic[1] === 0xd8) return false;
  return /\.png$/i.test(name);
}

/** Used by the tool and by Workflow Studio. */
export async function applyWatermark(bytes: Uint8Array, v: Record<string, unknown>, pages: number[] | null, pic: Uint8Array | null = null, picName = '') {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      pages ??= doc.getPageIndices();
      const st = new Stamper(doc), op = Number(v.opacity) / 100, wanted = Number(v.size);
      const img = pic ? (isPng(pic, picName) ? await doc.embedPng(pic) : await doc.embedJpg(stripJpegMeta(pic))) : null;
      /* (a photo stands as its orientation says) */
      const way = pic && img && !isPng(pic, picName) ? jpegOrientation(pic) : 1, iwide = img ? (turnsSideways(way) ? img.height : img.width) : 0, ihigh = img ? (turnsSideways(way) ? img.width : img.height) : 0;
      for (const i of pages) {
        const page = doc.getPage(i), { w, h } = Stamper.size(page);
        if (img) {
          const k = Math.min((w * 0.5) / iwide, (h * 0.5) / ihigh), iw = iwide * k, ih = ihigh * k;
          // placed on the page as it is shown (y down from the top, turned pages included): the picture's bottom-left
          // corner is taken to PDF space and the picture turned with the page, so it stands upright on screen; `turn`
          // turns it further, anticlockwise as seen (pdf-lib turns about that corner)
          const angle = ((page.getRotation().angle % 360) + 360) % 360, [ma, mb, mc, md, me, mf] = shownMatrix(page), u = userUnit(page);
          const put = (x: number, bottom: number, width: number, height: number, turn = 0) =>
            drawPhoto(page, img, way, { x: x * ma + bottom * mc + me, y: x * mb + bottom * md + mf, width: width / u, height: height / u, opacity: op, angle: angle + turn });
          if (v.layout === 'tile') {
            // smaller copies in rows across the page
            const t = Math.min((w * 0.22) / iwide, (h * 0.22) / ihigh), tw = iwide * t, th = ihigh * t, gx = tw * 0.6, gy = th * 0.8;
            for (let y = gy / 2; y < h; y += th + gy) for (let x = gx / 2; x < w; x += tw + gx) put(x, y + th, tw, th);
          } else if (v.layout === 'diagonal') {
            // along the shown page's diagonal, about its centre
            const a = Math.atan2(h, w), cx = w / 2, cy = h / 2;
            put(cx - (iw / 2) * Math.cos(a) + (ih / 2) * Math.sin(a), cy + (iw / 2) * Math.sin(a) + (ih / 2) * Math.cos(a), iw, ih, (a * 180) / Math.PI);
          } else put((w - iw) / 2, v.layout === 'top' ? 30 + ih : v.layout === 'bottom' ? h - 30 : (h + ih) / 2, iw, ih);
          continue;
        }
        /* (as large as asked, or as the page takes: the first and last letters stay on it) */
        const a = v.layout === 'diagonal' ? Math.atan2(h, w) : 0, long = v.layout === 'tile' ? 0 : await st.width(String(v.text), wanted, true), tall = wanted * 0.8;
        const size = wanted * Math.min(1, (w * 0.96) / (long * Math.cos(a) + tall * Math.sin(a) || 1), (h * 0.96) / (long * Math.sin(a) + tall * Math.cos(a) || 1));
        const base = { s: String(v.text), size, color: String(v.color), opacity: op, anchor: 'middle' as const, bold: true };
        if (v.layout === 'tile') {
          const stamps = [];
          for (let y = size * 1.5; y < h; y += size * 4) for (let x = (y / (size * 4)) % 2 ? w / 4 : w / 2; x < w + w / 4; x += w / 2) stamps.push({ ...base, x, y, rotate: -30, size: size * 0.6 });
          await st.draw(page, stamps);
        } else {
          const y = v.layout === 'top' ? size : v.layout === 'bottom' ? h - size * 0.6 : h / 2;
          await st.draw(page, [{ ...base, x: w / 2, y, rotate: v.layout === 'diagonal' ? -Math.atan2(h, w) * 180 / Math.PI : 0 }]);
        }
      }
      await st.finish();
      return doc.save();
}
