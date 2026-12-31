import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { parsePages } from '../../core/page-range';
import { Stamper } from '../_text';
import { t } from '../../i18n/i18n';

/** The places for a number, named in the chosen language (read each time, so they follow a change of language). */
export const positions = (): [string, string][] => [['bc', t('Bottom centre')], ['br', t('Bottom right')], ['bl', t('Bottom left')], ['tc', t('Top centre')], ['tr', t('Top right')], ['tl', t('Top left')]];

export function place(pos: string, w: number, h: number, margin: number, size: number) {
  const x = pos[1] === 'l' ? margin : pos[1] === 'r' ? w - margin : w / 2;
  const y = pos[0] === 't' ? margin + size / 2 : h - margin - size / 2;
  return { x, y, anchor: (pos[1] === 'l' ? 'start' : pos[1] === 'r' ? 'end' : 'middle') as 'start' | 'middle' | 'end' };
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), total = ctx.controller.current(id).pageCount;
  const v = await ctx.form('Add page numbers', [
    { k: 'select', id: 'fmt', label: 'Format', value: '{n}', options: [['{n}', '1'], ['Page {n}', 'Page 1'], ['Page {n} of {total}', 'Page 1 of 10'], ['{n} / {total}', '1 / 10'], ['- {n} -', '- 1 -']] },
    { k: 'text', id: 'custom', label: 'Or your own format ({n} = number, {total} = pages)', value: '', placeholder: 'e.g. পৃষ্ঠা {n}' },
    { k: 'select', id: 'pos', label: 'Position', value: 'bc', options: positions() },
    { k: 'number', id: 'start', label: 'First number', value: 1, min: 0, step: 1 },
    { k: 'number', id: 'size', label: 'Text size', value: 10, min: 5, max: 72, unit: 'pt' },
    { k: 'number', id: 'margin', label: 'Distance from edge', value: 28, min: 0, max: 200, unit: 'pt' },
    { k: 'color', id: 'color', label: 'Colour', value: '#16181D' },
    { k: 'pages', id: 'pages', label: 'Pages to number', value: '', total },
  ], 'Add numbers');
  if (!v) return;
  const pages = parsePages(String(v.pages), total), fmt = String(v.custom).trim() || String(v.fmt);
  await ctx.controller.apply(id, { kind: 'page-numbers', label: t('Added page numbers'), run: bytes => applyPageNumbers(bytes, v, pages, fmt) });
  ctx.toast(t('Page numbers added.'));
}

/** Used by the tool and by Workflow Studio. */
export async function applyPageNumbers(bytes: Uint8Array, v: Record<string, unknown>, pages: number[] | null, fmt: string) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      pages ??= doc.getPageIndices();
      const st = new Stamper(doc), size = Number(v.size);
      // {total} is the number the document's last page would have, the numbering carried on to the end: numbering pages
      // 2 to 5 of 10 from 2 says "of 10", not "of 5"; numbering pages 2 to 10 from 1 (a cover left out) says "of 9"
      const after = pages.length ? doc.getPageCount() - 1 - Math.max(...pages) : 0;
      const total = String(Number(v.start) + pages.length - 1 + Math.max(0, after));
      for (const [k, i] of pages.entries()) {
        const page = doc.getPage(i), { w, h } = Stamper.size(page);
        const s = fmt.replace(/\{n\}/g, () => String(Number(v.start) + k)).replace(/\{total\}/g, () => total);

        await st.draw(page, [{ s, size, color: String(v.color), ...place(String(v.pos), w, h, Number(v.margin), size) }]);
      }
      await st.finish();
      return doc.save();
}
