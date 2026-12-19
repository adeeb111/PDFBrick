import { ask } from '../../app/form';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

/** Form fields become part of the page: the answers stay and can no longer be changed. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { formFields } = await import('../../core/pages-tools');
  const count = (await formFields(ctx.controller.current(id).bytes)).length;
  if (!count) { ctx.toast(t('This file has no form fields.')); return; }
  if (!await ask(tn(count, 'Flatten {n} form field? The answers become part of the page and can no longer be changed (Ctrl+Z undoes it until you close the file).', 'Flatten {n} form fields? The answers become part of the page and can no longer be changed (Ctrl+Z undoes it until you close the file).'))) return;
  const { flattenForms } = await import('../../core/pages-more');
  let n = 0, left: string[] = [];
  await ctx.controller.apply(id, { kind: 'flatten-forms', label: t('Flattened form fields'), run: async b => { const r = await flattenForms(b); n = r.fields; left = r.left; return r.bytes; } });
  ctx.toast(n ? tn(n, 'Flattened {n} form field. Undo brings them back.', 'Flattened {n} form fields. Undo brings them back.') : t('This file has no form fields.'));
  if (left.length) ctx.toast(tn(left.length, '{n} field was left as it is: no font here can write its answer ({names}).', '{n} fields were left as they are: no font here can write their answers ({names}).', { names: left.slice(0, 5).join(', ') }), 'bad');
}
