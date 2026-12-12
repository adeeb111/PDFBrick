// Sparklines: a small chart inside one cell, drawn from a row or column of numbers (Excel's x14 sparklines). Read
// from and written to the sheet's extension list in the .xlsx, so Excel shows and edits them as its own.
import { all, kids, type El } from '../formats/xmlite';
import { x } from '../rebuild/ooxml';
import { sheetRef } from './formula';

export type SparkType = 'line' | 'column' | 'stacked';
/** One sparkline: the cell it sits in (E2), the cells it draws (Sheet1!A2:D2, or A2:D2 on its own sheet), its kind
 *  and colour. */
export interface Spark { ref: string; src: string; type: SparkType; color?: string; /** its group's display settings as the file had them (none: one made here) */ look?: SparkLook }
/** A sparkline group's settings PDFBrick does not edit, kept for the way back: the points marked, blank cells, axis
 *  bounds, line weight, and the colours other than the series'. Only known names and checked values. */
export interface SparkLook { attrs: Record<string, string>; colors: Record<string, Record<string, string>> }

const COLOR = '#376092', NEG = '#D00000';
const MAX = 10_000;

const BOOL = /^(0|1|true|false)$/, NUM = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;
const LOOK_ATTRS: Record<string, RegExp> = {
  displayEmptyCellsAs: /^(gap|zero|span)$/, markers: BOOL, high: BOOL, low: BOOL, first: BOOL, last: BOOL, negative: BOOL,
  displayXAxis: BOOL, displayHidden: BOOL, rightToLeft: BOOL, minAxisType: /^(individual|group|custom)$/,
  maxAxisType: /^(individual|group|custom)$/, manualMin: NUM, manualMax: NUM, lineWeight: NUM,
};
const MARKS = ['colorSeries', 'colorNegative', 'colorAxis', 'colorMarkers', 'colorFirst', 'colorLast', 'colorHigh', 'colorLow'] as const;
const COLOR_ATTRS: Record<string, RegExp> = { rgb: /^[0-9A-F]{8}$/i, theme: /^\d{1,2}$/, tint: NUM, indexed: /^\d{1,2}$/, auto: BOOL };
const pick = (v: unknown, allowed: Record<string, RegExp>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (v && typeof v === 'object') for (const [k, re] of Object.entries(allowed)) { const x = (v as Record<string, unknown>)[k]; if (typeof x === 'string' && x.length < 40 && re.test(x)) out[k] = x; }
  return out;
};
/** A group's settings, checked (from the file, or as saved); undefined when there is nothing in it. */
function cleanLook(attrs: unknown, colors: unknown): SparkLook | undefined {
  const a = pick(attrs, LOOK_ATTRS), c: Record<string, Record<string, string>> = {};
  for (const n of MARKS.slice(1)) { const x = pick(colors && typeof colors === 'object' ? (colors as Record<string, unknown>)[n] : undefined, COLOR_ATTRS); if (Object.keys(x).length) c[n] = x; }
  return Object.keys(a).length || Object.keys(c).length ? { attrs: a, colors: c } : undefined;
}

/** The sparklines in a worksheet's XML. */
export function readSparks(d: El): Spark[] {
  const out: Spark[] = [];
  for (const g of all(d, 'sparklineGroup')) {
    const type: SparkType = g.attrs.type === 'column' ? 'column' : g.attrs.type === 'stacked' ? 'stacked' : 'line';
    const rgb = kids(g, 'colorSeries')[0]?.attrs.rgb, color = rgb && /^[0-9A-F]{8}$/i.test(rgb) ? `#${rgb.slice(2).toUpperCase()}` : undefined;
    const look = cleanLook(g.attrs, Object.fromEntries(MARKS.map(n => [n, kids(g, n)[0]?.attrs])));
    for (const sp of all(g, 'sparkline')) {
      const f = kids(sp, 'f')[0]?.text.trim(), at = kids(sp, 'sqref')[0]?.text.trim();
      if (!f || !at || !/^\$?[A-Z]{1,3}\$?\d+$/i.test(at) || out.length >= MAX) continue;
      out.push({ ref: at.replace(/\$/g, '').toUpperCase(), src: f.slice(0, 300), type, ...(color && color !== COLOR ? { color } : {}), ...(look ? { look } : {}) });
    }
  }
  return out;
}

/** A sparkline's cells as Excel's file names them: always with their sheet. */
const qualified = (src: string, sheet: string) => (src.includes('!') ? src : `${sheetRef(sheet)}!${src}`);

/** The extension holding a sheet's sparklines, one group for each kind, colour and set of display settings (empty when
 *  there are none). A group read from the file is written with its own settings; one made here shows blanks as gaps. */
export function sparksExt(sparks: Spark[] | undefined, sheet: string): string {
  if (!sparks?.length) return '';
  const groups = new Map<string, Spark[]>();
  for (const s of sparks) { const k = `${s.type}|${s.color ?? COLOR}|${s.look ? JSON.stringify(s.look) : ''}`; const l = groups.get(k); if (l) l.push(s); else groups.set(k, [s]); }
  const rgb = (c: string) => `FF${c.slice(1).toUpperCase()}`;
  const attrsOf = (a: Record<string, string>) => Object.entries(a).map(([k, v]) => ` ${k}="${x(v)}"`).join('');
  const body = [...groups.values()].map(l => {
    const { type, color = COLOR, look } = l[0];
    const marks = MARKS.map((n, i) => `<x14:${n}${i === 0 ? ` rgb="${rgb(color)}"` : look?.colors[n] ? attrsOf(look.colors[n]) : ` rgb="${rgb(i === 2 ? '#000000' : NEG)}"`}/>`).join('');
    const settings = look ? attrsOf(look.attrs) : ` displayEmptyCellsAs="gap"${type === 'line' ? '' : ' negative="1"'}`;
    return `<x14:sparklineGroup${type === 'line' ? '' : ` type="${type}"`}${settings}>${marks}<x14:sparklines>${l.map(s => `<x14:sparkline><xm:f>${x(qualified(s.src, sheet))}</xm:f><xm:sqref>${x(s.ref)}</xm:sqref></x14:sparkline>`).join('')}</x14:sparklines></x14:sparklineGroup>`;
  }).join('');
  return `<ext uri="{05C60535-1F16-4fd2-B633-F4F36F0B64E0}" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"><x14:sparklineGroups xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main">${body}</x14:sparklineGroups></ext>`;
}

/** A worksheet's XML with its sparklines put in place of the ones it had (the extension list is made when missing,
 *  and dropped when it would be empty). */
export function replaceSparks(xml: string, ext: string): string {
  const old = /<ext\b[^>]*\{05C60535-1F16-4fd2-B633-F4F36F0B64E0\}[^>]*>[\s\S]*?<\/ext>/i;
  xml = xml.replace(old, '');
  /* an empty list goes, whether written <extLst></extLst> or <extLst/> */
  xml = xml.replace(/<extLst\b[^>]*\/>|<extLst>\s*<\/extLst>/, '');
  if (!ext) return xml;
  /* (put in with a function: the sparklines' $A$1 would otherwise be read as $1) */
  if (/<extLst\b[^>]*>/.test(xml)) return xml.replace(/(<extLst\b[^>]*>)/, m => `${m}${ext}`);
  return xml.replace(/<\/worksheet>\s*$/, () => `<extLst>${ext}</extLst></worksheet>`);
}

/** A sparkline drawn to fit a cell. Blank cells are gaps in a line and left out as columns. */
export function sparkSvg(values: (number | null)[], type: SparkType, w: number, h: number, color = COLOR): string {
  const nums = values.filter((v): v is number => v !== null);
  if (!nums.length) return '';
  const pad = 3, W = Math.max(8, w - 2 * pad), H = Math.max(6, h - 2 * pad);
  let lo = Math.min(0, ...nums), hi = Math.max(0, ...nums);
  if (type === 'line') { lo = Math.min(...nums); hi = Math.max(...nums); }
  if (hi === lo) hi = lo + 1;
  const y = (v: number) => pad + H - ((v - lo) / (hi - lo)) * H, n = values.length, step = W / Math.max(1, n);
  let body = '';
  if (type === 'line') {
    const runs: string[][] = [[]];
    values.forEach((v, i) => { if (v === null) { if (runs[runs.length - 1].length) runs.push([]); return; } runs[runs.length - 1].push(`${(pad + step * (i + 0.5)).toFixed(1)},${y(v).toFixed(1)}`); });
    body = runs.filter(r => r.length).map(r => (r.length > 1 ? `<polyline points="${r.join(' ')}" fill="none" stroke="${color}" stroke-width="1.3"/>` : `<circle cx="${r[0].split(',')[0]}" cy="${r[0].split(',')[1]}" r="1.4" fill="${color}"/>`)).join('');
  } else {
    const z = y(0);
    values.forEach((v, i) => {
      if (v === null) return;
      const top = type === 'stacked' ? (v >= 0 ? pad : pad + H / 2) : Math.min(y(v), z), ht = type === 'stacked' ? H / 2 : Math.max(0.8, Math.abs(z - y(v)));
      body += `<rect x="${(pad + step * i + step * 0.15).toFixed(1)}" y="${top.toFixed(1)}" width="${Math.max(1, step * 0.7).toFixed(1)}" height="${ht.toFixed(1)}" fill="${v < 0 ? NEG : color}"/>`;
    });
  }
  return `<svg class="spark" aria-hidden="true" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;
}

/** A sparkline's kinds checked as saved. */
export function cleanSparks(v: unknown): Spark[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.slice(0, MAX).filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
    .filter(s => typeof s.ref === 'string' && /^[A-Z]{1,3}\d+$/.test(s.ref) && typeof s.src === 'string' && s.src.length <= 300)
    .map(s => { const look = s.look && typeof s.look === 'object' ? cleanLook((s.look as SparkLook).attrs, (s.look as SparkLook).colors) : undefined; return { ref: s.ref as string, src: s.src as string, type: (s.type === 'column' || s.type === 'stacked' ? s.type : 'line') as SparkType, ...(typeof s.color === 'string' && /^#[0-9A-F]{6}$/i.test(s.color) ? { color: s.color } : {}), ...(look ? { look } : {}) }; });
  return out.length ? out : undefined;
}
