import { splitEvery } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from './_shared';

/** Split by page count, by file size (to fit an email or upload limit), or at blank separator pages. */
export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx);
  const doc = ctx.controller.get(docId);
  const rev = ctx.controller.current(docId);
  if (rev.pageCount < 2) { ctx.toast('This file has only one page.', 'bad'); return; }
  const v = await ctx.form('Split PDF', [
    { k: 'select', id: 'how', label: 'Split', value: 'count', options: [['count', 'Every few pages'], ['size', 'Into files under a size'], ['blank', 'At blank separator pages (left out)']] },
    { k: 'number', id: 'every', label: 'Pages per file (every few pages)', value: 1, min: 1, max: rev.pageCount - 1 },
    { k: 'number', id: 'mb', label: 'Largest file (under a size)', value: 10, min: 0.5, max: 500, step: 0.5, unit: 'MB' },
  ], 'Split');
  if (!v) return;
  const M = await import('../../core/pages-more');
  let parts: Uint8Array[];
  if (v.how === 'size') parts = await M.splitBySize(rev.bytes, Number(v.mb) * 1024 * 1024);
  else if (v.how === 'blank') {
    const blank = new Set<number>();
    await ctx.renderer.withDoc(rev.bytes, async (e, d) => {
      for (let i = 0; i < rev.pageCount; i++) {
        const px = await ctx.renderer.pixels(e, d, i, 0.4);
        let dark = 0; const n = px.width * px.height;
        for (let k = 0; k < n; k++) { const o = k * 4; if ((px.data[o] + px.data[o + 1] + px.data[o + 2]) / 3 < 200) dark++; }
        if (dark / n < 0.003) blank.add(i);
      }
    });
    if (!blank.size) { ctx.toast('No blank separator pages found.', 'bad'); return; }
    parts = await M.splitAt(rev.bytes, blank);
  } else parts = await splitEvery(rev.bytes, Number(v.every));
  if (parts.length < 2) { ctx.toast(v.how === 'size' ? 'The whole file is already under that size.' : 'That makes only one file.', 'bad'); return; }
  await ctx.saveFiles(parts.map((b, i) => ({ name: `${baseName(doc.name)}-part${i + 1}.pdf`, bytes: b })), `${baseName(doc.name)}-split.zip`);
  ctx.toast(`Split into ${parts.length} files.`);
}
