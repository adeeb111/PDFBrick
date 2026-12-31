/* Database Studio's larger windows: Query (find and total without SQL), Report (totals by a group, as bars) and
   Duplicates (records that look the same, merged on request). Each works on a copy and changes nothing itself. */
import { esc } from '../core/esc';
import { t, tn, locale } from '../i18n/i18n';
import * as M from './model';
import type { Base, Filter, Op, Agg } from './model';

const I = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const X = '<path d="M6 6l12 12M18 6 6 18"/>', PLUS = '<path d="M12 5v14M5 12h14"/>';
const OPS: Op[] = ['contains', 'is', 'isnot', 'notcontains', 'gt', 'lt', 'empty', 'notempty'];
const opName = (o: Op) => ({ is: t('is'), isnot: t('is not'), contains: t('contains'), notcontains: t('does not contain'), gt: t('is more than'), lt: t('is less than'), empty: t('is empty'), notempty: t('is not empty') })[o];
const aggName = (a: Agg) => ({ count: t('Count'), sum: t('Sum'), avg: t('Average'), min: t('Smallest'), max: t('Largest') })[a];
const fmt = (v: string | number) => (typeof v === 'number' ? v.toLocaleString(locale(), { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 6 }) : v);
const words: M.Words = { get count() { return t('Count'); }, of: (fn, field) => t('{total} of {field}', { total: aggName(fn), field }), get empty() { return t('(empty)'); } };
const leftOut = (r: M.Result) => (r.skipped ? `<p class="hint dbout">${esc(tn(r.skipped, '{n} value is not a number, or is in another currency, and is not in the total.', '{n} values are not numbers, or are in another currency, and are not in the totals.'))}</p>` : '');

/** A window: its body is drawn by draw(); clicks and changes go to on(); Escape or the backdrop closes it. */
function windowOf(title: string, cls: string, draw: (el: HTMLElement) => void, on: (e: Event, close: () => void, redraw: () => void) => void) {
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog wide ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="dbphead"><h2>${esc(title)}</h2><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}">${I(X)}</button></div><div class="dbpbody"></div></div>`;
  document.body.append(wrap);
  const body = wrap.querySelector<HTMLElement>('.dbpbody')!, close = () => wrap.remove(), back = document.activeElement as HTMLElement | null;
  const shut = () => { close(); back?.focus?.(); };
  /* redrawn with the focus kept on the same control */
  const redraw = () => { const f = document.activeElement as HTMLElement | null, sel = f && body.contains(f) ? [...f.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${a.value}"]`).join('') : ''; draw(body); (sel && body.querySelector<HTMLElement>(sel) || wrap.querySelector<HTMLElement>('[data-x]'))?.focus(); };
  draw(body);
  wrap.addEventListener('click', e => { const el = e.target as HTMLElement; if (el === wrap || el.closest('[data-x]')) { shut(); return; } on(e, shut, redraw); });
  wrap.addEventListener('change', e => on(e, shut, redraw));
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } });
  wrap.querySelector<HTMLElement>('[data-x]')?.focus();
}

/** Bars beside numbers: a share of the largest. */
function bars(labels: string[], vals: number[]): string {
  const top = Math.max(...vals.map(Math.abs)) || 1;
  return `<div class="dbbars">${labels.map((l, i) => `<div class="dbbr"><span class="lab" title="${esc(l)}">${esc(l || '—')}</span><span class="bar"><i style="width:${Math.round((Math.abs(vals[i]) / top) * 100)}%"></i></span><b>${esc(fmt(vals[i]))}</b></div>`).join('')}</div>`;
}

/* ---------------------------------------------------------------- Query */
export async function queryPanel(base: Base, tableId: string, then: { saveView: (f: Filter[], match: 'all' | 'any') => void; open: (grid: (string | number)[][], name: string) => Promise<void> }) {
  const q: M.Query = { table: tableId, filters: [], match: 'all', aggs: [{ fn: 'count' }] };
  const tb = () => base.tables.find(x => x.id === q.table)!;
  const opts = (sel: string | undefined, none?: string, only?: (f: M.Field) => boolean) => `${none !== undefined ? `<option value="">${esc(none)}</option>` : ''}${tb().fields.filter(f => !only || only(f)).map(f => `<option value="${f.id}"${f.id === sel ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}`;
  const nums = (f: M.Field) => f.type === 'number' || f.type === 'money';
  let res: M.Result = M.runQuery(base, q, words);
  windowOf(t('Query'), 'dbquery', el => {
    res = M.runQuery(base, q, words);
    const numeric = res.columns.length > 1 && res.rows.some(r => typeof r[res.columns.length - 1] === 'number');
    el.innerHTML = `<p class="hint">${esc(t('Pick a table, keep the records you want, and total them by a group. No SQL.'))}</p>
      <div class="dbq"><label>${esc(t('From'))}<select data-q="table">${base.tables.map(x => `<option value="${x.id}"${x.id === q.table ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <fieldset><legend>${esc(t('Where'))} ${q.filters.length > 1 ? `<select data-q="match"><option value="all"${q.match === 'all' ? ' selected' : ''}>${esc(t('all of these'))}</option><option value="any"${q.match === 'any' ? ' selected' : ''}>${esc(t('any of these'))}</option></select>` : ''}</legend>
        ${q.filters.map((f, i) => `<div class="dbqrow"><select data-qf="${i}" data-k="field" aria-label="${esc(t('Field'))}">${opts(f.field)}</select><select data-qf="${i}" data-k="op" aria-label="${esc(t('Is it'))}">${OPS.map(o => `<option value="${o}"${o === f.op ? ' selected' : ''}>${esc(opName(o))}</option>`).join('')}</select>${f.op === 'empty' || f.op === 'notempty' ? '' : `<input data-qf="${i}" data-k="value" value="${esc(f.value ?? '')}" aria-label="${esc(t('Value'))}">`}<button class="iconbtn press" data-qdel="${i}" aria-label="${esc(t('Remove'))}">${I(X)}</button></div>`).join('')}
        <button class="dbadd press" data-qadd>${I(PLUS)}${esc(t('Add a condition'))}</button></fieldset>
      <label>${esc(t('Group by'))}<select data-q="group">${opts(q.group, t('No grouping'), f => f.type !== 'long' && f.type !== 'check')}</select></label>
      <label>${esc(t('Show'))}<select data-q="agg">${(['count', 'sum', 'avg', 'min', 'max'] as Agg[]).map(a => `<option value="${a}"${a === q.aggs[0].fn ? ' selected' : ''}>${esc(aggName(a))}</option>`).join('')}</select></label>
      ${q.aggs[0].fn === 'count' ? '' : `<label>${esc(t('Of'))}<select data-q="aggf">${opts(q.aggs[0].field, undefined, nums) || `<option value="">${esc(t('Add a Number or Amount field first'))}</option>`}</select></label>`}</div>
      <div class="dbqres"><p class="dbcount">${esc(tn(M.recordCount(res), '{n} row', '{n} rows'))}${M.recordCount(res) > 300 ? ` · ${esc(t('the first {n} shown; all are in Sheets', { n: 300 }))}` : ''}</p>${leftOut(res)}
        ${q.group && numeric ? bars(res.rows.slice(0, 40).map(r => String(r[0])), res.rows.slice(0, 40).map(r => Number(r[r.length - 1]) || 0)) + (M.recordCount(res) > 40 ? `<p class="hint">${esc(t('+{n} more', { n: M.recordCount(res) - 40 }))}</p>` : '') : ''}
        <div class="dbscroll"><table class="dbt"><thead><tr>${res.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${[...res.rows.slice(0, Math.min(300, M.recordCount(res))), ...res.rows.slice(M.recordCount(res))].map(r => `<tr>${r.map(v => `<td class="${typeof v === 'number' ? 'number' : ''}">${esc(fmt(v))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
      <div class="row">${q.filters.length && !q.group && q.table === tableId ? `<button class="secondary press" data-qview>${esc(t('Keep as a view'))}</button>` : ''}<span class="grow"></span><button class="primary press" data-qopen>${esc(t('Open in Sheets'))}</button></div>`;
  }, (e, close, redraw) => {
    const el = e.target as HTMLElement, d = el.dataset;
    if (e.type === 'click') {
      if (el.closest('[data-qadd]')) { q.filters.push({ field: tb().fields[0].id, op: 'contains', value: '' }); redraw(); return; }
      const del = el.closest<HTMLElement>('[data-qdel]'); if (del) { q.filters.splice(Number(del.dataset.qdel), 1); redraw(); return; }
      if (el.closest('[data-qview]')) { then.saveView(q.filters.filter(f => f.value || f.op === 'empty' || f.op === 'notempty'), q.match); close(); return; }
      if (el.closest('[data-qopen]')) { close(); void then.open([res.columns, ...res.rows], tb().name); return; }
      return;
    }
    if (d.q === 'table') { q.table = (el as HTMLSelectElement).value; q.filters = []; q.group = undefined; q.aggs = [{ fn: 'count' }]; }
    else if (d.q === 'match') q.match = (el as HTMLSelectElement).value === 'any' ? 'any' : 'all';
    else if (d.q === 'group') q.group = (el as HTMLSelectElement).value || undefined;
    else if (d.q === 'agg') { const fn = (el as HTMLSelectElement).value as Agg; q.aggs = [{ fn, ...(fn === 'count' ? {} : { field: tb().fields.find(nums)?.id }) }]; }
    else if (d.q === 'aggf') q.aggs = [{ fn: q.aggs[0].fn, field: (el as HTMLSelectElement).value || undefined }];
    else if (d.qf !== undefined) { const f = q.filters[Number(d.qf)]; (f as unknown as Record<string, string>)[d.k!] = (el as HTMLInputElement).value; }
    else return;
    redraw();
  });
}

/* ---------------------------------------------------------------- Report */
export async function reportPanel(base: Base, tableId: string, open: (grid: (string | number)[][], name: string) => Promise<void>) {
  const tb = base.tables.find(x => x.id === tableId)!;
  const groups = tb.fields.filter(f => f.type === 'select' || f.type === 'tags' || f.type === 'link' || f.type === 'text' || f.type === 'date' || f.type === 'check');
  const nums = tb.fields.filter(f => f.type === 'number' || f.type === 'money');
  let by = (tb.fields.find(f => f.type === 'select') ?? groups[0])?.id ?? '', of = nums[0]?.id ?? '', res: M.Result = { columns: [], rows: [] };
  windowOf(t('Report on {table}', { table: tb.name }), 'dbreport', el => {
    const q: M.Query & { largest: true } = { table: tableId, filters: [], match: 'all', group: by || undefined, aggs: [{ fn: 'count' }, ...(of ? [{ fn: 'sum' as Agg, field: of }] : [])], largest: true };
    res = M.runQuery(base, q, words);
    const col = of ? 2 : 1, ofName = nums.find(f => f.id === of)?.name;
    el.innerHTML = `<div class="dbq"><label>${esc(t('By'))}<select data-r="by">${groups.map(f => `<option value="${f.id}"${f.id === by ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
      <label>${esc(t('Total of'))}<select data-r="of"><option value="">${esc(t('Records (count)'))}</option>${nums.map(f => `<option value="${f.id}"${f.id === of ? ' selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label></div>
      ${leftOut(res)}${res.rows.length ? `<h3>${esc(ofName ? t('{field}, by {group}', { field: ofName, group: tb.fields.find(f => f.id === by)?.name ?? '' }) : t('Records by {group}', { group: tb.fields.find(f => f.id === by)?.name ?? '' }))}</h3>${bars(res.rows.slice(0, 30).map(r => String(r[0])), res.rows.slice(0, 30).map(r => Number(r[col]) || 0))}${res.rows.length > 30 ? `<p class="hint">${esc(t('The 30 largest shown; all are in Sheets.'))}</p>` : ''}` : `<p class="hint">${esc(t('No records to report on.'))}</p>`}
      <div class="row"><span class="grow"></span><button class="primary press" data-ropen>${esc(t('Open in Sheets'))}</button></div>`;
  }, (e, close, redraw) => {
    const el = e.target as HTMLElement;
    if (e.type === 'click') { if (el.closest('[data-ropen]')) { close(); void open([res.columns, ...res.rows], t('Report on {table}', { table: tb.name })); } return; }
    if (el.dataset.r === 'by') by = (el as HTMLSelectElement).value; else if (el.dataset.r === 'of') of = (el as HTMLSelectElement).value; else return;
    redraw();
  });
}

/* ---------------------------------------------------------------- Duplicates */
export async function dupsPanel(base: Base, tableId: string, merge: (groups: string[][]) => void) {
  const tb = structuredClone(base.tables.find(x => x.id === tableId)!), p = M.primary(tb);
  const on = new Set([p.id]); let groups: M.Row[][] = [], differ: ReturnType<typeof M.conflicts>[] = [];
  /* (only groups that are listed are merged together: the next ones come up after) */
  const LISTED = 200, agree = () => differ.slice(0, LISTED).filter(d => !d.length).length;
  windowOf(t('Duplicates in {table}', { table: tb.name }), 'dbdups', el => {
    groups = M.duplicates(tb, [...on]); differ = groups.map(g => M.conflicts(tb, g, base));
    el.innerHTML = `<fieldset class="dbq"><legend>${esc(t('Records are the same when these match'))}</legend><div class="dblinks">${tb.fields.filter(f => f.type !== 'link').map(f => `<label><input type="checkbox" data-df="${f.id}"${on.has(f.id) ? ' checked' : ''}>${esc(f.name)}</label>`).join('')}</div></fieldset>
      ${groups.length ? `<p class="dbcount">${esc(tn(groups.length, '{n} group of look-alikes', '{n} groups of look-alikes'))}</p>
        <ol class="dbdlist">${groups.slice(0, LISTED).map((g, i) => `<li><div>${g.map((r, k) => `<span class="dbpill${k ? '' : ' keep'}">${esc(M.toText(p, r.v[p.id] ?? null, base) || '—')}</span>`).join('')}</div><small>${esc(tn(g.length, '{n} record', '{n} records'))}</small>${differ[i].length ? `<small class="dbout">${esc(t('They differ:'))} ${differ[i].map(d => esc(t('{field}: {kept} would stay, {lost} would go', { field: d.field.name, kept: d.kept, lost: d.lost.join(', ') }))).join(' · ')}</small>` : ''}<button class="secondary press" data-dmerge="${i}">${esc(t('Merge into the first'))}</button></li>`).join('')}</ol>${groups.length > LISTED ? `<p class="hint">${esc(t('+{n} more', { n: groups.length - LISTED }))}</p>` : ''}
        <div class="row"><p class="hint grow">${esc(t('Merging keeps the first record, fills its empty fields from the others, and points their links at it. Ctrl+Z undoes it.'))}</p>${agree() > 1 ? `<button class="primary press" data-dall>${esc(agree() === groups.length ? t('Merge all {n}', { n: groups.length }) : t('Merge the {n} that agree', { n: agree() }))}</button>` : ''}</div>`
      : `<p class="hint">${esc(t('No look-alikes on these fields.'))}</p>`}`;
  }, (e, _close, redraw) => {
    const el = e.target as HTMLElement;
    if (e.type === 'change' && el.dataset.df) { const id = el.dataset.df; if ((el as HTMLInputElement).checked) on.add(id); else if (on.size > 1) on.delete(id); else (el as HTMLInputElement).checked = true; redraw(); return; }
    if (e.type !== 'click') return;
    const one = el.closest<HTMLElement>('[data-dmerge]');
    const todo = one ? [groups[Number(one.dataset.dmerge)]] : el.closest('[data-dall]') ? groups.filter((_, i) => i < LISTED && !differ[i].length) : [];
    if (!todo.length) return;
    merge(todo.flat().length ? todo.map(g => g.map(r => r.id)) : []);
    /* the merged records leave this window's copy too, so it is redrawn without them */
    tb.rows = todo.reduce((b, g) => M.merge(b, tableId, g.map(r => r.id)), { ...base, tables: base.tables.map(x => (x.id === tableId ? tb : x)) }).tables.find(x => x.id === tableId)!.rows;
    redraw();
  });
}
