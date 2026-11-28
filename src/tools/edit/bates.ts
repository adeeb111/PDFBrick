import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { Stamper } from '../_text';
import { POSITIONS, place } from './page-numbers';

/** Bates numbering runs across every open file, in tab order, like a legal production set. */
export async function run(ctx: ToolContext) {
  const docs = ctx.controller.list();
  if (!docs.length) { ctx.toast('Open the PDFs to number first.', 'bad'); return; }
  const v = await ctx.form('Bates numbering', [
    { k: 'note', text: `Numbers run across all ${docs.length} open file${docs.length === 1 ? '' : 's'} in tab order.` },
    { k: 'text', id: 'prefix', label: 'Prefix', value: 'ABC' },
    { k: 'number', id: 'start', label: 'First number', value: 1, min: 0, step: 1 },
    { k: 'number', id: 'digits', label: 'Digits', value: 6, min: 1, max: 12, step: 1 },
    { k: 'text', id: 'suffix', label: 'Suffix', value: '' },
    { k: 'select', id: 'pos', label: 'Position', value: 'br', options: POSITIONS },
    { k: 'number', id: 'size', label: 'Text size', value: 9, min: 5, max: 36, unit: 'pt' },
  ], 'Number files');
  if (!v) return;
  let n = Number(v.start);
  for (const d of docs) {
    const first = n;
    n += ctx.controller.current(d.id).pageCount;
    await ctx.controller.apply(d.id, {
      kind: 'bates', label: 'Bates numbers',
      async run(bytes) {
        const doc = await PDFDocument.load(bytes, { updateMetadata: false });
        const st = new Stamper(doc), size = Number(v.size);
        for (let i = 0; i < doc.getPageCount(); i++) {
          const page = doc.getPage(i), { w, h } = Stamper.size(page);
          const s = `${v.prefix}${String(first + i).padStart(Number(v.digits), '0')}${v.suffix}`;
          await st.draw(page, [{ s, size, color: '#16181D', ...place(String(v.pos), w, h, 20, size) }]);
        }
        await st.finish();
        return doc.save();
      },
    });
  }
  ctx.toast(`Numbered ${n - Number(v.start)} pages across ${docs.length} file${docs.length === 1 ? '' : 's'}. Save each file to keep it.`);
}
