import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Form fields become part of the page: the answers stay and can no longer be changed. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { flattenForms } = await import('../../core/pages-more');
  let n = 0;
  await ctx.controller.apply(id, { kind: 'flatten-forms', label: 'Flattened form fields', run: async b => { const r = await flattenForms(b); n = r.fields; return r.bytes; } });
  ctx.toast(n ? `Flattened ${n} form field${n === 1 ? '' : 's'}. Undo brings them back.` : 'This file has no form fields.');
}
