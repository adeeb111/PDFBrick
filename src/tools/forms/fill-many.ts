// Fill a form for every row of a spreadsheet: the column names are the field names. Form Studio's calculations are
// worked out for each row; rows with an answer that does not fit are listed and can be left out. One PDF per row (in
// a zip) or one PDF with them all; the fields can be locked (flattened) so nobody changes the answers afterwards.
import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { formFields, fillForm } = await import('../../core/pages-tools');
  const M = await import('../../forms/model'), E = await import('../../forms/expr');
  const base = ctx.controller.current(id).bytes;
  const fields = await formFields(base);
  if (!fields.length) { ctx.toast('This PDF has no form fields. Form Studio adds them.', 'bad'); return; }
  const rules = M.readRules(await M.load(base));
  // the PDF's own Required flag counts like a Form Studio rule
  for (const f of fields) if (f.required && !f.readOnly && !rules[f.name]?.required) rules[f.name] = { ...rules[f.name], required: true };
  const [file] = await ctx.pickFiles('.xlsx,.xlsm,.csv,.tsv', false);
  if (!file) return;
  const { readRows } = await import('../automate/factory');
  const { head, rows } = await readRows(file);
  if (!rows.length) { ctx.toast(`${file.name} has no rows under its column names.`, 'bad'); return; }
  const names = fields.map(f => f.name), lower = new Map(names.map(n => [n.toLowerCase(), n]));
  const cols = head.map(h => lower.get(h.trim().toLowerCase()));
  const matched = cols.filter(Boolean).length;
  if (!matched) { ctx.toast(`None of the columns in ${file.name} match a field name. Field names here: ${names.slice(0, 8).join(', ')}${names.length > 8 ? '…' : ''}.`, 'bad'); return; }
  const formulas = Object.fromEntries(Object.entries(rules).filter(([, r]) => r.calc).map(([n, r]) => [n, r.calc!]));
  const MAX = 2000, use = rows.slice(0, MAX);
  // each row's answers, worked out and checked before anything is made
  const prepared = use.map(r => {
    const a: Record<string, string> = {};
    cols.forEach((n, i) => { if (n) a[n] = r[i] ?? ''; });
    const v = E.calculate(formulas, a).values;
    const problems = names.map(n => [n, M.check(rules[n], v[n] ?? '')] as const).filter(([, p]) => p);
    return { v, problems };
  });
  const badRows = prepared.map((p, i) => ({ i, p: p.problems })).filter(x => x.p.length);
  const nameCol = head.findIndex(Boolean);
  const v = await ctx.form(`Fill the form ${use.length} times`, [
    { k: 'note', text: `${matched} column${matched === 1 ? '' : 's'} of ${file.name} match fields.${head.length - matched ? ` ${head.length - matched} do not and are ignored.` : ''}${rows.length > MAX ? ` Only the first ${MAX} rows are used.` : ''}` },
    ...(badRows.length ? [{ k: 'note' as const, text: `${badRows.length} row${badRows.length === 1 ? ' has' : 's have'} an answer that does not fit: ${badRows.slice(0, 4).map(b => `row ${b.i + 2} (${b.p[0][0]}: ${b.p[0][1]})`).join('; ')}${badRows.length > 4 ? '…' : ''}` }, { k: 'select' as const, id: 'bad', label: 'Those rows', value: 'make', options: [['make', 'Fill them anyway'], ['skip', 'Leave them out']] as [string, string][] }] : []),
    { k: 'select', id: 'out', label: 'Make', value: 'each', options: [['each', 'One PDF per row (in a zip)'], ['one', 'One PDF with every row']] },
    { k: 'check', id: 'lock', label: 'Lock the answers (flatten the fields)', value: false },
    { k: 'select', id: 'name', label: 'Name each file by', value: head[nameCol] ?? '', options: [['', 'Row number'], ...head.filter(Boolean).map(h => [h, h] as [string, string])] },
  ], 'Fill forms');
  if (!v) return;
  const skip = new Set(v.bad === 'skip' ? badRows.map(b => b.i) : []);
  const files: { name: string; bytes: Uint8Array }[] = [], used = new Map<string, number>(), nameAt = v.name ? head.indexOf(String(v.name)) : -1;
  ctx.toast(`Filling ${use.length - skip.size} forms…`);
  /* files whose answers could not be locked (they stay fillable), and fields an answer did not fit */
  let unlocked = 0, notFilled = 0;
  for (const [i, p] of prepared.entries()) {
    if (skip.has(i)) continue;
    const filled = await fillForm(base, p.v, Object.keys(formulas));
    let out = filled.bytes;
    notFilled += filled.skipped.length;
    if (v.lock) { const d = await PDFDocument.load(out); try { d.getForm().flatten(); } catch { unlocked++; } out = await d.save(); }
    let name = (nameAt >= 0 ? use[i][nameAt] : '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 100) || `Row ${i + 1}`;
    const n = (used.get(name) ?? 0) + 1; used.set(name, n); if (n > 1) name = `${name} (${n})`;
    files.push({ name: `${name}.pdf`, bytes: out });
    if (i % 10 === 9) await new Promise(r => setTimeout(r, 0));
  }
  const stem = ctx.controller.get(id).name.replace(/\.pdf$/i, '');
  if (v.out === 'one') {
    const doc = await PDFDocument.create();
    for (const f of files) { const src = await PDFDocument.load(f.bytes); (await doc.copyPages(src, src.getPageIndices())).forEach(pg => doc.addPage(pg)); }
    await ctx.openAsNew(`${stem} (${files.length} filled).pdf`, await doc.save());
  } else await ctx.saveFiles(files, `${stem} (filled).zip`);
  const notes = [
    unlocked ? `${unlocked} could not be locked and can still be changed.` : '',
    notFilled ? `${notFilled} answer${notFilled === 1 ? '' : 's'} did not fit ${notFilled === 1 ? 'its field' : 'their fields'} and ${notFilled === 1 ? 'was' : 'were'} left out.` : '',
  ].filter(Boolean).join(' ');
  ctx.toast(`Filled ${files.length} form${files.length === 1 ? '' : 's'}.${notes ? ` ${notes}` : ''}`, notes ? 'bad' : undefined);
}
