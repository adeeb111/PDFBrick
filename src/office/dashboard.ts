// "Dashboard from your data" (Adeeb 2026-11-29): pick a spreadsheet or CSV and get a one-page dashboard straight
// away: four headline numbers, the amount by month, the amount by category, a second breakdown and the five biggest
// rows. dashboard-data.ts does the thinking; this lays it out as a drawing (A4 landscape) that can be changed in
// Draw, presented, printed or saved as a PDF or picture. No pivot tables, no chart wizard.
import { toast } from '../app/dom';
import { analyse, compact, type Series } from './dashboard-data';
import type { DPage } from '../draw/model';
import { emptyPage } from '../draw/model';
import { t, tn, currentLang } from '../i18n/i18n';

const W = 842, H = 595, M = 32, INK = '#16181D', SOFT = '#5B6270';
const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

async function chart(type: 'bar' | 'line' | 'pie', s: Series, title: string, w: number, h: number) {
  const { chartSvg, chartPng } = await import('./chart');
  const png = await chartPng(chartSvg(type, { labels: s.labels, series: [{ name: s.name, values: s.values }] }, title, w, h), 2);
  return png.src;
}

export async function dashboardFromFile() {
  const { pickBook } = await import('./chart-from-file');
  const got = await pickBook(); if (!got) return;
  await dashboardFromBook(got);
}

/** From a workbook already open (Sheets › Dashboard): `sheetIndex` is the sheet in view, used when it has data. */
export async function dashboardFromBook(got: { name: string; book: import('./sheet-io').Sheet[] }, sheetIndex?: number, quiet = false): Promise<boolean> {
  const { used, key } = await import('./sheet-io');
  const [{ show }, { bookCalc }] = await Promise.all([import('./formula'), import('./book-calc')]);
  // the sheet in view, or else the biggest sheet, is taken to hold the data
  const inView = sheetIndex !== undefined ? got.book[sheetIndex] : undefined;
  const sheet = inView && used(inView).rows > 2 ? inView : [...got.book].sort((a, b) => used(b).rows * used(b).cols - used(a).rows * used(a).cols)[0];
  const u = sheet ? used(sheet) : { rows: 0, cols: 0 };
  if (!sheet || !u.rows) { toast(t('{name} has no cells with values.', { name: got.name }), 'bad'); return false; }
  const calc = bookCalc(() => got.book);
  // the first 20,000 rows and 200 columns are read; the page says so when the sheet is bigger
  const MAX_R = 20000, MAX_C = 200, rows = Math.min(u.rows, MAX_R), cols = Math.min(u.cols, MAX_C);
  const grid: string[][] = [], num: (number | undefined)[][] = [], cur: (string | undefined)[][] = [];
  for (let r = 0; r < rows; r++) { const row: string[] = [], own: (number | undefined)[] = [], unit: (string | undefined)[] = []; for (let c = 0; c < cols; c++) { const v = sheet.cells.has(key(r, c)) || calc.spilled(sheet.name, r, c) ? calc.value(sheet.name, r, c) : ''; row.push(v === '' ? '' : show(v, calc.fmtAt(sheet.name, r, c))); own.push(typeof v === 'number' ? v : undefined); const st = sheet.styles.get(key(r, c)); unit.push(st?.fmt === 'currency' ? st.cur ?? '$' : undefined); } grid.push(row); num.push(own); cur.push(unit); }
  const d = analyse(grid, undefined, num, cur);
  if ('error' in d) { toast(t('{name}: {problem} The first row should name the columns.', { name: got.name, problem: d.error }), 'bad'); return false; }

  const base = got.name.replace(/\.[^.]+$/, ''), p: DPage = emptyPage();
  const text = (s: string, x: number, y: number, size: number, color = INK, b = false) => p.texts.push({ id: uid('DT:'), text: s, x, y, size, color, b });
  text(base, M, 40, 22, INK, true);
  const lang = currentLang(), maxR = MAX_R.toLocaleString(lang);
  const cut = u.rows > MAX_R && u.cols > MAX_C ? t(' · only the first {rows} rows and {cols} columns were read', { rows: maxR, cols: MAX_C })
    : u.rows > MAX_R ? t(' · only the first {rows} rows were read', { rows: maxR }) : u.cols > MAX_C ? t(' · only the first {cols} columns were read', { cols: MAX_C }) : '';
  const total = d.noTotal ? t(' · the total row at the end is not counted') : '';
  text(t('{rows} rows from {name} · {date}', { rows: d.rows.toLocaleString(lang), name: got.name, date: new Date().toLocaleDateString(lang) }) + cut + total, M, 62, 10.5, SOFT);

  // the headline numbers
  const cw = (W - 2 * M - 3 * 12) / 4;
  d.kpis.slice(0, 4).forEach((k, i) => p.boxes.push({ id: uid('DB:'), shape: 'box', text: `${compact(k.value, k.money, k.count)}\n${k.label}`, x: M + cw / 2 + i * (cw + 12), y: 112, w: cw, h: 64, color: ['#1F5FD6', '#1E8E5A', '#B7791F', '#6B47D6'][i], fill: '#F7F9FC', fs: 15 }));

  // charts: the amount over time (or by its main category), then a breakdown
  const top = 158, ch = 220, leftW = 470, rightW = W - 2 * M - leftW - 14;
  const by = (n?: string) => t('{amount} by {group}', { amount: d.amount, group: (n ?? t('group')).toLowerCase() });
  const first: [('bar' | 'line'), Series, string] | null = d.byMonth ? ['line', d.byMonth, d.noDate ? tn(d.noDate, '{amount} by month ({n} row without a date left out)', '{amount} by month ({n} rows without a date left out)', { amount: d.amount }) : t('{amount} by month', { amount: d.amount })] : d.byCat ? ['bar', d.byCat, by(d.catName)] : null;
  const second = d.byMonth ? d.byCat : d.byCat2, secondName = d.byMonth ? d.catName : d.cat2Name;
  const pic = async (type: 'bar' | 'line' | 'pie', s: Series, title: string, x: number, y: number, w: number, h: number) =>
    p.pics.push({ id: uid('DP:'), x, y, w, h, src: await chart(type, s, title, w, h), origin: { file: got.name, where: title, at: Date.now() } });
  if (first) await pic(first[0], first[1], first[2], M, top, leftW, ch);
  if (second) await pic(second.labels.length <= 6 ? 'pie' : 'bar', second, by(secondName), M + leftW + 14, top, rightW, ch);

  // the five biggest rows, and a third view when there is one
  /* (several currencies: no chart, so their totals take its place, and why is said) */
  const ty = d.mixed ? top + 22 : top + ch + 16;
  if (d.mixed) text(t('The amounts are in {n} currencies ({names}), so they are not added together.', { n: d.mixed.length, names: d.mixed.join(', ') }), M, top + 6, 11, INK);
  text(d.mixed ? t('Total {column}', { column: d.amount.toLowerCase() }) : t('Biggest by {amount}', { amount: d.amount.toLowerCase() }), M, ty + 10, 12, INK, true);
  p.tables.push({ id: uid('DT:'), x: M, y: ty + 20, cols: [250, 110], rows: [[d.topBy || t('Row'), d.amount], ...d.top.map(r => [r.label, compact(r.value, r.money ?? d.cur)])], header: true, fs: 10.5 });
  const third = d.byMonth && d.byCat2 ? d.byCat2 : null;
  if (third) await pic('bar', third, by(d.cat2Name), M + 380, ty, W - 2 * M - 380, H - ty - 34);
  text(t('Made from your file: move, resize or retitle anything in Draw; Present shows it full screen.'), M, H - 16, 9, SOFT);

  await (await import('./newfile')).openDrawingPages(`${base} dashboard.pdf`, [{ w: W, h: H, page: p }]);
  if (!quiet) toast(t('Dashboard made from {name}.', { name: got.name }));
  return true;
}
