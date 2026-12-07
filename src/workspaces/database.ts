/* Database Studio: databases of linked tables, kept on this computer. Tables at the side; the records shown as a grid,
   a board (by a choice), a calendar (by a date), a gallery or a form. Filters and sorting are kept with each view.
   Query (find and total without SQL), Duplicates (find and merge), Clean (tidy a field), Report (totals by group, with
   bars). Import CSV, Excel, SQLite, Collect's table or Your files; export SQLite, Excel, or open in Sheets. A Live
   database is kept in the project as a workbook, so its values can be shown in documents and kept up to date. */
import { esc, toast } from '../app/dom';
import { state, refresh } from '../app/state';
import { t, tn, locale } from '../i18n/i18n';
import { hintBtn } from '../ui/hint';
import * as M from '../database/model';
import type { Base, Table, Field, FieldType, Row, View, ViewKind, Filter, Op, Value } from '../database/model';

const I = (d: string, cls = 'ico sm') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const IC = {
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  grid: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>', kanban: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', gallery: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>',
  form: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>', filter: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>', sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
  query: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6M11 8v6"/>', dups: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  clean: '<path d="m14 4 6 6-9 9H5v-6z"/><path d="M3 21h18"/>', report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', up: '<path d="M12 3v12M7 8l5-5 5 5M5 21h14"/>', down: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  live: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
};
const VIEW_IC: Record<ViewKind, string> = { grid: IC.grid, kanban: IC.kanban, calendar: IC.calendar, gallery: IC.gallery, form: IC.form };
const TYPE_IC: Record<FieldType, string> = { text: '<path d="M5 6h14M12 6v14"/>', long: '<path d="M5 6h14M5 11h14M5 16h9"/>', number: '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>', money: '<path d="M12 3v18M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6"/>', date: IC.calendar, check: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>', select: '<circle cx="12" cy="12" r="9"/><path d="m8 11 4 4 4-4"/>', tags: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>', url: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>' };
const typeName = (k: FieldType) => ({ text: t('Text'), long: t('Long text'), number: t('Number'), money: t('Amount'), date: t('Date'), check: t('Tick'), select: t('Choice'), tags: t('Tags'), link: t('Link to a table'), email: t('Email'), url: t('Web address') })[k];
const viewName = (k: ViewKind) => ({ grid: t('Grid'), kanban: t('Board'), calendar: t('Calendar'), gallery: t('Gallery'), form: t('Form') })[k];
const opName = (o: Op) => ({ is: t('is'), isnot: t('is not'), contains: t('contains'), notcontains: t('does not contain'), gt: t('is more than'), lt: t('is less than'), empty: t('is empty'), notempty: t('is not empty') })[o];
const OPS: Op[] = ['contains', 'is', 'isnot', 'notcontains', 'gt', 'lt', 'empty', 'notempty'];

let root: HTMLElement | null = null;
let all: Base[] = [], base: Base | null = null, tableId = '', viewId = '', search = '', month = '';
const undo: string[] = [], redo: string[] = [];
const CUR = 'pdfbrick.db.current';
const table = () => base?.tables.find(x => x.id === tableId) ?? base?.tables[0];
const view = (): View => { const tb = table()!; return tb.views.find(v => v.id === viewId) ?? tb.views[0]; };

/** Opens Database Studio (from the start screen, a link, or a .sqlite file). */
export function openDatabase() { state.workspace = 'database'; state.atStart = false; refresh('chrome', 'workspace'); }

export async function mountDatabase(el: HTMLElement) {
  root = el;
  el.innerHTML = `<div class="dbw"><header class="dbhead"></header><div class="dbbody"><nav class="dbside" aria-label="${esc(t('Tables'))}"></nav><main class="dbmain"></main></div></div>`;
  el.addEventListener('click', e => void onClick(e));
  el.addEventListener('change', e => void onChange(e));
  el.addEventListener('input', e => { const s = (e.target as HTMLElement).closest<HTMLInputElement>('[data-dbsearch]'); if (s) { search = s.value; drawView(); } });
  el.addEventListener('keydown', onKey);
  el.addEventListener('dragstart', e => { const c = (e.target as HTMLElement).closest<HTMLElement>('[data-card]'); if (c && e.dataTransfer) { e.dataTransfer.setData('text/x-db-row', c.dataset.card!); e.dataTransfer.effectAllowed = 'move'; } });
  el.addEventListener('dragover', e => { const col = (e.target as HTMLElement).closest<HTMLElement>('[data-col]'); if (col && e.dataTransfer?.types.includes('text/x-db-row')) { e.preventDefault(); col.classList.add('dropon'); } });
  el.addEventListener('dragleave', e => (e.target as HTMLElement).closest('[data-col]')?.classList.remove('dropon'));
  el.addEventListener('drop', e => {
    const col = (e.target as HTMLElement).closest<HTMLElement>('[data-col]'), id = e.dataTransfer?.getData('text/x-db-row'); if (!col || !id) return;
    e.preventDefault(); col.classList.remove('dropon');
    const g = view().group, f = table()!.fields.find(x => x.id === g); if (!f) return;
    change(b => { const r = b.tables.find(x => x.id === tableId)!.rows.find(x => x.id === id); if (r) r.v[f.id] = col.dataset.col || null; });
  });
  await load();
}

async function load() {
  const S = await import('../database/store');
  all = await S.bases();
  if (!all.length) { const b = M.newBase(t('My database')); b.tables[0].name = t('Table 1'); b.tables[0].fields[0].name = t('Name'); b.tables[0].fields[1].name = t('Notes'); await S.saveBase(b); all = [b]; }
  let want = ''; try { want = localStorage.getItem(CUR) ?? ''; } catch { /* not kept */ }
  base = all.find(b => b.id === want) ?? all[0];
  if (!table()) tableId = base.tables[0].id;
  draw();
}

/* ---------------------------------------------------------------- changes, saving, undo */
let saveTimer = 0;
/** A change: the database before it is kept for Undo; saved soon after (and kept in the project when Live). */
function change(fn: (b: Base) => void, redraw: 'all' | 'view' = 'view') {
  if (!base) return;
  undo.push(JSON.stringify(base)); if (undo.length > 40) undo.shift(); redo.length = 0;
  const b: Base = structuredClone(base); fn(b); b.updated = Date.now(); set(b);
  if (redraw === 'all') draw(); else drawView();
}
function set(b: Base) {
  base = b; all = all.map(x => (x.id === b.id ? b : x));
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => { const S = await import('../database/store'); await S.saveBase(b); if (b.live) await S.mirror(b).catch(() => undefined); }, 400);
}
function step(from: string[], to: string[]) { if (!base || !from.length) return; to.push(JSON.stringify(base)); const b = M.cleanBase(JSON.parse(from.pop()!)); if (b) { set(b); draw(); } }

/* ---------------------------------------------------------------- drawing */
function draw() { if (!root?.isConnected || !base) return; drawHead(); drawSide(); drawView(); }

function drawHead() {
  const h = root!.querySelector<HTMLElement>('.dbhead')!, b = base!;
  h.innerHTML = `<label class="dbpick"><span class="sr-hide">${esc(t('Database'))}</span><select data-dbbase aria-label="${esc(t('Database'))}">${all.map(x => `<option value="${x.id}"${x.id === b.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="\u0000new">${esc(t('New database…'))}</option><option value="\u0000open">${esc(t('Open a SQLite file…'))}</option></select></label>
    <button class="iconbtn press" data-dbact="rename" aria-label="${esc(t('Rename the database'))}" title="${esc(t('Rename'))}">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}</button>
    <span class="dbcount">${esc(tn(b.tables.reduce((n, x) => n + x.rows.length, 0), '{n} record', '{n} records'))}</span>${hintBtn(t('Tables of records kept on this computer. Link records across tables, see them as a grid, a board, a calendar or cards, and find, total and tidy them without writing SQL.'), t('Database'))}
    <span class="spacer"></span>
    <button class="secondary press dbtool" data-dbact="query">${I(IC.query)}<span>${esc(t('Query'))}</span></button>
    <button class="secondary press dbtool" data-dbact="chart">${I('<path d="M4 20V10M10 20V4M16 20v-7M3 20h18"/>')}<span>${esc(t('Chart'))}</span></button>
    <button class="secondary press dbtool" data-dbact="report">${I(IC.report)}<span>${esc(t('Report'))}</span></button>
    <button class="secondary press dbtool" data-dbact="dups">${I(IC.dups)}<span>${esc(t('Duplicates'))}</span></button>
    <button class="secondary press dbtool" data-dbact="clean">${I(IC.clean)}<span>${esc(t('Clean'))}</span></button>
    <button class="secondary press dbtool" data-dbact="export">${I(IC.up)}<span>${esc(t('Export'))}</span></button>
    <button class="secondary press dbtool" data-dbact="live" aria-pressed="${!!b.live}" title="${esc(t('Keep this database in the project, so its values can be put in documents and kept up to date'))}">${I(IC.live)}<span>${esc(b.live ? t('Live in documents') : t('Use in documents'))}</span></button>`;
}

function drawSide() {
  const s = root!.querySelector<HTMLElement>('.dbside')!, b = base!, tb = table()!;
  s.innerHTML = `<p class="dbsec">${esc(t('Tables'))}</p>${b.tables.map(x => `<button class="dbtab press" data-dbtable="${x.id}" aria-current="${x.id === tb.id}">${I(IC.table)}<span>${esc(x.name)}</span><small>${x.rows.length}</small></button>`).join('')}
    <button class="dbadd press" data-dbact="newtable">${I(IC.plus)}${esc(t('New table'))}</button>
    <p class="dbsec">${esc(t('Bring in'))}</p>
    <button class="dbadd press" data-dbact="import">${I(IC.down)}${esc(t('CSV, Excel or SQLite…'))}</button>
    <button class="dbadd press" data-dbact="fromcollect">${I(IC.table)}${esc(t("Collect's table"))}</button>
    <button class="dbadd press" data-dbact="fromfiles">${I('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>')}${esc(t('Your files'))}</button>`;
}

function drawView() {
  if (!root?.isConnected || !base) return;
  const m = root.querySelector<HTMLElement>('.dbmain')!, tb = table()!, v = view();
  const keepFocus = (document.activeElement as HTMLElement | null)?.dataset.dbsearch !== undefined;
  const fields = tb.fields.filter(f => !v.hidden?.includes(f.id));
  const rows = M.visible(tb, v, base, search);
  const filters = (v.filters ?? []).map((fl, i) => { const f = tb.fields.find(x => x.id === fl.field); return f ? `<span class="dbchip">${esc(f.name)} ${esc(opName(fl.op))}${fl.value ? ` “${esc(fl.value)}”` : ''}<button class="iconbtn" data-dbunfilter="${i}" aria-label="${esc(t('Remove this filter'))}">${I(IC.x)}</button></span>` : ''; }).join('');
  const sort = v.sort?.[0] ? tb.fields.find(f => f.id === v.sort![0].field) : undefined;
  const choice = tb.fields.filter(f => f.type === 'select'), dates = tb.fields.filter(f => f.type === 'date');
  m.innerHTML = `<div class="dbviews" role="tablist" aria-label="${esc(t('Views'))}">${tb.views.map(x => `<button class="press" role="tab" data-dbview="${x.id}" aria-selected="${x.id === v.id}">${I(VIEW_IC[x.kind])}<span>${esc(x.name)}</span></button>`).join('')}
      <label class="dbnewview"><span class="sr-hide">${esc(t('Add a view'))}</span><select data-dbnewview aria-label="${esc(t('Add a view'))}"><option value="">${esc(t('+ View'))}</option>${(['grid', 'kanban', 'calendar', 'gallery', 'form'] as ViewKind[]).map(k => `<option value="${k}">${esc(viewName(k))}</option>`).join('')}</select></label>
      <span class="spacer"></span>${tb.views.length > 1 ? `<button class="iconbtn press" data-dbact="delview" aria-label="${esc(t('Remove this view'))}" title="${esc(t('Remove this view'))}">${I(IC.trash)}</button>` : ''}</div>
    ${v.kind === 'form' ? '' : `<div class="dbbar"><label class="rssearch">${I('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>')}<input type="search" data-dbsearch value="${esc(search)}" placeholder="${esc(t('Find in {table}', { table: tb.name }))}" aria-label="${esc(t('Find'))}"></label>
      <button class="secondary press dbtool" data-dbact="filter">${I(IC.filter)}<span>${esc(t('Filter'))}</span></button>
      <button class="secondary press dbtool" data-dbact="sort">${I(IC.sort)}<span>${esc(sort ? `${sort.name} ${v.sort![0].desc ? '↓' : '↑'}` : t('Sort'))}</span></button>
      ${v.kind === 'kanban' ? `<label class="dbpick"><span>${esc(t('Columns by'))}</span><select data-dbgroup>${choice.map(f => `<option value="${f.id}"${f.id === v.group ? ' selected' : ''}>${esc(f.name)}</option>`).join('') || `<option value="">${esc(t('Add a Choice field first'))}</option>`}</select></label>` : ''}
      ${v.kind === 'calendar' ? `<label class="dbpick"><span>${esc(t('By'))}</span><select data-dbdate>${dates.map(f => `<option value="${f.id}"${f.id === v.date ? ' selected' : ''}>${esc(f.name)}</option>`).join('') || `<option value="">${esc(t('Add a Date field first'))}</option>`}</select></label>` : ''}
      <span class="spacer"></span><span class="dbshown">${esc(rows.length === tb.rows.length ? tn(rows.length, '{n} record', '{n} records') : t('{n} of {all}', { n: rows.length, all: tb.rows.length }))}</span>
      <button class="primary press dbtool" data-dbact="addrow">${I(IC.plus)}${esc(t('Add record'))}</button></div>
      ${filters ? `<div class="dbfilters">${(v.filters?.length ?? 0) > 1 ? `<label class="dbpick"><select data-dbmatch><option value="all"${v.match !== 'any' ? ' selected' : ''}>${esc(t('All of these'))}</option><option value="any"${v.match === 'any' ? ' selected' : ''}>${esc(t('Any of these'))}</option></select></label>` : ''}${filters}</div>` : ''}`}
    <div class="dbview ${v.kind}">${v.kind === 'grid' ? grid(tb, fields, rows) : v.kind === 'kanban' ? kanban(tb, rows, v) : v.kind === 'calendar' ? calendar(tb, rows, v) : v.kind === 'gallery' ? gallery(tb, fields, rows) : formView(tb)}</div>`;
  if (keepFocus) { const s = m.querySelector<HTMLInputElement>('[data-dbsearch]'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); }
}

const cellText = (f: Field, v: Value) => M.toText(f, v, base ?? undefined);
const shown = (f: Field, v: Value) => {
  if (f.type === 'check') return `<span class="dbtick" aria-label="${v ? esc(t('Yes')) : esc(t('No'))}">${v ? I('<path d="m5 12 5 5 9-10"/>') : ''}</span>`;
  if ((f.type === 'tags' || f.type === 'link' || f.type === 'select') && v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) return cellText(f, v).split(', ').map(x => `<span class="dbpill${f.type === 'link' ? ' link' : ''}">${esc(x)}</span>`).join('');
  if (f.type === 'url' && typeof v === 'string' && /^https?:/i.test(v)) return `<span class="dburl">${esc(v)}</span>`;
  return esc(cellText(f, v));
};
function grid(tb: Table, fields: Field[], rows: Row[]): string {
  if (!rows.length && !tb.rows.length) return `<div class="dbempty">${I(IC.table, 'ico')}<p>${esc(t('No records yet. Add one, or bring in a CSV, Excel or SQLite file.'))}</p></div>`;
  return `<div class="dbscroll"><table class="dbt"><thead><tr><th class="dbn" aria-label="${esc(t('Record'))}"></th>${fields.map(f => `<th><button class="dbfield press" data-dbfield="${f.id}" title="${esc(typeName(f.type))}">${I(TYPE_IC[f.type])}<span>${esc(f.name)}</span></button></th>`).join('')}<th class="dbn"><button class="iconbtn press" data-dbact="addfield" aria-label="${esc(t('Add a field'))}" title="${esc(t('Add a field'))}">${I(IC.plus)}</button></th></tr></thead>
    <tbody>${rows.slice(0, 2000).map((r, i) => `<tr data-row="${r.id}"><td class="dbn"><span>${i + 1}</span><button class="iconbtn press" data-dbopen="${r.id}" aria-label="${esc(t('Open record {n}', { n: i + 1 }))}" title="${esc(t('Open the record'))}">${I('<path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>')}</button></td>${fields.map(f => `<td class="${f.type}" data-cell="${f.id}" tabindex="0">${shown(f, r.v[f.id])}</td>`).join('')}<td class="dbn"><button class="iconbtn press" data-dbdelrow="${r.id}" aria-label="${esc(t('Delete record {n}', { n: i + 1 }))}" title="${esc(t('Delete'))}">${I(IC.trash)}</button></td></tr>`).join('')}</tbody>
    <tfoot><tr><td class="dbn"></td>${fields.map(f => `<td class="${f.type}">${f.type === 'money' || f.type === 'number' ? `<small>${esc(t('Sum'))}</small> ${esc(M.aggregate(rows.map(r => r.v[f.id]), 'sum').toLocaleString(locale(), { minimumFractionDigits: f.type === 'money' ? 2 : 0, maximumFractionDigits: 2 }))}` : ''}</td>`).join('')}<td class="dbn"></td></tr></tfoot></table>${rows.length > 2000 ? `<p class="hint">${esc(t('The first 2,000 shown. A filter or Find narrows them.'))}</p>` : ''}</div>`;
}
function kanban(tb: Table, rows: Row[], v: View): string {
  const g = tb.fields.find(f => f.id === v.group && f.type === 'select');
  if (!g) return `<div class="dbempty">${I(IC.kanban, 'ico')}<p>${esc(t('A board puts records in columns by a Choice field (like Status). Add one, then pick it above.'))}</p></div>`;
  const cols = [...(g.options ?? []), ...(rows.some(r => !r.v[g.id]) ? [''] : [])], title = M.primary(tb), extra = tb.fields.filter(f => f !== title && f !== g).slice(0, 2);
  return `<div class="dbboard">${cols.map(c => { const rs = rows.filter(r => (r.v[g.id] ?? '') === c); return `<section class="dbcol" data-col="${esc(c)}"><h3>${esc(c || t('No {field}', { field: g.name }))}<small>${rs.length}</small></h3>${rs.slice(0, 300).map(r => `<button class="dbcard press" draggable="true" data-card="${r.id}" data-dbopen="${r.id}"><b>${esc(cellText(title, r.v[title.id]) || '—')}</b>${extra.map(f => (r.v[f.id] === null || r.v[f.id] === undefined || r.v[f.id] === '' ? '' : `<small>${shown(f, r.v[f.id])}</small>`)).join('')}</button>`).join('')}<button class="dbadd press" data-dbaddin="${esc(c)}">${I(IC.plus)}${esc(t('Add'))}</button></section>`; }).join('')}</div>`;
}
function calendar(tb: Table, rows: Row[], v: View): string {
  const d = tb.fields.find(f => f.id === v.date && f.type === 'date');
  if (!d) return `<div class="dbempty">${I(IC.calendar, 'ico')}<p>${esc(t('A calendar places records on a Date field. Add one, then pick it above.'))}</p></div>`;
  const now = new Date(), [y, mo] = (month || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`).split('-').map(Number);
  const first = new Date(y, mo - 1, 1), start = (first.getDay() + 6) % 7, days = new Date(y, mo, 0).getDate(), title = M.primary(tb);
  const cells: string[] = [];
  for (let i = 0; i < Math.ceil((start + days) / 7) * 7; i++) {
    const day = i - start + 1, iso = `${y}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const rs = day >= 1 && day <= days ? rows.filter(r => r.v[d.id] === iso) : [];
    cells.push(`<div class="dbday${day < 1 || day > days ? ' out' : ''}${iso === now.toISOString().slice(0, 10) ? ' today' : ''}">${day >= 1 && day <= days ? `<span>${day}</span>${rs.slice(0, 4).map(r => `<button class="dbev press" data-dbopen="${r.id}">${esc(cellText(title, r.v[title.id]) || '—')}</button>`).join('')}${rs.length > 4 ? `<small>${esc(t('+{n} more', { n: rs.length - 4 }))}</small>` : ''}` : ''}</div>`);
  }
  const wd = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' }));
  return `<div class="dbcalhead"><button class="iconbtn press" data-dbmonth="-1" aria-label="${esc(t('Previous month'))}">${I('<path d="M15 6l-6 6 6 6"/>')}</button><h3>${esc(first.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }))}</h3><button class="iconbtn press" data-dbmonth="1" aria-label="${esc(t('Next month'))}">${I('<path d="m9 6 6 6-6 6"/>')}</button></div>
    <div class="dbcal">${wd.map(x => `<div class="dbwd">${esc(x)}</div>`).join('')}${cells.join('')}</div>`;
}
function gallery(tb: Table, fields: Field[], rows: Row[]): string {
  if (!rows.length) return `<div class="dbempty">${I(IC.gallery, 'ico')}<p>${esc(t('No records to show.'))}</p></div>`;
  const title = M.primary(tb);
  return `<div class="dbgallery">${rows.slice(0, 500).map(r => `<button class="dbgcard press" data-dbopen="${r.id}"><b>${esc(cellText(title, r.v[title.id]) || '—')}</b><dl>${fields.filter(f => f !== title).slice(0, 4).map(f => `<dt>${esc(f.name)}</dt><dd>${shown(f, r.v[f.id]) || '—'}</dd>`).join('')}</dl></button>`).join('')}</div>`;
}
function formView(tb: Table): string {
  return `<form class="dbform" data-dbform><h3>${esc(t('New record in {table}', { table: tb.name }))}</h3>${tb.fields.map(f => editor(f, null, true)).join('')}<div class="row"><span class="grow"></span><button class="primary press" type="submit">${esc(t('Add record'))}</button></div></form>`;
}

/** A field's editor in a form (a record's own window, or the Form view). */
function editor(f: Field, v: Value, fresh = false): string {
  const id = `dbf-${f.id}`, label = `<label for="${id}">${I(TYPE_IC[f.type])}${esc(f.name)}</label>`;
  const val = esc(v === null || v === undefined ? '' : f.type === 'link' || f.type === 'tags' ? '' : String(v));
  switch (f.type) {
    case 'long': return `<div class="dbfld">${label}<textarea id="${id}" name="${f.id}" rows="3">${esc(typeof v === 'string' ? v : '')}</textarea></div>`;
    case 'check': return `<div class="dbfld check"><input type="checkbox" id="${id}" name="${f.id}"${v ? ' checked' : ''}>${label}</div>`;
    case 'date': return `<div class="dbfld">${label}<input type="date" id="${id}" name="${f.id}" value="${typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''}"></div>`;
    case 'number': case 'money': return `<div class="dbfld">${label}<input id="${id}" name="${f.id}" inputmode="decimal" value="${val}"></div>`;
    case 'select': return `<div class="dbfld">${label}<select id="${id}" name="${f.id}"><option value=""></option>${(f.options ?? []).map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
    case 'tags': return `<div class="dbfld">${label}<input id="${id}" name="${f.id}" value="${esc(Array.isArray(v) ? v.join(', ') : '')}" placeholder="${esc(t('Separate with commas'))}"></div>`;
    case 'link': {
      const tb = base!.tables.find(x => x.id === f.link); if (!tb) return '';
      const p = M.primary(tb), on = new Set(Array.isArray(v) ? v : []);
      return `<fieldset class="dbfld links"><legend>${I(TYPE_IC.link)}${esc(f.name)} <small>${esc(t('in {table}', { table: tb.name }))}</small></legend><div class="dblinks">${tb.rows.slice(0, 500).map(r => `<label><input type="checkbox" name="${f.id}" value="${r.id}"${on.has(r.id) ? ' checked' : ''}>${esc(String(r.v[p.id] ?? '') || '—')}</label>`).join('') || `<p class="hint">${esc(t('{table} has no records yet.', { table: tb.name }))}</p>`}</div></fieldset>`;
    }
    default: return `<div class="dbfld">${label}<input id="${id}" name="${f.id}" type="${f.type === 'email' ? 'email' : f.type === 'url' ? 'url' : 'text'}" value="${val}"${fresh && f === table()?.fields[0] ? ' autofocus' : ''}></div>`;
  }
}
/** The values of a record's form. */
function readForm(form: HTMLFormElement, tb: Table): Record<string, Value> {
  const fd = new FormData(form), out: Record<string, Value> = {};
  for (const f of tb.fields) {
    if (f.type === 'check') out[f.id] = fd.has(f.id);
    else if (f.type === 'link') out[f.id] = fd.getAll(f.id).map(String);
    else out[f.id] = M.fromText(f, String(fd.get(f.id) ?? ''));
  }
  return out;
}

/** A record in its own window: every field to change, and Delete. */
function openRecord(id: string) {
  const tb = table()!, r = tb.rows.find(x => x.id === id); if (!r) return;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<form class="dialog wide dbrec" role="dialog" aria-modal="true" aria-label="${esc(cellText(M.primary(tb), r.v[M.primary(tb).id]) || t('Record'))}"><h2>${esc(cellText(M.primary(tb), r.v[M.primary(tb).id]) || t('Record'))}</h2>
    ${tb.fields.map(f => editor(f, r.v[f.id] ?? null)).join('')}
    <div class="row"><button class="secondary press" type="button" data-del>${I(IC.trash)}${esc(t('Delete'))}</button><span class="grow"></span><button class="secondary press" type="button" data-x>${esc(t('Cancel'))}</button><button class="primary press" type="submit">${esc(t('Save'))}</button></div></form>`;
  document.body.append(wrap);
  const form = wrap.querySelector('form')!, close = () => wrap.remove();
  form.addEventListener('submit', e => { e.preventDefault(); const vals = readForm(form, tb); close(); change(b => { const row = b.tables.find(x => x.id === tb.id)!.rows.find(x => x.id === id); if (row) row.v = { ...row.v, ...vals }; }, 'all'); });
  wrap.addEventListener('click', e => { const el = e.target as HTMLElement; if (el === wrap || el.closest('[data-x]')) close(); if (el.closest('[data-del]')) { close(); deleteRows([id]); } });
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  form.querySelector<HTMLElement>('input, textarea, select')?.focus();
}
function deleteRows(ids: string[]) {
  const gone = new Set(ids);
  change(b => { const tb = b.tables.find(x => x.id === tableId)!; tb.rows = tb.rows.filter(r => !gone.has(r.id)); for (const ot of b.tables) for (const f of ot.fields) if (f.type === 'link' && f.link === tb.id) for (const r of ot.rows) { const v = r.v[f.id]; if (Array.isArray(v)) r.v[f.id] = v.filter(x => !gone.has(x)); } }, 'all');
  toast(tn(ids.length, '{n} record deleted. Ctrl+Z brings it back.', '{n} records deleted. Ctrl+Z brings them back.'));
}

/* ---------------------------------------------------------------- editing a cell in the grid */
function editCell(td: HTMLElement) {
  const tb = table()!, f = tb.fields.find(x => x.id === td.dataset.cell), rid = td.closest<HTMLElement>('[data-row]')?.dataset.row, r = tb.rows.find(x => x.id === rid);
  if (!f || !r || td.querySelector('input, select, textarea')) return;
  if (f.type === 'check') { change(b => { const row = b.tables.find(x => x.id === tb.id)!.rows.find(x => x.id === r.id)!; row.v[f.id] = !row.v[f.id]; }); return; }
  if (f.type === 'link' || f.type === 'long') { openRecord(r.id); return; }
  const v = r.v[f.id];
  td.innerHTML = f.type === 'select' ? `<select>${['', ...(f.options ?? [])].map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}<option value="\u0000new">${esc(t('New choice…'))}</option></select>`
    : `<input type="${f.type === 'date' ? 'date' : 'text'}" value="${esc(v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : String(v))}">`;
  const el = td.querySelector<HTMLInputElement | HTMLSelectElement>('input, select')!;
  el.focus(); if (el instanceof HTMLInputElement && el.type === 'text') el.select();
  let done = false;
  const commit = async (keep: boolean) => {
    if (done) return; done = true;
    if (!keep) { drawView(); return; }
    let text = el.value;
    if (text === '\u0000new') { const { askText } = await import('../app/form'); const n = (await askText(t('New choice'), ''))?.trim(); if (!n) { drawView(); return; } text = n; change(b => { const ff = b.tables.find(x => x.id === tb.id)!.fields.find(x => x.id === f.id)!; ff.options = [...new Set([...(ff.options ?? []), n])]; }); }
    const nv = M.fromText(f, text);
    if (JSON.stringify(nv) === JSON.stringify(v ?? null)) { drawView(); return; }
    change(b => { const row = b.tables.find(x => x.id === tb.id)!.rows.find(x => x.id === r.id); if (row) row.v[f.id] = nv; });
    root?.querySelector<HTMLElement>(`[data-row="${r.id}"] [data-cell="${f.id}"]`)?.focus();
  };
  el.addEventListener('keydown', ev => { const e = ev as KeyboardEvent; if (e.key === 'Enter') { e.preventDefault(); void commit(true); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); void commit(false); } });
  el.addEventListener('blur', () => void commit(true));
  if (el instanceof HTMLSelectElement) el.addEventListener('change', () => void commit(true));
}

/* ---------------------------------------------------------------- events */
async function onClick(e: Event) {
  const el = e.target as HTMLElement, btn = el.closest<HTMLElement>('button'), d = btn?.dataset ?? {};
  if (!btn) { const td = el.closest<HTMLElement>('td[data-cell]'); if (td) editCell(td); return; }
  if (d.dbtable) { tableId = d.dbtable; viewId = ''; search = ''; draw(); return; }
  if (d.dbview) { viewId = d.dbview; drawView(); return; }
  if (d.dbopen) { openRecord(d.dbopen); return; }
  if (d.dbdelrow) { deleteRows([d.dbdelrow]); return; }
  if (d.dbfield) { await fieldForm(d.dbfield); return; }
  if (d.dbunfilter) { const i = Number(d.dbunfilter); change(b => { const v = b.tables.find(x => x.id === table()!.id)!.views.find(x => x.id === view().id)!; v.filters = (v.filters ?? []).filter((_, k) => k !== i); }); return; }
  if (d.dbmonth) { const [y, m] = (month || new Date().toISOString().slice(0, 7)).split('-').map(Number), n = new Date(y, m - 1 + Number(d.dbmonth), 1); month = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`; drawView(); return; }
  if (d.dbaddin !== undefined) { const g = view().group!; addRow({ [g]: d.dbaddin || null }); return; }
  switch (d.dbact) {
    case 'addrow': addRow(); return;
    case 'addfield': await fieldForm(); return;
    case 'newtable': { const { askText } = await import('../app/form'); const n = (await askText(t('Name the table'), ''))?.trim(); if (!n) return; const tb = M.newTable(n.slice(0, 80)); tb.fields[0].name = t('Name'); tb.fields[1].name = t('Notes'); change(b => { b.tables.push(tb); }, 'all'); tableId = tb.id; viewId = ''; draw(); return; }
    case 'rename': { const { askText } = await import('../app/form'); const n = (await askText(t('Name the database'), base!.name))?.trim(); if (n) change(b => { b.name = n.slice(0, 120); }, 'all'); return; }
    case 'filter': await filterForm(); return;
    case 'sort': await sortForm(); return;
    case 'delview': change(b => { const tb = b.tables.find(x => x.id === table()!.id)!; tb.views = tb.views.filter(v => v.id !== view().id); }, 'view'); viewId = ''; drawView(); return;
    case 'live': await toggleLive(); return;
    case 'query': await (await import('../database/panels')).queryPanel(base!, table()!.id, { saveView: (fl, match) => addView('grid', fl, match), open: openInSheets }); return;
    case 'chart': {
      const b = base!, tb = table()!, grid = M.gridOf(tb, b), S = await import('../database/store');
      const live = b.live ? { book: S.liveBookId(b), sheet: tb.name.slice(0, 31) || 'Table', sheetId: tb.id, range: { r: 0, c: 0, r2: grid.length - 1, c2: Math.max(0, grid[0].length - 1) } } : undefined;
      await (await import('../viz/studio')).openViz({ source: { id: `d:${b.id}:${tb.id}`, name: `${b.name} › ${tb.name}`, grid, ...(live ? { live } : {}) } });
      return;
    }
    case 'report': await (await import('../database/panels')).reportPanel(base!, table()!.id, openInSheets); return;
    case 'dups': await (await import('../database/panels')).dupsPanel(base!, table()!.id, gs => { undo.push(JSON.stringify(base)); redo.length = 0; let nb = base!; for (const ids of gs) nb = M.merge(nb, table()!.id, ids); set(nb); draw(); }); return;
    case 'clean': await cleanForm(); return;
    case 'export': await exportForm(); return;
    case 'import': await importFiles(); return;
    case 'fromcollect': await fromCollect(); return;
    case 'fromfiles': await fromYourFiles(); return;
  }
}
async function onChange(e: Event) {
  const el = e.target as HTMLSelectElement, d = el.dataset;
  if (d.dbbase !== undefined) {
    if (el.value === '\u0000new') { const { askText } = await import('../app/form'); const n = (await askText(t('Name the database'), ''))?.trim(); if (n) { const b = M.newBase(n); b.tables[0].name = t('Table 1'); b.tables[0].fields[0].name = t('Name'); b.tables[0].fields[1].name = t('Notes'); await (await import('../database/store')).saveBase(b); all = [b, ...all]; choose(b); } else draw(); return; }
    if (el.value === '\u0000open') { await importFiles('.sqlite,.sqlite3,.db,.db3'); return; }
    const b = all.find(x => x.id === el.value); if (b) choose(b); return;
  }
  if (d.dbnewview !== undefined && el.value) { addView(el.value as ViewKind); return; }
  if (d.dbgroup !== undefined) { change(b => { b.tables.find(x => x.id === table()!.id)!.views.find(x => x.id === view().id)!.group = el.value || undefined; }); return; }
  if (d.dbdate !== undefined) { change(b => { b.tables.find(x => x.id === table()!.id)!.views.find(x => x.id === view().id)!.date = el.value || undefined; }); return; }
  if (d.dbmatch !== undefined) { change(b => { b.tables.find(x => x.id === table()!.id)!.views.find(x => x.id === view().id)!.match = el.value === 'any' ? 'any' : 'all'; }); return; }
}
function onKey(e: KeyboardEvent) {
  const mod = e.ctrlKey || e.metaKey, tag = (e.target as HTMLElement).tagName;
  if (mod && e.key.toLowerCase() === 'z' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) { e.preventDefault(); if (e.shiftKey) step(redo, undo); else step(undo, redo); return; }
  if (mod && e.key.toLowerCase() === 'y' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) { e.preventDefault(); step(redo, undo); return; }
  const td = (e.target as HTMLElement).closest<HTMLElement>('td[data-cell]');
  if (td && !td.querySelector('input, select') && (e.key === 'Enter' || e.key === 'F2')) { e.preventDefault(); editCell(td); return; }
  if (td && !td.querySelector('input, select') && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
    const tr = td.parentElement as HTMLTableRowElement, i = [...tr.children].indexOf(td), rtl = document.documentElement.dir === 'rtl';
    const next = e.key === 'ArrowUp' ? (tr.previousElementSibling?.children[i] as HTMLElement) : e.key === 'ArrowDown' ? (tr.nextElementSibling?.children[i] as HTMLElement) : (((e.key === 'ArrowRight') !== rtl ? td.nextElementSibling : td.previousElementSibling) as HTMLElement);
    if (next?.dataset.cell) { e.preventDefault(); next.focus(); }
  }
  if ((e.target as HTMLElement).closest('form[data-dbform]') && e.key === 'Enter' && mod) { e.preventDefault(); (e.target as HTMLElement).closest('form')!.requestSubmit(); }
}
/* the Form view adds a record and stays ready for the next */
document.addEventListener('submit', e => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('form[data-dbform]'); if (!form || !root?.contains(form)) return;
  e.preventDefault();
  const vals = readForm(form, table()!);
  addRow(vals, false);
  toast(t('Added to {table}.', { table: table()!.name }), 'ok');
});

function choose(b: Base) { base = b; tableId = b.tables[0].id; viewId = ''; search = ''; undo.length = 0; redo.length = 0; try { localStorage.setItem(CUR, b.id); } catch { /* not kept */ } draw(); }
function addRow(vals: Record<string, Value> = {}, open = true) {
  const r: Row = { id: M.uid('r'), v: vals };
  change(b => { b.tables.find(x => x.id === table()!.id)!.rows.push(r); }, 'all');
  if (open && view().kind === 'grid') requestAnimationFrame(() => { const td = root?.querySelector<HTMLElement>(`[data-row="${r.id}"] td[data-cell]`); td?.scrollIntoView({ block: 'nearest' }); if (td) editCell(td); });
}
function addView(kind: ViewKind, filters?: Filter[], match?: 'all' | 'any') {
  const tb = table()!, v: View = { id: M.uid('v'), name: viewName(kind), kind, ...(filters?.length ? { filters, name: t('{kind} (filtered)', { kind: viewName(kind) }) } : {}), ...(match ? { match } : {}) };
  if (kind === 'kanban') v.group = tb.fields.find(f => f.type === 'select')?.id;
  if (kind === 'calendar') v.date = tb.fields.find(f => f.type === 'date')?.id;
  change(b => { b.tables.find(x => x.id === tb.id)!.views.push(v); });
  viewId = v.id; drawView();
}

/* ---------------------------------------------------------------- small forms */
async function fieldForm(id?: string) {
  const tb = table()!, f = id ? tb.fields.find(x => x.id === id) : undefined;
  const { askForm } = await import('../app/form');
  const others = base!.tables.filter(x => x.id !== tb.id);
  const v = await askForm(f ? t('Field') : t('New field'), [
    { k: 'text', id: 'name', label: t('Name'), value: f?.name ?? '', required: true, raw: true },
    { k: 'select', id: 'type', label: t('Kind'), value: f?.type ?? 'text', raw: true, options: M.FIELD_TYPES.filter(k => k !== 'link' || others.length || f?.type === 'link').map(k => [k, typeName(k)] as [string, string]) },
    { k: 'text', id: 'options', label: t('Choices (for a Choice or Tags field), separated by commas'), value: (f?.options ?? []).join(', '), raw: true },
    ...(others.length ? [{ k: 'select' as const, id: 'link', label: t('Links to (for a Link field)'), value: f?.link ?? others[0].id, raw: true, options: others.map(x => [x.id, x.name] as [string, string]) }] : []),
    ...(f && tb.fields.length > 1 ? [{ k: 'check' as const, id: 'del', label: t('Delete this field and its values'), value: false, raw: true }] : []),
  ], f ? t('Save') : t('Add'));
  if (!v) return;
  const type = v.type as FieldType, name = String(v.name).trim().slice(0, 120) || t('Field'), options = String(v.options ?? '').split(',').map(s => s.trim()).filter(Boolean);
  change(b => {
    const t2 = b.tables.find(x => x.id === tb.id)!;
    if (f && v.del) { t2.fields = t2.fields.filter(x => x.id !== f.id); for (const r of t2.rows) delete r.v[f.id]; return; }
    const nf: Field = { id: f?.id ?? M.uid('f'), name, type, ...(type === 'select' || type === 'tags' ? { options: options.length ? options : [...new Set(t2.rows.map(r => r.v[f?.id ?? ''] as string).filter(x => typeof x === 'string' && x))] } : {}), ...(type === 'link' ? { link: String(v.link) } : {}) };
    if (!f) { t2.fields.push(nf); return; }
    const at = t2.fields.findIndex(x => x.id === f.id); t2.fields[at] = nf;
    /* a field's kind changed: its values written again in the new kind */
    if (f.type !== type) for (const r of t2.rows) r.v[nf.id] = type === 'link' ? [] : M.fromText(nf, M.toText(f, r.v[f.id] ?? null, b));
  }, 'all');
}
async function filterForm() {
  const tb = table()!, { askForm } = await import('../app/form');
  const v = await askForm(t('Filter'), [
    { k: 'select', id: 'field', label: t('Field'), value: tb.fields[0].id, raw: true, options: tb.fields.map(f => [f.id, f.name] as [string, string]) },
    { k: 'select', id: 'op', label: t('Is it'), value: 'contains', raw: true, options: OPS.map(o => [o, opName(o)] as [string, string]) },
    { k: 'text', id: 'value', label: t('Value'), value: '', raw: true },
  ], t('Add filter'));
  if (!v) return;
  change(b => { const vw = b.tables.find(x => x.id === tb.id)!.views.find(x => x.id === view().id)!; vw.filters = [...(vw.filters ?? []), { field: String(v.field), op: v.op as Op, ...(String(v.value).trim() ? { value: String(v.value).trim() } : {}) }]; });
}
async function sortForm() {
  const tb = table()!, cur = view().sort?.[0], { askForm } = await import('../app/form');
  const v = await askForm(t('Sort'), [
    { k: 'select', id: 'field', label: t('Field'), value: cur?.field ?? '', raw: true, options: [['', t('As added')], ...tb.fields.map(f => [f.id, f.name] as [string, string])] },
    { k: 'select', id: 'dir', label: t('Order'), value: cur?.desc ? 'desc' : 'asc', raw: true, options: [['asc', t('A to Z, smallest first')], ['desc', t('Z to A, biggest first')]] },
  ], t('Sort'));
  if (!v) return;
  change(b => { const vw = b.tables.find(x => x.id === tb.id)!.views.find(x => x.id === view().id)!; vw.sort = v.field ? [{ field: String(v.field), ...(v.dir === 'desc' ? { desc: true } : {}) }] : undefined; });
}
async function cleanForm() {
  const tb = table()!, { askForm } = await import('../app/form');
  const text = tb.fields.filter(f => f.type !== 'link' && f.type !== 'check');
  const v = await askForm(t('Clean'), [
    { k: 'select', id: 'field', label: t('Field'), value: text[0]?.id ?? '', raw: true, options: text.map(f => [f.id, f.name] as [string, string]) },
    { k: 'select', id: 'how', label: t('Make it'), value: 'trim', raw: true, options: [['trim', t('Without extra spaces')], ['title', t('Capitalised Like This')], ['upper', t('ALL CAPITALS')], ['lower', t('all small letters')], ['dates', t('Dates written one way (2026-12-31)')], ['numbers', t('Numbers (from “$1,240.00” and the like)')]] },
  ], t('Clean'));
  if (!v) return;
  const r = M.clean(base!, tb.id, String(v.field), v.how as M.Clean);
  if (!r.changed) { toast(t('Nothing to change: the field is tidy already.')); return; }
  undo.push(JSON.stringify(base)); redo.length = 0; set(r.base); draw();
  toast(tn(r.changed, '{n} value tidied. Ctrl+Z puts it back.', '{n} values tidied. Ctrl+Z puts them back.'), 'ok');
}
async function toggleLive() {
  const b = base!;
  if (!b.live) {
    const S = await import('../database/store');
    change(x => { x.live = true; }, 'all');
    await S.mirror(base!);
    toast(t('{name} is in the project now. In Write, Insert ▸ Live value puts its values in documents; Research ▸ Compile keeps them up to date.', { name: b.name }), 'ok');
  } else change(x => { delete x.live; }, 'all');
}

/* ---------------------------------------------------------------- in and out */
async function openInSheets(grid: (string | number)[][], name: string) {
  const io = await import('../office/sheet-io'), s = io.newSheet(name.slice(0, 31) || 'Table');
  grid.forEach((row, r) => row.forEach((v, c) => { if (v !== '' && v !== null && v !== undefined) s.cells.set(io.key(r, c), String(v)); }));
  const { openSheet } = await import('../office/sheet');
  openSheet(undefined, { id: `W${Date.now().toString(36)}`, name, book: [s] });
}
async function exportForm() {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Export'), [{ k: 'select', id: 'as', label: t('As'), value: 'sqlite', raw: true, options: [['sqlite', t('SQLite database (.sqlite), every table')], ['xlsx', t('Excel workbook (.xlsx), a sheet a table')], ['csv', t('CSV, this table')], ['sheets', t('Open this table in Sheets')]] }], t('Export'));
  if (!v) return;
  const b = base!, tb = table()!, safe = b.name.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'Database';
  const { keepFile } = await import('../app/native');
  if (v.as === 'sheets') { await openInSheets(M.gridOf(tb, b), tb.name); return; }
  if (v.as === 'csv') { const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s); await keepFile(`${tb.name.replace(/[\\/:*?"<>|]/g, '') || 'Table'}.csv`, new TextEncoder().encode(M.gridOf(tb, b).map(r => r.map(cell).join(',')).join('\r\n')), 'text/csv'); return; }
  if (v.as === 'xlsx') {
    const io = await import('../office/sheet-io');
    const book = b.tables.map(x => { const s = io.newSheet(x.name.slice(0, 31) || 'Table'); M.gridOf(x, b).forEach((row, r) => row.forEach((c, k) => { if (c !== '') s.cells.set(io.key(r, k), c); })); return s; });
    await keepFile(`${safe}.xlsx`, io.writeXlsx(book, b.name), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return;
  }
  const { toSqlite } = await import('../database/sqlite');
  await keepFile(`${safe}.sqlite`, await toSqlite(b), 'application/vnd.sqlite3');
}
/** CSV, Excel or SQLite files: a SQLite file opens as its own database; the others come in as new tables here. */
async function importFiles(accept = '.csv,.tsv,.xlsx,.xlsm,.sqlite,.sqlite3,.db,.db3') {
  const { pickFiles } = await import('../app/actions');
  for (const f of await pickFiles(accept, true)) await importFile(f);
}
export async function importFile(f: { name: string; bytes: Uint8Array }) {
  try {
    if (/\.(sqlite3?|db3?)$/i.test(f.name) || new TextDecoder().decode(f.bytes.subarray(0, 15)) === 'SQLite format 3') {
      const { fromSqlite } = await import('../database/sqlite'), b = await fromSqlite(f.bytes, f.name);
      if (all.some(x => x.id === b.id)) b.id = M.uid('b');
      await (await import('../database/store')).saveBase(b); all = [b, ...all]; choose(b);
      toast(t('{name} opened: {n} tables.', { name: f.name, n: b.tables.length }), 'ok');
      return;
    }
    const io = await import('../office/sheet-io'), grids: { name: string; rows: string[][] }[] = [];
    if (/\.(xlsx|xlsm)$/i.test(f.name)) { const { gridsOf } = await import('./collect'); for (const g of await gridsOf(io.readXlsx(f.bytes))) grids.push({ name: g.name, rows: g.rows }); }
    else { const text = (await import('../formats/registry')).decodeText(f.bytes); grids.push({ name: f.name.replace(/\.[^.]+$/, ''), rows: io.parseDelimited(text, io.guessSeparator(text, f.name)).slice(0, 200_000) }); }
    const made = grids.filter(g => g.rows.length).map(g => M.tableFrom(g.name, g.rows));
    if (!made.length) { toast(t('{name} has no rows to bring in.', { name: f.name })); return; }
    change(b => { if (starterOnly(b)) b.tables = []; b.tables.push(...made); }, 'all');
    tableId = made[0].id; viewId = ''; draw();
    toast(tn(made[0].rows.length, '{n} record brought in from {name}.', '{n} records brought in from {name}.', { name: f.name }), 'ok');
  } catch (e) { toast(t('{name} could not be brought in: {reason}', { name: f.name, reason: (e as Error).message }), 'bad'); }
}
/** A database that holds only the empty table it started with: what is brought in takes that table's place. */
const starterOnly = (b: Base) => b.tables.length === 1 && !b.tables[0].rows.length && b.tables[0].fields.length <= 2 && b.tables[0].fields.every(f => f.type === 'text' || f.type === 'long');
async function fromCollect() {
  const { collected } = await import('./collect');
  const { rows, cols } = await collected();
  if (!rows.length) { toast(t("Collect's table is empty. Open the files to collect from (invoices, forms, lists), then try again.")); return; }
  const grid = [cols.map(c => c.label), ...rows.map(r => cols.map(c => r.values.get(c.key) ?? ''))];
  const tb = M.tableFrom(t('Collected'), grid);
  change(b => { if (starterOnly(b)) b.tables = []; b.tables.push(tb); }, 'all'); tableId = tb.id; viewId = ''; draw();
  toast(tn(tb.rows.length, '{n} record brought in from Collect.', '{n} records brought in from Collect.'), 'ok');
}
async function fromYourFiles() {
  const Y = await import('../library/files'), files = await Y.sortedFiles();
  if (!files.length) { toast(t('Your files has nothing sorted yet. Open it from the start screen and choose folders first.')); return; }
  const { askForm } = await import('../app/form'), { CAT_IDS } = await import('../library/sort');
  const cats = CAT_IDS.filter(c => files.some(f => f.s.cat === c));
  const v = await askForm(t('Your files'), [{ k: 'select', id: 'cat', label: t('Category'), value: cats.includes('invoice') ? 'invoice' : cats[0], raw: true, options: cats.map(c => [c, Y.catName(c)] as [string, string]) }], t('Bring in'));
  if (!v) return;
  const list = files.filter(f => f.s.cat === v.cat);
  const grid = [[t('File'), t('From'), t('Date'), t('Amount'), t('Due'), t('Where')], ...list.map(f => [f.e.name, f.s.facts.party ?? '', f.s.facts.date ?? '', f.s.facts.amount === undefined ? '' : `${f.s.facts.currency ?? ''}${f.s.facts.amount}`, f.s.facts.due ?? '', f.e.path])];
  const tb = M.tableFrom(Y.catName(v.cat as Parameters<typeof Y.catName>[0]), grid);
  change(b => { if (starterOnly(b)) b.tables = []; b.tables.push(tb); }, 'all'); tableId = tb.id; viewId = ''; draw();
  toast(tn(tb.rows.length, '{n} record brought in from Your files.', '{n} records brought in from Your files.'), 'ok');
}
