import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from './_shared';
import { readMarks } from '../_bookmarks';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const marks = (await readMarks(ctx.renderer, rev.bytes)).filter(m => m.page >= 0);
  if (!marks.length) { ctx.toast('This file has no bookmarks. Add some with Edit bookmarks, or use Split PDF.', 'bad'); return; }
  const maxLevel = Math.max(...marks.map(m => m.level));
  const v = await ctx.form('Split by bookmarks', [{ k: 'select', id: 'level', label: 'Split at', value: '0', options: Array.from({ length: maxLevel + 1 }, (_, i) => [String(i), i ? `Level ${i + 1} bookmarks` : 'Top-level bookmarks'] as [string, string]) }], 'Split');
  if (!v) return;
  const level = Number(v.level);
  const cuts = marks.filter(m => m.level <= level).sort((a, b) => a.page - b.page).filter((m, i, a) => !i || m.page !== a[i - 1].page);
  if (cuts[0].page > 0) cuts.unshift({ title: 'Start', page: 0, level: 0 });
  const src = await PDFDocument.load(rev.bytes, { updateMetadata: false });
  const files = [];
  for (const [i, c] of cuts.entries()) {
    const end = cuts[i + 1]?.page ?? rev.pageCount;
    const out = await PDFDocument.create();
    (await out.copyPages(src, Array.from({ length: end - c.page }, (_, k) => c.page + k))).forEach(p => out.addPage(p));
    const safe = c.title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || `part ${i + 1}`;
    files.push({ name: `${String(i + 1).padStart(2, '0')} ${safe}.pdf`, bytes: await out.save() });
  }
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-by-bookmarks.zip`);
  ctx.toast(`Split into ${files.length} files.`);
}
