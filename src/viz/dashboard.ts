/* Dashboards: a page of charts and headline numbers, kept on this computer. Each tile remembers where its data came from
   (a project workbook, a Database Studio table, a file) and is drawn again from it when the dashboard opens, so it shows
   the data as it is now; a file's data is kept with the tile. Tiles are arranged by dragging and are one or two columns
   wide. Export page: one HTML file that opens anywhere, with no connection. */
import { esc, toast } from '../app/dom';
import { t, locale } from '../i18n/i18n';
import type { Kind, Fields } from './data';
import type { Source } from './studio';

export interface Tile { id: string; kind: Kind | 'number'; fields: Fields; title: string; src: string; srcName: string; grid: string[][]; /** the rows there are, when the grid holds only the first of them */ all?: number; log?: boolean; labels?: boolean; wide?: boolean; /** a headline number: how the column is added up */ agg?: 'sum' | 'avg' | 'count' | 'last' }
interface Dash { id: string; name: string; tiles: Tile[]; updated: number }
const KEY = 'pdfbrick.dashboard';
const I = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

function load(): Dash {
  try { const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Dash | null; if (d && Array.isArray(d.tiles)) return d; } catch { /* none kept, or not readable */ }
  return { id: 'main', name: t('Dashboard'), tiles: [], updated: Date.now() };
}
function save(d: Dash) {
  d.updated = Date.now();
  /* What is drawn is never cut, only what is kept, and only when there is no room for all of it: data read again from its
     workbook or database keeps its first 2,000 rows (and says so if it is ever drawn from those); a file's is kept whole,
     since this is its only copy. */
  const kept = (cut: boolean) => JSON.stringify(cut ? { ...d, tiles: d.tiles.map(x => (x.src.startsWith('f:') || x.grid.length <= 2000 ? x : { ...x, grid: x.grid.slice(0, 2000), all: x.all ?? x.grid.length - 1 })) } : d);
  try { localStorage.setItem(KEY, kept(false)); return; } catch { /* no room for all of it */ }
  try { localStorage.setItem(KEY, kept(true)); } catch { toast(t('The dashboard is too big to keep. Remove a tile with a lot of data.'), 'bad'); }
}
const uid = () => `T${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Adds a chart (from Visualization Studio) to the dashboard. */
export async function addTile(x: { kind: Kind; fields: Fields; title: string; src: Source; log?: boolean; labels?: boolean }) {
  const d = load();
  d.tiles.push({ id: uid(), kind: x.kind, fields: x.fields, title: x.title, src: x.src.id, srcName: x.src.name, grid: x.src.grid, ...(x.src.all ? { all: x.src.all } : {}), ...(x.log ? { log: true } : {}), ...(x.labels ? { labels: true } : {}) });
  save(d);
}

/** A headline number: a column added up, with its values as small bars under it. */
export function numberTile(x: Tile, W: number, H: number, each?: string[]): string {
  const c = typeof x.fields.value === 'number' ? x.fields.value : -1, vals = x.grid.slice(1).map(r => numOf(r[c] ?? '')).filter((v): v is number => v !== null);
  const v = x.agg === 'count' ? vals.length : x.agg === 'avg' ? (vals.length ? vals.reduce((s, n) => s + n, 0) / vals.length : 0) : x.agg === 'last' ? vals[vals.length - 1] ?? 0 : vals.reduce((s, n) => s + n, 0);
  const tail = vals.slice(-40), mx = Math.max(1e-9, ...tail.map(Math.abs)), bw = (W - 40) / Math.max(1, tail.length);
  /* (amounts in several currencies are not added up, nor drawn beside each other) */
  const said = each?.join(' · ') ?? v.toLocaleString(locale(), { maximumFractionDigits: 2 }), size = Math.max(12, Math.min(36, Math.floor((W - 40) / (said.length * 0.56))));
  const bars = each && each.length > 1 ? '' : tail.map((n, i) => { const h = Math.max(1, (Math.abs(n) / mx) * 36); return `<rect x="${(20 + i * bw).toFixed(1)}" y="${(H - 16 - h).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="#A6321F" fill-opacity="${i === tail.length - 1 ? 1 : 0.35}"/>`; }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Inter, Segoe UI, Noto Sans, sans-serif"><rect width="${W}" height="${H}" fill="#fff"/><text x="20" y="34" font-size="13" fill="#5B6270">${esc(x.title)}</text><text x="20" y="${H / 2 + 14}" font-size="${size}" font-weight="600" fill="#16181D">${esc(said)}</text>${bars}</svg>`;
}
let numOf: (s: string) => number | null = s => (s.trim() && Number.isFinite(Number(s.replace(/[,$€£\s]/g, ''))) ? Number(s.replace(/[,$€£\s]/g, '')) : null);

/** A tile's picture at a size, from its data as it is now. */
export async function tileSvg(x: Tile, W: number, H: number): Promise<{ svg: string; notes: string[] }> {
  const part = (await import('./studio')).partNote(x);
  if (x.kind === 'number') {
    /* the table's own total row would be added to the rows it sums up */
    const [D, { amount }] = await Promise.all([import('../office/dashboard-data'), import('../database/model')]), rows = x.grid.slice(1), notes = [...part];
    const at0 = typeof x.fields.value === 'number' ? x.fields.value : -1, tot = D.totalRows(rows, (r, c) => numOf(r[c] ?? ''));
    if (tot.out.size) { for (const i of [...tot.out].reverse()) rows.splice(i, 1); x = { ...x, grid: [x.grid[0], ...rows] }; }
    const col = rows.map(r => r[at0] ?? ''); notes.push(...D.leftOut(tot, D.unreadIn(col, i => numOf(col[i]) !== null)));
    if (x.agg === 'count' || x.agg === 'last' || typeof x.fields.value !== 'number') return { svg: numberTile(x, W, H), notes };
    /* a sum or an average for each currency the column is in */
    const at = x.fields.value, got = rows.map(r => amount(r[at] ?? '')).filter(a => a !== null), { all, of } = D.currencies(got.map(a => a.unit));
    if (!all.length) return { svg: numberTile(x, W, H), notes };
    const sums = new Map<string, number[]>(); for (const a of got) { const u = of(a.unit) || (all.length === 1 ? all[0] : ''); (sums.get(u) ?? sums.set(u, []).get(u)!).push(a.v); }
    const each = [...sums].map(([u, l]) => { const v = l.reduce((s, n) => s + n, 0) / (x.agg === 'avg' ? l.length : 1); return `${v < 0 ? '-' : ''}${u ? D.signFor(u, all) : ''}${Math.abs(v).toLocaleString(locale(), { maximumFractionDigits: 2 })}`; });
    if (all.length > 1) notes.push(t('The amounts are in {n} currencies ({names}), so they are not added together.', { n: all.length, names: all.map(u => D.signFor(u, all).trim()).join(', ') }));
    return { svg: numberTile(x, W, H, each), notes };
  }
  const R = await import('./render');
  const s = await R.vizSvg(x.kind, x.grid, x.fields, x.title, W, H, { log: x.log, labels: x.labels, chart: { labels: x.labels } });
  return { svg: s.svg, notes: [...part, ...s.notes] };
}

/** Opens the dashboard: the tiles drawn from their data as it is now. */
export async function openDashboard() {
  const M = await import('../database/model'); numOf = M.num;
  const d = load(), S = await import('./studio');
  /* each tile's data read again from where it came from (a file's stays as it was kept) */
  const now = await S.sources();
  for (const x of d.tiles) { const s = now.find(q => q.id === x.src); if (s) { x.grid = s.grid; x.srcName = s.name; if (s.all) x.all = s.all; else delete x.all; } }
  save(d);
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog dashw" role="dialog" aria-modal="true" aria-label="${esc(d.name)}"><header class="vizhead"><h2>${esc(d.name)}</h2><span class="hint dashwhen"></span><span class="grow"></span>
      <button class="secondary press" data-dact="number">${I('<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>')}${esc(t('Headline number'))}</button>
      <button class="secondary press" data-dact="export">${I('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>')}${esc(t('Export page'))}</button>
      <button class="primary press" data-dact="chart">${I('<path d="M12 5v14M5 12h14"/>')}${esc(t('Add chart'))}</button>
      <button class="iconbtn press" data-x aria-label="${esc(t('Close'))}">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></header><div class="dashgrid"></div></div>`;
  document.body.append(wrap);
  const grid = wrap.querySelector<HTMLElement>('.dashgrid')!, back = document.activeElement as HTMLElement | null;
  const draw = async () => {
    wrap.querySelector('.dashwhen')!.textContent = d.tiles.length ? t('Data as of {time}', { time: new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) }) : '';
    if (!d.tiles.length) { grid.innerHTML = `<div class="dbempty">${I('<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>')}<p>${esc(t('No tiles yet. Add a chart, or a headline number, from a workbook, a database or a file.'))}</p></div>`; return; }
    const html: string[] = [];
    for (const x of d.tiles) {
      const num = x.kind === 'number', w = x.wide ? 880 : 430, h = num ? 150 : 300, s = await tileSvg(x, w, h);
      html.push(`<section class="dashtile${x.wide ? ' wide' : ''}${num ? ' num' : ''}" draggable="true" data-tile="${x.id}"><div class="dashpic">${s.svg}</div><footer><span class="hint" title="${esc(s.notes.join(' '))}">${esc(x.srcName)}${s.notes.length ? (num ? ` · ${esc(s.notes.join(' '))}` : ' · ⚠') : ''}</span><span class="grow"></span>
        ${num ? '' : `<button class="iconbtn press" data-tact="edit" aria-label="${esc(t('Change'))}" title="${esc(t('Change'))}">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}</button>`}
        <button class="iconbtn press" data-tact="wide" aria-pressed="${!!x.wide}" aria-label="${esc(x.wide ? t('Narrower') : t('Wider'))}" title="${esc(x.wide ? t('Narrower') : t('Wider'))}">${I(x.wide ? '<path d="M9 6 3 12l6 6M15 6l6 6-6 6"/>' : '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>')}</button>
        <button class="iconbtn press" data-tact="del" aria-label="${esc(t('Remove'))}" title="${esc(t('Remove'))}">${I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button></footer></section>`);
    }
    grid.innerHTML = html.join('');
  };
  await draw();
  /* Escape closes it wherever the focus is (a redraw can take the focused button away), unless a window is open on it */
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && wrap.isConnected && !wrap.nextElementSibling?.matches('.dialog-wrap')) { e.stopPropagation(); close(); } };
  const close = () => { document.removeEventListener('keydown', onKey, true); wrap.remove(); back?.focus?.(); };
  document.addEventListener('keydown', onKey, true);
  let dragging = '';
  wrap.addEventListener('dragstart', e => { dragging = (e.target as HTMLElement).closest<HTMLElement>('[data-tile]')?.dataset.tile ?? ''; e.dataTransfer?.setData('text/plain', dragging); });
  wrap.addEventListener('dragover', e => { if (dragging && (e.target as HTMLElement).closest('[data-tile]')) e.preventDefault(); });
  wrap.addEventListener('drop', e => {
    const to = (e.target as HTMLElement).closest<HTMLElement>('[data-tile]')?.dataset.tile; if (!dragging || !to || to === dragging) return;
    e.preventDefault();
    const a = d.tiles.findIndex(x => x.id === dragging), [m] = d.tiles.splice(a, 1); d.tiles.splice(d.tiles.findIndex(x => x.id === to) + (a <= d.tiles.findIndex(x => x.id === to) ? 1 : 0), 0, m);
    dragging = ''; save(d); void draw();
  });
  wrap.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    const tileEl = el.closest<HTMLElement>('[data-tile]'), act = el.closest<HTMLElement>('[data-tact]')?.dataset.tact, tile = d.tiles.find(x => x.id === tileEl?.dataset.tile);
    if (tile && act === 'del') { d.tiles = d.tiles.filter(x => x !== tile); save(d); await draw(); toast(t('Tile removed.')); return; }
    if (tile && act === 'wide') { tile.wide = !tile.wide; save(d); await draw(); return; }
    if (tile && act === 'edit' && tile.kind !== 'number') {
      const src: Source = { id: tile.src, name: tile.srcName, grid: tile.grid, ...(tile.all ? { all: tile.all } : {}) };
      await S.openViz({ source: src, kind: tile.kind, fields: tile.fields, title: tile.title, log: tile.log, labels: tile.labels, insert: { label: t('Save'), run: m => { tile.kind = m.kind; tile.fields = m.fields; tile.title = m.title; tile.log = m.log || undefined; tile.labels = m.labels || undefined; save(d); } } });
      await draw(); return;
    }
    const dact = el.closest<HTMLElement>('[data-dact]')?.dataset.dact;
    if (dact === 'chart') { close(); await S.openViz(); await openDashboard(); return; }
    if (dact === 'number') { await addNumber(d, now); await draw(); return; }
    if (dact === 'export') await exportPage(d);
  });
  wrap.querySelector<HTMLElement>('[data-dact="chart"]')?.focus();
}

async function addNumber(d: Dash, list: Source[]) {
  if (!list.length) { toast(t('No data yet: keep a workbook or database in the project, or add a chart from a file first.')); return; }
  const { askForm } = await import('../app/form'), { columns } = await import('./data');
  const v1 = await askForm(t('Headline number'), [{ k: 'select', id: 'src', label: t('Data'), value: list[0].id, raw: true, options: list.map(s => [s.id, s.name] as [string, string]) }], t('Next'));
  if (!v1) return;
  const s = list.find(x => x.id === v1.src)!, cols = columns(s.grid).filter(c => c.kind === 'number');
  if (!cols.length) { toast(t('{name} has no column of numbers.', { name: s.name })); return; }
  const v = await askForm(t('Headline number'), [
    { k: 'select', id: 'col', label: t('Column'), value: String(cols[0].i), raw: true, options: cols.map(c => [String(c.i), c.name] as [string, string]) },
    { k: 'select', id: 'agg', label: t('Show'), value: 'sum', raw: true, options: [['sum', t('Total')], ['avg', t('Average')], ['count', t('How many')], ['last', t('The latest')]] },
    { k: 'text', id: 'title', label: t('Title'), value: '', raw: true },
  ], t('Add'));
  if (!v) return;
  const col = cols.find(c => c.i === Number(v.col))!;
  d.tiles.push({ id: uid(), kind: 'number', fields: { value: col.i }, title: String(v.title || col.name).slice(0, 80), src: s.id, srcName: s.name, grid: s.grid, ...(s.all ? { all: s.all } : {}), agg: v.agg as Tile['agg'] });
  save(d);
}

/** One HTML page holding the dashboard's pictures as they are now: opens in any browser, offline. */
async function exportPage(d: Dash) {
  const parts: string[] = [];
  for (const x of d.tiles) { const num = x.kind === 'number', s = await tileSvg(x, x.wide ? 880 : 430, num ? 150 : 300); parts.push(`<figure class="${x.wide ? 'w' : ''}">${s.svg}<figcaption>${esc([x.srcName, ...s.notes].join(' · '))}</figcaption></figure>`); }
  const when = new Date().toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
  const html = `<!DOCTYPE html><html lang="${esc(locale())}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.name)}</title><style>
body{margin:0;background:#F4F5F7;color:#16181D;font:14px/1.4 Inter,"Segoe UI","Noto Sans",sans-serif}main{max-width:900px;margin:0 auto;padding:28px 16px}h1{font-size:22px;margin:0 0 4px}p{margin:0 0 20px;color:#5B6270}
.g{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0;background:#fff;border:1px solid #E3E5E9;border-radius:12px;overflow:hidden}figure.w{grid-column:1/-1}figure svg{display:block;width:100%;height:auto}figcaption{padding:6px 12px 10px;color:#5B6270;font-size:12px}
@media(max-width:640px){.g{grid-template-columns:1fr}}</style></head><body><main><h1>${esc(d.name)}</h1><p>${esc(t('Data as of {time}', { time: when }))}</p><div class="g">${parts.join('')}</div></main></body></html>`;
  const { keepFile } = await import('../app/native');
  await keepFile(`${d.name.replace(/[\\/:*?"<>|]/g, '') || 'Dashboard'}.html`, new TextEncoder().encode(html), 'text/html');
}
