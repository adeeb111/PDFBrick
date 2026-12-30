import type { ToolContext } from '../types';
import type { Field } from '../../app/form';
import { requireDoc } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

/** The field clicked on the page: the form opens with the cursor in it. */
let clicked = '';
export async function fillAt(name: string) {
  clicked = name;
  try { await (await import('../../app/actions')).runTool('fill-form'); } finally { clicked = ''; }
}

/** Fill in a PDF form: every field in one list, typed answers written into the form (it stays fillable). Form
 *  Studio's rules apply: worked-out fields are calculated, fields shown only in some cases are left out until they
 *  apply, and answers that do not fit (a number, an email, a needed answer) are pointed out before saving. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { formFields, fillForm, signatureFields } = await import('../../core/pages-tools');
  const M = await import('../../forms/model'), E = await import('../../forms/expr');
  const bytes = ctx.controller.current(id).bytes;
  const rules = M.readRules(await M.load(bytes));
  const fields = (await formFields(bytes)).filter(f => !f.readOnly || rules[f.name]?.calc);
  if (!fields.length) {
    // a form of only signature fields is not empty: those are signed, not typed into
    const X = await import('../../forms/xfa');
    if (X.xfaKind(await M.load(bytes)) === 'dynamic') { ctx.toast(t('This is a dynamic XFA form: only Adobe Acrobat and Reader can fill it in. Form answers in and out can save the answers it holds.'), 'bad'); return; }
    const sigs = await signatureFields(bytes);
    ctx.toast(sigs ? (sigs === 1 ? t('This PDF has only a signature field, which are signed rather than filled in: use Sign. Form Studio adds fields to fill in.') : t('This PDF has only {n} signature fields, which are signed rather than filled in: use Sign. Form Studio adds fields to fill in.', { n: sigs })) : t('This PDF has no fields to fill in. Form Studio, or Make a fillable form, adds them.'), 'bad');
    return;
  }
  // the PDF's own Required flag counts like a Form Studio rule
  for (const f of fields) if (f.required && !rules[f.name]?.required) rules[f.name] = { ...rules[f.name], required: true };
  const formulas = Object.fromEntries(Object.entries(rules).filter(([, r]) => r.calc).map(([n, r]) => [n, r.calc!]));
  let answers: Record<string, string> = Object.fromEntries(fields.map(f => [f.name, f.value]));
  /* (a rule that cannot be read hides nothing: the field is asked, and said at the end) */
  const unreadable = new Set<string>();
  const shows = (name: string, vals: Record<string, string>) => {
    const s = rules[name]?.showIf; if (!s) return true;
    /* a ticked box ("yes") counts as true here, as in formulas */
    try { return E.truthy(E.evaluate(E.parse(s), n => vals[n] ?? '')); } catch { unreadable.add(name); return true; }
  };
  let unanswered: string[] = [];
  // a form shows at most 150 fields at once: answers to correct come first, then fields not yet asked, so every field is reached
  const asked = new Set<string>(), at = new Map(fields.map((f, k) => [f, k]));
  let wrong = new Set<string>();
  const rank = (name: string) => (wrong.has(name) ? 0 : asked.has(name) ? 2 : 1);
  /* (six rounds that bring nothing new: a long form asks 150 fields at a time, for as many rounds as it needs) */
  for (let round = 0; round < 6; round++) {
    const had = asked.size, said = JSON.stringify(answers);
    const worked = E.calculate(formulas, answers).values;
    const shown = fields.filter(f => !formulas[f.name] && shows(f.name, worked)).sort((a, b) => rank(a.name) - rank(b.name) || at.get(a)! - at.get(b)!).slice(0, 150).sort((a, b) => at.get(a)! - at.get(b)!);
    const calcd = fields.filter(f => formulas[f.name] && shows(f.name, worked));
    const ui: Field[] = shown.map((f, i): Field => {
      const r = rules[f.name], label = `${f.name}${r?.required ? ' *' : ''}`;
      /* raw: the field names and choices are the PDF's own words, shown as they are (only "(none)" is ours) */
      return f.kind === 'check' ? { k: 'check', id: `f${i}`, label, value: !!answers[f.name], raw: true }
        : f.kind === 'text' ? (f.multiline ? { k: 'area', id: `f${i}`, label, value: answers[f.name] ?? '', rows: 3, raw: true } : { k: 'text', id: `f${i}`, label, value: answers[f.name] ?? '', raw: true })
        : { k: 'select', id: `f${i}`, label, raw: true, value: answers[f.name] ?? '', options: [['', t('(none)')], ...f.options.map(o => [o, o] as [string, string]),
          /* several items chosen in a list (one per line): offered as they are, so pressing Fill in keeps them */
          ...(answers[f.name] && !f.options.includes(answers[f.name]) ? [[answers[f.name], answers[f.name].split('\n').join(', ')] as [string, string]] : [])] };
    });
    if (calcd.length) ui.push({ k: 'note', text: t('Worked out for you: {values}. Press Fill in to see them with your answers.', { values: calcd.map(f => `${f.name} = ${worked[f.name] || '0'}`).join(' · ') }) });
    const asking = ctx.form('Fill in the form', ui, 'Fill in', 'Answers go into the form itself, so it stays fillable. Fields marked * need an answer.');
    const at0 = clicked ? shown.findIndex(f => f.name === clicked) : -1; clicked = '';
    if (at0 >= 0) requestAnimationFrame(() => { const el = document.getElementById(`fld-f${at0}`); el?.focus(); el?.scrollIntoView?.({ block: 'center' }); });
    const v = await asking;
    if (!v) return;
    shown.forEach((f, i) => { const a = v[`f${i}`]; answers[f.name] = f.kind === 'check' ? (a ? 'yes' : '') : String(a ?? ''); asked.add(f.name); });
    // a change can make other fields apply: ask again until nothing new shows
    const after = E.calculate(formulas, answers);
    const nowShown = fields.filter(f => !formulas[f.name] && shows(f.name, after.values));
    const problems = nowShown.map(f => [f.name, M.check(rules[f.name], answers[f.name] ?? '')] as const).filter(([, p]) => p);
    const newly = nowShown.filter(f => !asked.has(f.name));
    unanswered = problems.map(([n]) => n);
    wrong = new Set(unanswered);
    if (asked.size > had || JSON.stringify(answers) !== said) round = -1;
    if (problems.length || newly.length) {
      ctx.toast(problems.length ? t('Check these answers: {list}', { list: problems.slice(0, 4).map(([n, p]) => `${n}: ${p}`).join(' · ') }) : tn(newly.length, '{n} more field now apply.', '{n} more fields now apply.'), problems.length ? 'bad' : 'ok');
      continue;
    }
    answers = after.values;
    // fields that do not apply are emptied, so nothing hidden is left in the form
    for (const f of fields) if (!shows(f.name, answers)) answers[f.name] = '';
    for (const [n, r] of Object.entries(rules)) if (r.decimals !== undefined && answers[n] !== undefined && answers[n] !== '') answers[n] = E.toNum(answers[n]).toFixed(r.decimals);
    // tried first: when no answer changes, the file is left as it was (no unsaved change, no empty Undo step)
    const cur = ctx.controller.current(id).bytes, first = await fillForm(cur, answers, Object.keys(formulas));
    let n = first.changed, skipped: string[] = first.skipped, undrawn: string[] = first.undrawn, plain = first.plain, scripted = first.scripted;
    if (n) await ctx.controller.apply(id, { kind: 'fill-form', label: t('Filled in the form'), run: async b => { if (b === cur) return first.bytes; const r = await fillForm(b, answers, Object.keys(formulas)); n = r.changed; skipped = r.skipped; undrawn = r.undrawn; plain = r.plain; scripted = r.scripted; return r.bytes; } });
    const names = skipped.slice(0, 5).join(', ');
    const left = skipped.length ? ` ${skipped.length > 5 ? t('Not filled, the field could not take the answer: {names} and {more} more.', { names, more: skipped.length - 5 }) : t('Not filled, the field could not take the answer: {names}.', { names })}` : '';
    /* answers no font here can draw in full (Korean with Arabic in one field): saved, but some readers show the box empty */
    const blank = n && undrawn.length ? ` ${t('Some PDF readers may show these empty: {names}.', { names: undrawn.slice(0, 5).join(', ') })}` : '';
    const xfa = plain ? ` ${t('Its XFA part was taken out, so every reader shows these answers.')}` : '';
    /* the form's own scripts (Acrobat JavaScript) are not run here, so totals they work out keep their old value */
    const stale = n && scripted ? ` ${t('Totals worked out by the form\'s own scripts are not updated here.')}` : '';
    /* (a pattern from the file that cannot be read, or too big to check: the answer is kept, not refused) */
    const loose = fields.filter(f => M.unchecked(rules[f.name], answers[f.name] ?? '')).map(f => f.name);
    const notChecked = loose.length ? ` ${t('Not checked against their pattern: {names}.', { names: loose.slice(0, 5).join(', ') })}` : '';
    const noRule = unreadable.size ? ` ${t('Always shown, as the rule for when to show them cannot be read: {names}.', { names: [...unreadable].slice(0, 5).join(', ') })}` : '';
    ctx.toast((n ? tn(n, 'Filled in {n} field. Undo takes the answers back out.', 'Filled in {n} fields. Undo takes the answers back out.') : t('Nothing changed: the answers were already there.')) + xfa + left + blank + stale + notChecked + noRule, skipped.length || blank || notChecked || noRule ? 'bad' : undefined);
    return;
  }
  // after six tries: say why, in the words that fit (answers still missing, or fields that keep changing)
  ctx.toast(unanswered.length ? t('The form was not filled in: {list} still needed an answer or a correction. Run Fill in a form again to finish it.', { list: unanswered.slice(0, 4).join(', ') }) : t('Stopped asking: the answers keep changing which fields apply.'), 'bad');
}
