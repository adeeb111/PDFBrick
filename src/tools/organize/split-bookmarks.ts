import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from './_shared';
import { readMarks, writeMarks } from '../_bookmarks';
import { extractFrom } from '../../core/ops';
import { t, tn } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const all = await readMarks(ctx.renderer, rev.bytes), marks = all.filter(m => m.page >= 0);
  const noPage = all.length - marks.length;
  if (!marks.length) { ctx.toast(t('This file has no bookmarks. Add some with Edit bookmarks, or use Split PDF.'), 'bad'); return; }
  const maxLevel = Math.max(...marks.map(m => m.level));
  const v = await ctx.form('Split by bookmarks', [{ k: 'select', id: 'level', label: 'Split at', value: '0', options: Array.from({ length: maxLevel + 1 }, (_, i) => [String(i), i ? t('Level {n} bookmarks', { n: i + 1 }) : t('Top-level bookmarks')] as [string, string]) }], 'Split');
  if (!v) return;
  const level = Number(v.level);
  const chosen = marks.filter(m => m.level <= level).sort((a, b) => a.page - b.page), cuts = chosen.filter((m, i, a) => !i || m.page !== a[i - 1].page);
  /* a page can start one file only: the other bookmarks on it stay inside that file, and are said */
  const shared = chosen.length - cuts.length;
  if (cuts[0].page > 0) cuts.unshift({ title: 'Start', page: 0, level: 0 });
  const src = await PDFDocument.load(rev.bytes, { updateMetadata: false });
  const files = [];
  for (const [i, c] of cuts.entries()) {
    const end = cuts[i + 1]?.page ?? rev.pageCount;
    // the part keeps its live form, page labels, details and working links, as every other split does
    let bytes = await extractFrom(src, Array.from({ length: end - c.page }, (_, k) => c.page + k));
    // each part keeps the bookmarks that fall inside it, pointing at its own pages
    const inside = marks.filter(m => m.page >= c.page && m.page < end).map(m => ({ ...m, page: m.page - c.page }));
    const lift = inside.length ? Math.min(...inside.map(m => m.level)) : 0;
    if (inside.length) bytes = await writeMarks(ctx.renderer, bytes, inside.map(m => ({ ...m, level: m.level - lift })));
    const safe = c.title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || `part ${i + 1}`;
    files.push({ name: `${String(i + 1).padStart(2, '0')} ${safe}.pdf`, bytes });
  }
  await ctx.saveFiles(files, `${baseName(ctx.docName())}-by-bookmarks.zip`);
  ctx.toast(`${tn(files.length, 'Split into {n} file, each with its own bookmarks.', 'Split into {n} files, each with its own bookmarks.')}${noPage ? ` ${tn(noPage, '{n} bookmark that opens a link or action rather than a page was not used.', '{n} bookmarks that open a link or action rather than a page were not used.')}` : ''}${shared ? ` ${tn(shared, '{n} bookmark starts on the same page as another, so it has no file of its own.', '{n} bookmarks start on the same page as another, so they have no file of their own.')}` : ''}`);
}
