import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from './_shared';
import { readMarks, writeMarks } from '../_bookmarks';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const all = await readMarks(ctx.renderer, rev.bytes), marks = all.filter(m => m.page >= 0);
  const noPage = all.length - marks.length;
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
    // each part keeps the bookmarks that fall inside it, pointing at its own pages
    const inside = marks.filter(m => m.page >= c.page && m.page < end).map(m => ({ ...m, page: m.page - c.page }));
    const lift = inside.length ? Math.min(...inside.map(m => m.level)) : 0;
    let bytes = await out.save();
    if (inside.length) bytes = await writeMarks(ctx.renderer, bytes, inside.map(m => ({ ...m, level: m.level - lift })));
    const safe = c.title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || `part ${i + 1}`;
    files.push({ name: `${String(i + 1).padStart(2, '0')} ${safe}.pdf`, bytes });
  }
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-by-bookmarks.zip`);
  ctx.toast(`Split into ${files.length} files, each with its own bookmarks.${noPage ? ` ${noPage} bookmark${noPage === 1 ? '' : 's'} that open a link or action rather than a page ${noPage === 1 ? 'was' : 'were'} not used.` : ''}`);
}
