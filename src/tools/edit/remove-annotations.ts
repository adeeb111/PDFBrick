import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Removes comments, highlights, stamps and drawn marks. Form fields stay; links stay unless asked. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const v = await ctx.form('Remove comments and marks', [
    { k: 'check', id: 'links', label: 'Keep links', value: true },
    { k: 'note', text: 'Form fields are kept. Text and pictures that are part of the page are not touched.' },
  ], 'Remove');
  if (!v) return;
  const { removeAnnotations } = await import('../../core/pages-more');
  let n = 0;
  await ctx.controller.apply(id, { kind: 'remove-annots', label: 'Removed comments and marks', run: async b => { const r = await removeAnnotations(b, !!v.links); n = r.removed; return r.bytes; } });
  ctx.toast(n ? `Removed ${n} comment${n === 1 ? '' : 's'}, mark${n === 1 ? '' : 's'} and other page notes (pop-ups, attachments, media). Undo brings them back.` : 'There were no comments or marks to remove.');
}
