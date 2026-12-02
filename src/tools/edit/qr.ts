import { pushGraphicsState, popGraphicsState, concatTransformationMatrix, PDFDocument, rgb } from 'pdf-lib';
import { qrFor, drawQrModules, QUIET, MIN_MODULE } from './qr-code';
import { displayMatrix } from '../../draw/pdf';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../app/form';
import { Stamper } from '../_text';
import { t } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), total = ctx.controller.current(id).pageCount;
  const v = await ctx.form('Add QR code', [
    { k: 'text', id: 'text', label: 'Link or text', value: '', placeholder: 'https://…', required: true },
    { k: 'number', id: 'size', label: 'Size', value: 72, min: 24, max: 400, unit: 'pt' },
    { k: 'select', id: 'pos', label: 'Position', value: 'br', options: [['br', 'Bottom right'], ['bl', 'Bottom left'], ['tr', 'Top right'], ['tl', 'Top left'], ['c', 'Centre']] },
    { k: 'text', id: 'caption', label: 'Caption under the code (optional)', value: '' },
    { k: 'pages', id: 'pages', label: 'Pages', value: String(ctx.currentPage + 1), total },
  ], 'Add QR code');
  if (!v) return;
  let qr: ReturnType<typeof qrFor>;
  try { qr = qrFor(String(v.text)); } catch { ctx.toast(t('That text is too long for a QR code ({n} bytes; about 2,300 fit). Use a shorter link.', { n: new TextEncoder().encode(String(v.text)).length }), 'bad'); return; }
  const n = qr.getModuleCount(), pages = parsePages(String(v.pages), total);
  // the white square leaves the 4-module quiet zone readers need; modules under about 0.3 mm are too small for a
  // phone camera, so a long text makes the code bigger than asked (and says so)
  const least = Math.ceil((n + 2 * QUIET) * MIN_MODULE), S = Math.min(400, Math.max(Number(v.size), least)), m = S / (n + 2 * QUIET);
  await ctx.controller.apply(id, {
    kind: 'qr', label: t('Added QR code'),
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      const st = new Stamper(doc);
      for (const i of pages) {
        const page = doc.getPage(i), { w, h } = Stamper.size(page), pos = String(v.pos);
        // place in displayed space, then draw in PDF space for unrotated pages (rotated pages: same corner after rotation)
        const x = pos === 'c' ? (w - S) / 2 : pos.endsWith('l') ? 24 : w - S - 24;
        const yTop = pos === 'c' ? (h - S) / 2 : pos.startsWith('t') ? 24 : h - S - 24 - (v.caption ? 12 : 0);
        // drawn in the page's displayed space (top-left origin, y down), so turned pages get it in the right corner
        page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...displayMatrix(page)));
        page.drawRectangle({ x, y: yTop, width: S, height: S, color: rgb(1, 1, 1) });
        drawQrModules(page, qr, x + QUIET * m, yTop + QUIET * m, m);
        page.pushOperators(popGraphicsState());
        if (v.caption) await st.draw(page, [{ s: String(v.caption), x: x + S / 2, y: yTop + S + 8, size: 8, color: '#16181D', anchor: 'middle' }]);
      }
      await st.finish();
      return doc.save();
    },
  });
  ctx.toast(S > Number(v.size) ? t('QR code added, {n} pt wide: smaller, its dots would be too fine for phone cameras to read.', { n: S }) : t('QR code added.'));
}
