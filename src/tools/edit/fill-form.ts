import type { ToolContext } from '../types';
import type { Field } from '../../app/form';
import { requireDoc } from '../organize/_shared';

/** Fill in a PDF form: every field in one list, typed answers written into the form (it stays fillable). */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { formFields, fillForm } = await import('../../core/pages-tools');
  const fields = (await formFields(ctx.controller.current(id).bytes)).filter(f => !f.readOnly);
  if (!fields.length) { ctx.toast('This PDF has no fields to fill in. Make a fillable form makes fields from its blank lines and boxes.', 'bad'); return; }
  const shown = fields.slice(0, 150);
  const ui: Field[] = shown.map((f, i): Field => f.kind === 'check' ? { k: 'check', id: `f${i}`, label: f.name, value: !!f.value }
    : f.kind === 'text' ? (f.multiline ? { k: 'area', id: `f${i}`, label: f.name, value: f.value, rows: 3 } : { k: 'text', id: `f${i}`, label: f.name, value: f.value })
    : { k: 'select', id: `f${i}`, label: f.name, value: f.value, options: [['', '(none)'], ...f.options.map(o => [o, o] as [string, string])] });
  if (fields.length > shown.length) ui.push({ k: 'note', text: `The first ${shown.length} of ${fields.length} fields are shown. Fill in the rest in Edit.` });
  const v = await ctx.form('Fill in the form', ui, 'Fill in', 'Answers go into the form itself, so it stays fillable. Flatten forms locks them in later.');
  if (!v) return;
  const values: Record<string, string> = {};
  shown.forEach((f, i) => { const a = v[`f${i}`]; values[f.name] = f.kind === 'check' ? (a ? 'yes' : '') : String(a ?? ''); });
  let n = 0, skipped: string[] = [];
  await ctx.controller.apply(id, { kind: 'fill-form', label: 'Filled in the form', run: async b => { const r = await fillForm(b, values); n = r.changed; skipped = r.skipped; return r.bytes; } });
  const left = skipped.length ? ` Not filled, the field could not take the answer: ${skipped.slice(0, 5).join(', ')}${skipped.length > 5 ? ` and ${skipped.length - 5} more` : ''}.` : '';
  ctx.toast((n ? `Filled in ${n} field${n === 1 ? '' : 's'}. Undo takes the answers back out.` : 'Nothing changed: the answers were already there.') + left, skipped.length ? 'bad' : undefined);
}
