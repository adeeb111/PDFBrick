import { ask } from '../../app/form';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Form fields become part of the page: the answers stay and can no longer be changed. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { formFields } = await import('../../core/pages-tools');
  const count = (await formFields(ctx.controller.current(id).bytes)).length;
  if (!count) { ctx.toast('This file has no form fields.'); return; }
  if (!await ask(`Flatten ${count} form field${count === 1 ? '' : 's'}? The answers become part of the page and can no longer be changed (Ctrl+Z undoes it until you close the file).`)) return;
  const { flattenForms } = await import('../../core/pages-more');
  let n = 0;
  await ctx.controller.apply(id, { kind: 'flatten-forms', label: 'Flattened form fields', run: async b => { const r = await flattenForms(b); n = r.fields; return r.bytes; } });
  ctx.toast(n ? `Flattened ${n} form field${n === 1 ? '' : 's'}. Undo brings them back.` : 'This file has no form fields.');
}
