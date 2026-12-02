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
    const { blankPages } = await import('./remove-blank');
    const blank = new Set(await blankPages(ctx, rev.bytes, 0.003, 200));
    if (!blank.size) { ctx.toast('No blank separator pages found.', 'bad'); return; }
    parts = await M.splitAt(rev.bytes, blank);
  } else parts = await splitEvery(rev.bytes, Number(v.every));
  if (parts.length < 2) { ctx.toast(v.how === 'size' ? 'The whole file is already under that size.' : 'That makes only one file.', 'bad'); return; }
  await ctx.saveFiles(parts.map((b, i) => ({ name: `${baseName(doc.name)}-part${i + 1}.pdf`, bytes: b })), `${baseName(doc.name)}-split.zip`);
  // a single page larger than the limit cannot be split further: those files are named, not passed off as fitting
  const max = Number(v.mb) * 1024 * 1024, over = v.how === 'size' ? parts.map((b, i) => (b.length > max ? i + 1 : 0)).filter(Boolean) : [];
  ctx.toast(over.length ? `Split into ${parts.length} files. ${over.length === parts.length ? 'Every file is' : `Part${over.length === 1 ? '' : 's'} ${over.slice(0, 8).join(', ')}${over.length > 8 ? '…' : ''} ${over.length === 1 ? 'is' : 'are'}`} still over ${v.mb} MB: ${over.length === 1 ? 'it holds' : 'each holds'} one page larger than that on its own. Compress PDF can make them smaller.` : `Split into ${parts.length} files.`, over.length ? 'bad' : undefined);
}
