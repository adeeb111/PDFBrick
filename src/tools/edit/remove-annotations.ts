import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

/** Removes comments, highlights, stamps and drawn marks. Form fields stay; links stay unless asked. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const v = await ctx.form('Remove comments and marks', [
    { k: 'check', id: 'links', label: 'Keep links', value: true },
    { k: 'note', text: 'Form fields are kept. Text and pictures that are part of the page are not touched.' },
  ], 'Remove');
  if (!v) return;
  const { removeAnnotations } = await import('../../core/pages-more');
  // counted first: with nothing to remove, the file is left as it was (no unsaved change, no empty Undo step)
  const cur = ctx.controller.current(id).bytes, first = await removeAnnotations(cur, !!v.links);
  if (!first.removed) { ctx.toast(t('There were no comments or marks to remove.')); return; }
  let n = first.removed;
  await ctx.controller.apply(id, { kind: 'remove-annots', label: t('Removed comments and marks'), run: async b => { if (b === cur) return first.bytes; const r = await removeAnnotations(b, !!v.links); n = r.removed; return r.bytes; } });
  ctx.toast(tn(n, 'Removed {n} comment, mark and other page notes (pop-ups, attachments, media). Undo brings them back.', 'Removed {n} comments, marks and other page notes (pop-ups, attachments, media). Undo brings them back.'));
}
