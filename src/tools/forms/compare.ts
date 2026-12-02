// Compare filled forms: several copies of the same form, side by side, field by field. Fields where the answers
// differ come first, with a bar of how many copies agree; the table can be saved as CSV for a spreadsheet.
import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('.pdf', true);
  if (files.length < 2) { if (files.length) ctx.toast(t('Choose two or more filled copies of a form.'), 'bad'); return; }
  const { formFields } = await import('../../core/pages-tools');
  const sets: { name: string; a: Map<string, string> }[] = [];
  for (const f of files) {
    try { sets.push({ name: f.name, a: new Map((await formFields(f.bytes)).map(x => [x.name, x.value])) }); }
    catch { ctx.toast(t('{name} could not be read.', { name: f.name }), 'bad'); }
  }
  const names = [...new Set(sets.flatMap(s => [...s.a.keys()]))];
  if (!names.length) { ctx.toast(t('These files have no form fields.'), 'bad'); return; }
  const rows = names.map(n => {
    const vals = sets.map(s => s.a.get(n) ?? '');
    const counts = new Map<string, number>(); vals.forEach(v => counts.set(v.trim(), (counts.get(v.trim()) ?? 0) + 1));
    const common = Math.max(...counts.values());
    return { n, vals, same: common === vals.length, agree: common };
  }).sort((a, b) => Number(a.same) - Number(b.same) || a.agree - b.agree);
  const diff = rows.filter(r => !r.same).length;
  // differing fields first; the agree column says how many copies share the most common answer
  await ctx.report(t('Compare filled forms'), [t('Field'), t('Agree'), ...sets.map(s => s.name.replace(/\.pdf$/i, ''))],
    rows.map(r => [r.n, r.same ? t('All') : t('{n} of {all}', { n: r.agree, all: sets.length }), ...r.vals]),
    t('{diff} of {n} fields differ across {copies} copies. Fields that differ are listed first.', { diff, n: rows.length, copies: sets.length }));
}
