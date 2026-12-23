/* Visualization Studio: one window for every chart. Data from the cells chosen in Sheets, a project workbook, a Database
   Studio table or a CSV or Excel file; the kinds that fit it first; the fields each kind needs (filled in, changeable);
   a few looks; the picture as it will be. Insert puts it where the window was opened from (a Write document, a page in
   Draw or Slides); from a project workbook or a Live database it stays up to date there (Research ▸ Compile). Export
   saves it as SVG or PNG; Add to dashboard keeps it on the project's dashboard. */
import { esc, toast } from '../app/dom';
import { t, locale } from '../i18n/i18n';
import type { LiveRef } from '../draw/model';
import { chartName } from '../office/chart';
import { ROLES, MAP_KINDS, columns, recommend, guessFields, complete, isViz, isMap, type Kind, type Fields, type Col, type MapKind } from './data';

export interface Source { id: string; name: string; grid: string[][]; /** the rows there are, when more than the grid holds: charts and totals say so */ all?: number; /** where it is in the project, when it can stay up to date */ live?: Omit<LiveRef, 'chart'> }
export interface Made { svg: string; src: string; w: number; h: number; title: string; kind: Kind; fields: Fields; log?: boolean; labels?: boolean; /** the chart as a live item (data from a project workbook) */ ref?: LiveRef }
export interface Open { /** the cells the window opens with (Sheets' selection) */ source?: Source; /** what Insert does; none: only Export and Add to dashboard */ insert?: { label: string; run: (m: Made) => void | Promise<void> }; kind?: Kind; fields?: Fields; title?: string; log?: boolean; labels?: boolean }

const I = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const regionName = (k: MapKind) => ({ worldmap: t('The world'), canadamap: t('Canada (provinces)'), usmap: t('United States (states)'), indiamap: t('India (states)'), bdmap: t('Bangladesh (divisions)'), chinamap: t('China (provinces)'), latammap: t('Latin America'), euromap: t('Europe'), mideast: t('Middle East'), africamap: t('Africa'), asiamap: t('Asia'), samap: t('South America') })[k];
const vizName = (k: Kind): string => isMap(k) ? (k === 'worldmap' ? t('Map') : t('Map: {region}', { region: regionName(k) })) : isViz(k) ? ({ sankey: t('Flow (sankey)'), network: t('Network'), treemap: t('Treemap'), timeline: t('Timeline'), gantt: t('Gantt'), calendar: t('Calendar heatmap'), heatmap: t('Heatmap'), box: t('Box plot'), errorbar: t('Error bars') } as Record<string, string>)[k] : chartName(k);
const roleName = (id: string) => ({ label: t('Labels'), values: t('Numbers'), value: t('Amount'), x: t('Across (x)'), from: t('From'), to: t('To'), group: t('Group'), date: t('Date'), start: t('Start'), end: t('End'), row: t('Rows'), col: t('Columns'), place: t('Place'), error: t('Error (±)') } as Record<string, string>)[id] ?? id;
const GROUPS: [() => string, Kind[]][] = [
  [() => t('Compare'), ['bar', 'hbar', 'stacked', 'line', 'area']],
  [() => t('Parts'), ['pie', 'treemap']],
  [() => t('Flow and links'), ['sankey', 'network']],
  [() => t('Time'), ['gantt', 'timeline', 'calendar']],
  [() => t('Places'), ['worldmap']],
  [() => t('Spread'), ['box', 'errorbar', 'histogram', 'scatter', 'heatmap']],
];
const KIND_IC: Record<string, string> = {
  bar: '<path d="M5 20V10M10 20V5M15 20v-7M20 20V9"/>', hbar: '<path d="M4 5h9M4 10h15M4 15h6M4 20h12"/>', stacked: '<path d="M6 20v-6M6 11V8M12 20v-9M12 8V4M18 20v-4M18 13v-3"/>', line: '<path d="m3 17 6-6 4 4 8-8"/>', area: '<path d="M3 20V15l6-6 4 4 8-8v15z"/>', pie: '<path d="M12 3v9h9A9 9 0 1 1 12 3z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>', histogram: '<path d="M4 20v-5h4v5M8 20V9h4v11M12 20V5h4v15M16 20v-8h4v8"/>', scatter: '<circle cx="7" cy="16" r="1.5"/><circle cx="11" cy="11" r="1.5"/><circle cx="16" cy="13" r="1.5"/><circle cx="18" cy="6" r="1.5"/>',
  sankey: '<path d="M3 5h4c6 0 6 9 14 9M3 11h4c5 0 6-6 14-6M3 18h18"/>', network: '<circle cx="6" cy="6" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="12" cy="18" r="2"/><path d="m8 7 8 1M7 8l4 8M17 10l-4 6"/>', treemap: '<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M12 3v18M12 11h9M3 14h9M16.5 11v10"/>',
  timeline: '<path d="M3 12h18"/><circle cx="7" cy="12" r="1.6"/><circle cx="13" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/><path d="M7 10V6M13 14v4M18 10V6"/>', gantt: '<path d="M4 6h8M8 11h9M12 16h8"/><path d="M3 3v18" stroke-width="1"/>', calendar: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M7 10h2M11 10h2M15 10h2M7 14h2M11 14h2M15 14h2"/>',
  heatmap: '<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>', worldmap: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>', canadamap: '<path d="M12 3 13.5 8l3-1.5-.5 4 3 .5-2.5 3 .5 2.5-5-1V21h-1v-4.5l-5 1 .5-2.5L4 11l3-.5-.5-4 3 1.5z"/>',
  box: '<path d="M12 3v5M12 16v5M9 3h6M9 21h6"/><rect x="7" y="8" width="10" height="8" rx="1"/><path d="M7 12h10"/>', errorbar: '<path d="M6 5v8M4 5h4M4 13h4M14 8v10M12 8h4M12 18h4"/><circle cx="6" cy="9" r="1.6"/><circle cx="14" cy="13" r="1.6"/>',
};
const SIZES: [string, number, number][] = [['s', 480, 300], ['m', 640, 400], ['l', 880, 520], ['w', 960, 420]];

export const MAX_ROWS = 50_000;
/** The first rows of a table, with how many there are when that is not all of them. */
export const firstRows = (grid: string[][], max = MAX_ROWS): { grid: string[][]; all?: number } => (grid.length > max ? { grid: grid.slice(0, max), all: grid.length - 1 } : { grid });
/** What a chart or a total made from part of its rows says. */
export const partNote = (s: { grid: string[][]; all?: number }): string[] => (s.all && s.all > s.grid.length - 1 ? [t('Made from the first {n} of {all} rows.', { n: (s.grid.length - 1).toLocaleString(locale()), all: s.all.toLocaleString(locale()) })] : []);
/** The sources the window offers: the cells it was opened with, the project's workbooks (each sheet's cells in use),
 *  Database Studio's tables (Live ones stay up to date), and a file. */
export async function sources(first?: Source): Promise<Source[]> {
  const out: Source[] = first ? [first] : [];
  const P = await import('../project/project'), io = await import('../office/sheet-io'), p = P.currentProject();
  for (const b of p?.books ?? []) for (const s of b.book) {
    if (!s.id || b.id.startsWith('db_')) continue;
    const u = io.used(s); if (u.rows < 2 || u.cols < 1) continue;
    const width = Math.min(u.cols, 60), rows = Math.min(u.rows, MAX_ROWS);
    const live = { book: b.id, sheet: s.name, sheetId: s.id, range: { r: 0, c: 0, r2: rows - 1, c2: width - 1 } };
    const grid = await P.liveCells(live as LiveRef, MAX_ROWS * 60); if (grid) out.push({ id: `p:${b.id}:${s.id}`, name: `${b.name} › ${s.name}`, grid, /* a longer table can be charted, but not kept up to date inside a document */ ...(rows * width <= P.MAX_LIVE_CELLS ? { live } : {}), ...(u.rows > rows ? { all: u.rows - 1 } : {}) });
  }
  const [S, M] = await Promise.all([import('../database/store'), import('../database/model')]);
  for (const base of await S.bases()) for (const tb of base.tables) {
    if (!tb.rows.length) continue;
    const id = S.liveBookId(base), live = !!base.live && !!p?.books.some(b => b.id === id);
    /* a table is charted from its first rows, as a workbook sheet is (a cut one is not kept up to date) */
    const { grid, all } = firstRows(live ? M.liveGrid(tb, base) : M.gridOf(tb, base));
    out.push({ id: `d:${base.id}:${tb.id}`, name: `${base.name} › ${tb.name}`, grid, ...(all ? { all } : {}), ...(live && !all && grid.length * grid[0].length <= P.MAX_LIVE_CELLS ? { live: { book: id, sheet: tb.name.slice(0, 31) || 'Table', sheetId: tb.id, range: { r: 0, c: 0, r2: grid.length - 1, c2: grid[0].length - 1 } } } : {}) });
  }
  return out;
}

/** Opens the window. Resolves when it is closed (with what was inserted, if anything). */
export async function openViz(o: Open = {}): Promise<Made | null> {
  const list = await sources(o.source);
  const geo = await import('./geo');
  const [world, canada, us, india, bd, cn] = await Promise.all([geo.atlas('world'), geo.atlas('canada'), geo.atlas('us'), geo.atlas('india'), geo.atlas('bangladesh'), geo.atlas('china')]);
  const place = (names: string[]) => geo.mapKindOf(names, world, canada, us, india, bd, cn);
  let src: Source | undefined = list[0], cols: Col[] = [], recs: { kind: Kind; fields: Fields }[] = [];
  let kind: Kind = o.kind ?? 'bar', fields: Fields = o.fields ?? {}, title = o.title ?? '', size = 'm', log = !!o.log, labels = !!o.labels, made: Made | null = null, notes: string[] = [];
  const setSource = (s: Source | undefined, keep = false) => {
    src = s; cols = s ? columns(s.grid) : []; recs = s ? recommend(s.grid, place) : [];
    if (!keep || !complete(kind, fields)) { const r = recs[0]; if (r && !(keep && o.kind)) { kind = r.kind; fields = r.fields; } else fields = guessFields(kind, cols); }
    if (!title && s) title = '';
  };
  setSource(src, !!o.kind);

  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog vizw" role="dialog" aria-modal="true" aria-label="${esc(t('Chart'))}"><header class="vizhead"><h2>${esc(t('Chart'))}</h2>
      <label class="vizsrc">${I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>')}<select data-v="src" aria-label="${esc(t('Data'))}"></select></label>
      <span class="grow"></span><button class="secondary press" data-act="board">${I('<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>')}${esc(t('Dashboard'))}</button><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></header>
    <div class="vizbody"><nav class="vizkinds" aria-label="${esc(t('Kinds of chart'))}"></nav><main class="vizmain"><div class="vizprev" aria-live="polite"></div><p class="viznotes hint"></p></main><aside class="vizside"></aside></div>
    <footer class="vizfoot"><button class="secondary press" data-act="svg">${I('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>')}SVG</button><button class="secondary press" data-act="png">${I('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>')}PNG</button><button class="secondary press" data-act="dash">${I('<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>')}${esc(t('Add to dashboard'))}</button><span class="grow"></span>${o.insert ? `<button class="primary press" data-act="insert">${esc(o.insert.label)}</button>` : ''}</footer></div>`;
  document.body.append(wrap);
  const $ = <T extends HTMLElement>(s: string) => wrap.querySelector<T>(s)!;
  const back = document.activeElement as HTMLElement | null;

  const drawSources = () => {
    $('[data-v="src"]').innerHTML = `${list.map(s => `<option value="${esc(s.id)}"${s === src ? ' selected' : ''}>${esc(s.name)}${s.live ? ' ⟳' : ''}</option>`).join('')}<option value="\u0000file">${esc(t('A CSV or Excel file…'))}</option>`;
  };
  const drawKinds = () => {
    const rec = recs.slice(0, 4).map(r => r.kind), btn = (k: Kind) => `<button class="vizkind press" data-kind="${k}" aria-pressed="${k === kind || (k === 'worldmap' && isMap(kind) && !rec.includes(kind))}">${I(KIND_IC[k] ?? (isMap(k) ? KIND_IC.worldmap : KIND_IC.bar))}<span>${esc(vizName(k))}</span></button>`;
    $('.vizkinds').innerHTML = `${rec.length ? `<p class="vizsec">${esc(t('Fits this data'))}</p>${rec.map(btn).join('')}` : ''}${GROUPS.map(([n, ks]) => { const left = ks.filter(k => !rec.includes(k) && !(k === 'worldmap' && rec.some(isMap))); return left.length ? `<p class="vizsec">${esc(n())}</p>${left.map(btn).join('')}` : ''; }).join('')}`;
  };
  const colOpts = (sel: number, optional: boolean) => `${optional ? `<option value="-1"${sel < 0 ? ' selected' : ''}>${esc(t('None'))}</option>` : ''}${cols.map(c => `<option value="${c.i}"${c.i === sel ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}`;
  const drawSide = () => {
    const logOk = kind === 'box' || kind === 'errorbar';
    $('.vizside').innerHTML = `<p class="vizsec">${esc(t('Fields'))}</p>${ROLES[kind].map(r => r.many
      ? `<fieldset class="vizfld"><legend>${esc(roleName(r.id))}</legend>${cols.filter(c => c.kind === 'number').map(c => `<label><input type="checkbox" data-many="${r.id}" value="${c.i}"${(fields[r.id] as number[] | undefined)?.includes(c.i) ? ' checked' : ''}>${esc(c.name)}</label>`).join('') || `<p class="hint">${esc(t('No columns of numbers.'))}</p>`}</fieldset>`
      : `<label class="vizfld">${esc(roleName(r.id))}<select data-role="${r.id}">${colOpts(typeof fields[r.id] === 'number' ? (fields[r.id] as number) : -1, !!r.optional || (fields[r.id] as number) < 0)}</select></label>`).join('')}
      ${isMap(kind) ? `<label class="vizfld">${esc(t('Region'))}<select data-v="region">${MAP_KINDS.map(k => `<option value="${k}"${k === kind ? ' selected' : ''}>${esc(regionName(k))}</option>`).join('')}</select></label>` : ''}
      <p class="vizsec">${esc(t('Look'))}</p>
      <label class="vizfld">${esc(t('Title'))}<input data-v="title" value="${esc(title)}"></label>
      <label class="vizfld">${esc(t('Size'))}<select data-v="size">${SIZES.map(([id, w, h]) => `<option value="${id}"${id === size ? ' selected' : ''}>${({ s: t('Small'), m: t('Medium'), l: t('Large'), w: t('Wide') } as Record<string, string>)[id]} · ${w} × ${h}</option>`).join('')}</select></label>
      ${logOk ? `<label class="vizchk"><input type="checkbox" data-v="log"${log ? ' checked' : ''}>${esc(t('Log scale'))}</label>` : ''}
      ${kind === 'errorbar' || !isViz(kind) ? `<label class="vizchk"><input type="checkbox" data-v="labels"${labels ? ' checked' : ''}>${esc(t('Numbers on the points'))}</label>` : ''}
      ${src?.live ? `<p class="hint vizlive">${I('<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>')}${esc(t('Stays up to date where it is put, while its data is in the project.'))}</p>` : ''}`;
  };
  let seq = 0;
  const draw = async () => {
    const me = ++seq, prev = $('.vizprev'), [, w, h] = SIZES.find(s => s[0] === size)!;
    if (!src) { prev.innerHTML = `<p class="hint">${esc(t('No data yet: open a CSV or Excel file, or keep a workbook or database in the project.'))}</p>`; made = null; return; }
    if (!complete(kind, fields)) { prev.innerHTML = `<p class="hint">${esc(t('Pick a column for each field.'))}</p>`; $('.viznotes').textContent = ''; made = null; return; }
    const R = await import('./render'), d = await R.vizSvg(kind, src.grid, fields, title, w, h, { log, labels, chart: { labels } });
    if (me !== seq) return;
    notes = [...partNote(src), ...d.notes];
    prev.innerHTML = d.svg; $('.viznotes').textContent = notes.join(' ');
    const ref: LiveRef | undefined = src.live ? { ...src.live, chart: { type: kind, title, w, h, fields, ...(log || labels ? { vopts: { ...(log ? { log } : {}), ...(labels ? { labels } : {}) } } : {}), ...(labels ? { opts: { labels } } : {}) } } as LiveRef : undefined;
    made = { svg: d.svg, src: '', w, h, title, kind, fields, log, labels, ...(ref ? { ref } : {}) };
  };
  const redraw = () => { drawKinds(); drawSide(); void draw(); };
  drawSources(); redraw();

  return new Promise<Made | null>(resolve => {
    let result: Made | null = null;
    const esc_ = (e: KeyboardEvent) => { if (e.key === 'Escape' && wrap.isConnected && !wrap.nextElementSibling?.matches('.dialog-wrap')) { e.stopPropagation(); close(); } };
    const close = () => { document.removeEventListener('keydown', esc_, true); wrap.remove(); back?.focus?.(); resolve(result); };
    document.addEventListener('keydown', esc_, true);
    const png = async () => { if (!made) return null; const { chartPng } = await import('../office/chart'); const p = await chartPng(made.svg, 2); made.src = p.src; return made; };
    const fileName = () => (title || vizName(kind)).replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'Chart';
    wrap.addEventListener('click', async e => {
      const el = e.target as HTMLElement;
      if (el === wrap || el.closest('[data-x]')) { close(); return; }
      const k = el.closest<HTMLElement>('[data-kind]')?.dataset.kind as Kind | undefined;
      if (k) { kind = k; const r = recs.find(x => x.kind === k); fields = r ? r.fields : guessFields(k, cols); redraw(); wrap.querySelector<HTMLElement>(`[data-kind="${k}"]`)?.focus(); return; }
      const act = el.closest<HTMLElement>('[data-act]')?.dataset.act; if (!act) return;
      if (act === 'board') { close(); void (await import('./dashboard')).openDashboard(); return; }
      if (!made) { toast(t('Pick a column for each field.')); return; }
      const { keepFile } = await import('../app/native');
      if (act === 'svg') { await keepFile(`${fileName()}.svg`, new TextEncoder().encode(made.svg), 'image/svg+xml'); return; }
      if (act === 'png') { const m = await png(); if (m) await keepFile(`${fileName()}.png`, Uint8Array.from(atob(m.src.split(',')[1]), ch => ch.charCodeAt(0)), 'image/png'); return; }
      if (act === 'dash') { const D = await import('./dashboard'); await D.addTile({ kind, fields, title, src: src!, log, labels }); toast(t('Added to the dashboard.'), 'ok', { label: t('Open it'), run: () => { close(); void D.openDashboard(); } }); return; }
      /* the window closes first: what it goes into gets its focus and selection back */
      if (act === 'insert' && o.insert) { const m = await png(); if (!m) return; result = m; close(); try { await o.insert.run(m); } catch (err) { toast((err as Error).message, 'bad'); } }
    });
    wrap.addEventListener('change', async e => {
      const el = e.target as HTMLInputElement & HTMLSelectElement, d = el.dataset;
      if (d.v === 'src') {
        if (el.value === '\u0000file') {
          const got = await fromFile(); if (got) { list.unshift(got); setSource(got); } drawSources(); redraw(); return;
        }
        setSource(list.find(s => s.id === el.value)); redraw(); return;
      }
      if (d.role) { fields = { ...fields, [d.role]: Number(el.value) }; void draw(); return; }
      if (d.many) { const id = d.many, on = [...wrap.querySelectorAll<HTMLInputElement>(`[data-many="${id}"]:checked`)].map(x => Number(x.value)); fields = { ...fields, [id]: on }; void draw(); return; }
      if (d.v === 'region') { const f = fields; kind = el.value as MapKind; fields = f; redraw(); return; }
      if (d.v === 'size') { size = el.value; void draw(); return; }
      if (d.v === 'log') { log = el.checked; void draw(); return; }
      if (d.v === 'labels') { labels = el.checked; void draw(); return; }
    });
    let typing = 0;
    wrap.addEventListener('input', e => { const el = e.target as HTMLInputElement; if (el.dataset.v === 'title') { title = el.value.slice(0, 120); clearTimeout(typing); typing = window.setTimeout(() => void draw(), 250); } });
    wrap.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  });
}

/** A CSV or Excel file's first table (Excel: its first sheet with cells). */
async function fromFile(): Promise<Source | null> {
  const { pickFiles } = await import('../app/actions');
  const [f] = await pickFiles('.csv,.tsv,.txt,.xlsx,.xlsm', false); if (!f) return null;
  const io = await import('../office/sheet-io');
  const none = () => { toast(t('{name} has no table to draw: it needs a row of names and a row under it.', { name: f.name }), 'bad'); return null; };
  try {
    if (/\.xls[xm]$/i.test(f.name)) { const g = (await import('../office/book-calc')).gridsOf(io.readXlsx(f.bytes), undefined, (await import('../office/formula')).dataText).find(x => x.rows.length > 1); return g ? { id: `f:${f.name}`, name: f.name, ...firstRows(g.rows), ...(g.all ? { all: g.all.rows - 1 } : {}) } : none(); }
    /* (read as Sheets reads it: 1.250 in a file with decimal commas is a thousand) */
    const D = await import('../office/delimited'), tb = D.readTable(f.bytes, f.name), rows = D.settled(tb.rows);
    if (tb.notes.length) toast(`${f.name}: ${tb.notes[0]}`, 'bad');
    return rows.length > 1 ? { id: `f:${f.name}`, name: f.name, ...firstRows(rows) } : none();
  } catch (e) { toast(t('{name} could not be read: {reason}', { name: f.name, reason: (e as Error).message }), 'bad'); return null; }
}
