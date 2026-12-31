// Make: what Write, Slides and Notes build from what is already there, in one click: lines into a table, a table into
// a chart, a document's headings into a deck. Shared by the Edit ribbon and the notebook.
import { esc } from '../core/esc';
import { t, locale } from '../i18n/i18n';
import { sanitizeHtml } from './sanitize';
import type { DPage } from '../draw/model';
import type { ChartSpec } from '../office/chart-part';

/** Lines of text as rows of cells: split at tabs when any line has one, else at commas. */
export function linesToRows(lines: string[]): string[][] {
  const clean = lines.map(l => l.replace(/ /g, ' ')), tabs = clean.some(l => l.includes('\t'));
  if (tabs) return clean.map(l => l.split('\t').map(c => c.trim()));
  /* (a cell in quotes may hold commas: "Smith, John") */
  return clean.map(l => [...l.matchAll(/(?:^|,)(?:\s*"((?:[^"]|"")*)"\s*(?=,|$)|([^,]*))/g)].map(m => (m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]).trim()));
}

/** A table's HTML from rows (every row as wide as the widest; text escaped). */
export function rowsToTable(rows: string[][], cellStyle = ''): string {
  const n = Math.max(...rows.map(r => r.length));
  const td = (v: string) => `<td${cellStyle ? ` style="${cellStyle}"` : ''}>${esc(v) || '<br>'}</td>`;
  return `<table data-style="grid" style="border-collapse:collapse;width:100%"><tbody>${rows.map(r => `<tr>${Array.from({ length: n }, (_, i) => td(r[i] ?? '')).join('')}</tr>`).join('')}</tbody></table>`;
}

/** Whether these cells write a dot between thousands (1.200.000, or 1.200 beside 3,5), as in much of Europe. */
const dotsClean = (cells: string[]) => cells.map(c => c.replace(/[\s$€£¥%−()-]/g, ''));
const dotsProof = (c: string) => /^\d{1,3}(\.\d{3}){2,}$/.test(c) || /^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$/.test(c);
const dotsVeto = (c: string) => /^\d+\.(\d{1,2}|\d{4,})$/.test(c);
export const dotsGroup = (cells: string[]) => { const z = dotsClean(cells); return z.some(dotsProof) && !z.some(dotsVeto); };
/** The same for each column of a table: a column's own cells decide when they can, else the whole table does, unless the
 *  column holds a plain decimal such as 3.5. tie: a column of only 1.234 and 2.500, which can be read either way, is
 *  read as thousands (the app's language writes a decimal comma). */
export function columnDots(cols: string[][], tie = false): boolean[] {
  const all = dotsGroup(cols.flat());
  const either = (col: string[]) => { const z = dotsClean(col).filter(c => c !== ''); return z.length > 0 && z.every(c => /^\d{1,3}(\.\d{3})+$/.test(c)); };
  return cols.map(col => dotsGroup(col) || (all && !dotsClean(col).some(dotsVeto)) || (tie && either(col)));
}
/** Whether the app's language writes a decimal comma (1,5), so a lone 1.234 is more likely a thousand. */
const decimalComma = () => { try { return new Intl.NumberFormat(locale()).formatToParts(1.5).find(p => p.type === 'decimal')?.value !== '.'; } catch { return false; } };
/** A number as people write it in a table: currency and per cent signs, thousands commas, apostrophes or Indian
 *  grouping, a typographic minus, accounting negatives, a decimal comma (1,5 and 1.200,50). */
export function cellNumber(c: string, dots = false): number | null {
  let z0 = c.replace(/[\s$€£¥%]/g, '').replace(/−/g, '-'), neg = false;
  /* accounting negatives: (1,234) and 1,234- */
  const par = /^\((.+)\)$/.exec(z0);
  if (par) { neg = true; z0 = par[1]; } else if (/^\d.*-$/.test(z0)) { neg = true; z0 = z0.slice(0, -1); }
  if (neg && z0.startsWith('-')) return null;
  /* apostrophe thousands (1'234.56, as in Switzerland) and Indian grouping (1,23,456.78) */
  if (/^-?\d{1,3}(['’]\d{3})+([.,]\d+)?$/.test(z0)) z0 = z0.replace(/['’]/g, '').replace(',', '.');
  else if (/^-?(?!0+,)\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(z0)) z0 = z0.replace(/,/g, '');
  const z = dots && /^-?\d{1,3}(\.\d{3})+$/.test(z0) ? z0.replace(/\./g, '') : z0, v = Number(/^-?(?!0+,)\d{1,3}(,\d{3})+(\.\d+)?$/.test(z) ? z.replace(/,/g, '') : /^-?(\d+|\d{1,3}(\.\d{3})+),\d+$/.test(z) ? z.replace(/\./g, '').replace(',', '.') : z);
  return z !== '' && Number.isFinite(v) ? (neg ? -v : v) : null;
}

/** A table's cells as a chart: the first row names the series, the first column the categories. Null when there are no
 *  numbers in it. */
export async function rowsToChart(rows: string[][]): Promise<ChartSpec | null> {
  if (rows.length < 2 || rows[0].length < 2) return null;
  const dots = columnDots(rows[0].slice(1).map((_, j) => rows.slice(1).map(r => r[j + 1] ?? '')), decimalComma());
  const series = rows[0].slice(1).map((name, j) => ({ name: name || t('Series {n}', { n: j + 1 }), values: rows.slice(1).map(r => cellNumber(r[j + 1] ?? '', dots[j])) }));
  if (!series.some(q => q.values.some(v => v !== null))) return null;
  const { readSpec } = await import('../office/chart-part');
  return readSpec(JSON.stringify({ type: 'bar', title: '', data: { labels: rows.slice(1).map(r => r[0]), series } }));
}

/** The chart as a picture with its numbers kept on it (the chart button changes them; PowerPoint and Word get a real
 *  chart). */
export async function chartImg(spec: ChartSpec, w: number): Promise<string> {
  const C = await import('../office/chart'), h = Math.round(w * 0.6), png = await C.chartPng(C.chartSvg(spec.type, spec.data, spec.title, w, h, spec.opts));
  const q = (v: string) => esc(v).replace(/"/g, '&quot;');
  return `<img src="${png.src}" alt="${q(spec.title)}" data-chart="${q(JSON.stringify(spec))}" style="width:${w}px;max-width:100%">`;
}

/** Where a chart made from a table on a slide goes: beside the table, under it, left of it or above it, at the size
 *  asked for where one has the room, else as large as the roomiest of them lets it be. Null: no room anywhere. */
export function chartPlace(f: { x: number; y: number; w: number; h: number }, W: number, H: number, w0: number): { x: number; y: number; w: number } | null {
  const gap = 20, r = f.x + f.w, b = f.y + f.h;
  const fit = (w: number, h: number) => Math.floor(Math.min(w0, w, h / 0.6));
  const at = [
    { w: fit(W - r - 2 * gap, H - 2 * gap), x: () => r + gap, y: (h: number) => Math.max(gap, Math.min(f.y, H - h - gap)) },
    { w: fit(W - 2 * gap, H - b - 2 * gap), x: (w: number) => Math.max(gap, Math.min(f.x, W - w - gap)), y: () => b + gap },
    { w: fit(f.x - 2 * gap, H - 2 * gap), x: (w: number) => f.x - gap - w, y: (h: number) => Math.max(gap, Math.min(f.y, H - h - gap)) },
    { w: fit(W - 2 * gap, f.y - 2 * gap), x: (w: number) => Math.max(gap, Math.min(f.x, W - w - gap)), y: (h: number) => f.y - gap - h },
  ];
  const best = at.find(o => o.w >= w0) ?? at.reduce((a, o) => (o.w > a.w ? o : a));
  if (best.w < 140) return null;
  const place = (o: { x: (w: number) => number; y: (h: number) => number; w: number }) => ({ x: o.x(o.w), y: o.y(o.w * 0.6), w: o.w });
  return place(best as { x: (w: number) => number; y: (h: number) => number; w: number });
}

/** Slides from a document's HTML: a title slide from its first heading, then one for each heading with what is under
 *  it. Empty when there are no headings. */
export function deckFromHtml(html: string, size = { w: 960, h: 540 }): DPage[] {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  type S = { title: string; body: string };
  const slides: S[] = []; let cur: S | null = null;
  const put = (part: string) => { if (cur!.body && long(cur!.body) + long(part) > 4000) { cur = { title: cur!.title, body: '' }; slides.push(cur); } cur!.body += part; };
  /* (tracked changes as they would be accepted: deleted words left out) */
  d.querySelectorAll('del[data-rev]').forEach(e => e.remove());
  d.querySelectorAll('ins[data-rev]').forEach(e => e.replaceWith(...e.childNodes));
  /* what the words look like goes along (colour, weight, a picture's width); the document's sizes and spacing do not */
  const KEEP = ['color', 'background-color', 'font-weight', 'font-style', 'text-decoration-line', 'text-align'];
  const plainer = (el: HTMLElement) => { for (const e of [el, ...el.querySelectorAll<HTMLElement>('[style]')]) { const s = e.style, kept = [...KEEP, ...(e.tagName === 'IMG' ? ['width'] : [])].map(k => [k, s.getPropertyValue(k)]).filter(q => q[1]); if (kept.length) e.setAttribute('style', kept.map(q => q.join(':')).join(';')); else e.removeAttribute('style'); } return sanitizeHtml(el.outerHTML); };
  /* (a picture's data is not text: it counts for nothing) */
  const long = (h: string) => h.replace(/"data:[^"]*"/g, '').length;
  /* (a document with only small headings has a slide for each of those) */
  const head = d.body.querySelector(':scope > h1, :scope > h2, :scope > h3') ? /^H[1-3]$/ : /^H[1-6]$/;
  const intro: string[] = [];
  for (const el of [...d.body.children] as HTMLElement[]) {
    if (head.test(el.tagName)) { cur = { title: (el.textContent ?? '').trim(), body: '' }; slides.push(cur); continue; }
    if (el.dataset.toc || el.dataset.break || (!(el.textContent ?? '').trim() && !el.querySelector('img') && el.tagName !== 'IMG')) continue;
    const part = plainer(el);
    /* (text before the first heading goes with it; a slide takes about a page, the rest goes on the next one) */
    if (!cur) { intro.push(part); continue; }
    put(part);
  }
  if (slides.length && intro.length) {
    const own = slides[0].body, rest = slides.splice(1); slides[0].body = ''; cur = slides[0];
    for (const p of intro) put(p);
    if (own) put(own);
    slides.push(...rest);
  }
  const id = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const empty = () => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], covers: [] });
  return slides.map((sl, i) => ({ ...empty(), frames: [
    /* (the first slide is a title slide, its title in the middle, unless it has text of its own under it) */
    { id: id('TF:'), x: 60, y: i || sl.body ? 40 : size.h * 0.36, w: size.w - 120, h: 50, ph: 'title', html: `<p data-style="title" style="font-size:${i ? 34 : 44}px;line-height:1.1;margin:0;${i || sl.body ? '' : 'text-align:center;'}color:#16181D">${esc(sl.title)}</p>` },
    ...(sl.body ? [{ id: id('TF:'), x: 60, y: 120, w: size.w - 120, h: 360, ph: 'body', html: `<div style="font-size:20px;line-height:1.35;color:#16181D">${sl.body}</div>` }] : []),
  ] }));
}
