/* Form answers in and out: a form's answers saved as JSON, CSV, XFDF or FDF, or answers from such a file put into the
   form. An XFA form is handled too: a static one is filled like any form (its XFA part taken out so every reader shows
   the answers); a dynamic one, which only Acrobat fills, can still have the answers it holds saved. */
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), bytes = ctx.controller.current(id).bytes;
  const { formFields, fillForm } = await import('../../core/pages-tools');
  const M = await import('../../forms/model'), X = await import('../../forms/xfa'), D = await import('../../forms/data');
  const doc = await M.load(bytes), kind = X.xfaKind(doc), fields = await formFields(bytes);
  if (!fields.length && kind !== 'dynamic') { ctx.toast(t('This PDF has no form fields. Form Studio adds them.'), 'bad'); return; }
  const dynamic = kind === 'dynamic';
  const v = await ctx.form(t('Form answers in and out'), [
    ...(kind !== 'none' ? [{ k: 'note' as const, text: dynamic ? t('A dynamic XFA form: only Adobe Acrobat and Reader can fill it in. Its answers can be saved.') : t('An XFA form with ordinary fields under it: it is filled like any form.') }] : []),
    { k: 'select', id: 'what', label: t('Do'), value: 'save', options: dynamic ? [['save', t('Save its answers')]] : [['save', t('Save its answers')], ['load', t('Put answers from a file into it')]] },
    { k: 'select', id: 'as', label: t('Save as'), value: 'json', options: [['json', 'JSON'], ['csv', t('CSV (Excel)')], ['xfdf', 'XFDF'], ...(dynamic ? [] : [['fdf', 'FDF'] as [string, string]])] },
    /* (with no window the answers can be given as they are, without a file: a script, an AI app's fill_form) */
    ...(ctx.unattended && !dynamic ? [{ k: 'text' as const, id: 'answers', label: t('Answers to put in, as JSON: {example}', { example: '{"Name":"Ann Lee"}' }), value: '' }] : []),
  ], t('Go'));
  if (!v) return;
  const stem = baseName(ctx.docName()), name = ctx.docName();
  const typed = String(v.answers ?? '').trim();
  if (v.what === 'save' && !typed) {
    let held: Record<string, string> = {};
    if (dynamic) { try { held = X.xfaAnswers(doc); } catch (e) { ctx.toast(t('{name} could not be read: {reason}', { name, reason: (e as Error).message }), 'bad'); return; } }
    const answers = dynamic ? held : Object.fromEntries(fields.map(f => [f.name, f.value]));
    if (!Object.values(answers).some(a => a.trim())) { ctx.toast(t('The form holds no answers yet.'), 'bad'); return; }
    const as = String(v.as), text = as === 'json' ? D.toJson(answers) : as === 'csv' ? D.toCsv([answers]) : as === 'fdf' ? X.toFdf(answers, name, Object.fromEntries(fields.map(f => [f.name, { kind: f.kind, on: f.on, multi: f.kind === 'choice' && f.value.includes('\n') }]))) : D.toXfdf(answers, name, fields.filter(f => f.kind === 'choice' && f.value.includes('\n')).map(f => f.name));
    ctx.download(`${stem} answers.${as}`, as === 'fdf' ? Uint8Array.from(text, c => c.charCodeAt(0) & 255) : new TextEncoder().encode(text), as === 'json' ? 'application/json' : as === 'csv' ? 'text/csv' : as === 'fdf' ? 'application/vnd.fdf' : 'application/xml');
    return;
  }
  const [file] = typed ? [{ name: 'answers.json', bytes: new TextEncoder().encode(typed) }] : await ctx.pickFiles('.json,.csv,.xfdf,.xml,.fdf', false);
  if (!file) return;
  let answers: Record<string, string>, others = 0;
  try { answers = D.readAnswers(file.name, file.bytes, n => { others = n; }); } catch (e) { ctx.toast(t('{name} could not be read: {reason}', { name: file.name, reason: (e as Error).message }), 'bad'); return; }
  /* (a field's name can end in a space, which a spreadsheet's header loses) */
  for (const f of fields) { const k = f.name.trim(); if (k !== f.name && answers[f.name] === undefined && answers[k] !== undefined && !fields.some(x => x.name === k)) { answers[f.name] = answers[k]; delete answers[k]; } }
  const known = Object.keys(answers).filter(n => fields.some(f => f.name === n));
  if (!known.length) { ctx.toast(t('None of the answers in {name} match a field here. Field names here: {fields}.', { name: file.name, fields: `${fields.slice(0, 6).map(f => f.name).join(', ')}${fields.length > 6 ? '…' : ''}` }), 'bad'); return; }
  let r: Awaited<ReturnType<typeof fillForm>> | null = null;
  await ctx.controller.apply(id, { kind: 'form-data', label: t('Answers put in from {name}', { name: file.name }), run: async b => { r = await fillForm(b, answers); return r.changed ? r.bytes : b; } });
  const res = r as Awaited<ReturnType<typeof fillForm>> | null;
  if (!res) return;
  /* a field the form locks is not filled: named too, when its answer would have changed */
  res.skipped.push(...fields.filter(f => f.readOnly && answers[f.name] !== undefined && answers[f.name] !== f.value && !res.skipped.includes(f.name)).map(f => f.name));
  const parts = [tn(res.changed, 'Filled in {n} field.', 'Filled in {n} fields.'), res.unknown.length && !ctx.unattended ? tn(res.unknown.length, '{n} answer matched no field.', '{n} answers matched no field.') : '', res.skipped.length ? t('Not filled, the field could not take the answer: {names}.', { names: res.skipped.slice(0, 5).join(', ') }) : '', res.plain ? t('Its XFA part was taken out, so every reader shows these answers.') : '', res.undrawn.length ? t('Some PDF readers may show these empty: {names}.', { names: res.undrawn.slice(0, 5).join(', ') }) : '', others ? tn(others, 'The file has {n} more row of answers: only the first was used.', 'The file has {n} more rows of answers: only the first was used.') : ''];
  ctx.toast(parts.filter(Boolean).join(' '), res.skipped.length ? 'bad' : undefined);
  /* (nobody sees the form: the names that fit no field are said, and what a wrong one should have been) */
  if (ctx.unattended && res.unknown.length) ctx.toast(t('No field is called: {names}. Field names here: {fields}.', { names: `${res.unknown.slice(0, 30).join(', ')}${res.unknown.length > 30 ? '…' : ''}`, fields: `${fields.slice(0, 30).map(f => f.name).join(', ')}${fields.length > 30 ? '…' : ''}` }), 'warn');
}
