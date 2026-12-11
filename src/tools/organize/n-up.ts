import { PDFDocument, rgb } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from './_shared';
import { t } from '../../i18n/i18n';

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
  // each page as it shows on screen (turned, cropped), with its form answers and printed comments
  const { readyToPlace, embedShown, drawShown, placeLinks } = await import('../../core/place');
  const src = readyToPlace(await PDFDocument.load(ctx.controller.current(id).bytes, { updateMetadata: false }));
  const out = await PDFDocument.create();
  const pages = await embedShown(out, src.getPages());
  let [W, H] = SHEETS[String(v.paper)];
  if (cols > rows) [W, H] = [H, W]; /* landscape for 2 and 8 up */
  const m = Number(v.margin), cw = (W - m * (cols + 1)) / cols, ch = (H - m * (rows + 1)) / rows;
  // links are placed once every sheet exists, so a link can open a later sheet
  const placed: (() => void)[] = [];
  for (let s = 0; s < pages.length; s += n) {
    const sheet = out.addPage([W, H]);
    for (let k = 0; k < n && s + k < pages.length; k++) {
      const ep = pages[s + k], r = v.order === 'row' ? Math.floor(k / cols) : k % rows, c = v.order === 'row' ? k % cols : Math.floor(k / rows);
      const sc = Math.min(cw / ep.w, ch / ep.h), w = ep.w * sc, h = ep.h * sc;
      const x = m + c * (cw + m) + (cw - w) / 2, y = H - (m + r * (ch + m)) - ch + (ch - h) / 2;
      drawShown(sheet, ep, x, y, sc);
      placed.push(() => placeLinks(out, sheet, ep, x, y, sc, i => out.getPage(Math.floor(i / n))?.ref, src.getPages()));
      if (v.border) sheet.drawRectangle({ x, y, width: w, height: h, borderColor: rgb(0.75, 0.77, 0.8), borderWidth: 0.5 });
    }
  }
  placed.forEach(f => f());
  // bookmarks open the sheet their page is on, and the file keeps its title, author, subject and keywords
  const { readOutline, moveOutline, writeOutline } = await import('../../core/carry');
  const marks = moveOutline(readOutline(src), i => Math.floor(i / n), false);
  if (marks.length) writeOutline(out, marks);
  const ti = src.getTitle(), au = src.getAuthor(), su = src.getSubject(), kw = src.getKeywords();
  if (ti) out.setTitle(ti);
  if (au) out.setAuthor(au);
  if (su) out.setSubject(su);
  if (kw) out.setKeywords([kw]);
  await ctx.openAsNew(`${baseName(ctx.docName())}-${n}up.pdf`, await out.save());
  ctx.toast(t('Made a {n}-up file. It opened as a new tab.', { n }));
}
