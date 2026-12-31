// A new presentation, workbook, Word document or web page from a plain description of what goes in it: which slides,
// which cells, which blocks. A model (make-ui.ts) or an AI app (create_office) writes the description; the layout is
// made here, so words keep to their slide, a long list goes on over the next one, and colours can be read. Nothing in a
// description is taken as code: every text is written as text.
import type { DPage } from '../draw/model';
import { emptyPage } from '../draw/model';
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';
import { blk, box, frame, id, list, text } from './templates';
import { CUR_SYMBOL, newSheet, key, type Sheet, type Style } from './sheet-io';
import { CHART_TYPES, type ChartSpec, type ChartType } from './chart';
import { setNotesText } from './speaker-notes';
import { THEMES, type DeckTheme } from './slide-tools';
import { letters, linesOf, breaks } from './text-size';
import { readable } from '../web/sections';

export type MakeKind = 'deck' | 'sheet' | 'doc' | 'page';
type Rec = Record<string, unknown>;
export interface Slide { layout: string; title: string; text?: string; lines?: string[]; columns?: { title: string; lines: string[] }[]; numbers?: { value: string; label: string }[]; rows?: string[][]; chart?: ChartGiven; notes?: string }
interface ChartGiven { type: ChartType; labels: string[]; series: { name: string; values: (number | null)[] }[] }
export interface DeckSpec { title: string; look?: string; slides: Slide[] }
export interface SheetSpec { title: string; sheets: { name: string; rows: (string | number | boolean | null)[][]; formats?: string[]; total?: boolean; chart?: { type: ChartType; range: string; title?: string } }[] }
export interface DocSpec { title: string; blocks: { kind: string; text?: string; items?: string[]; rows?: string[][] }[] }
export interface PageSpec { title: string; accent?: string; sections: { kind: string; title: string; text?: string; items?: { title: string; text: string }[]; rows?: string[][]; button?: string }[] }

// ---------------------------------------------------------------- the shapes a model is held to
const S = (maxLength: number) => ({ type: 'string', maxLength }), L = (items: object, maxItems: number, minItems = 0) => ({ type: 'array', maxItems, ...(minItems ? { minItems } : {}), items });
const O = (properties: Record<string, object>, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, required, properties });
export const LAYOUTS = ['cover', 'section', 'points', 'columns', 'numbers', 'table', 'chart', 'steps', 'quote', 'closing'] as const;
export const BLOCKS = ['heading 1', 'heading 2', 'heading 3', 'paragraph', 'quote', 'bullets', 'numbers', 'table'] as const;
export const SECTIONS = ['hero', 'text', 'cards', 'steps', 'numbers', 'questions', 'table', 'action'] as const;
export const FORMATS = ['text', 'number', 'currency', 'percent', 'date'] as const;
const ROWS = L(L(S(300), 8, 1), 60, 1), CHARTS = ['bar', 'hbar', 'stacked', 'line', 'area', 'pie'];
export const SHAPES: Record<MakeKind, object> = {
  deck: O({ title: S(120), look: { enum: THEMES.map(x => x.name) }, slides: L(O({ layout: { enum: [...LAYOUTS] }, title: S(120), text: S(400), lines: L(S(240), 8), columns: L(O({ title: S(60), lines: L(S(160), 6) }), 3), numbers: L(O({ value: S(16), label: S(80) }), 4), rows: ROWS,
    chart: O({ type: { enum: CHARTS }, labels: L(S(40), 24, 1), series: L(O({ name: S(40), values: L({ type: 'number' }, 24, 1) }), 6, 1) }), notes: S(700) }, ['layout', 'title']), 30, 1) }, ['title', 'slides']),
  sheet: O({ title: S(120), sheets: L(O({ name: S(31), rows: L(L({ type: ['string', 'number', 'null'] }, 26, 1), 200, 1), formats: L({ enum: [...FORMATS] }, 26), total: { type: 'boolean' }, chart: O({ type: { enum: CHARTS }, range: S(20), title: S(80) }, ['type', 'range']) }, ['name', 'rows']), 6, 1) }),
  doc: O({ title: S(160), blocks: L(O({ kind: { enum: [...BLOCKS] }, text: S(3000), items: L(S(500), 30), rows: ROWS }, ['kind']), 120, 1) }),
  page: O({ title: S(120), accent: S(7), sections: L(O({ kind: { enum: [...SECTIONS] }, title: S(140), text: S(1500), items: L(O({ title: S(120), text: S(500) }), 12), rows: ROWS, button: S(40) }, ['kind', 'title']), 14, 1) }, ['title', 'sections']),
};

// ---------------------------------------------------------------- the description, read
const wrong = (where: string, why: string): never => { throw new Error(`${where}: ${why}`); };
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069\ufffe\uffff]/g;
/* (words marked bold as in Markdown are the words: what is written here is not Markdown) */
const str = (v: unknown, where: string, most: number, raw = false): string => { const s = typeof v === 'number' || typeof v === 'boolean' ? String(v) : typeof v === 'string' ? v : v === null || v === undefined ? '' : Array.isArray(v) && v.every(x => typeof x === 'string') ? v.join('\n') : wrong(where, 'must be text'); return s.length > most ? wrong(where, `at most ${most} letters`) : raw ? s.replace(CONTROL, '').trim() : s.replace(CONTROL, '').replace(/(^|[\s("'])\*\*(\S(?:[^*\n]*\S)?)\*\*(?=$|[\s.,;:!?)"'])/gm, '$1$2').trim(); };
const arr = (v: unknown, where: string, most: number): unknown[] => (Array.isArray(v) ? (v.length > most ? wrong(where, `at most ${most}`) : v) : wrong(where, 'must be a list'));
/* the same thing said in another word: what a model writes when it does not keep to the names it was given */
const SAME: Record<string, string[]> = { title: ['heading', 'header', 'headline', 'name', 'label', 'question', 'value'], text: ['subtitle', 'body', 'description', 'paragraph', 'quote', 'answer', 'content', 'label', 'value'], lines: ['bullets', 'points', 'bullet points', 'items', 'steps', 'list', 'content'], notes: ['speaker notes', 'note'], layout: ['type', 'kind'], kind: ['type', 'layout'], items: ['lines', 'cards', 'bullets', 'questions', 'numbers', 'steps', 'list'], rows: ['table', 'data', 'cells'], numbers: ['stats', 'metrics', 'figures'], value: ['number', 'figure'], label: ['text', 'description', 'title', 'name'], values: ['data'], labels: ['categories'], look: ['theme', 'style'], blocks: ['content'], sections: ['content'], name: ['title', 'label'] };
const plainKey = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().trim();
/** An object with the names it takes. Another word for one of them is that one; a name it does not know is an error when
 *  it holds words (they would be lost), and is passed over when it does not (a colour, a number, null). */
const obj = (v: unknown, where: string, takes: string[]): Rec => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return wrong(where, 'must be an object');
  const out: Rec = {}, more: [string, unknown][] = [];
  for (const [k, x] of Object.entries(v)) if (takes.includes(k)) out[k] = x; else more.push([k, x]);
  for (const [k, x] of more) {
    if (!has(x) || typeof x === 'boolean') continue;
    const p = plainKey(k), to = takes.includes(p) && !has(out[p]) ? p : takes.find(q => !has(out[q]) && SAME[q]?.includes(p) && (/^(lines|items|rows|values|labels|blocks|sections|numbers)$/.test(q) ? typeof x === 'object' : typeof x !== 'object'));
    if (to) out[to] = x; else if (typeof x === 'object' || (typeof x === 'string' && /\s/.test(x.trim()))) wrong(where, `does not take ${k.slice(0, 40)}; it takes ${takes.join(', ')}`);
  }
  return out;
};
const one = <T extends string>(v: unknown, where: string, of: readonly T[], same: Record<string, T> = {}): T => { const p = typeof v === 'string' ? plainKey(v) : ''; return of.includes(v as T) ? v as T : of.find(x => x.toLowerCase() === p) ?? same[p] ?? wrong(where, `is one of ${of.join(', ')}`); };
/* (a model that gives every value writes null or an empty one for what a slide does not have) */
const has = (v: unknown) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v as object).length);
/* (a list given as one text: a line each) */
const words = (v: unknown, where: string, most: number, each: number) => arr(typeof v === 'string' ? v.split(/\n+/) : v, where, most).map((x, i) => { const at = `${where}, ${i + 1}`; if (!x || typeof x !== 'object' || Array.isArray(x)) return str(x, at, each).replace(/^[•\-–*]\s+/, ''); const q = obj(x, at, ['title', 'text']); return [str(q.title, at, each), str(q.text, at, each)].filter(Boolean).join(': '); }).filter(Boolean);
/* (rows given as objects: their names are the headings) */
const rowsOf = (v: unknown, where: string, most: number): unknown[] => { const l = arr(v, where, most); if (!l.length || !l.every(x => x && typeof x === 'object' && !Array.isArray(x))) return l; const heads = [...new Set(l.flatMap(x => Object.keys(x as object)))]; return [heads, ...l.map(x => heads.map(h => (x as Rec)[h] ?? null))]; };
const table = (v: unknown, where: string): string[][] => { const r = rowsOf(v, where, 500).map((x, i) => arr(x, `${where}, row ${i + 1}`, 12).map(c => str(c, `${where}, row ${i + 1}`, 1000))).filter(x => x.some(Boolean)), n = Math.max(1, ...r.map(x => x.length)); return r.length ? r.map(x => [...x, ...Array<string>(n - x.length).fill('')]) : wrong(where, 'needs at least one row with words in it'); };
/** A chart's number: 1200, "1,200", "$1,200" or "12%" (12); none: null, a gap. */
const figure = (n: unknown, where: string): number | null => { if (typeof n === 'number' && Number.isFinite(n)) return n; if (n === null || n === '') return null; const m = typeof n === 'string' ? /^([-−]?)\s*[$€£¥]?\s*([-−]?\d[\d,]*(?:\.\d+)?|[-−]?\.\d+)\s*%?$/.exec(n.trim()) : null; return m && (!/,/.test(m[2]) || /^[-−]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(m[2])) ? Number(m[2].replace(/,/g, '').replace('−', '-')) * (m[1] ? -1 : 1) : wrong(where, `values are numbers, and ${JSON.stringify(n)?.slice(0, 30)} is not one`); };
const CHART_WORDS: Record<string, ChartType> = { column: 'bar', columns: 'bar', bars: 'bar', 'horizontal bar': 'hbar', 'bar horizontal': 'hbar', 'stacked bar': 'stacked', 'stacked column': 'stacked', lines: 'line', donut: 'pie', doughnut: 'pie' };
const chart = (v: unknown, where: string): ChartGiven => {
  const o = obj(v, where, ['type', 'labels', 'series', 'title', 'values']), labels = arr(o.labels, `${where}, labels`, 60).map(x => str(x, `${where}, labels`, 80)), given = has(o.series) ? o.series : has(o.values) ? [{ name: '', values: o.values }] : [];
  const series = arr(Array.isArray(given) && given.length && given.every(x => typeof x !== 'object' || x === null) ? [{ name: '', values: given }] : given, `${where}, series`, 8).map((q, i) => { const at = `${where}, series ${i + 1}`, s = obj(q, at, ['name', 'values']), values = arr(s.values, at, 60).map(n => figure(n, at)); if (values.length !== labels.length) wrong(at, `has ${values.length} values for ${labels.length} labels`); return { name: str(s.name, at, 80), values }; });
  if (!labels.length || !series.length) wrong(where, 'needs labels and at least one series');
  if (!series.some(s => s.values.some(n => n !== null))) wrong(where, 'has no numbers in it');
  return { type: one(o.type ?? 'bar', `${where}, type`, CHART_TYPES.filter(c => CHARTS.includes(c)), CHART_WORDS), labels, series };
};
/** JSON as models write it: single or curly quotes, names without quotes, a comma too many, a comment, a line break in a
 *  text, None and True. An answer that stops before its end is an error: half of it is not what was meant. */
function loose(s: string): unknown {
  let i = 0;
  const bad = (): never => { throw new Error(i >= s.length ? 'that is not a description as JSON: it stops before its end' : `that is not a description as JSON: look near ${s.slice(Math.max(0, i - 30), i + 20).replace(/\s+/g, ' ')}`); };
  const gap = () => { for (;;) { const m = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.exec(s.slice(i, i + 2000)); if (!m) return; i += m[0].length; } };
  const quoted = (): string => {
    const q = s[i++], end = q === '“' ? '”' : q; let out = '';
    for (;; i++) {
      if (i >= s.length) return bad(); const c = s[i];
      if (c === '\\') { const e = s[++i], u = e === 'u' ? /^[0-9a-f]{4}/i.exec(s.slice(i + 1, i + 5)) : null; if (u) { out += String.fromCharCode(parseInt(u[0], 16)); i += 4; } else out += ({ n: '\n', t: '\t', r: '', b: '', f: '' } as Record<string, string>)[e] ?? e ?? ''; continue; }
      /* (an apostrophe in a text in single quotes: the text ends only where a comma, a colon or a bracket follows) */
      if (c === end && (q !== "'" || /^\s*([,:\]}]|$)/.test(s.slice(i + 1, i + 200)))) { i++; return out; }
      out += c;
    }
  };
  const value = (deep: number): unknown => {
    gap(); if (deep > 60) return bad(); const c = s[i];
    if (c === '{' || c === '[') {
      const end = c === '{' ? '}' : ']', list: unknown[] = [], o: Rec = {}; i++;
      for (;;) {
        gap(); if (s[i] === ',') { i++; continue; } if (s[i] === end) { i++; return c === '[' ? list : o; } if (i >= s.length) return bad();
        if (c === '[') { list.push(value(deep + 1)); continue; }
        let k = ''; if (/["'“]/.test(s[i])) k = quoted(); else { k = /^[\p{L}_][\p{L}\p{N}_-]*/u.exec(s.slice(i, i + 80))?.[0] ?? bad(); i += k.length; }
        gap(); if (s[i] !== ':') return bad(); i++; const v = value(deep + 1); if (k !== '__proto__') o[k] = v;
      }
    }
    if (c && /["'“]/.test(c)) return quoted();
    const m = /^(?:[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|true|false|null|none|undefined|nan)(?![\p{L}\p{N}])/iu.exec(s.slice(i, i + 60)); if (!m) return bad(); i += m[0].length;
    return /\d/.test(m[0]) ? Number(m[0]) : /^true$/i.test(m[0]) ? true : /^false$/i.test(m[0]) ? false : null;
  };
  return value(0);
}
/** The description out of what was given; `list` is the name of the list it must hold (given alone, or one level down, it is found). */
const parsed = (raw: unknown, list: string): unknown => {
  let v = raw;
  if (typeof raw === 'string') {
    /* (a model not held to the shape may put words or ``` round it) */
    const a = raw.search(/[{[]/), b = Math.max(raw.lastIndexOf('}'), raw.lastIndexOf(']')); if (a < 0) throw new Error('that is not a description as JSON');
    try { v = JSON.parse(raw.slice(a, b + 1)); } catch { const at = raw.search(/\{\s*["'“}\w]|\[\s*\{/); v = loose(raw.slice(at < 0 ? a : at)); }
  }
  if (Array.isArray(v)) return v.length === 1 && v[0] && typeof v[0] === 'object' && list in v[0] ? v[0] : { [list]: v };
  const l = v && typeof v === 'object' ? Object.values(v) : []; return l.length === 1 && l[0] && typeof l[0] === 'object' && !Array.isArray(l[0]) && list in l[0] ? l[0] : v;
};
const LAYOUT_WORDS: Record<string, typeof LAYOUTS[number]> = { title: 'cover', 'title slide': 'cover', intro: 'cover', bullets: 'points', 'bullet points': 'points', content: 'points', text: 'points', agenda: 'points', list: 'points', 'title and content': 'points', 'two column': 'columns', 'two columns': 'columns', 'three columns': 'columns', comparison: 'columns', stats: 'numbers', statistics: 'numbers', metrics: 'numbers', graph: 'chart', process: 'steps', timeline: 'steps', 'section header': 'section', divider: 'section', end: 'closing', conclusion: 'closing', 'thank you': 'closing' };
const HOLD = [['chart', 'chart'], ['table', 'rows'], ['numbers', 'numbers'], ['columns', 'columns']] as const;

export function readDeck(raw: unknown): DeckSpec {
  const o = obj(parsed(raw, 'slides'), 'the deck', ['title', 'look', 'slides']), slides = arr(o.slides, 'slides', 100);
  if (!slides.length) wrong('slides', 'needs at least one');
  return { title: str(o.title ?? '', 'title', 300), look: has(o.look) ? one(o.look, 'look', THEMES.map(x => x.name)) : undefined, slides: slides.map((v, i) => {
    const at = `slide ${i + 1}`, s = obj(v, at, ['layout', 'title', 'text', 'lines', 'columns', 'numbers', 'rows', 'chart', 'notes']), layout = one(s.layout ?? 'points', `${at}, layout`, LAYOUTS, LAYOUT_WORDS), out: Slide = { layout, title: str(s.title ?? '', `${at}, title`, 300) };
    if (has(s.text)) out.text = str(s.text, `${at}, text`, 2000); if (has(s.lines)) out.lines = words(s.lines, `${at}, lines`, 40, 1000); if (has(s.notes)) out.notes = str(s.notes, `${at}, notes`, 10_000);
    if (has(s.columns)) out.columns = arr(s.columns, `${at}, columns`, 12).map((c, k) => { const q = obj(c, `${at}, column ${k + 1}`, ['title', 'lines', 'text']); return { title: str(q.title ?? '', `${at}, column ${k + 1}`, 200), lines: words(q.lines ?? q.text ?? [], `${at}, column ${k + 1}`, 20, 1000) }; }).filter(c => c.title || c.lines.length);
    if (has(s.numbers)) out.numbers = arr(s.numbers, `${at}, numbers`, 24).map(c => { const q = obj(c, `${at}, numbers`, ['value', 'label']); return { value: str(q.value, `${at}, numbers`, 40), label: str(q.label ?? '', `${at}, numbers`, 200) }; }).filter(c => c.value || c.label);
    if (has(s.rows)) out.rows = table(s.rows, `${at}, rows`); if (has(s.chart)) out.chart = chart(s.chart, `${at}, chart`);
    for (const k of ['lines', 'columns', 'numbers'] as const) if (!out[k]?.length) delete out[k]; if (!out.text) delete out.text;
    /* (what a slide holds says what it is, when that is not what its layout takes) */
    const what = HOLD.find(([, k]) => out[k]), needs = ({ ...Object.fromEntries(HOLD), steps: 'lines', quote: 'text' } as Record<string, 'lines' | 'text' | 'rows' | 'chart' | 'numbers' | 'columns' | undefined>)[layout];
    if (layout === 'points' && what && !(out.text && out.lines && what[0] !== 'chart')) out.layout = what[0];
    if (layout === 'quote' && !out.text && out.lines) { out.text = out.lines.shift(); if (!out.lines.length) delete out.lines; }
    /* (steps are numbered as they are drawn) */ if (out.layout === 'steps' && out.lines && out.lines.every((x, k) => new RegExp(`^${k + 1}[.)]\\s*\\S`).test(x))) out.lines = out.lines.map(x => x.replace(/^\d+[.)]\s*/, ''));
    if (needs && !out[needs]) { if (what) out.layout = what[0]; else if (out.lines || out.text) out.layout = 'points'; else wrong(at, `a ${layout} slide needs ${needs}`); }
    return out;
  }) };
}
export function readSheets(raw: unknown): SheetSpec {
  const o = obj(parsed(raw, 'sheets'), 'the workbook', ['title', 'sheets']), l = arr(o.sheets, 'sheets', 50), names = new Set<string>();
  if (!l.length) wrong('sheets', 'needs at least one');
  return { title: str(o.title ?? '', 'title', 300), sheets: l.map((v, i) => {
    const at = `sheet ${i + 1}`, s = obj(v, at, ['name', 'rows', 'formats', 'total', 'chart']), name = str(s.name ?? `Sheet${i + 1}`, `${at}, name`, 31, true);
    if (!name || /[\\/?*[\]:]|^'|'$/.test(name) || names.has(name.toLowerCase())) wrong(at, `${name || 'an empty name'} cannot be a sheet's name here`); names.add(name.toLowerCase());
    const rows = rowsOf(s.rows ?? [], `${at}, rows`, 5000).map((r, k) => arr(r, `${at}, row ${k + 1}`, 200).map(c => (c === null || typeof c === 'boolean' || (typeof c === 'number' && Number.isFinite(c)) ? c : typeof c === 'string' ? str(c, `${at}, row ${k + 1}`, 32_000, true) : wrong(`${at}, row ${k + 1}`, 'a value is a text, a number, true, false or null'))));
    const c = has(s.chart) ? obj(s.chart, `${at}, chart`, ['type', 'range', 'title']) : null;
    return { name, rows, ...(has(s.formats) ? { formats: arr(s.formats, `${at}, formats`, 200).map(f => one(formatIn(f) || 'general', `${at}, formats`, ['general', ...FORMATS] as const, { string: 'text', integer: 'number', decimal: 'number', money: 'currency', percentage: 'percent' })) } : {}), total: s.total === true || s.total === 'true', ...(c ? { chart: { type: one(c.type ?? 'bar', `${at}, chart`, CHART_TYPES, CHART_WORDS), range: str(c.range, `${at}, chart`, 40), title: str(c.title ?? '', `${at}, chart`, 200) } } : {}) };
  }) };
}
const BLOCK_WORDS = (n: number): Record<string, typeof BLOCKS[number]> => ({ heading: `heading ${n as 1}`, h1: 'heading 1', h2: 'heading 2', h3: 'heading 3', heading1: 'heading 1', heading2: 'heading 2', heading3: 'heading 3', text: 'paragraph', p: 'paragraph', bullet: 'bullets', 'bullet list': 'bullets', list: 'bullets', 'numbered list': 'numbers', numbered: 'numbers', blockquote: 'quote' });
export function readDoc(raw: unknown): DocSpec {
  const o = obj(parsed(raw, 'blocks'), 'the document', ['title', 'blocks']);
  return { title: str(o.title ?? '', 'title', 500), blocks: arr(o.blocks, 'blocks', 3000).map((v, i) => {
    const at = `block ${i + 1}`, b = obj(typeof v === 'string' ? { text: v } : v, at, ['kind', 'text', 'items', 'rows', 'level']), n = [1, 2, 3].find(q => q === Number(b.level ?? 1)) ?? 3, kind = one(b.kind ?? (has(b.rows) ? 'table' : has(b.items) ? 'bullets' : 'paragraph'), `${at}, kind`, BLOCKS, BLOCK_WORDS(n));
    if (kind === 'table') return { kind, rows: table(b.rows, at) };
    if (kind === 'bullets' || kind === 'numbers') return { kind, items: words(b.items ?? b.text, at, 500, 5000) };
    return { kind, text: str(b.text, at, 20_000) };
  }) };
}
/** A colour as #rrggbb (also given as #rgb, or without its #); anything else: the page's own. */
const colour = (v: unknown): string | undefined => { const m = typeof v === 'string' ? /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(v.trim()) : null; return m ? `#${m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]}` : undefined; };
export function readPage(raw: unknown): PageSpec {
  const o = obj(parsed(raw, 'sections'), 'the page', ['title', 'accent', 'sections']);
  return { title: str(o.title ?? '', 'title', 300), accent: colour(o.accent), sections: (arr(o.sections, 'sections', 40).length ? o.sections as unknown[] : wrong('sections', 'needs at least one')).map((v, i) => {
    const at = `section ${i + 1}`, s = obj(v, at, ['kind', 'title', 'text', 'items', 'rows', 'button']);
    return { kind: one(s.kind ?? 'text', `${at}, kind`, SECTIONS, { header: 'hero', intro: 'hero', about: 'text', paragraph: 'text', features: 'cards', services: 'cards', faq: 'questions', stats: 'numbers', prices: 'table', pricing: 'table', contact: 'action', cta: 'action', 'call to action': 'action', footer: 'text' }), title: str(s.title ?? '', at, 300), ...(has(s.text) ? { text: str(s.text, at, 10_000) } : {}), ...(has(s.items) ? { items: arr(s.items, at, 40).map(x => { const q = obj(typeof x === 'string' ? { title: x } : x, at, ['title', 'text']); return { title: str(q.title ?? '', at, 300), text: str(q.text ?? '', at, 3000) }; }).filter(x => x.title || x.text) } : {}), ...(has(s.rows) ? { rows: table(s.rows, at) } : {}), ...(has(s.button) ? { button: str(s.button, at, 80) } : {}) };
  }) };
}

// ---------------------------------------------------------------- slides
export const SLIDE = { w: 960, h: 540 };
const { w: W, h: H } = SLIDE, X = 60, WIDE = W - 2 * X, TOP = 126, ROOM = H - TOP - 44;
const high = (l: string[], size: number, w: number, gap = 0) => l.reduce((n, s) => n + linesOf(s, size, w) * size * 1.44 + gap, 0);
/** The largest of the sizes the words fit at; null: at none. */
const fit = (l: string[], sizes: number[], w: number, h: number, gap = 0) => sizes.find(s => high(l, s, w, gap) <= h) ?? null;
/** Lines that go on one slide (at the smallest size), then on the next: a line longer than a whole slide is cut between words. */
function shares(l: string[], w: number, h: number, size: number, gap: number): string[][] {
  const out: string[][] = [[]], most = Math.max(1, Math.floor((h - gap) / (size * 1.44)));
  for (const long of l) {
    const ends = breaks(long, size, w), parts: string[] = []; for (let k = 0; k < ends.length; k += most) parts.push(long.slice(k ? ends[k - 1] : 0, ends[Math.min(ends.length, k + most) - 1]).trim());
    for (const s of parts) { const now = out[out.length - 1]; if (now.length && high([...now, s], size, w, gap) > h) out.push([s]); else now.push(s); }
  }
  /* (one line alone on the last slide takes another with it) */
  const last = out[out.length - 1], before = out[out.length - 2]; if (before && last.length === 1 && before.length > 2 && high([before[before.length - 1], ...last], size, w, gap) <= h) last.unshift(before.pop()!);
  return out;
}
/** The words at the largest size they fit at; what does not fit at the smallest is left over, for a slide of its own. */
function some(l: string[], sizes: number[], w: number, h: number, gap = 0): { size: number; now: string[]; left: string[]; h: number } {
  const z = fit(l, sizes, w, h, gap), size = z ?? sizes[sizes.length - 1], set = z ? [l] : shares(l, w, h, size, gap); return { size, now: set[0], left: set.slice(1).flat(), h: high(set[0], size, w, gap) };
}
/** A column's format, also from a model that writes more than its name: {"column":"Cost","format":"Number"}. */
const formatIn = (f: unknown): unknown => { if (!f || typeof f !== 'object') return f; const v = Object.entries(f).find(([k, x]) => /format|type|kind/i.test(k) && typeof x === 'string'); return v ? v[1] : ''; };
/** Lists of about the same length, none longer than `most`: 6 steps are 3 and 3, not 5 and 1. */
const even = <T>(l: T[], most: number): T[][] => { const n = Math.ceil(l.length / most), out: T[][] = []; for (let k = 0, at = 0; k < n; k++) { const next = at + Math.ceil((l.length - at) / (n - k)); out.push(l.slice(at, next)); at = next; } return out; };
/** A text read from the right (its first letter is Arabic, Hebrew or another such script). */
const fromRight = (s: string) => /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u.test(s);

/** The slides of a deck. `picture`: a chart as a picture with its numbers on it (none: made in the app). */
export async function deckPages(d: DeckSpec, picture: (s: ChartSpec, w: number, h: number) => Promise<string>): Promise<DPage[]> {
  const th: DeckTheme = THEMES.find(x => x.name === d.look) ?? THEMES[0], ink = th.text, accent = readable(th.accent, th.bg, 4.6), soft = readable(mix(th.text, th.bg, 0.3), th.bg, 5), panel = mix(th.bg, th.text, 0.06);
  const font = (html: string, head = false) => html.replace(/style="/g, () => `style="font-family:'${head ? th.head : th.body}';`);
  const T = (s: string, size: number, o: { color?: string; align?: string; weight?: number; head?: boolean } = {}) => { const r = fromRight(s), h = font(text(s, size, o.color ?? ink, o.align ?? (r ? 'right' : 'left'), o.weight ?? 400), o.head); return r ? h.replace('<p ', '<p dir="rtl" ') : h; };
  const bullets = (l: string[], size: number, gap: number) => { const r = fromRight(l[0]); return `<ul${r ? ' dir="rtl"' : ''} style="margin:0;padding-${r ? 'right' : 'left'}:${Math.round(size * 1.1)}px">${l.map(s => `<li style="font-family:'${th.body}';font-size:${size}px;line-height:1.3;color:${ink};margin:0 0 ${gap}px${r ? ';text-align:right' : ''}">${esc(s)}</li>`).join('')}</ul>`; };
  const page = (title: string, notes?: string): DPage => {
    const p = emptyPage(); if (th.bg !== '#FFFFFF') p.covers.push({ id: `CV:bg${id('')}`, x: 0, y: 0, w: W, h: H, fill: th.bg });
    if (title) { const s = fit([title], [32, 28, 24, 20, 18, 16, 14], WIDE, 74) ?? 12; p.frames.push({ ...frame(X, 38, WIDE, T(title, s, { weight: 700, head: true }), 76), ph: 'title' }); }
    if (notes) setNotesText(p, notes); return p;
  };
  const big = (s: Slide, sizes: number[]): string[] => {
    const p = page('', s.notes), sub = [...(s.text ?? '').split('\n'), ...(s.lines ?? [])].filter(Boolean), q = some(sub, [22, 20, 18, 16, 14], WIDE - 80, 130), z = fit([s.title], [...sizes, 24, 20, 18, 16], WIDE, 170) ?? 14, th1 = Math.min(180, high([s.title], z, WIDE) + 10), y = Math.max(60, H / 2 - th1 / 2 - (sub.length ? 50 : 10));
    p.boxes.push(box({ text: '', x: fromRight(s.title) ? X + WIDE - 40 : X + 40, y: y - 18, w: 80, h: 5, color: accent, fill: accent }));
    p.frames.push({ ...frame(X, y, WIDE, T(s.title, z, { weight: 700, head: true }), th1), ph: 'title' });
    if (sub.length) { const r = fromRight(sub[0]); p.frames.push(frame(r ? X + 80 : X, y + th1 + 12, WIDE - 80, q.now.map(l => T(l, q.size, { color: soft })).join(''), Math.min(150, q.h + 10))); }
    out.push(p); return q.left;
  };
  const out: DPage[] = [], again = (s: Slide) => t('{title} (continued)', { title: s.title });
  /* (what a slide holds beside what its layout shows gets a slide of its own, as does a fourth column or a fifth number) */
  const all = d.slides.flatMap((s): Slide[] => {
    const own = HOLD.find(([l]) => l === s.layout)?.[1], also = HOLD.filter(([, k]) => k !== own && s[k]).map(([l, k]): Slide => ({ layout: l, title: s.title ? again(s) : '', [k]: s[k] }));
    return [s, ...also].flatMap(q => { const key = q.layout === 'columns' ? 'columns' : q.layout === 'numbers' ? 'numbers' : null; if (!key) return [q]; const sets = even<unknown>(q[key]!, key === 'columns' ? 3 : 4); return sets.map((l, k): Slide => (k ? { layout: q.layout, title: q.title && again(q), [key]: l } : { ...q, [key]: l })); });
  });
  for (const s of all) {
    const more = (k: number) => (k && s.title ? again(s) : s.title), notes = (k: number) => (k ? undefined : s.notes), say = [...(s.text ? [s.text] : []), ...(s.lines ?? [])];
    /** Words that did not fit: on the next slide, as points. */
    const go = (l: string[]) => { if (l.length) shares(l, WIDE - 30, ROOM, 18, 10).forEach(part => { const p = page(more(1)); p.frames.push({ ...frame(X, TOP, WIDE, bullets(part, 18, 10), ROOM - 4), ph: 'obj:1' }); out.push(p); }); };
    /** The words over what a slide shows, and how far down they push it. */
    const over = (p: DPage, l: string[]) => { if (!l.length) return { h: 0, left: [] as string[] }; const q = some(l, [20, 18, 16, 14], WIDE, 84); p.frames.push(frame(X, TOP - 4, WIDE, q.now.map(x => T(x, q.size, { color: soft })).join(''), q.h)); return { h: q.h + 12, left: q.left }; };
    if (s.layout === 'cover' || s.layout === 'closing') { go(big(s.title ? s : { ...s, title: s.layout === 'cover' ? d.title : '' }, [48, 42, 36, 30, 26])); continue; }
    if (s.layout === 'section') { go(big(s, [40, 34, 28, 24])); continue; }
    if (s.layout === 'quote') {
      const p = page(s.title, s.notes), by = some(s.lines ?? [], [18, 16, 14], WIDE - 60, 50), q = some(s.text!.split('\n').filter(Boolean), [36, 32, 28, 24, 20, 18, 16], WIDE - 60, ROOM - 80), h = q.h + 10, y = TOP + (ROOM - h - (by.now.length ? 70 : 0)) / 3, r = fromRight(s.text!), x = r ? X : X + 40;
      p.boxes.push(box({ text: '', x: r ? X + WIDE - 3 : X + 3, y: y + h / 2, w: 6, h, color: accent, fill: accent }));
      p.frames.push(frame(x, y + 5, WIDE - 40, q.now.map(l => T(l, q.size, { head: true })).join(''), h - 5)); if (by.now.length) p.frames.push(frame(x, y + h + 16, WIDE - 40, by.now.map(l => T(l, by.size, { color: soft })).join(''), by.h));
      out.push(p); go([...q.left, ...by.left]); continue;
    }
    if (s.layout === 'columns') {
      const c = s.columns!, n = c.length, gap = 24, cw = (WIDE - gap * (n - 1)) / n, first = page(more(0), s.notes), lead = over(first, say), y = TOP + lead.h, heads = c.map(q => q.title).filter(Boolean), z1 = heads.length ? [24, 22, 20, 18, 16, 14].find(q => heads.every(x => high([x], q, cw - 28) <= 52)) ?? 14 : 0, head = Math.max(0, ...heads.map(x => high([x], z1, cw - 28))) + (heads.length ? 8 : 0), h = H - y - 44 - head - 28;
      const z = [22, 20, 18, 16, 15, 14].find(q => c.every(k => high(k.lines, q, cw - 52, 8) <= h)), size = z ?? 14, sets = c.map(k => (z ? [k.lines] : shares(k.lines, cw - 52, h, size, 8)));
      for (let q = 0; q < Math.max(...sets.map(x => x.length)); q++) {
        const p = q ? page(more(q)) : first, tall = Math.min(h, Math.max(110, ...sets.map(x => high(x[q] ?? [], size, cw - 52, 8)))) + head + 28;
        c.forEach((k, j) => { const x = X + j * (cw + gap), l = sets[j][q] ?? []; if (q && !l.length) return; p.boxes.push(box({ text: '', x: x + cw / 2, y: y + tall / 2, w: cw, h: tall, color: panel, fill: panel })); if (k.title) p.frames.push(frame(x + 14, y + 14, cw - 28, T(k.title, z1, { weight: 700, color: readable(accent, panel, 4.6), head: true }), head - 4)); if (l.length) p.frames.push(frame(x + 14, y + 14 + head, cw - 28, bullets(l, size, 8), tall - head - 22)); });
        out.push(p);
      }
      go(lead.left); continue;
    }
    if (s.layout === 'numbers') {
      const p = page(s.title, s.notes), n = s.numbers!.length, step = WIDE / n, z = [64, 56, 48, 40, 34, 28, 24, 20].find(q => s.numbers!.every(c => linesOf(c.value, q, step - 20) === 1)) ?? 16, tall = Math.max(...s.numbers!.map(c => high([c.value], z, step - 20))), y = 180, room = (say.length ? 396 : 492) - y - tall - 6, z2 = [20, 18, 16, 14].find(q => s.numbers!.every(c => high([c.label], q, step - 20) <= room)) ?? 12;
      s.numbers!.forEach((c, k) => { if (c.value) p.frames.push(frame(X + step * k, y, step - 18, T(c.value, z, { weight: 700, color: accent, head: true }), tall)); if (c.label) p.frames.push(frame(X + step * k, y + tall + 6, step - 18, T(c.label, z2), room)); });
      const q = some(say, [18, 16, 14], WIDE, 88); if (say.length) p.frames.push(frame(X, 404, WIDE, q.now.map(l => T(l, q.size, { color: soft })).join(''), q.h));
      out.push(p); go(q.left); continue;
    }
    if (s.layout === 'steps') {
      const lines = s.lines!.every(l => /^\d+[.):]\s+\S/.test(l)) ? s.lines!.map(l => l.replace(/^\d+[.):]\s+/, '')) : s.lines!, gap = 22, most = s.text ? 136 : 250, wide = (n: number) => Math.min(409, (WIDE - gap * (n - 1)) / n);
      /* (as many in a row as can be read from the back of a room; steps too long for a box are a numbered list) */
      const plan = [[20, 18, 16], [15, 14]].flatMap(zs => [5, 4, 3, 2].flatMap(per => { const sets = even(lines, per), cw = wide(Math.max(...sets.map(x => x.length))), z = zs.find(q => lines.every(x => high([x], q, cw - 24) <= most)); return z ? [{ sets, cw, z }] : []; }))[0];
      if (plan) {
        let no = 0, left: string[] = [];
        plan.sets.forEach((l, k) => {
          const p = page(more(k), notes(k)), { cw, z } = plan, h = Math.max(150, 74 + Math.max(...l.map(x => high([x], z, cw - 24)))), y = Math.min(180, TOP + (ROOM - h) / 2);
          l.forEach((x, j) => { const at = X + j * (cw + gap); p.boxes.push(box({ text: '', x: at + cw / 2, y: y + h / 2, w: cw, h, color: panel, fill: panel })); if (j) p.links.push({ id: id('DL:'), a: p.boxes[j - 1].id, b: p.boxes[j].id, arrow: 'to', color: accent }); p.frames.push(frame(at + 12, y + 14, cw - 24, T(String(++no), 26, { weight: 700, color: readable(accent, panel, 4.6), head: true }), 38), frame(at + 12, y + 58, cw - 24, T(x, z), h - 66)); });
          if (s.text && !k) { const q = some([s.text], [18, 16, 14], WIDE, 84); p.frames.push(frame(X, y + h + 20, WIDE, q.now.map(x => T(x, q.size, { color: soft })).join(''), q.h)); left = q.left; }
          out.push(p);
        });
        go(left); continue;
      }
      say.splice(s.text ? 1 : 0, lines.length, ...lines.map((l, k) => `${k + 1}. ${l}`));
    }
    if (s.layout === 'table') {
      const first = page(more(0), s.notes), lead = over(first, say), rows = s.rows!, n = rows[0].length, all = rows[0].map((_, c) => Math.min(60, Math.max(4, ...rows.map(r => letters(r[c])))));
      /* (each column as wide as its longest word needs, as far as there is room, and the rest by how much each holds) */
      const least = rows[0].map((_, c) => Math.min((WIDE / n) * 1.5, 18 + Math.max(...rows.map(r => Math.max(...r[c].split(/\s+/).map(letters)))) * 7.5)), used = Math.min(WIDE * 0.85, least.reduce((a, b) => a + b, 0)), k0 = used / least.reduce((a, b) => a + b, 0), sum = all.reduce((a, b) => a + b, 0), cols = least.map((x, c) => x * k0 + (WIDE - used) * (all[c] / sum));
      const tall = (r: string[], z: number) => Math.max(...r.map((c, k) => linesOf(c, z, cols[k] - 16))) * z * 1.44 + 12, whole = [20, 18, 16, 15, 14, 13].find(q => rows.reduce((h, r) => h + tall(r, q), 0) <= ROOM - lead.h), z = whole ?? 14, heads = tall(rows[0], z) <= ROOM / 3 && rows.length > 1 ? [rows[0]] : [], top = heads.reduce((h, r) => h + tall(r, z), 0);
      const sets: string[][][] = [[]]; let h = top + lead.h;
      /* (a row higher than a slide goes on over the next one, each of its cells) */
      for (const long of rows.slice(heads.length)) { const cut = long.map((c, k) => shares([c], cols[k] - 16, ROOM - top - 12, z, 0).map(x => x.join(' '))); for (let q = 0; q < Math.max(...cut.map(x => x.length)); q++) { const r = cut.map(x => x[q] ?? ''), x = tall(r, z); if (h + x > ROOM && (sets[sets.length - 1].length || lead.h)) { sets.push([]); h = top; } sets[sets.length - 1].push(r); h += x; } }
      sets.forEach((l, k) => { const p = k ? page(more(k)) : first, y = TOP + (k ? 0 : lead.h), all = [...heads, ...l], cell = (c: string, j: number, q: number) => { const head = j < heads.length || (rows.length === 1 && !j); return `<td style="padding:5px 8px;border-bottom:1px solid ${mix(th.bg, th.text, 0.2)};vertical-align:top;width:${Math.round(cols[q])}px${head ? `;background-color:${panel}` : ''}"><p${fromRight(c) ? ' dir="rtl"' : ''} style="font-family:'${th.body}';font-size:${z}px;line-height:1.3;margin:0;color:${ink}${fromRight(c) ? ';text-align:right' : ''}${head ? ';font-weight:700' : ''}">${esc(c)}</p></td>`; };
        if (l.length || rows.length === 1) p.frames.push(frame(X, y, WIDE, `<table style="border-collapse:collapse;table-layout:fixed;width:${WIDE}px"><tbody>${all.map((r, j) => `<tr>${r.map((c, q) => cell(c, j, q)).join('')}</tr>`).join('')}</tbody></table>`, Math.min(H - y - 30, all.reduce((a, r) => a + tall(r, z), 0) + 6))); out.push(p); });
      go(lead.left); continue;
    }
    if (s.layout === 'chart') {
      const p = page(s.title, s.notes), cw = say.length ? 540 : WIDE, side = some(say, [20, 18, 16, 15, 14], WIDE - cw - 52, ROOM - 12, 8), spec: ChartSpec = { type: s.chart!.type, title: s.title, data: { labels: s.chart!.labels, series: s.chart!.series } };
      /* (a chart's own words are dark: on a dark slide it stands on white) */
      if (readable('#404040', th.bg, 4.5) !== '#404040') p.boxes.push(box({ text: '', x: X + cw / 2, y: TOP + ROOM / 2, w: cw + 16, h: ROOM + 16, color: '#FFFFFF', fill: '#FFFFFF' }));
      p.frames.push(frame(X, TOP, cw, await picture(spec, cw, ROOM), ROOM));
      if (say.length) p.frames.push(frame(X + cw + 24, TOP + 8, WIDE - cw - 24, bullets(side.now, side.size, 8), ROOM - 12));
      out.push(p); go(side.left); continue;
    }
    const z = fit(say, [24, 22, 20, 18], WIDE - 30, ROOM - 12, 10);
    (z ? [say] : shares(say, WIDE - 30, ROOM - 12, 18, 10)).forEach((part, k) => {
      const p = page(more(k), notes(k)), lead = s.text && !k ? part[0] : '', rest = lead ? part.slice(1) : part, size = z ?? 18, y = lead ? TOP + high([lead], size, WIDE) + 12 : TOP;
      if (lead) p.frames.push(frame(X, TOP, WIDE, T(lead, size), y - TOP)); if (rest.length) p.frames.push({ ...frame(X, y, WIDE, bullets(rest, size, 10), H - y - 34), ph: 'obj:1' });
      out.push(p);
    });
  }
  return out;
}
function mix(a: string, b: string, q: number): string { const n = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = n(a), y = n(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * q).toString(16).padStart(2, '0')).join('')}`.toUpperCase(); }

// ---------------------------------------------------------------- a workbook
/** The sheets, first row as headings; `total`: the last row stands out. A text starting with = is a formula, but => and a
 *  lone = are words. A number or a date given as text is one where its column says so; a code (007) stays as written. */
export async function bookSheets(d: SheetSpec): Promise<Sheet[]> {
  const [{ boxOf }, { literalAs }, { bookCalc, shownText }] = await Promise.all([import('./sheet-table'), import('./formula'), import('./book-calc')]);
  const book = d.sheets.map(q => {
    const s = newSheet(q.name), last = q.rows.length - 1;
    q.rows.forEach((r, i) => r.forEach((v, c) => {
      const f = q.formats?.[c], live = typeof v === 'string' && /^=(?!\s*($|[=>]))/.test(v), n = typeof v === 'string' && !live && !v.startsWith('=') ? literalAs(v, f) : v, num = typeof n === 'number';
      const code = typeof v === 'string' && !live && (v.startsWith('=') || (typeof n !== 'string' && (!i || f === 'text' || /^\s*[-+]?0\d|\d{16}/.test(v))));
      const fmt = code ? 'text' : i && f && f !== 'text' && f !== 'general' && (live || num) ? f : undefined, cur = fmt === 'currency' && typeof v === 'string' && !live ? CUR_SYMBOL[/[$€£¥]/.exec(v)?.[0] ?? ''] : undefined;
      const st: Style = { ...(i === 0 ? { b: true, fill: '#EEF1F5' } : i === last && q.total ? { b: true, fill: '#F7F8FA' } : {}), ...(fmt ? { fmt: fmt as Style['fmt'], ...(cur ? { cur } : {}) } : {}), ...(i && typeof v === 'string' && v.length > 60 && !live ? { wrap: true } : {}) };
      if (v !== null && v !== '') s.cells.set(key(i, c), typeof v === 'boolean' ? String(v).toUpperCase() : num && fmt && fmt !== 'date' && fmt !== 'text' ? String(n) : String(v)); if (Object.keys(st).length) s.styles.set(key(i, c), st);
    }));
    return s;
  }), calc = bookCalc(() => book);
  book.forEach((s, i) => {
    const q = d.sheets[i], last = q.rows.length - 1, wide = q.rows.reduce((n, r) => Math.max(n, r.length), 0); let x = 0;
    /* (as wide as what is shown: 1250000 as money is $1,250,000.00) */
    for (let c = 0; c < wide; c++) { const n = q.rows.reduce((n, r, k) => Math.max(n, r[c] === null || r[c] === undefined ? 0 : letters(shownText(calc, s, k, c))), 6), w = Math.round(Math.min(320, n * 7.2 + 22)); s.colW.set(c, w); x += w; }
    if (q.rows.length > 1) s.freeze = true;
    /* (printed, its columns and its chart stay on one page across) */
    if (q.chart || x > 640) s.print = { fitW: 1, fitH: 0, land: true };
    if (q.chart) { const b = boxOf(q.chart.range.replace(/\$/g, '').replace(/^.*!/, '').toUpperCase()); if (!b) return wrong(`sheet ${q.name}, chart`, 'range: write it like A1:B6'); if (b.r2 > last || b.c2 >= wide) wrong(`sheet ${q.name}, chart`, `its range ${q.chart.range} goes past what the sheet holds, ${last + 1} rows and ${wide} columns`);
      /* (a range of words alone drew no chart, and nothing said so) */
      const drawn = [...s.cells].some(([k, v]) => { const [r, c] = k.split(',').map(Number); return r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2 && v !== '' && (v.startsWith('=') || Number.isFinite(Number(v))) && s.styles.get(k)?.fmt !== 'text'; });
      if (!drawn) wrong(`sheet ${q.name}, chart`, `its range ${q.chart.range} holds no numbers: take the names and the numbers beside them, like A1:B${last + 1}`);
      s.charts = [...(s.charts ?? []), { id: `C${id('').replace(/\W/g, '')}`, type: q.chart.type, title: q.chart.title || q.name, range: { r: b.r1, c: b.c1, r2: b.r2, c2: b.c2 }, x: x + 24, y: 12, w: 460, h: 280 }]; }
  });
  return book;
}

// ---------------------------------------------------------------- a Word document, and a web page
export function docHtml(d: DocSpec): string {
  const cell = (c: string, head: boolean, n: number) => `<td style="padding:2px 5px;border:0.75px solid #8E95A1;vertical-align:top${head ? `;width:${Math.round(100 / n)}%;background-color:#EEF1F5` : ''}"><p${fromRight(c) ? ' dir="rtl"' : ''} style="margin:0;font-size:11px;line-height:1.3">${head ? `<b>${esc(c)}</b>` : esc(c)}</p></td>`;
  /* (Arabic, Hebrew and the like are paragraphs from the right in Word too, as they are on slides and web pages) */
  const way = (s: string, html: string) => (fromRight(s) ? html.replace(/^<\w+/, '$& dir="rtl"') : html), para = (k: string, s: string) => way(s, blk(k, s)), items = (l: string[]) => way(l.find(s => /\p{L}/u.test(s)) ?? '', list(l));
  return [...(d.title ? [para('title', d.title)] : []), ...d.blocks.map(b => (b.kind === 'bullets' ? items(b.items!) : b.kind === 'numbers' ? items(b.items!).replace(/^<ul/, '<ol').replace(/<\/ul>$/, '</ol>')
    : b.kind === 'table' ? `<table style="border-collapse:collapse;width:100%"><tbody>${b.rows!.map((r, i) => `<tr>${r.map(c => cell(c, !i, r.length)).join('')}</tr>`).join('')}</tbody></table>`
      : b.text!.split(/\n+/).filter(Boolean).map(s => para({ 'heading 1': 'h1', 'heading 2': 'h2', 'heading 3': 'h3', quote: 'quote' }[b.kind] ?? 'normal', s)).join('')))].join('');
}

/** One page that stands on its own: its look and its style in it, no script, nothing from the internet. */
export async function webPage(d: PageSpec, lang = 'en'): Promise<string> {
  const { BASE_CSS, LOOK, sectionsCss, withLook } = await import('../web/sections');
  const p = (s = '', c = '') => s.split(/\n+/).filter(Boolean).map(x => `<p${c ? ` class="${c}"` : ''}>${esc(x)}</p>`).join(''), slug = d.sections.map((_, i) => `part-${i + 1}`);
  const cards = (l: { title: string; text: string }[], n = false) => `<div class="site-grid3">${l.map((x, i) => `<div class="site-card">${x.title || n ? `<h3>${n ? `${i + 1}. ` : ''}${esc(x.title)}</h3>` : ''}${p(x.text, 'site-muted')}</div>`).join('')}</div>`;
  const act = [...d.sections.keys()].find(i => d.sections[i].kind === 'action');
  /* (one main heading: the opening's, or the first section's when there is no opening) */
  const main = Math.max(0, d.sections.findIndex(s => s.kind === 'hero' && s.title)), after = (i: number) => slug[i + 1] ?? slug[i];
  const body = d.sections.map((s, i) => {
    const h = i === main ? 'h1' : 'h2', head = s.title ? `<${h}>${esc(s.title)}</${h}>` : '', items = s.items ?? [], btn = s.button ? `<div class="site-actions"><a class="site-button" href="#${s.kind !== 'action' && act !== undefined ? slug[act] : after(i)}">${esc(s.button)}</a></div>` : '';
    const inner = s.kind === 'hero' ? `${head}${p(s.text, 'site-lead site-muted')}${items.length ? cards(items) : ''}` : `${head}${p(s.text)}${s.kind === 'questions' ? items.map(x => `<details class="site-faq"><summary>${esc(x.title)}</summary>${p(x.text)}</details>`).join('') : s.kind === 'numbers' ? `<div class="site-grid3">${items.map(x => `<div><p class="site-price">${esc(x.title)}</p>${p(x.text, 'site-muted')}</div>`).join('')}</div>` : items.length ? cards(items, s.kind === 'steps') : ''}`;
    const rows = s.rows ? `<div class="site-scroll"><table class="site-table"><thead><tr>${s.rows[0].map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${s.rows.slice(1).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    return `  <section class="site-section${s.kind === 'hero' ? ' site-hero' : i % 2 ? '' : ' site-band'}" id="${slug[i]}"><div class="site-wrap${s.kind === 'text' || s.kind === 'questions' ? ' site-narrow' : ''}">${inner}${rows}${btn}</div></section>`;
  }).join('\n');
  const menu = d.sections.map((s, i) => ({ s, i })).filter(x => x.i && x.s.title && letters(x.s.title) <= 32).slice(0, 5).map(({ s, i }) => `<a href="#${slug[i]}">${esc(s.title)}</a>`).join('');
  const css = `${withLook('', { ...LOOK, ...(d.accent ? { accent: d.accent } : {}) })}\n\n${BASE_CSS}\n\n${sectionsCss(t)}\n.site-scroll { overflow-x: auto; } .site-table { width: 100%; border-collapse: collapse; } .site-table th, .site-table td { text-align: start; padding: 10px 12px; border-bottom: 1px solid #e5e5ea; }\nbody { overflow-wrap: anywhere; } .site-brand { white-space: normal; }`;
  return `<!DOCTYPE html>\n<html lang="${esc(lang)}"${fromRight(d.title || d.sections[0]?.title || '') ? ' dir="rtl"' : ''}>\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${esc(d.title)}</title>\n  <style>\n${css}\n  </style>\n</head>\n<body>\n  <header class="site-wrap site-header"><span class="site-brand">${esc(d.title)}</span>${menu ? `<nav class="site-menu" aria-label="${esc(t('Pages'))}">${menu}</nav>` : ''}</header>\n${body}\n</body>\n</html>\n`;
}

// ---------------------------------------------------------------- as a file
export const kindFor = (name: string): MakeKind | null => ({ pptx: 'deck', xlsx: 'sheet', docx: 'doc', html: 'page' } as Record<string, MakeKind>)[(/\.([a-z]+)$/i.exec(name)?.[1] ?? '').toLowerCase()] ?? null;
const chartPicture = async (s: ChartSpec, w: number, h: number) => { const C = await import('./chart'), png = await C.chartPng(C.chartSvg(s.type, s.data, '', w, h, s.opts)), q = (v: string) => esc(v).replace(/"/g, '&quot;'); return `<img src="${png.src}" alt="${q(s.title)}" data-chart="${q(JSON.stringify({ ...s, title: '' }))}" style="width:${Math.round(w)}px;max-width:100%">`; };
export const pagesOf = (d: DeckSpec, picture = chartPicture) => deckPages(d, picture);

/** The new file, looked at before it is handed over, with what a reader would trip over in it. */
export async function makeOffice(name: string, raw: unknown, picture = chartPicture): Promise<{ bytes: Uint8Array; problems: { where: string; problem: string }[] }> {
  const kind = kindFor(name), F = await import('./write-file'), base = name.replace(/\.[^.]+$/, ''); let bytes: Uint8Array;
  if (kind === 'deck') { const p = await pagesOf(readDeck(raw), picture); bytes = (await F.deckFile(base, SLIDE, p, p, p.map(() => null))).bytes; }
  else if (kind === 'sheet') { const book = await bookSheets(readSheets(raw)), { bookCalc } = await import('./book-calc'); bytes = F.workbookFile(book, bookCalc(() => book), base); }
  else if (kind === 'doc') { const { wordPages } = await import('./newfile'), { regionPaper } = await import('./paper'), us = regionPaper() === 'letter', { page } = await wordPages(docHtml(readDoc(raw)), { w: us ? 612 : 595, h: us ? 792 : 842, margin: 72 }), f = page.frames[0]; bytes = await F.wordFile(base, f.flow!, f.html); }
  else throw new Error(`${name}: give a name that ends in .docx, .xlsx or .pptx`);
  const { brokenPart } = await import('./check-package'), bad = brokenPart(bytes, kind === 'deck' ? 'pptx' : kind === 'sheet' ? 'xlsx' : 'docx'); if (bad) throw new Error(`the new file was not sound (${bad}), so nothing was written`);
  return { bytes, problems: await (await import('./changes')).checkOffice({ name, bytes }) };
}
