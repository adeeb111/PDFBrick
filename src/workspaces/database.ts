/* Database Studio: databases of linked tables, kept on this computer. Tables at the side; the records shown as a grid,
   a board (by a choice), a calendar (by a date), a gallery or a form. Filters and sorting are kept with each view.
   Query (find and total without SQL), Duplicates (find and merge), Clean (tidy a field), Report (totals by group, with
   bars). Import CSV, Excel, SQLite, Collect's table or Your files; export SQLite, Excel, or open in Sheets. A Live
   database is kept in the project as a workbook, so its values can be shown in documents and kept up to date. */
import { toggleMenu } from '../app/menu';
import { esc, toast } from '../app/dom';
import { state, refresh, unsavedElsewhere, lastSaves } from '../app/state';
import { t, tn, locale, plain } from '../i18n/i18n';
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
const undo: Base[] = [], redo: Base[] = [];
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
  el.addEventListener('input', e => { const s = (e.target as HTMLElement).closest<HTMLInputElement>('[data-dbsearch]'); if (s) { search = s.value; clearTimeout(finding); finding = window.setTimeout(drawRows, (table()?.rows.length ?? 0) > 300 ? 180 : 0); } });
  el.addEventListener('input', findLinks);
  el.addEventListener('keydown', onKey);
  el.addEventListener('dragstart', e => { const c = (e.target as HTMLElement).closest<HTMLElement>('[data-card]'); if (c && e.dataTransfer) { e.dataTransfer.setData('text/x-db-row', c.dataset.card!); e.dataTransfer.effectAllowed = 'move'; } });
  el.addEventListener('dragover', e => { const col = (e.target as HTMLElement).closest<HTMLElement>('[data-col]'); if (col && e.dataTransfer?.types.includes('text/x-db-row')) { e.preventDefault(); col.classList.add('dropon'); } });
  el.addEventListener('dragleave', e => (e.target as HTMLElement).closest('[data-col]')?.classList.remove('dropon'));
  el.addEventListener('drop', e => {
    const col = (e.target as HTMLElement).closest<HTMLElement>('[data-col]'), id = e.dataTransfer?.getData('text/x-db-row'); if (!col || !id) return;
    e.preventDefault(); col.classList.remove('dropon');
    const g = view().group, f = table()!.fields.find(x => x.id === g); if (!f) return;
    const tid = table()!.id; change(b => { const r = b.tables.find(x => x.id === tid)!.rows.find(x => x.id === id); if (r) r.v[f.id] = col.dataset.col || null; });
  });
  await load();
}

async function load() {
  const S = await import('../database/store');
  S.onSaved((id, gone) => void (gone ? deletedElsewhere(id) : savedElsewhere(id)));
  await flush();
  const kept = await S.readBases();
  /* (an empty list would look like the databases are gone) */
  if (!kept) {
    base = null;
    if (root?.isConnected) { root.querySelector('.dbmain')!.innerHTML = `<div class="dbempty">${I(IC.table, 'ico')}<p>${esc(t('Your databases could not be read just now. They are still on this computer.'))}</p><button class="secondary press" data-dbretry>${esc(t('Try again'))}</button></div>`; root.querySelector('[data-dbretry]')!.addEventListener('click', e => { e.stopPropagation(); void load(); }); }
    return;
  }
  /* (one that could not be saved is still here as it was changed) */
  all = kept.map(b => waiting.get(b.id) ?? b); for (const b of kept) if (!waiting.has(b.id)) seen.set(b.id, b.updated);
  for (const b of waiting.values()) if (!all.some(x => x.id === b.id)) all.unshift(b);
  if (!all.length) { const b = M.newBase(t('My database')); b.tables[0].name = t('Table 1'); b.tables[0].fields[0].name = t('Name'); b.tables[0].fields[1].name = t('Notes'); keep(b); all = [b]; }
  let want = ''; try { want = localStorage.getItem(CUR) ?? ''; } catch { /* not kept */ }
  base = all.find(b => b.id === want) ?? all[0];
  tableId = table()!.id;
  draw();
}

/* ---------------------------------------------------------------- changes, saving, undo */
/** A change: the database before it is kept for Undo; saved soon after (and kept in the project when Live). */
function change(fn: (b: Base) => void, redraw: 'all' | 'view' = 'view') {
  if (!base) return;
  const b = M.copyBase(base); fn(b); done(b);
  if (redraw === 'all') draw(); else drawView();
}
/** A changed database takes the place of the one shown, which is kept for Undo. */
function done(b: Base) {
  if (!base) return;
  undo.push(base); redo.length = 0; trim();
  set(b);
}
/* (a big database is kept for fewer steps back) */
const size = (b: Base) => b.tables.reduce((n, x) => n + x.rows.length, 1), trim = () => { while (undo.length > 40 || (undo.length > 3 && undo.reduce((n, b) => n + size(b), 0) > 1_000_000)) undo.shift(); };
function set(b: Base) {
  /* always later than the one before, so a save by another window is told apart; a Live one's records keep their lines,
     those of Undo too */
  b.updated = Math.max(Date.now(), (base?.id === b.id ? base.updated : 0) + 1);
  if (b.live) b.lines = M.linesOf(b, base?.id === b.id ? base.lines ?? b.lines : b.lines);
  base = b; all = all.map(x => (x.id === b.id ? b : x));
  keep(b);
}
/** The databases changed and not saved yet (each soon after its last change), and the `updated` each was last saved or
 *  read with. */
const waiting = new Map<string, Base>(), seen = new Map<string, number>();
let timer = 0, saving: Promise<void> = Promise.resolve();
/** The databases whose last save did not work. */
const failed = new Set<string>();
function keep(b: Base) { waiting.set(b.id, b); clearTimeout(timer); timer = window.setTimeout(() => void flush(), 300); }
function flush(): Promise<void> {
  clearTimeout(timer);
  return saving = saving.then(async () => {
    const S = await import('../database/store');
    for (const b of [...waiting.values()]) {
      const r = await S.saveBase(b, seen.get(b.id));
      if (r === 'failed') {
        if (!failed.has(b.id)) toast(t('{name} could not be saved. Leave this window open: it is tried again with your next change.', { name: b.name }), 'bad', { label: t('Try again'), run: () => void flush() });
        failed.add(b.id); continue;
      }
      failed.delete(b.id);
      if (waiting.get(b.id) === b) waiting.delete(b.id);
      if (r === 'ok') { seen.set(b.id, b.updated); if (b.live) await S.mirror(b).catch(() => toast(t('{name} is saved, but the project did not get its new values.', { name: b.name }), 'bad')); }
      else await apart(b);
    }
  }).catch(() => undefined);
}
/** Another window saved this database after it was read here: both are kept, the changes made here as a database of
 *  their own. */
async function apart(mine: Base) {
  const S = await import('../database/store'), theirs = await S.readBase(mine.id), latest = waiting.get(mine.id) ?? mine;
  waiting.delete(mine.id);
  const b: Base = { ...latest, id: M.uid('b'), name: plain(t('{name} (changed in this window)', { name: latest.name })) }; delete b.live; delete b.lines;
  all = [b, ...all.flatMap(x => (x.id !== mine.id ? [x] : theirs ? [theirs] : []))]; if (theirs) seen.set(theirs.id, theirs.updated);
  if (base?.id === mine.id) { base = b; undo.length = redo.length = 0; try { localStorage.setItem(CUR, b.id); } catch { /* not kept */ } draw(); }
  if (await S.saveBase(b) === 'ok') seen.set(b.id, b.updated); else keep(b);
  toast(theirs ? t('{name} was also changed in another window. Both are kept: yours is now {copy}.', { name: mine.name, copy: b.name }) : t('{name} was deleted in another window. Your changes are kept as {copy}.', { name: mine.name, copy: b.name }), 'bad');
}
/** Another window saved a database: with nothing of it waiting here, it is shown as it is now. */
async function savedElsewhere(id: string) {
  await saving;
  if (waiting.has(id)) return;
  const b = await (await import('../database/store')).readBase(id);
  if (!b || waiting.has(id) || seen.get(id) === b.updated) return;
  seen.set(id, b.updated); all = all.some(x => x.id === id) ? all.map(x => (x.id === id ? b : x)) : [b, ...all];
  if (base?.id === id) { base = b; undo.length = redo.length = 0; tableId = table()!.id; }
  /* (not while a cell is being typed in) */
  if (!(root?.contains(document.activeElement) && (document.activeElement as HTMLElement).matches('td input, td select, form *'))) draw();
}
/** Another window deleted a database: it goes here too. One changed here is kept as a database of its own (flush, apart). */
async function deletedElsewhere(id: string) {
  await saving;
  if (waiting.has(id)) { await flush(); return; }
  seen.delete(id); all = all.filter(x => x.id !== id);
  if (base?.id === id) { undo.length = redo.length = 0; tableId = viewId = ''; await load(); } else if (root?.isConnected) draw();
}
if (typeof addEventListener === 'function') { addEventListener('pagehide', () => void flush()); document.addEventListener('visibilitychange', () => { if (document.hidden) void flush(); }); }
/* (what is still not saved after three seconds is asked about, not waited for) */
lastSaves.add(async () => { if (!waiting.size) return; await Promise.race([flush(), new Promise(r => setTimeout(r, 3000))]); for (const id of waiting.keys()) failed.add(id); });
unsavedElsewhere.add(() => [...waiting.values()].filter(b => failed.has(b.id)).map(b => b.name));
function step(from: Base[], to: Base[]) { if (!base || !from.length) return; to.push(base); set({ ...from.pop()! }); tableId = table()!.id; draw(); }

/* ---------------------------------------------------------------- drawing */
function draw() { if (!root?.isConnected || !base) return; drawHead(); drawSide(); drawView(); }

function drawHead() {
  const h = root!.querySelector<HTMLElement>('.dbhead')!, b = base!;
  h.innerHTML = `<label class="dbpick"><span class="sr-hide">${esc(t('Database'))}</span><select data-dbbase aria-label="${esc(t('Database'))}">${all.map(x => `<option value="${x.id}"${x.id === b.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="\u0000new">${esc(t('New database…'))}</option><option value="\u0000open">${esc(t('Open a SQLite file…'))}</option></select></label>
    <button class="iconbtn press" data-dbact="rename" aria-label="${esc(t('Rename the database'))}" title="${esc(t('Rename'))}">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}</button>
    <button class="iconbtn press" data-dbact="delete" aria-label="${esc(t('Delete a table or the database'))}" title="${esc(t('Delete…'))}">${I(IC.trash)}</button>
    <span class="dbcount">${esc(tn(b.tables.reduce((n, x) => n + x.rows.length, 0), '{n} record', '{n} records'))}</span>${hintBtn(t('Tables of records kept on this computer. Link records across tables, see them as a grid, a board, a calendar or cards, and find, total and tidy them without writing SQL.'), t('Database'))}
    <span class="spacer"></span>
    ${b.tables.some(x => x.rows.length) ? `<button class="secondary press dbtool" data-dbact="chart">${I('<path d="M4 20V10M10 20V4M16 20v-7M3 20h18"/>')}<span>${esc(t('Chart'))}</span></button>
    <span class="menuwrap"><button class="secondary press dbtool" data-dbtools aria-haspopup="menu" aria-expanded="false">${I(IC.query)}<span>${esc(t('Tools'))}</span></button><span class="menu dbmenu" role="menu" hidden>
      <button class="mi" role="menuitem" data-dbact="query">${I(IC.query)}${esc(t('Query'))}</button><button class="mi" role="menuitem" data-dbact="report">${I(IC.report)}${esc(t('Report'))}</button>
      <button class="mi" role="menuitem" data-dbact="dups">${I(IC.dups)}${esc(t('Duplicates'))}</button><button class="mi" role="menuitem" data-dbact="clean">${I(IC.clean)}${esc(t('Clean'))}</button></span></span>` : ''}
    <button class="secondary press dbtool" data-dbact="export">${I(IC.up)}<span>${esc(t('Export'))}</span></button>
    <button class="secondary press dbtool" data-dbact="live" aria-pressed="${!!b.live}" title="${esc(t('Keep this database in the project, so its values can be put in documents and kept up to date'))}">${I(IC.live)}<span>${esc(b.live ? t('Live in documents') : t('Use in documents'))}</span></button>`;
}

function drawSide() {
  const s = root!.querySelector<HTMLElement>('.dbside')!, b = base!, tb = table()!;
  s.innerHTML = `<p class="dbsec">${esc(t('Tables'))}</p>${b.tables.map(x => `<button class="dbtab press" data-dbtable="${x.id}" aria-current="${x.id === tb.id}">${I(IC.table)}<span>${esc(x.name)}</span><small>${x.rows.length}</small></button>`).join('')}
    <button class="dbadd press" data-dbact="newtable">${I(IC.plus)}${esc(t('New table'))}</button>
    <p class="dbsec">${esc(t('Show'))}</p>
    <button class="dbadd press" data-dbact="charts">${I('<path d="M4 20V10M10 20V4M16 20v-7M3 20h18"/>')}${esc(t('Charts and dashboards'))}</button>
    <p class="dbsec">${esc(t('Bring in'))}</p>
    <button class="dbadd press" data-dbact="import">${I(IC.down)}${esc(t('CSV, Excel or SQLite…'))}</button>
    <button class="dbadd press" data-dbact="fromcollect">${I(IC.table)}${esc(t("Collect's table"))}</button>
    <button class="dbadd press" data-dbact="gather">${I('<rect x="3" y="4" width="11" height="16" rx="1.5"/><path d="M3 9h11M3 14h11M17 8h4M17 12h4M17 16h4"/>')}${esc(t('Gather from files'))}</button>
    <button class="dbadd press" data-dbact="fromfiles">${I('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>')}${esc(t('Your files'))}</button>`;
}

const viewBody = (tb: Table, v: View, fields: Field[], rows: Row[]) => (v.kind === 'grid' ? grid(tb, fields, rows) : v.kind === 'kanban' ? kanban(tb, rows, v) : v.kind === 'calendar' ? calendar(tb, rows, v) : v.kind === 'gallery' ? gallery(tb, fields, rows) : formView(tb));
const countText = (tb: Table, rows: Row[]) => (rows.length === tb.rows.length ? tn(rows.length, '{n} record', '{n} records') : t('{n} of {all}', { n: rows.length, all: tb.rows.length }));
let finding = 0;
/** Find: only the records are drawn again, so the box being typed in stays as it is. */
function drawRows() {
  const host = root?.isConnected && base ? root.querySelector<HTMLElement>('.dbview') : null; if (!host) return;
  const tb = table()!, v = view(), rows = M.visible(tb, v, base!, search);
  host.innerHTML = viewBody(tb, v, tb.fields.filter(f => !v.hidden?.includes(f.id)), rows);
  const n = root!.querySelector('.dbshown'); if (n) n.textContent = countText(tb, rows);
}

function drawView() {
  if (!root?.isConnected || !base) return;
  const m = root.querySelector<HTMLElement>('.dbmain')!, tb = table()!, v = view();
  const at = document.activeElement as HTMLInputElement | null, caret = at?.dataset.dbsearch !== undefined ? at.selectionStart ?? at.value.length : -1;
  const fields = tb.fields.filter(f => !v.hidden?.includes(f.id));
  const rows = M.visible(tb, v, base, search);
  const filters = (v.filters ?? []).map((fl, i) => { const f = tb.fields.find(x => x.id === fl.field); return `<span class="dbchip">${esc(f?.name ?? t('(deleted field)'))} ${esc(opName(fl.op))}${fl.value ? ` “${esc(fl.value)}”` : ''}<button class="iconbtn" data-dbunfilter="${i}" aria-label="${esc(t('Remove this filter'))}">${I(IC.x)}</button></span>`; }).join('');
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
      <span class="spacer"></span><span class="dbshown">${esc(countText(tb, rows))}</span>
      <button class="primary press dbtool" data-dbact="addrow">${I(IC.plus)}${esc(t('Add record'))}</button></div>
      ${filters ? `<div class="dbfilters">${(v.filters?.length ?? 0) > 1 ? `<label class="dbpick"><select data-dbmatch><option value="all"${v.match !== 'any' ? ' selected' : ''}>${esc(t('All of these'))}</option><option value="any"${v.match === 'any' ? ' selected' : ''}>${esc(t('Any of these'))}</option></select></label>` : ''}${filters}</div>` : ''}`}
    <div class="dbview ${v.kind}">${viewBody(tb, v, fields, rows)}</div>`;
  if (caret >= 0) { const s = m.querySelector<HTMLInputElement>('[data-dbsearch]'); s?.focus(); s?.setSelectionRange(caret, caret); }
}

const cellText = (f: Field, v: Value) => M.toText(f, v, base ?? undefined);
const shown = (f: Field, v: Value) => {
  if (f.type === 'check') return `<span class="dbtick" aria-label="${v ? esc(t('Yes')) : esc(t('No'))}">${v ? I('<path d="m5 12 5 5 9-10"/>') : ''}</span>`;
  if ((f.type === 'tags' || f.type === 'link' || f.type === 'select') && v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) return M.parts(f, v, base ?? undefined).map(x => `<span class="dbpill${f.type === 'link' ? ' link' : ''}">${esc(x)}</span>`).join('');
  if (f.type === 'url' && typeof v === 'string' && /^https?:/i.test(v)) return `<span class="dburl">${esc(v)}</span>`;
  return esc(cellText(f, v));
};
function grid(tb: Table, fields: Field[], rows: Row[]): string {
  if (!rows.length && !tb.rows.length) return `<div class="dbempty">${I(IC.table, 'ico')}<p>${esc(t('No records yet. Add one, or bring in a CSV, Excel or SQLite file.'))}</p></div>`;
  return `<div class="dbscroll"><table class="dbt"><thead><tr><th class="dbn" aria-label="${esc(t('Record'))}"></th>${fields.map(f => `<th><button class="dbfield press" data-dbfield="${f.id}" title="${esc(typeName(f.type))}">${I(TYPE_IC[f.type])}<span>${esc(f.name)}</span></button></th>`).join('')}<th class="dbn"><button class="iconbtn press" data-dbact="addfield" aria-label="${esc(t('Add a field'))}" title="${esc(t('Add a field'))}">${I(IC.plus)}</button></th></tr></thead>
    <tbody>${rows.slice(0, 2000).map((r, i) => `<tr data-row="${r.id}"><td class="dbn"><span>${i + 1}</span><button class="iconbtn press" data-dbopen="${r.id}" aria-label="${esc(t('Open record {n}', { n: i + 1 }))}" title="${esc(t('Open the record'))}">${I('<path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>')}</button></td>${fields.map(f => `<td class="${f.type}" data-cell="${f.id}" tabindex="0">${shown(f, r.v[f.id])}</td>`).join('')}<td class="dbn"><button class="iconbtn press" data-dbdelrow="${r.id}" aria-label="${esc(t('Delete record {n}', { n: i + 1 }))}" title="${esc(t('Delete'))}">${I(IC.trash)}</button></td></tr>`).join('')}</tbody>
    <tfoot><tr><td class="dbn"></td>${fields.map(f => `<td class="${f.type}">${f.type === 'money' || f.type === 'number' ? total(f, rows) : ''}</td>`).join('')}<td class="dbn"></td></tr></tfoot></table>${rows.length > 2000 ? `<p class="hint">${esc(t('The first 2,000 shown. A filter or Find narrows them.'))}</p>` : ''}</div>`;
}
/** A column's sum, and how many of its values are not in it. */
function total(f: Field, rows: Row[]): string {
  const vs = rows.map(r => r.v[f.id]), sum = M.aggregate(vs, 'sum'), out = M.notNumbers(vs);
  return (sum === null ? '' : `<small>${esc(t('Sum'))}</small> ${esc(f.unit ? M.toText(f, sum) : sum.toLocaleString(locale(), { minimumFractionDigits: f.type === 'money' ? 2 : 0, maximumFractionDigits: f.type === 'money' ? 2 : 10 }))}`)
    + (out ? `<small class="dbout" title="${esc(t('Not numbers, or in another currency'))}">${esc(tn(out, '{n} value left out', '{n} values left out'))}</small>` : '');
}
function kanban(tb: Table, rows: Row[], v: View): string {
  const g = tb.fields.find(f => f.id === v.group && f.type === 'select');
  if (!g) return `<div class="dbempty">${I(IC.kanban, 'ico')}<p>${esc(t('A board puts records in columns by a Choice field (like Status). Add one, then pick it above.'))}</p></div>`;
  /* (a value that is no longer a choice still has its column) */
  const cols = [...new Set([...(g.options ?? []), ...rows.map(r => String(r.v[g.id] ?? '')).filter(Boolean), ...(rows.some(r => !r.v[g.id]) ? [''] : [])])], title = M.primary(tb), extra = tb.fields.filter(f => f !== title && f !== g).slice(0, 2);
  return `<div class="dbboard">${cols.map(c => { const rs = rows.filter(r => String(r.v[g.id] ?? '') === c); return `<section class="dbcol" data-col="${esc(c)}"><h3>${esc(c || t('No {field}', { field: g.name }))}<small>${rs.length}</small></h3>${rs.slice(0, 300).map(r => `<button class="dbcard press" draggable="true" data-card="${r.id}" data-dbopen="${r.id}"><b>${esc(cellText(title, r.v[title.id]) || '—')}</b>${extra.map(f => (r.v[f.id] === null || r.v[f.id] === undefined || r.v[f.id] === '' ? '' : `<small>${shown(f, r.v[f.id])}</small>`)).join('')}</button>`).join('')}${rs.length > 300 ? `<small>${esc(t('+{n} more', { n: rs.length - 300 }))}</small>` : ''}<button class="dbadd press" data-dbaddin="${esc(c)}">${I(IC.plus)}${esc(t('Add'))}</button></section>`; }).join('')}</div>`;
}
function calendar(tb: Table, rows: Row[], v: View): string {
  const d = tb.fields.find(f => f.id === v.date && f.type === 'date');
  if (!d) return `<div class="dbempty">${I(IC.calendar, 'ico')}<p>${esc(t('A calendar places records on a Date field. Add one, then pick it above.'))}</p></div>`;
  const now = new Date(), [y, mo] = (month || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`).split('-').map(Number);
  const first = new Date(y, mo - 1, 1), start = (first.getDay() + 6) % 7, days = new Date(y, mo, 0).getDate(), title = M.primary(tb);
  const cells: string[] = [], today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  for (let i = 0; i < Math.ceil((start + days) / 7) * 7; i++) {
    const day = i - start + 1, iso = `${y}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const rs = day >= 1 && day <= days ? rows.filter(r => r.v[d.id] === iso) : [];
    cells.push(`<div class="dbday${day < 1 || day > days ? ' out' : ''}${iso === today ? ' today' : ''}">${day >= 1 && day <= days ? `<span>${day}</span>${rs.slice(0, 4).map(r => `<button class="dbev press" data-dbopen="${r.id}">${esc(cellText(title, r.v[title.id]) || '—')}</button>`).join('')}${rs.length > 4 ? `<small>${esc(t('+{n} more', { n: rs.length - 4 }))}</small>` : ''}` : ''}</div>`);
  }
  const wd = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' }));
  return `<div class="dbcalhead"><button class="iconbtn press" data-dbmonth="-1" aria-label="${esc(t('Previous month'))}">${I('<path d="M15 6l-6 6 6 6"/>')}</button><h3>${esc(first.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }))}</h3><button class="iconbtn press" data-dbmonth="1" aria-label="${esc(t('Next month'))}">${I('<path d="m9 6 6 6-6 6"/>')}</button></div>
    <div class="dbcal">${wd.map(x => `<div class="dbwd">${esc(x)}</div>`).join('')}${cells.join('')}</div>`;
}
function gallery(tb: Table, fields: Field[], rows: Row[]): string {
  if (!rows.length) return `<div class="dbempty">${I(IC.gallery, 'ico')}<p>${esc(t('No records to show.'))}</p></div>`;
  const title = M.primary(tb);
  return `<div class="dbgallery">${rows.slice(0, 500).map(r => `<button class="dbgcard press" data-dbopen="${r.id}"><b>${esc(cellText(title, r.v[title.id]) || '—')}</b><dl>${fields.filter(f => f !== title).slice(0, 4).map(f => `<dt>${esc(f.name)}</dt><dd>${shown(f, r.v[f.id]) || '—'}</dd>`).join('')}</dl></button>`).join('')}</div>${rows.length > 500 ? `<p class="hint">${esc(t('The first 500 shown. A filter or Find narrows them.'))}</p>` : ''}`;
}
function formView(tb: Table): string {
  return `<form class="dbform" data-dbform><h3>${esc(t('New record in {table}', { table: tb.name }))}</h3>${tb.fields.map(f => editor(f, null, true)).join('')}<div class="row"><span class="grow"></span><button class="primary press" type="submit">${esc(t('Add record'))}</button></div></form>`;
}

/** The records a Link field can point at: those ticked first, whatever the list's length (a value that finds no record
 *  stays too), then the first of the others that have the words looked for. */
const LINKS = 500;
function linkList(f: Field, tb: Table, on: Set<string>, find = ''): string {
  const q = find.trim().toLowerCase(), rest = tb.rows.filter(r => !on.has(r.id) && (!q || M.rowName(tb, r, base!).toLowerCase().includes(q)));
  const list = [...[...on].map(x => ({ id: x, r: M.rowOf(tb, x) })), ...rest.slice(0, LINKS).map(r => ({ id: r.id, r }))];
  return list.map(x => `<label><input type="checkbox" name="${f.id}" value="${esc(x.id)}"${on.has(x.id) ? ' checked' : ''}>${esc(x.r ? M.rowName(tb, x.r, base!) || '—' : x.id)}</label>`).join('') + (rest.length > LINKS ? `<p class="hint">${esc(t('+{n} more', { n: rest.length - LINKS }))}</p>` : '') || `<p class="hint">${esc(q ? t('No records to show.') : t('{table} has no records yet.', { table: tb.name }))}</p>`;
}
/** Words typed in a long list's Find box: the ticked records stay, the others are those that have the words. */
function findLinks(e: Event) {
  const s = (e.target as HTMLElement).closest<HTMLInputElement>('[data-dblinkfind]'), box = s?.closest('fieldset')?.querySelector<HTMLElement>('.dblinks'); if (!s || !box) return;
  const f = table()?.fields.find(x => x.id === s.dataset.dblinkfind), tb = base?.tables.find(x => x.id === f?.link); if (!f || !tb) return;
  box.innerHTML = linkList(f, tb, new Set([...box.querySelectorAll<HTMLInputElement>('input:checked')].map(x => x.value)), s.value);
}

/** A field's editor in a form (a record's own window, or the Form view). */
function editor(f: Field, v: Value, fresh = false): string {
  const id = `dbf-${f.id}`, label = `<label for="${id}">${I(TYPE_IC[f.type])}${esc(f.name)}</label>`;
  const val = esc(v === null || v === undefined ? '' : f.type === 'link' || f.type === 'tags' ? '' : String(v));
  if (M.isBlob(v)) return `<div class="dbfld">${label}<input id="${id}" disabled value="${esc(cellText(f, v))}"></div>`;
  switch (f.type) {
    case 'long': return `<div class="dbfld">${label}<textarea id="${id}" name="${f.id}" rows="3">${esc(typeof v === 'string' ? v : '')}</textarea></div>`;
    case 'check': return `<div class="dbfld check"><input type="checkbox" id="${id}" name="${f.id}"${v ? ' checked' : ''}>${label}</div>`;
    /* (a date kept as it was written, like 31/02/2026, is shown so: a date box would come up empty and lose it) */
    case 'date': return `<div class="dbfld">${label}<input type="${!v || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? 'date' : 'text'}" id="${id}" name="${f.id}" value="${val}"></div>`;
    case 'number': case 'money': return `<div class="dbfld">${label}<input id="${id}" name="${f.id}" inputmode="decimal" value="${val}"></div>`;
    case 'select': return `<div class="dbfld">${label}<select id="${id}" name="${f.id}"><option value=""></option>${[...new Set([...(f.options ?? []), ...(typeof v === 'string' && v ? [v] : [])])].map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
    case 'tags': return `<div class="dbfld">${label}<input id="${id}" name="${f.id}" value="${esc(Array.isArray(v) ? v.join(', ') : '')}" placeholder="${esc(t('Separate with commas'))}"></div>`;
    case 'link': {
      const tb = base!.tables.find(x => x.id === f.link); if (!tb) return '';
      /* (the Find box belongs to no form: Enter in it does not save the record) */
      const on = new Set(Array.isArray(v) ? v : []), long = tb.rows.length - on.size > LINKS;
      return `<fieldset class="dbfld links"><legend>${I(TYPE_IC.link)}${esc(f.name)} <small>${esc(t('in {table}', { table: tb.name }))}</small></legend>${long ? `<input type="search" form="" data-dblinkfind="${f.id}" aria-label="${esc(t('Find'))}" placeholder="${esc(t('Find'))}">` : ''}<div class="dblinks">${linkList(f, tb, on)}</div></fieldset>`;
    }
    default: return `<div class="dbfld">${label}<input id="${id}" name="${f.id}" type="${f.type === 'email' ? 'email' : f.type === 'url' ? 'url' : 'text'}" value="${val}"${fresh && f === table()?.fields[0] ? ' autofocus' : ''}></div>`;
  }
}
/** The values of a record's form (what was not changed in it stays exactly as it is), and the units typed with them. */
function readForm(form: HTMLFormElement, tb: Table, was: Record<string, Value> = {}): { vals: Record<string, Value>; units: [string, string][] } {
  const fd = new FormData(form), out: Record<string, Value> = {}, units: [string, string][] = [];
  for (const f of tb.fields) {
    const box = form.querySelector<HTMLInputElement>(`#dbf-${f.id}`);
    if (box?.disabled || (box && 'defaultValue' in box && box.type !== 'checkbox' && f.id in was && box.value === box.defaultValue)) continue;
    if (f.type === 'check') { if (fd.has(f.id) !== !!was[f.id] || !(f.id in was)) out[f.id] = fd.has(f.id); }
    else if (f.type === 'link') out[f.id] = fd.getAll(f.id).map(String);
    else { const x = M.typed(tb, f, String(fd.get(f.id) ?? '')); out[f.id] = x.v; if (x.unit) units.push([f.id, x.unit]); }
  }
  return { vals: out, units };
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
  wrap.addEventListener('input', findLinks);
  form.addEventListener('submit', e => { e.preventDefault(); const { vals, units } = readForm(form, tb, r.v); close(); if (!Object.keys(vals).length) return; change(b => { const t2 = b.tables.find(x => x.id === tb.id), row = t2?.rows.find(x => x.id === id); if (row) row.v = { ...row.v, ...vals }; for (const [f, u] of units) { const ff = t2?.fields.find(x => x.id === f); if (ff) ff.unit = u; } }, 'all'); });
  wrap.addEventListener('click', e => { const el = e.target as HTMLElement; if (el === wrap || el.closest('[data-x]')) close(); if (el.closest('[data-del]')) { close(); deleteRows([id]); } });
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  form.querySelector<HTMLElement>('input, textarea, select')?.focus();
}
function deleteRows(ids: string[]) {
  const gone = new Set(ids), tid = table()!.id;
  change(b => { const tb = b.tables.find(x => x.id === tid)!; tb.rows = tb.rows.filter(r => !gone.has(r.id)); for (const ot of b.tables) for (const f of ot.fields) if (f.type === 'link' && f.link === tb.id) for (const r of ot.rows) { const v = r.v[f.id]; if (Array.isArray(v)) r.v[f.id] = v.filter(x => !gone.has(x)); } }, 'all');
  toast(tn(ids.length, '{n} record deleted. Ctrl+Z brings it back.', '{n} records deleted. Ctrl+Z brings them back.'));
}

/* ---------------------------------------------------------------- editing a cell in the grid */
/** The pointer is down; and the cell left by that press, kept when its click comes (or right after it). */
let pressed = false, late: (() => void) | null = null;
const settle = () => { const f = late; late = null; f?.(); };
if (typeof addEventListener === 'function') {
  addEventListener('pointerdown', () => { pressed = true; }, true);
  for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { pressed = false; setTimeout(settle); }, true);
}
/** What was pressed, found again after the grid was drawn anew. */
function again(el: HTMLElement): HTMLElement {
  if (el.isConnected) return el;
  const it = el.closest<HTMLElement>('button, td[data-cell]'); if (!it) return el;
  const row = it.closest<HTMLElement>('[data-row]')?.dataset.row, own = [...it.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  return (own && root?.querySelector<HTMLElement>(`${row && it.dataset.row === undefined ? `[data-row="${CSS.escape(row)}"] ` : ''}${it.localName}${own}`)) || el;
}
function editCell(td: HTMLElement) {
  const tb = table()!, f = tb.fields.find(x => x.id === td.dataset.cell), rid = td.closest<HTMLElement>('[data-row]')?.dataset.row, r = tb.rows.find(x => x.id === rid);
  if (!f || !r || td.querySelector('input, select, textarea')) return;
  if (f.type === 'check') { change(b => { const row = b.tables.find(x => x.id === tb.id)!.rows.find(x => x.id === r.id)!; row.v[f.id] = !row.v[f.id]; }); return; }
  if (f.type === 'link' || f.type === 'long') { openRecord(r.id); return; }
  const v = r.v[f.id];
  if (M.isBlob(v)) { toast(t('This cell holds a picture or file from the database. It is kept as it is.')); return; }
  td.innerHTML = f.type === 'select' ? `<select>${[...new Set(['', ...(f.options ?? []), ...(typeof v === 'string' ? [v] : [])])].map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}<option value="\u0000new">${esc(t('New choice…'))}</option></select>`
    : `<input type="${f.type === 'date' && (!v || /^\d{4}-\d{2}-\d{2}$/.test(String(v))) ? 'date' : 'text'}" value="${esc(v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : String(v))}">`;
  const el = td.querySelector<HTMLInputElement | HTMLSelectElement>('input, select')!;
  el.focus(); if (el instanceof HTMLInputElement && el.type === 'text') el.select();
  let done = false;
  const commit = async (keep: boolean) => {
    if (done) return; done = true;
    if (!keep) { drawView(); return; }
    /* (left by a press elsewhere: the keyboard stays where that press put it) */
    const find = !!document.activeElement?.matches('[data-dbsearch]');
    let text = el.value, added = '';
    if (text === '\u0000new') { const { askText } = await import('../app/form'); const n = (await askText(t('New choice'), ''))?.trim(); if (!n) { drawView(); return; } text = added = n; }
    const was = v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : String(v);
    if (text === was && !added) { drawView(); return; }
    const { v: nv, unit } = M.typed(tb, f, text);
    /* a new choice and the cell set to it are one change, so one Undo takes back both */
    change(b => { const t2 = b.tables.find(x => x.id === tb.id), row = t2?.rows.find(x => x.id === r.id); if (row) row.v[f.id] = nv; const ff = t2?.fields.find(x => x.id === f.id); if (unit && ff) ff.unit = unit; if (added && ff) ff.options = [...new Set([...(ff.options ?? []), added])]; });
    if (find) { root?.querySelector<HTMLElement>('[data-dbsearch]')?.focus(); return; }
    /* (a record that no longer fits the search or a filter has gone: its place is taken by the first one, or Find) */
    (root?.querySelector<HTMLElement>(`[data-row="${r.id}"] [data-cell="${f.id}"]`) ?? root?.querySelector<HTMLElement>(`[data-cell="${f.id}"]`) ?? root?.querySelector<HTMLElement>('[data-dbsearch]'))?.focus();
  };
  /* Tab keeps what was typed and goes on to the next cell, Shift+Tab to the one before */
  const goOn = async (by: number) => {
    const all = [...(root?.querySelectorAll<HTMLElement>('td[data-cell]') ?? [])], to = all[all.indexOf(td) + by], at = to && `[data-row="${to.closest<HTMLElement>('[data-row]')?.dataset.row}"] td[data-cell="${to.dataset.cell}"]`;
    await commit(true);
    const next = at ? root?.querySelector<HTMLElement>(at) : null; if (!next) return;
    next.focus(); if (!['check', 'link', 'long'].includes(table()?.fields.find(x => x.id === next.dataset.cell)?.type ?? '')) editCell(next);
  };
  el.addEventListener('keydown', ev => { const e = ev as KeyboardEvent; if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); void goOn(e.shiftKey ? -1 : 1); } if (e.key === 'Enter') { e.preventDefault(); void commit(true); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); void commit(false); } });
  /* (left by pressing something: kept once that press is a click, or the button pressed would be drawn anew under it) */
  el.addEventListener('blur', () => { if (pressed && !done) late = () => void commit(true); else void commit(true); });
  if (el instanceof HTMLSelectElement) el.addEventListener('change', () => void commit(true));
}

/* ---------------------------------------------------------------- events */
async function onClick(e: Event) {
  settle();
  const el = again(e.target as HTMLElement), btn = el.closest<HTMLElement>('button'), d = btn?.dataset ?? {};
  /* Tools: Query, Report, Duplicates and Clean in one menu (UI redesign 1.1) */
  const menu = root?.querySelector<HTMLElement>('.dbmenu');
  if (d.dbtools !== undefined && menu) { toggleMenu(btn!, menu); return; }
  if (!btn) { const td = el.closest<HTMLElement>('td[data-cell]'); if (td) editCell(td); return; }
  if (d.dbtable) { tableId = d.dbtable; viewId = ''; search = ''; draw(); return; }
  if (d.dbview) { viewId = d.dbview; drawView(); return; }
  if (d.dbopen) { openRecord(d.dbopen); return; }
  if (d.dbdelrow) { deleteRows([d.dbdelrow]); return; }
  if (d.dbfield) { await fieldForm(d.dbfield); return; }
  if (d.dbunfilter) { const i = Number(d.dbunfilter); change(b => { const v = b.tables.find(x => x.id === table()!.id)!.views.find(x => x.id === view().id)!; v.filters = (v.filters ?? []).filter((_, k) => k !== i); }); return; }
  if (d.dbmonth) { const [y, m] = (month || `${new Date().getFullYear()}-${new Date().getMonth() + 1}`).split('-').map(Number), n = new Date(y, m - 1 + Number(d.dbmonth), 1); month = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`; drawView(); return; }
  if (d.dbaddin !== undefined) { const g = view().group!; addRow({ [g]: d.dbaddin || null }); return; }
  switch (d.dbact) {
    case 'addrow': addRow(); return;
    case 'addfield': await fieldForm(); return;
    case 'newtable': { const { askText } = await import('../app/form'); const n = (await askText(t('Name the table'), ''))?.trim(); if (!n) return; const tb = M.newTable(n.slice(0, 80)); tb.fields[0].name = t('Name'); tb.fields[1].name = t('Notes'); change(b => { b.tables.push(tb); }, 'all'); tableId = tb.id; viewId = ''; draw(); return; }
    case 'rename': { const { askText } = await import('../app/form'); const n = (await askText(t('Name the database'), base!.name))?.trim(); if (n) change(b => { b.name = n.slice(0, 120); }, 'all'); return; }
    case 'delete': await deleteForm(); return;
    case 'filter': await filterForm(); return;
    case 'sort': await sortForm(); return;
    case 'delview': change(b => { const tb = b.tables.find(x => x.id === table()!.id)!; tb.views = tb.views.filter(v => v.id !== view().id); }, 'view'); viewId = ''; drawView(); return;
    case 'live': await toggleLive(); return;
    case 'query': await (await import('../database/panels')).queryPanel(base!, table()!.id, { saveView: (fl, match) => addView('grid', fl, match), open: openInSheets }); return;
    case 'chart': {
      const b = base!, tb = table()!, grid = b.live ? M.liveGrid(tb, b) : M.gridOf(tb, b), S = await import('../database/store');
      const live = b.live ? { book: S.liveBookId(b), sheet: tb.name.slice(0, 31) || 'Table', sheetId: tb.id, range: { r: 0, c: 0, r2: grid.length - 1, c2: Math.max(0, grid[0].length - 1) } } : undefined;
      await (await import('../viz/studio')).openViz({ source: { id: `d:${b.id}:${tb.id}`, name: `${b.name} › ${tb.name}`, grid, ...(live ? { live } : {}) } });
      return;
    }
    case 'report': await (await import('../database/panels')).reportPanel(base!, table()!.id, openInSheets); return;
    case 'dups': await (await import('../database/panels')).dupsPanel(base!, table()!.id, gs => { let nb = base!; for (const ids of gs) nb = M.merge(nb, table()!.id, ids); if (nb !== base) { done(nb); draw(); } }); return;
    case 'clean': await cleanForm(); return;
    case 'export': await exportForm(); return;
    case 'import': await importFiles(); return;
    case 'fromcollect': await fromCollect(); return;
    case 'fromfiles': await fromYourFiles(); return;
    case 'gather': (await import('./inspect')).showCollect(); return;
    case 'charts': void (await import('../viz/studio')).openViz(); return;
  }
}
async function onChange(e: Event) {
  const el = e.target as HTMLSelectElement, d = el.dataset;
  if (d.dbbase !== undefined) {
    if (el.value === '\u0000new') { const { askText } = await import('../app/form'); const n = (await askText(t('Name the database'), ''))?.trim(); if (n) { const b = M.newBase(n); b.tables[0].name = t('Table 1'); b.tables[0].fields[0].name = t('Name'); b.tables[0].fields[1].name = t('Notes'); all = [b, ...all]; keep(b); choose(b); } else draw(); return; }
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
  const tid = table()!.id, { vals, units } = readForm(form, table()!);
  addRow(vals, false, b => { for (const [f, u] of units) b.tables.find(x => x.id === tid)!.fields.find(x => x.id === f)!.unit = u; });
  toast(t('Added to {table}.', { table: table()!.name }), 'ok');
});

function choose(b: Base) { base = b; tableId = b.tables[0].id; viewId = ''; search = ''; undo.length = 0; redo.length = 0; try { localStorage.setItem(CUR, b.id); } catch { /* not kept */ } draw(); }
function addRow(vals: Record<string, Value> = {}, open = true, more?: (b: Base) => void) {
  const r: Row = { id: M.uid('r'), v: vals };
  change(b => { b.tables.find(x => x.id === table()!.id)!.rows.push(r); more?.(b); }, 'all');
  if (open && view().kind === 'grid') requestAnimationFrame(() => { const td = root?.querySelector<HTMLElement>(`[data-row="${r.id}"] td[data-cell]`); td?.scrollIntoView({ block: 'nearest' }); if (td) editCell(td); });
}
function addView(kind: ViewKind, filters?: Filter[], match?: 'all' | 'any') {
  const tb = table()!, v: View = { id: M.uid('v'), name: viewName(kind), kind, ...(filters?.length ? { filters, name: plain(t('{kind} (filtered)', { kind: viewName(kind) })) } : {}), ...(match ? { match } : {}) };
  if (kind === 'kanban') v.group = tb.fields.find(f => f.type === 'select')?.id;
  if (kind === 'calendar') v.date = tb.fields.find(f => f.type === 'date')?.id;
  change(b => { b.tables.find(x => x.id === tb.id)!.views.push(v); });
  viewId = v.id; drawView();
}

/* ---------------------------------------------------------------- small forms */
/** Choices as the form lists them (with semicolons when one has a comma in it). */
const choices = (o: string[]) => o.join(o.some(x => x.includes(',')) ? '; ' : ', ');
async function fieldForm(id?: string) {
  const tb = table()!, f = id ? tb.fields.find(x => x.id === id) : undefined;
  const { askForm } = await import('../app/form');
  const others = base!.tables.filter(x => x.id !== tb.id);
  const v = await askForm(f ? t('Field') : t('New field'), [
    { k: 'text', id: 'name', label: t('Name'), value: f?.name ?? '', required: true, raw: true },
    { k: 'select', id: 'type', label: t('Kind'), value: f?.type ?? 'text', raw: true, options: M.FIELD_TYPES.filter(k => k !== 'link' || others.length || f?.type === 'link').map(k => [k, typeName(k)] as [string, string]) },
    { k: 'text', id: 'options', label: t('Choices (for a Choice or Tags field), separated by commas'), value: choices(f?.options ?? []), raw: true },
    { k: 'text', id: 'unit', label: t('Currency or unit (for a Number or Amount field): $, EUR, %…'), value: f?.unit ?? '', raw: true },
    ...(others.length ? [{ k: 'select' as const, id: 'link', label: t('Links to (for a Link field)'), value: f?.link ?? others[0].id, raw: true, options: others.map(x => [x.id, x.name] as [string, string]) }] : []),
    ...(f && tb.fields.length > 1 ? [{ k: 'check' as const, id: 'del', label: t('Delete this field and its values'), value: false, raw: true }] : []),
  ], f ? t('Save') : t('Add'));
  if (!v) return;
  const type = v.type as FieldType, name = String(v.name).trim().slice(0, 120) || t('Field'), listed = String(v.options ?? ''), options = listed === choices(f?.options ?? []) ? f?.options ?? [] : listed.split(listed.includes(';') ? ';' : ',').map(s => s.trim()).filter(Boolean), unit = String(v.unit ?? '').trim().slice(0, 12);
  let dropped = 0;
  change(b => {
    const t2 = b.tables.find(x => x.id === tb.id)!;
    if (f && v.del) {
      t2.fields = t2.fields.filter(x => x.id !== f.id); for (const r of t2.rows) delete r.v[f.id];
      /* what the views did with it goes too, and is said */
      for (const w of t2.views) { const n = w.filters?.length ?? 0; w.filters = w.filters?.filter(x => x.field !== f.id); dropped += n - (w.filters?.length ?? 0); w.sort = w.sort?.filter(x => x.field !== f.id); w.hidden = w.hidden?.filter(x => x !== f.id); if (w.group === f.id) delete w.group; if (w.date === f.id) delete w.date; }
      return;
    }
    const nf: Field = { id: f?.id ?? M.uid('f'), name, type, ...(type === 'select' || type === 'tags' ? { options: options.length ? options : [...new Set(t2.rows.map(r => r.v[f?.id ?? ''] as string).filter(x => typeof x === 'string' && x))] } : {}), ...(type === 'link' ? { link: String(v.link) } : {}), ...((type === 'number' || type === 'money') && unit ? { unit } : {}) };
    if (!f) { t2.fields.push(nf); return; }
    const at = t2.fields.findIndex(x => x.id === f.id); t2.fields[at] = nf;
    /* a field's kind changed: its values written again in the new kind */
    if (f.type !== type || (type === 'link' && f.link !== nf.link)) M.retype(b, t2, f, nf);
  }, 'all');
  if (dropped) toast(tn(dropped, '{n} filter on that field was removed too. Ctrl+Z brings both back.', '{n} filters on that field were removed too. Ctrl+Z brings them back.'));
}
async function filterForm() {
  const tb = table()!, { askForm } = await import('../app/form');
  const v = await askForm(t('Filter'), [
    { k: 'select', id: 'field', label: t('Field'), value: tb.fields[0].id, raw: true, options: tb.fields.map(f => [f.id, f.name] as [string, string]) },
    { k: 'select', id: 'op', label: t('Is it'), value: 'contains', raw: true, options: OPS.map(o => [o, opName(o)] as [string, string]) },
    { k: 'text', id: 'value', label: t('Value'), value: '', raw: true },
  ], t('Add filter'));
  if (!v) return;
  /* (a date is kept as it was understood, so the filter says it) */
  const ff = tb.fields.find(x => x.id === v.field); if (ff?.type === 'date' && /^(is|isnot|gt|lt)$/.test(String(v.op)) && String(v.value).trim()) { const d = M.isoDate(String(v.value).trim()); if (!d) { toast(t('{text} is not a date. Write it like 2026-12-31.', { text: String(v.value).trim() }), 'bad'); return; } v.value = d; }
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
/** Asks how dates that read both ways are written: the day first, or the month. Null when the question is closed. */
async function askOrder(cols: { name: string; example: string }[]): Promise<M.Order | null | undefined> {
  if (!cols.length) return undefined;
  const { askForm } = await import('../app/form'), [a, b, y] = cols[0].example.split(/[-/.]/).map(Number), say = (m: number, d: number) => new Date(y, m - 1, d).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
  const v = await askForm(t('How are the dates written?'), [{ k: 'select', id: 'o', label: t('{example} in {field} is', { example: cols[0].example, field: cols[0].name }), value: M.localOrder(), raw: true, options: [['dmy', say(b, a)], ['mdy', say(a, b)]] }], t('Continue'));
  return v ? v.o as M.Order : null;
}
async function cleanForm() {
  const tb = table()!, { askForm } = await import('../app/form');
  const text = tb.fields.filter(f => f.type !== 'link' && f.type !== 'check');
  const v = await askForm(t('Clean'), [
    { k: 'select', id: 'field', label: t('Field'), value: text[0]?.id ?? '', raw: true, options: text.map(f => [f.id, f.name] as [string, string]) },
    { k: 'select', id: 'how', label: t('Make it'), value: 'trim', raw: true, options: [['trim', t('Without extra spaces')], ['title', t('Capitalised Like This')], ['upper', t('ALL CAPITALS')], ['lower', t('all small letters')], ['dates', t('Dates written one way (2026-12-31)')], ['numbers', t('Numbers (from “$1,240.00” and the like)')]] },
  ], t('Clean'));
  if (!v) return;
  const said = tb.rows.map(x => x.v[String(v.field)]).filter((x): x is string => typeof x === 'string'), order = v.how === 'dates' && M.dateOrder(said) === 'doubt' ? await askOrder([{ name: tb.fields.find(x => x.id === v.field)!.name, example: said.find(x => M.dateOrder([x]) === 'doubt')!.trim() }]) : undefined;
  if (order === null) return;
  const r = M.clean(base!, tb.id, String(v.field), v.how as M.Clean, order);
  if (r.units) { toast(t('This field has amounts in more than one currency or unit ({units}), so they were left as they are.', { units: r.units.join(', ') }), 'bad'); return; }
  if (!r.changed) { toast(t('Nothing to change: the field is tidy already.')); return; }
  done(r.base); draw();
  toast(tn(r.changed, '{n} value tidied. Ctrl+Z puts it back.', '{n} values tidied. Ctrl+Z puts them back.'), 'ok');
}
/** Deletes the table shown (Undo brings it back) or the whole database. */
async function deleteForm() {
  const b = base!, tb = table()!, { askForm, ask } = await import('../app/form');
  if (b.tables.length > 1) {
    const v = await askForm(t('Delete'), [{ k: 'select', id: 'what', label: t('What to delete'), value: 'table', options: [['table', t('The table {name} (Undo brings it back)', { name: tb.name })], ['base', t('The whole database {name}', { name: b.name })]] }], t('Delete'));
    if (!v || base !== b) return;
    if (v.what === 'table') { change(x => M.dropTable(x, tb.id)); tableId = viewId = ''; tableId = table()!.id; draw(); return; }
  }
  if (!(await ask(t('Delete the database {name}, with all its tables? This cannot be undone.', { name: b.name }), t('Delete'), { cancelFirst: true })) || base?.id !== b.id) return;
  await flush();
  if (!(await (await import('../database/store')).removeBase(b.id))) { toast(t('{name} could not be deleted.', { name: b.name }), 'bad'); return; }
  waiting.delete(b.id); failed.delete(b.id); seen.delete(b.id); undo.length = redo.length = 0; tableId = viewId = '';
  await load();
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
/** A table as a sheet, each amount in its currency. */
function sheetOf(io: typeof import('../office/sheet-io'), tb: M.Table, b: M.Base) {
  const s = io.newSheet(tb.name.slice(0, 31) || 'Table');
  M.cellsOf(tb, b).forEach((row, r) => row.forEach((x, c) => { if (x.text === '') return; s.cells.set(io.key(r, c), x.text); if (x.look) s.styles.set(io.key(r, c), x.look); }));
  return s;
}
async function openInSheets(grid: (string | number)[][], name: string) {
  const io = await import('../office/sheet-io'), s = io.newSheet(name.slice(0, 31) || 'Table');
  grid.forEach((row, r) => row.forEach((v, c) => { if (v !== '' && v !== null && v !== undefined) s.cells.set(io.key(r, c), M.sheetText(v)); }));
  const { openSheet } = await import('../office/sheet');
  openSheet(undefined, { id: `W${Date.now().toString(36)}`, name, book: [s] });
}
async function exportForm() {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Export'), [{ k: 'select', id: 'as', label: t('As'), value: 'sqlite', raw: true, options: [['sqlite', t('SQLite database (.sqlite), every table')], ['xlsx', t('Excel workbook (.xlsx), a sheet a table')], ['csv', t('CSV, this table')], ['sheets', t('Open this table in Sheets')]] }], t('Export'));
  if (!v) return;
  const b = base!, tb = table()!, safe = b.name.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'Database';
  const { keepFile } = await import('../app/native');
  if (v.as === 'sheets') {
    const s = sheetOf(await import('../office/sheet-io'), tb, b), { openSheet } = await import('../office/sheet');
    openSheet(undefined, { id: `W${Date.now().toString(36)}`, name: tb.name, book: [s] });
    return;
  }
  if (v.as === 'csv') { const { csvOf } = await import('../database/csv'); await keepFile(`${tb.name.replace(/[\\/:*?"<>|]/g, '') || 'Table'}.csv`, new TextEncoder().encode('\ufeff' + csvOf(tb, b)), 'text/csv'); return; }
  if (v.as === 'xlsx') {
    const io = await import('../office/sheet-io');
    const book = b.tables.map(x => sheetOf(io, x, b));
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
      const { fromSqlite } = await import('../database/sqlite'), left: string[] = [], b = await fromSqlite(f.bytes, f.name, undefined, left);
      /* a database of its own, beside the one it may have been saved from */
      if (all.some(x => x.id === b.id) || (await (await import('../database/store')).readBase(b.id))) b.id = M.uid('b');
      delete b.live; delete b.lines;
      all = [b, ...all]; keep(b); choose(b); await flush();
      if (left.length) toast(t('{name} opened. These tables need a part of SQLite that is not here, and were left out: {tables}', { name: f.name, tables: left.join(', ') }), 'bad');
      else toast(t('{name} opened: {n} tables.', { name: f.name, n: b.tables.length }), 'ok');
      return;
    }
    const io = await import('../office/sheet-io'), { MAX_ROWS, tooMany } = await import('../database/sqlite'), grids: { name: string; rows: string[][] }[] = []; let check = '';
    if (/\.(xlsx|xlsm)$/i.test(f.name)) {
      /* (one row past the most a table holds, so a longer sheet is refused below, never cut) */
      const { gridsOf } = await import('../office/book-calc'), { dataText } = await import('../office/formula');
      for (const g of gridsOf(io.readXlsx(f.bytes), { rows: MAX_ROWS + 2, cols: 16_384 }, dataText)) grids.push({ name: g.name, rows: g.rows });
    } else {
      /* (read as Sheets reads it: 1.250 in a file with decimal commas is a thousand; what is said of the file there is said here too) */
      const D = await import('../office/delimited'), tb = D.readTable(f.bytes, f.name); check = tb.notes[0] ?? '';
      grids.push({ name: f.name.replace(/\.[^.]+$/, ''), rows: D.settled(tb.rows) });
    }
    for (const g of grids) if (g.rows.length - 1 > MAX_ROWS) { toast(tooMany(g.name, g.rows.length - 1).message, 'bad'); return; }
    const order = await askOrder(grids.flatMap(g => M.doubtfulDates(g.rows))); if (order === null) return;
    const made = grids.filter(g => g.rows.length).map(g => M.tableFrom(g.name, g.rows, order));
    if (!made.length) { toast(t('{name} has no rows to bring in.', { name: f.name })); return; }
    change(b => { if (starterOnly(b)) b.tables = []; b.tables.push(...made); }, 'all');
    tableId = made[0].id; viewId = ''; draw();
    toast(tn(made[0].rows.length, '{n} record brought in from {name}.', '{n} records brought in from {name}.', { name: f.name }) + (check ? ` ${check}` : ''), check ? 'bad' : 'ok');
  } catch (e) { toast(t('{name} could not be brought in: {reason}', { name: f.name, reason: (e as Error).message }), 'bad'); }
}
/** A database that holds only the empty table it started with: what is brought in takes that table's place. */
const starterOnly = (b: Base) => b.tables.length === 1 && !b.tables[0].rows.length && b.tables[0].fields.length <= 2 && b.tables[0].fields.every(f => f.type === 'text' || f.type === 'long');
async function fromCollect() {
  const { collected } = await import('./collect');
  const { rows, cols } = await collected();
  if (!rows.length) { toast(t("Collect's table is empty. Open the files to collect from (invoices, forms, lists), then try again.")); return; }
  const grid = [cols.map(c => c.label), ...rows.map(r => cols.map(c => r.values.get(c.key) ?? ''))];
  const order = await askOrder(M.doubtfulDates(grid)); if (order === null) return;
  const tb = M.tableFrom(t('Collected'), grid, order);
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
