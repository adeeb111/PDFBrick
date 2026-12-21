// Fill a form for every row of a spreadsheet: the column names are the field names. Form Studio's calculations are
// worked out for each row; rows with an answer that does not fit are listed and can be left out. One PDF per row (in
// a zip) or one PDF with them all; the fields can be locked (flattened) so nobody changes the answers afterwards.
import { PDFDocument } from 'pdf-lib';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { formFields, fillForm } = await import('../../core/pages-tools');
  const { flattenForms } = await import('../../core/pages-more'), { carryAlong } = await import('../../core/carry'), { dropPageScripts } = await import('../../core/page-scripts');
  const M = await import('../../forms/model'), E = await import('../../forms/expr');
  const base = ctx.controller.current(id).bytes;
  const fields = await formFields(base);
  if (!fields.length) { ctx.toast(t('This PDF has no form fields. Form Studio adds them.'), 'bad'); return; }
  const rules = M.readRules(await M.load(base));
  // the PDF's own Required flag counts like a Form Studio rule
  for (const f of fields) if (f.required && !f.readOnly && !rules[f.name]?.required) rules[f.name] = { ...rules[f.name], required: true };
  const [file] = await ctx.pickFiles('.xlsx,.xlsm,.csv,.tsv', false);
  if (!file) return;
  const { readRows } = await import('../automate/factory');
  const { head, rows } = await readRows(file);
  if (!rows.length) { ctx.toast(t('{name} has no rows under its column names.', { name: file.name }), 'bad'); return; }
  const names = fields.map(f => f.name), lower = new Map(names.map(n => [n.toLowerCase(), n]));
  let cols = head.map(h => lower.get(h.trim().toLowerCase()));
  const matched = cols.filter(Boolean).length;
  /* (with no window the columns may be matched by --map after the settings) */
  if (!matched && !ctx.unattended) { ctx.toast(t('None of the columns in {name} match a field name. Field names here: {fields}.', { name: file.name, fields: `${names.slice(0, 8).join(', ')}${names.length > 8 ? '…' : ''}` }), 'bad'); return; }
  const formulas = Object.fromEntries(Object.entries(rules).filter(([, r]) => r.calc).map(([n, r]) => [n, r.calc!]));
  const MAX = 2000, use = rows.slice(0, MAX);
  // each row's answers, worked out and checked before anything is made
  const prepare = () => use.map(r => {
    const a: Record<string, string> = {};
    cols.forEach((n, i) => { if (n) a[n] = r[i] ?? ''; });
    const v = E.calculate(formulas, a).values;
    const problems = names.map(n => [n, M.check(rules[n], v[n] ?? '')] as const).filter(([, p]) => p);
    return { v, problems };
  });
  let prepared = prepare();
  let badRows = prepared.map((p, i) => ({ i, p: p.problems })).filter(x => x.p.length);
  const nameCol = head.findIndex(Boolean);
  const v = await ctx.form(t('Fill the form {n} times', { n: use.length }), [
    { k: 'note', text: `${tn(matched, '{n} column of {name} match fields.', '{n} columns of {name} match fields.', { name: file.name })}${head.length - matched ? ` ${t('{n} do not and are ignored.', { n: head.length - matched })}` : ''}${rows.length > MAX ? ` ${t('Only the first {n} rows are used.', { n: MAX })}` : ''}` },
    ...(badRows.length ? [{ k: 'note' as const, text: tn(badRows.length, '{n} row has an answer that does not fit: {rows}', '{n} rows have an answer that does not fit: {rows}', { rows: `${badRows.slice(0, 4).map(b => t('row {n} ({field}: {why})', { n: b.i + 2, field: b.p[0][0], why: String(b.p[0][1]) })).join('; ')}${badRows.length > 4 ? '…' : ''}` }) }] : []),
    ...(badRows.length || ctx.unattended ? [{ k: 'select' as const, id: 'bad', label: 'Those rows', value: 'make', options: [['make', 'Fill them anyway'], ['skip', 'Leave them out']] as [string, string][] }] : []),
    { k: 'select', id: 'out', label: 'Make', value: 'each', options: [['each', 'One PDF per row (in a zip)'], ['one', 'One PDF with every row']] },
    { k: 'check', id: 'lock', label: 'Lock the answers (flatten the fields)', value: false },
    ...(ctx.unattended ? [{ k: 'text' as const, id: 'map', label: 'Fields to columns: field=column, field=column', value: '' }] : []),
    { k: 'select', id: 'name', label: 'Name each file by', value: head[nameCol] ?? '', options: [['', 'Row number'], ...head.filter(Boolean).map(h => [h, h] as [string, string])] },
  ], 'Fill forms');
  if (!v) return;
  /* (field=column pairs: a column whose name is not the field's; a name not there is said, nothing is guessed) */
  if (String(v.map ?? '').trim()) {
    const byCol = new Map(head.map((h, i) => [h.trim().toLowerCase(), i]));
    for (const pair of String(v.map).split(/[,;]+/).map(x => x.trim()).filter(Boolean)) {
      const [f, c] = pair.split('=').map(x => x?.trim() ?? ''), field = lower.get(f.toLowerCase()), at = byCol.get(c.toLowerCase());
      if (!field || at === undefined) { ctx.toast(!field ? t('{name} is not a field of this form. Field names here: {fields}.', { name: f, fields: names.slice(0, 12).join(', ') }) : t('{name} is not a column of the sheet. Columns: {cols}.', { name: c, cols: head.filter(Boolean).join(', ') }), 'bad'); return; }
      cols = cols.map(x => (x === field ? undefined : x)); cols[at] = field;
    }
    prepared = prepare(); badRows = prepared.map((p, i) => ({ i, p: p.problems })).filter(x => x.p.length);
  }
  if (!cols.some(Boolean)) { ctx.toast(t('None of the columns in {name} match a field name. Field names here: {fields}.', { name: file.name, fields: `${names.slice(0, 8).join(', ')}${names.length > 8 ? '…' : ''}` }), 'bad'); return; }
  /* (what did not match, said: fields no column fills, columns no field takes) */
  const noCol = names.filter(n => !cols.includes(n)), noField = head.filter((h, i) => h.trim() && !cols[i]);
  if (ctx.unattended && (noCol.length || noField.length)) ctx.toast([noCol.length ? t('Fields no column fills: {list}.', { list: noCol.join(', ') }) : '', noField.length ? t('Columns no field takes: {list}.', { list: noField.join(', ') }) : ''].filter(Boolean).join(' '));
  const skip = new Set(v.bad === 'skip' ? badRows.map(b => b.i) : []);
  const files: { name: string; bytes: Uint8Array }[] = [], used = new Map<string, number>(), nameAt = v.name ? head.indexOf(String(v.name)) : -1;
  ctx.toast(t('Filling {n} forms…', { n: use.length - skip.size }));
  /* files whose answers could not be locked (they stay fillable), and fields an answer did not fit */
  let unlocked = 0, notFilled = 0;
  for (const [i, p] of prepared.entries()) {
    if (skip.has(i)) continue;
    const filled = await fillForm(base, p.v, Object.keys(formulas));
    let out = filled.bytes;
    notFilled += filled.skipped.length;
    /* (flattened as Flatten forms does: no page left listing a field that is gone, no empty form, no unused looks) */
    if (v.lock) { try { out = (await flattenForms(out)).bytes; } catch { unlocked++; } }
    let name = (nameAt >= 0 ? use[i][nameAt] : '').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 100) || t('Row {n}', { n: i + 1 });
    const n = (used.get(name) ?? 0) + 1; used.set(name, n); if (n > 1) name = `${name} (${n})`;
    files.push({ name: `${name}.pdf`, bytes: out });
    if (i % 10 === 9) await new Promise(r => setTimeout(r, 0));
  }
  const stem = ctx.controller.get(id).name.replace(/\.pdf$/i, '');
  if (v.out === 'one') {
    const doc = await PDFDocument.create();
    // each row's form, links and labels come along (fields of the same name in two rows are told apart), as when merging
    for (const f of files) {
      const src = await PDFDocument.load(f.bytes), idx = src.getPageIndices(), at = doc.getPageCount();
      const copied = await doc.copyPages(src, idx);
      dropPageScripts(copied);
      copied.forEach(pg => doc.addPage(pg));
      carryAlong(src, doc, idx, copied, at);
    }
    await ctx.openAsNew(`${stem} (${files.length} filled).pdf`, await doc.save());
  } else await ctx.saveFiles(files, `${stem} (filled).zip`);
  const notes = [
    unlocked ? t('{n} could not be locked and can still be changed.', { n: unlocked }) : '',
    notFilled ? tn(notFilled, '{n} answer did not fit its field and was left out.', '{n} answers did not fit their fields and were left out.') : '',
  ].filter(Boolean).join(' ');
  ctx.toast(`${tn(files.length, 'Filled {n} form.', 'Filled {n} forms.')}${notes ? ` ${notes}` : ''}`, notes ? 'bad' : undefined);
}
