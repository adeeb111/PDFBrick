import { PDFDocument, rgb } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from './_shared';

const SHEETS: Record<string, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792], a3: [841.89, 1190.55] };

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const v = await ctx.form('Pages per sheet', [
    { k: 'select', id: 'n', label: 'Pages on each sheet', value: '2', options: [['2', '2'], ['4', '4'], ['6', '6'], ['8', '8'], ['9', '9'], ['16', '16']] },
    { k: 'select', id: 'paper', label: 'Paper', value: 'a4', options: [['a4', 'A4'], ['letter', 'Letter'], ['a3', 'A3']] },
    { k: 'select', id: 'order', label: 'Order', value: 'row', options: [['row', 'Across, then down'], ['col', 'Down, then across']] },
    { k: 'number', id: 'margin', label: 'Margin', value: 18, min: 0, max: 72, unit: 'pt' },
    { k: 'check', id: 'border', label: 'Thin border round each page', value: true },
  ], 'Make new file');
  if (!v) return;
  const n = Number(v.n), cols = n === 2 ? 2 : n === 6 || n === 8 ? (n === 6 ? 3 : 4) : Math.sqrt(n), rows = n / cols;
  // an empty page cannot be placed as it is: it gets an empty content stream first
  const { fillEmpty } = await import('../../core/pages-more');
  const src = fillEmpty(await PDFDocument.load(ctx.controller.current(id).bytes, { updateMetadata: false }));
  const out = await PDFDocument.create();
  const pages = await out.embedPages(src.getPages());
  let [W, H] = SHEETS[String(v.paper)];
  if (cols > rows) [W, H] = [H, W]; /* landscape for 2 and 8 up */
  const m = Number(v.margin), cw = (W - m * (cols + 1)) / cols, ch = (H - m * (rows + 1)) / rows;
  for (let s = 0; s < pages.length; s += n) {
    const sheet = out.addPage([W, H]);
    for (let k = 0; k < n && s + k < pages.length; k++) {
      const ep = pages[s + k], r = v.order === 'row' ? Math.floor(k / cols) : k % rows, c = v.order === 'row' ? k % cols : Math.floor(k / rows);
      const sc = Math.min(cw / ep.width, ch / ep.height), w = ep.width * sc, h = ep.height * sc;
      const x = m + c * (cw + m) + (cw - w) / 2, y = H - (m + r * (ch + m)) - ch + (ch - h) / 2;
      sheet.drawPage(ep, { x, y, xScale: sc, yScale: sc });
      if (v.border) sheet.drawRectangle({ x, y, width: w, height: h, borderColor: rgb(0.75, 0.77, 0.8), borderWidth: 0.5 });
    }
  }
  await ctx.openAsNew(`${baseName(ctx.docName())}-${n}up.pdf`, await out.save());
  ctx.toast(`Made a ${n}-up file. It opened as a new tab.`);
}
