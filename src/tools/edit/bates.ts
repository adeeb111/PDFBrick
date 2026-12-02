import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { Stamper } from '../_text';
import { positions, place } from './page-numbers';
import { t, tn } from '../../i18n/i18n';

/** Bates numbering runs across every open file, in tab order, like a legal production set. */
export async function run(ctx: ToolContext) {
  const open = ctx.controller.list();
  if (!open.length) { ctx.toast(t('Open the PDFs to number first.'), 'bad'); return; }
  const v = await ctx.form('Bates numbering', [
    { k: 'note', text: open.length > 1 ? t('Numbers run across the ticked files, in tab order.') : t('Numbers run through this file.') },
    ...(open.length > 1 ? open.map((d, i) => ({ k: 'check' as const, id: `f${i}`, label: d.name, value: true })) : []),
    { k: 'text', id: 'prefix', label: 'Prefix', value: 'ABC' },
    { k: 'number', id: 'start', label: 'First number', value: 1, min: 0, step: 1 },
    { k: 'number', id: 'digits', label: 'Digits', value: 6, min: 1, max: 12, step: 1 },
    { k: 'text', id: 'suffix', label: 'Suffix', value: '' },
    { k: 'select', id: 'pos', label: 'Position', value: 'br', options: positions() },
    { k: 'number', id: 'size', label: 'Text size', value: 9, min: 5, max: 36, unit: 'pt' },
    { k: 'number', id: 'margin', label: 'Distance from the edge', value: 20, min: 4, max: 144, unit: 'pt' },
    { k: 'color', id: 'color', label: 'Colour', value: '#16181D' },
  ], 'Number files');
  if (!v) return;
  const docs = open.length > 1 ? open.filter((_, i) => v[`f${i}`]) : open;
  if (!docs.length) { ctx.toast(t('No files were ticked, so nothing was numbered.')); return; }
  let n = Number(v.start);
  const done: string[] = [];
  try {
  for (const d of docs) {
    const first = n;
    n += ctx.controller.current(d.id).pageCount;
    await ctx.controller.apply(d.id, {
      kind: 'bates', label: t('Bates numbers'),
      async run(bytes) {
        const doc = await PDFDocument.load(bytes, { updateMetadata: false });
        const st = new Stamper(doc), size = Number(v.size);
        for (let i = 0; i < doc.getPageCount(); i++) {
          const page = doc.getPage(i), { w, h } = Stamper.size(page);
          const s = `${v.prefix}${String(first + i).padStart(Number(v.digits), '0')}${v.suffix}`;
          await st.draw(page, [{ s, size, color: String(v.color), ...place(String(v.pos), w, h, Number(v.margin), size) }]);
        }
        await st.finish();
        return doc.save();
      },
    });
    done.push(d.id);
  }
  } catch (e) {
    // all or nothing: a set with a gap in its numbers is worse than none
    for (const id of done) ctx.controller.undo(id);
    throw new Error(t('Bates numbering stopped and was taken back off every file: {why}', { why: (e as Error).message }));
  }
  ctx.toast(tn(docs.length, 'Numbered {pages} pages across {n} file. Save each file to keep it.', 'Numbered {pages} pages across {n} files. Save each file to keep it.', { pages: n - Number(v.start) }));
}
