import { pushGraphicsState, popGraphicsState, concatTransformationMatrix, PDFDocument, rgb } from 'pdf-lib';
import qrcode from 'qrcode-generator';
import { displayMatrix } from '../../draw/pdf';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../app/form';
import { Stamper } from '../_text';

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
  const qr = qrcode(0, 'M'); qr.addData(String(v.text), 'Byte');
  try { qr.make(); } catch { ctx.toast(`That text is too long for a QR code (${new TextEncoder().encode(String(v.text)).length} bytes; about 2,300 fit). Use a shorter link.`, 'bad'); return; }
  const n = qr.getModuleCount(), pages = parsePages(String(v.pages), total);
  await ctx.controller.apply(id, {
    kind: 'qr', label: 'Added QR code',
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      const st = new Stamper(doc), S = Number(v.size), m = S / (n + 2);
      for (const i of pages) {
        const page = doc.getPage(i), { w, h } = Stamper.size(page), pos = String(v.pos);
        // place in displayed space, then draw in PDF space for unrotated pages (rotated pages: same corner after rotation)
        const x = pos === 'c' ? (w - S) / 2 : pos.endsWith('l') ? 24 : w - S - 24;
        const yTop = pos === 'c' ? (h - S) / 2 : pos.startsWith('t') ? 24 : h - S - 24 - (v.caption ? 12 : 0);
        // drawn in the page's displayed space (top-left origin, y down), so turned pages get it in the right corner
        page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...displayMatrix(page)));
        page.drawRectangle({ x, y: yTop, width: S, height: S, color: rgb(1, 1, 1) });
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c))
          page.drawRectangle({ x: x + (c + 1) * m, y: yTop + (r + 1) * m, width: m + 0.05, height: m + 0.05, color: rgb(0, 0, 0) });
        page.pushOperators(popGraphicsState());
        if (v.caption) await st.draw(page, [{ s: String(v.caption), x: x + S / 2, y: yTop + S + 8, size: 8, color: '#16181D', anchor: 'middle' }]);
      }
      await st.finish();
      return doc.save();
    },
  });
  ctx.toast('QR code added.');
}
