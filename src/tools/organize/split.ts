import { splitEvery } from '../../core/ops';
import { leftOfPages } from '../../core/carry-left';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from './_shared';
import { t, tn } from '../../i18n/i18n';

/** Split by page count, by file size (to fit an email or upload limit), or at blank separator pages. */
export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx);
  const doc = ctx.controller.get(docId);
  const rev = ctx.controller.current(docId);
  if (rev.pageCount < 2) { ctx.toast(t('This file has only one page.'), 'bad'); return; }
  const v = await ctx.form('Split PDF', [
    { k: 'select', id: 'how', label: 'Split', value: 'count', options: [['count', 'Every few pages'], ['size', 'Into files under a size'], ['blank', 'At blank separator pages (left out)']] },
    /* only the box for the way chosen shows */
    { k: 'number', id: 'every', label: 'Pages per file (every few pages)', value: 1, min: 1, max: rev.pageCount - 1, maxOfFile: true, when: { id: 'how', is: ['count'] } },
    { k: 'number', id: 'mb', label: 'Largest file (under a size)', value: 10, min: 0.5, max: 500, step: 0.5, unit: 'MB', when: { id: 'how', is: ['size'] } },
  ], 'Split');
  if (!v) return;
  const M = await import('../../core/pages-more');
  let parts: Uint8Array[], kept = '';
  /* a long split shows how far it is, and can be stopped */
  const { progress, Cancelled } = await import('../../app/progress'), pg = progress(t('Splitting…'));
  const step = async (done: number, all: number) => { if (pg.signal.aborted) throw new Cancelled(); pg.set(done / all); await new Promise(r => setTimeout(r, 0)); };
  try {
  if (v.how === 'size') parts = await M.splitBySize(rev.bytes, Number(v.mb) * 1024 * 1024, step);
  else if (v.how === 'blank') {
    const { blankPages, keptMarked } = await import('./remove-blank');
    const marked: number[] = [], blank = new Set(await blankPages(ctx, rev.bytes, 0.003, 200, marked));
    if (marked.length) kept = ` ${keptMarked(marked)}`;
    if (!blank.size) { ctx.toast(t('No blank separator pages found.') + kept, 'bad'); return; }
    parts = await M.splitAt(rev.bytes, blank, step);
  } else parts = await splitEvery(rev.bytes, Number(v.every), step);
  } catch (e) { if (e instanceof Cancelled) { ctx.toast(t('Stopped. No files were made.')); return; } throw e; }
  finally { pg.done(); }
  if (parts.length < 2) { ctx.toast(v.how === 'size' ? t('The whole file is already under that size.') : t('That makes only one file.'), 'bad'); return; }
  await ctx.saveFiles(parts.map((b, i) => ({ name: `${baseName(doc.name)}-part${i + 1}.pdf`, bytes: b })), `${baseName(doc.name)}-split.zip`);
  // a single page larger than the limit cannot be split further: those files are named, not passed off as fitting
  kept += await leftOfPages(rev.bytes, doc.name);
  const max = Number(v.mb) * 1024 * 1024, over = v.how === 'size' ? parts.map((b, i) => (b.length > max ? i + 1 : 0)).filter(Boolean) : [];
  const head = tn(parts.length, 'Split into {n} file.', 'Split into {n} files.'), list = `${over.slice(0, 8).join(', ')}${over.length > 8 ? '…' : ''}`, mb = String(v.mb);
  const still = over.length === parts.length ? t('Every file is still over {mb} MB: each holds one page larger than that on its own. Compress PDF can make them smaller.', { mb })
    : over.length === 1 ? t('Part {parts} is still over {mb} MB: it holds one page larger than that on its own. Compress PDF can make them smaller.', { parts: list, mb })
    : t('Parts {parts} are still over {mb} MB: each holds one page larger than that on its own. Compress PDF can make them smaller.', { parts: list, mb });
  ctx.toast(over.length ? `${head} ${still}${kept}` : head + kept, over.length ? 'bad' : undefined);
}
