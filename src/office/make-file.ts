// A new presentation, workbook, Word document or web page from a plain description of what goes in it: which slides,
// which cells, which blocks. A model (make-ui.ts) or an AI app (create_office) writes the description; the layout is
// made here, so words keep to their slide, a long list goes on over the next one, and colours can be read. Nothing in a
// description is taken as code: every text is written as text.
import type { DPage } from '../draw/model';
import { emptyPage } from '../draw/model';
import { esc } from '../app/dom';
import { t } from '../i18n/i18n';
import { blk, box, frame, id, list, text } from './templates';
import { newSheet, key, type Sheet, type Style } from './sheet-io';
import { CHART_TYPES, type ChartSpec, type ChartType } from './chart';
import { setNotesText } from './speaker-notes';
import { THEMES, type DeckTheme } from './slide-tools';
import { readable } from '../web/sections';

export type MakeKind = 'deck' | 'sheet' | 'doc' | 'page';
type Rec = Record<string, unknown>;
export interface Slide { layout: string; title: string; text?: string; lines?: string[]; columns?: { title: string; lines: string[] }[]; numbers?: { value: string; label: string }[]; rows?: string[][]; chart?: ChartGiven; notes?: string }
interface ChartGiven { type: ChartType; labels: string[]; series: { name: string; values: number[] }[] }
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
const str = (v: unknown, where: string, most: number): string => (typeof v === 'number' ? String(v) : typeof v === 'string' ? (v.length > most ? wrong(where, `at most ${most} letters`) : v.replace(CONTROL, '').trim()) : wrong(where, 'must be text'));
const arr = (v: unknown, where: string, most: number): unknown[] => (Array.isArray(v) ? (v.length > most ? wrong(where, `at most ${most}`) : v) : wrong(where, 'must be a list'));
const obj = (v: unknown, where: string, takes: string[]): Rec => { if (!v || typeof v !== 'object' || Array.isArray(v)) return wrong(where, 'must be an object'); const k = Object.keys(v).find(x => !takes.includes(x)); return k ? wrong(where, `does not take ${k.slice(0, 40)}; it takes ${takes.join(', ')}`) : v as Rec; };
const one = <T extends string>(v: unknown, where: string, of: readonly T[]): T => (of.includes(v as T) ? v as T : wrong(where, `is one of ${of.join(', ')}`));
/* (a model that gives every value writes null or an empty one for what a slide does not have) */
const has = (v: unknown) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
const words = (v: unknown, where: string, most: number, each: number) => arr(v, where, most).map((s, i) => str(s, `${where}, ${i + 1}`, each)).filter(Boolean);
const table = (v: unknown, where: string): string[][] => { const r = arr(v, where, 500).map((x, i) => arr(x, `${where}, row ${i + 1}`, 12).map(c => str(c ?? '', `${where}, row ${i + 1}`, 1000))), n = Math.max(1, ...r.map(x => x.length)); return r.map(x => [...x, ...Array<string>(n - x.length).fill('')]); };
const chart = (v: unknown, where: string): ChartGiven => {
  const o = obj(v, where, ['type', 'labels', 'series', 'title']), labels = arr(o.labels, `${where}, labels`, 60).map(x => str(x, `${where}, labels`, 80));
  const series = arr(o.series, `${where}, series`, 8).map((q, i) => { const s = obj(q, `${where}, series ${i + 1}`, ['name', 'values']), values = arr(s.values, `${where}, series ${i + 1}`, 60).map(n => (typeof n === 'number' && Number.isFinite(n) ? n : wrong(`${where}, series ${i + 1}`, 'values are numbers'))); if (values.length !== labels.length) wrong(`${where}, series ${i + 1}`, `has ${values.length} values for ${labels.length} labels`); return { name: str(s.name ?? '', where, 80), values }; });
  if (!labels.length || !series.length) wrong(where, 'needs labels and at least one series');
  return { type: one(o.type, `${where}, type`, CHART_TYPES.filter(c => CHARTS.includes(c))), labels, series };
};
const parsed = (raw: unknown): unknown => {
  if (typeof raw !== 'string') return raw;
  /* (a model not held to the shape may put words or ``` round it) */
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}'); if (a < 0 || b < a) throw new Error('that is not a description as JSON');
  try { return JSON.parse(raw.slice(a, b + 1)); } catch { throw new Error('that is not a description as JSON'); }
};

export function readDeck(raw: unknown): DeckSpec {
  const o = obj(parsed(raw), 'the deck', ['title', 'look', 'slides']), slides = arr(o.slides, 'slides', 100);
  if (!slides.length) wrong('slides', 'needs at least one');
  return { title: str(o.title ?? '', 'title', 300), look: has(o.look) ? one(o.look, 'look', THEMES.map(x => x.name)) : undefined, slides: slides.map((v, i) => {
    const at = `slide ${i + 1}`, s = obj(v, at, ['layout', 'title', 'text', 'lines', 'columns', 'numbers', 'rows', 'chart', 'notes']), layout = one(s.layout ?? 'points', `${at}, layout`, LAYOUTS), out: Slide = { layout, title: str(s.title ?? '', `${at}, title`, 300) };
    if (has(s.text)) out.text = str(s.text, `${at}, text`, 2000); if (has(s.lines)) out.lines = words(s.lines, `${at}, lines`, 40, 1000); if (has(s.notes)) out.notes = str(s.notes, `${at}, notes`, 10_000);
    if (has(s.columns)) out.columns = arr(s.columns, `${at}, columns`, 3).map((c, k) => { const q = obj(c, `${at}, column ${k + 1}`, ['title', 'lines']); return { title: str(q.title ?? '', `${at}, column ${k + 1}`, 200), lines: words(q.lines ?? [], `${at}, column ${k + 1}`, 20, 1000) }; });
    if (has(s.numbers)) out.numbers = arr(s.numbers, `${at}, numbers`, 4).map(c => { const q = obj(c, `${at}, numbers`, ['value', 'label']); return { value: str(q.value, `${at}, numbers`, 40), label: str(q.label ?? '', `${at}, numbers`, 200) }; });
    if (has(s.rows)) out.rows = table(s.rows, `${at}, rows`); if (has(s.chart)) out.chart = chart(s.chart, `${at}, chart`);
    const needs = { columns: out.columns, numbers: out.numbers, table: out.rows, chart: out.chart, steps: out.lines, quote: out.text }[layout as 'columns'];
    if (['columns', 'numbers', 'table', 'chart', 'steps', 'quote'].includes(layout) && !needs) wrong(at, `a ${layout} slide needs ${({ table: 'rows', steps: 'lines', quote: 'text' } as Record<string, string>)[layout] ?? layout}`);
    return out;
  }) };
}
export function readSheets(raw: unknown): SheetSpec {
  const o = obj(parsed(raw), 'the workbook', ['title', 'sheets']), l = arr(o.sheets, 'sheets', 50), names = new Set<string>();
  if (!l.length) wrong('sheets', 'needs at least one');
  return { title: str(o.title ?? '', 'title', 300), sheets: l.map((v, i) => {
    const at = `sheet ${i + 1}`, s = obj(v, at, ['name', 'rows', 'formats', 'total', 'chart']), name = str(s.name ?? `Sheet${i + 1}`, `${at}, name`, 31);
    if (!name || /[\\/?*[\]:]|^'|'$/.test(name) || names.has(name.toLowerCase())) wrong(at, `${name || 'an empty name'} cannot be a sheet's name here`); names.add(name.toLowerCase());
    const rows = arr(s.rows, `${at}, rows`, 5000).map((r, k) => arr(r, `${at}, row ${k + 1}`, 200).map(c => (c === null || typeof c === 'boolean' || (typeof c === 'number' && Number.isFinite(c)) ? c : typeof c === 'string' ? str(c, `${at}, row ${k + 1}`, 32_000) : wrong(`${at}, row ${k + 1}`, 'a value is a text, a number, true, false or null'))));
    const c = has(s.chart) ? obj(s.chart, `${at}, chart`, ['type', 'range', 'title']) : null;
    return { name, rows, ...(has(s.formats) ? { formats: arr(s.formats, `${at}, formats`, 200).map(f => one(f ?? 'text', `${at}, formats`, FORMATS)) } : {}), total: s.total === true, ...(c ? { chart: { type: one(c.type, `${at}, chart`, CHART_TYPES), range: str(c.range, `${at}, chart`, 40), title: str(c.title ?? '', `${at}, chart`, 200) } } : {}) };
  }) };
}
export function readDoc(raw: unknown): DocSpec {
  const o = obj(parsed(raw), 'the document', ['title', 'blocks']);
  return { title: str(o.title ?? '', 'title', 500), blocks: arr(o.blocks, 'blocks', 3000).map((v, i) => {
    const at = `block ${i + 1}`, b = obj(v, at, ['kind', 'text', 'items', 'rows']), kind = one(b.kind, `${at}, kind`, BLOCKS);
    if (kind === 'table') return { kind, rows: table(b.rows, at) };
    if (kind === 'bullets' || kind === 'numbers') return { kind, items: words(b.items, at, 500, 5000) };
    return { kind, text: str(b.text, at, 20_000) };
  }) };
}
export function readPage(raw: unknown): PageSpec {
  const o = obj(parsed(raw), 'the page', ['title', 'accent', 'sections']);
  return { title: str(o.title ?? '', 'title', 300), accent: typeof o.accent === 'string' && /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent : undefined, sections: arr(o.sections, 'sections', 40).map((v, i) => {
    const at = `section ${i + 1}`, s = obj(v, at, ['kind', 'title', 'text', 'items', 'rows', 'button']);
    return { kind: one(s.kind, `${at}, kind`, SECTIONS), title: str(s.title ?? '', at, 300), ...(has(s.text) ? { text: str(s.text, at, 10_000) } : {}), ...(has(s.items) ? { items: arr(s.items, at, 40).map(x => { const q = obj(x, at, ['title', 'text']); return { title: str(q.title ?? '', at, 300), text: str(q.text ?? '', at, 3000) }; }) } : {}), ...(has(s.rows) ? { rows: table(s.rows, at) } : {}), ...(has(s.button) ? { button: str(s.button, at, 80) } : {}) };
  }) };
}

// ---------------------------------------------------------------- slides
export const SLIDE = { w: 960, h: 540 };
const { w: W, h: H } = SLIDE, X = 60, WIDE = W - 2 * X, TOP = 126, ROOM = H - TOP - 44;
/** About how wide a text is, in letters of half its size (Chinese, Japanese and Korean ones count twice). */
const letters = (s: string) => { let n = 0; for (const c of s) n += /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/.test(c) ? 2 : 1.06; return n; };
const linesOf = (s: string, size: number, w: number) => s.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil((letters(l) * size * 0.5) / Math.max(20, w - 16))), 0);
const high = (l: string[], size: number, w: number, gap = 0) => l.reduce((n, s) => n + linesOf(s, size, w) * size * 1.44 + gap, 0);
/** The largest of the sizes the words fit at; null: at none. */
const fit = (l: string[], sizes: number[], w: number, h: number, gap = 0) => sizes.find(s => high(l, s, w, gap) <= h) ?? null;
/** Lines that go on one slide (at the smallest size), then on the next: a line longer than a whole slide is cut between words. */
function shares(l: string[], w: number, h: number, size: number, gap: number): string[][] {
  const out: string[][] = [[]];
  for (const long of l) {
    const most = Math.max(40, Math.floor(h / (size * 1.44) - 1) * Math.floor((w - 16) / (size * 0.53))), parts: string[] = []; let rest = long;
    while (letters(rest) > most) { let at = rest.lastIndexOf(' ', Math.floor(most / (letters(rest) / rest.length))); if (at < 20) at = Math.floor(most / (letters(rest) / rest.length)); parts.push(rest.slice(0, at)); rest = rest.slice(at).trim(); }
    parts.push(rest);
    for (const s of parts) { const now = out[out.length - 1]; if (now.length && high([...now, s], size, w, gap) > h) out.push([s]); else now.push(s); }
  }
  /* (one line alone on the last slide takes another with it) */
  const last = out[out.length - 1], before = out[out.length - 2]; if (before && last.length === 1 && before.length > 2) last.unshift(before.pop()!);
  return out;
}

/** The slides of a deck. `picture`: a chart as a picture with its numbers on it (none: made in the app). */
export async function deckPages(d: DeckSpec, picture: (s: ChartSpec, w: number, h: number) => Promise<string>): Promise<DPage[]> {
  const th: DeckTheme = THEMES.find(x => x.name === d.look) ?? THEMES[0], ink = th.text, accent = readable(th.accent, th.bg, 4.6), soft = readable(mix(th.text, th.bg, 0.3), th.bg, 5), panel = mix(th.bg, th.text, 0.06);
  const font = (html: string, head = false) => html.replace(/style="/g, `style="font-family:'${head ? th.head : th.body}';`);
  const T = (s: string, size: number, o: { color?: string; align?: string; weight?: number; head?: boolean } = {}) => font(text(s, size, o.color ?? ink, o.align ?? 'left', o.weight ?? 400), o.head);
  const bullets = (l: string[], size: number, gap: number) => `<ul style="margin:0;padding-left:${Math.round(size * 1.1)}px">${l.map(s => `<li style="font-family:'${th.body}';font-size:${size}px;line-height:1.3;color:${ink};margin:0 0 ${gap}px">${esc(s)}</li>`).join('')}</ul>`;
  const page = (title: string, notes?: string): DPage => {
    const p = emptyPage(); if (th.bg !== '#FFFFFF') p.covers.push({ id: `CV:bg${id('')}`, x: 0, y: 0, w: W, h: H, fill: th.bg });
    if (title) { const s = fit([title], [32, 28, 24, 20], WIDE, 74) ?? 18; p.frames.push({ ...frame(X, 38, WIDE, T(title, s, { weight: 700, head: true }), 76), ph: 'title' }); }
    if (notes) setNotesText(p, notes); return p;
  };
  const big = (s: Slide, sizes: number[]): DPage => {
    const p = page('', s.notes), sub = s.text || s.lines?.join('\n') || '', z = fit([s.title], sizes, WIDE, 170) ?? 24, th1 = Math.min(180, high([s.title], z, WIDE) + 10), y = Math.max(60, H / 2 - th1 / 2 - (sub ? 50 : 10)), z2 = sub ? fit(sub.split('\n'), [22, 20, 18, 16, 14], WIDE - 80, 130) ?? 12 : 0;
    p.boxes.push(box({ text: '', x: X + 40, y: y - 18, w: 80, h: 5, color: accent, fill: accent }));
    p.frames.push({ ...frame(X, y, WIDE, T(s.title, z, { weight: 700, head: true }), th1), ph: 'title' });
    if (sub) p.frames.push({ ...frame(X, y + th1 + 12, WIDE - 80, sub.split('\n').map(l => T(l, z2, { color: soft })).join(''), Math.min(150, high(sub.split('\n'), z2, WIDE - 80) + 10)) });
    return p;
  };
  const out: DPage[] = [];
  for (const s of d.slides) {
    const more = (k: number) => (k ? t('{title} (continued)', { title: s.title }) : s.title), notes = (k: number) => (k ? undefined : s.notes);
    if (s.layout === 'cover' || s.layout === 'closing') { out.push(big(s, [48, 42, 36, 30, 26])); continue; }
    if (s.layout === 'section') { out.push(big(s, [40, 34, 28, 24])); continue; }
    if (s.layout === 'quote') {
      const p = page(s.title, s.notes), by = s.lines?.join('\n') ?? '', h = ROOM - (by ? 60 : 0), z = fit([s.text!], [32, 28, 24, 20, 18, 16], WIDE - 60, h) ?? 14;
      p.boxes.push(box({ text: '', x: X + 3, y: TOP + h / 2, w: 6, h, color: accent, fill: accent }));
      p.frames.push(frame(X + 40, TOP + 6, WIDE - 60, T(s.text!, z, { head: true }), h - 6)); if (by) p.frames.push(frame(X + 40, TOP + h + 14, WIDE - 60, T(by, 16, { color: soft }), 40));
      out.push(p); continue;
    }
    if (s.layout === 'columns') {
      const n = s.columns!.length, gap = 24, cw = (WIDE - gap * (n - 1)) / n, y = s.text ? TOP + 44 : TOP, h = H - y - 44, z = [20, 18, 16, 15, 14].find(q => s.columns!.every(c => high(c.lines, q, cw - 50, 8) <= h - 78)), size = z ?? 14;
      const sets = s.columns!.map(c => (z ? [c.lines] : shares(c.lines, cw - 50, h - 78, size, 8)));
      for (let q = 0; q < Math.max(...sets.map(x => x.length)); q++) {
        const p = page(more(q), notes(q)); if (s.text && !q) p.frames.push(frame(X, TOP - 4, WIDE, T(s.text, fit([s.text], [18, 16, 14], WIDE, 42) ?? 12, { color: soft }), 44));
        s.columns!.forEach((c, k) => { const x = X + k * (cw + gap), l = sets[k][q] ?? []; p.boxes.push(box({ text: '', x: x + cw / 2, y: y + h / 2, w: cw, h, color: panel, fill: panel })); if (c.title) p.frames.push(frame(x + 14, y + 14, cw - 28, T(c.title, fit([c.title], [20, 18, 16, 14], cw - 28, 46) ?? 12, { weight: 700, color: readable(accent, panel, 4.6), head: true }), 46)); if (l.length) p.frames.push(frame(x + 14, y + 64, cw - 28, bullets(l, size, 8), h - 74)); });
        out.push(p);
      }
      continue;
    }
    if (s.layout === 'numbers') {
      const p = page(s.title, s.notes), n = s.numbers!.length, step = WIDE / n, z = [56, 48, 40, 34, 28, 24, 20].find(q => s.numbers!.every(c => letters(c.value) * q * 0.56 < step - 34)) ?? 16, z2 = [18, 16, 14].find(q => s.numbers!.every(c => high([c.label], q, step - 24) <= 100)) ?? 12;
      s.numbers!.forEach((c, k) => p.frames.push(frame(X + step * k, 190, step - 14, T(c.value, z, { weight: 700, color: accent, head: true }), z * 1.4), frame(X + step * k, 196 + z * 1.4, step - 14, T(c.label, z2, { color: ink }), 104)));
      const under = s.text || s.lines?.join('\n'); if (under) p.frames.push(frame(X, 410, WIDE, under.split('\n').map(l => T(l, fit(under.split('\n'), [18, 16, 14], WIDE, 84) ?? 12, { color: soft })).join(''), 88));
      out.push(p); continue;
    }
    if (s.layout === 'steps') {
      const per = 5, sets = Array.from({ length: Math.ceil(s.lines!.length / per) }, (_, k) => s.lines!.slice(k * per, k * per + per));
      sets.forEach((l, k) => {
        const p = page(more(k), notes(k)), gap = 22, cw = Math.min(260, (WIDE - gap * (l.length - 1)) / l.length), h = 190, y = 190, z = [18, 16, 15, 14, 13].find(q => l.every(x => high([x], q, cw - 24) <= h - 74)) ?? 12;
        l.forEach((x, j) => { const at = X + j * (cw + gap); p.boxes.push(box({ text: '', x: at + cw / 2, y: y + h / 2, w: cw, h, color: panel, fill: panel })); if (j) p.links.push({ id: id('DL:'), a: p.boxes[j - 1].id, b: p.boxes[j].id, arrow: 'to', color: accent }); p.frames.push(frame(at + 12, y + 14, cw - 24, T(String(k * per + j + 1), 26, { weight: 700, color: readable(accent, panel, 4.6), head: true }), 38), frame(at + 12, y + 58, cw - 24, T(x, z), h - 66)); });
        if (s.text && !k) p.frames.push(frame(X, 410, WIDE, T(s.text, fit([s.text], [18, 16, 14], WIDE, 84) ?? 12, { color: soft }), 88));
        out.push(p);
      });
      continue;
    }
    if (s.layout === 'table') {
      const rows = s.rows!, n = rows[0].length, need = rows[0].map((_, c) => Math.min(60, Math.max(6, ...rows.map(r => letters(r[c]))))), all = need.reduce((a, b) => a + b, 0), cols = need.map(x => Math.max(WIDE * 0.5 / n, 0) + WIDE * 0.5 * (x / all));
      const tall = (r: string[], z: number) => Math.max(...r.map((c, k) => linesOf(c, z, cols[k]))) * z * 1.44 + 12, z = [18, 16, 15, 14, 13].find(q => rows.reduce((h, r) => h + tall(r, q), 0) <= ROOM) ?? 13;
      const sets: string[][][] = [[]]; let h = tall(rows[0], z);
      for (const r of rows.slice(1)) { const x = tall(r, z); if (h + x > ROOM && sets[sets.length - 1].length) { sets.push([]); h = tall(rows[0], z); } sets[sets.length - 1].push(r); h += x; }
      sets.forEach((l, k) => { const p = page(more(k), notes(k)), all = [rows[0], ...l], cell = (c: string, j: number, q: number) => `<td style="padding:5px 8px;border-bottom:1px solid ${mix(th.bg, th.text, 0.2)};vertical-align:top;width:${Math.round(cols[q])}px${j ? '' : `;background-color:${panel}`}"><p style="font-family:'${th.body}';font-size:${z}px;line-height:1.3;margin:0;color:${ink}${j ? '' : ';font-weight:700'}">${esc(c)}</p></td>`;
        p.frames.push(frame(X, TOP, WIDE, `<table style="border-collapse:collapse;width:${WIDE}px"><tbody>${all.map((r, j) => `<tr>${r.map((c, q) => cell(c, j, q)).join('')}</tr>`).join('')}</tbody></table>`, Math.min(ROOM, all.reduce((a, r) => a + tall(r, z), 0) + 6))); out.push(p); });
      continue;
    }
    if (s.layout === 'chart') {
      const p = page(s.title, s.notes), say = s.lines ?? (s.text ? [s.text] : []), cw = say.length ? 540 : WIDE, spec: ChartSpec = { type: s.chart!.type, title: s.title, data: { labels: s.chart!.labels, series: s.chart!.series } };
      /* (a chart's own words are dark: on a dark slide it stands on white) */
      if (readable('#404040', th.bg, 4.5) !== '#404040') p.boxes.push(box({ text: '', x: X + cw / 2, y: TOP + ROOM / 2, w: cw + 16, h: ROOM + 16, color: '#FFFFFF', fill: '#FFFFFF' }));
      p.frames.push(frame(X, TOP, cw, await picture(spec, cw, ROOM), ROOM));
      if (say.length) p.frames.push(frame(X + cw + 24, TOP + 8, WIDE - cw - 24, bullets(say, fit(say, [18, 16, 15, 14, 13], WIDE - cw - 50, ROOM - 12, 8) ?? 12, 8), ROOM - 12));
      out.push(p); continue;
    }
    const l = [...(s.text ? [s.text] : []), ...(s.lines ?? [])], z = fit(l, [24, 22, 20, 18], WIDE - 30, ROOM, 10);
    (z ? [l] : shares(l, WIDE - 30, ROOM, 18, 10)).forEach((part, k) => {
      const p = page(more(k), notes(k)), lead = s.text && !k ? part[0] : '', rest = lead ? part.slice(1) : part, size = z ?? 18, y = lead ? TOP + high([lead], size, WIDE) + 12 : TOP;
      if (lead) p.frames.push(frame(X, TOP, WIDE, T(lead, size), y - TOP)); if (rest.length) p.frames.push({ ...frame(X, y, WIDE, bullets(rest, size, 10), H - y - 34), ph: 'obj:1' });
      out.push(p);
    });
  }
  return out;
}
function mix(a: string, b: string, q: number): string { const n = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = n(a), y = n(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * q).toString(16).padStart(2, '0')).join('')}`.toUpperCase(); }

// ---------------------------------------------------------------- a workbook
/** The sheets, first row as headings; `total`: the last row stands out. A text starting with = is a formula. */
export async function bookSheets(d: SheetSpec): Promise<Sheet[]> {
  const { boxOf } = await import('./sheet-table');
  return d.sheets.map(q => {
    const s = newSheet(q.name), last = q.rows.length - 1;
    q.rows.forEach((r, i) => r.forEach((v, c) => {
      const st: Style = { ...(i === 0 ? { b: true, fill: '#EEF1F5' } : i === last && q.total ? { b: true, fill: '#F7F8FA' } : {}), ...(i && q.formats?.[c] && !(typeof v === 'string' && !v.startsWith('=') && q.formats[c] !== 'date') ? { fmt: q.formats[c] as Style['fmt'] } : {}), ...(i && typeof v === 'string' && v.length > 60 && !v.startsWith('=') ? { wrap: true } : {}) };
      if (v !== null && v !== '') s.cells.set(key(i, c), typeof v === 'boolean' ? String(v).toUpperCase() : String(v)); if (Object.keys(st).length) s.styles.set(key(i, c), st);
    }));
    const wide = Math.max(0, ...q.rows.map(r => r.length)); let x = 0;
    for (let c = 0; c < wide; c++) { const n = Math.max(6, ...q.rows.map(r => (typeof r[c] === 'string' && (r[c] as string).startsWith('=') ? 9 : letters(String(r[c] ?? ''))))), w = Math.round(Math.min(320, n * 7.6 + 22)); s.colW.set(c, w); x += w; }
    if (q.rows.length > 1) s.freeze = true;
    /* (printed, its columns and its chart stay on one page across) */
    if (q.chart || x > 640) s.print = { fitW: 1, fitH: 0, land: true };
    if (q.chart) { const b = boxOf(q.chart.range.replace(/\$/g, '').replace(/^.*!/, '')); if (!b) return wrong(`sheet ${q.name}, chart`, 'range: write it like A1:B6'); if (b.r2 > last || b.c2 >= wide) wrong(`sheet ${q.name}, chart`, `its range ${q.chart.range} goes past what the sheet holds`); s.charts = [...(s.charts ?? []), { id: `C${id('').replace(/\W/g, '')}`, type: q.chart.type, title: q.chart.title || q.name, range: { r: b.r1, c: b.c1, r2: b.r2, c2: b.c2 }, x: x + 24, y: 12, w: 460, h: 280 }]; }
    return s;
  });
}

// ---------------------------------------------------------------- a Word document, and a web page
export function docHtml(d: DocSpec): string {
  const cell = (c: string, head: boolean, n: number) => `<td style="padding:2px 5px;border:0.75px solid #8E95A1;vertical-align:top${head ? `;width:${Math.round(100 / n)}%;background-color:#EEF1F5` : ''}"><p style="margin:0;font-size:11px;line-height:1.3">${head ? `<b>${esc(c)}</b>` : esc(c)}</p></td>`;
  return [...(d.title ? [blk('title', d.title)] : []), ...d.blocks.map(b => (b.kind === 'bullets' ? list(b.items!) : b.kind === 'numbers' ? list(b.items!).replace(/^<ul>/, '<ol>').replace(/<\/ul>$/, '</ol>')
    : b.kind === 'table' ? `<table style="border-collapse:collapse;width:100%"><tbody>${b.rows!.map((r, i) => `<tr>${r.map(c => cell(c, !i, r.length)).join('')}</tr>`).join('')}</tbody></table>`
      : b.text!.split(/\n+/).filter(Boolean).map(s => blk({ 'heading 1': 'h1', 'heading 2': 'h2', 'heading 3': 'h3', quote: 'quote' }[b.kind] ?? 'normal', s)).join('')))].join('');
}

/** One page that stands on its own: its look and its style in it, no script, nothing from the internet. */
export async function webPage(d: PageSpec, lang = 'en'): Promise<string> {
  const { BASE_CSS, LOOK, sectionsCss, withLook } = await import('../web/sections');
  const p = (s = '', c = '') => s.split(/\n+/).filter(Boolean).map(x => `<p${c ? ` class="${c}"` : ''}>${esc(x)}</p>`).join(''), slug = d.sections.map((_, i) => `part-${i + 1}`);
  const cards = (l: { title: string; text: string }[], n = false) => `<div class="site-grid3">${l.map((x, i) => `<div class="site-card"><h3>${n ? `${i + 1}. ` : ''}${esc(x.title)}</h3>${p(x.text, 'site-muted')}</div>`).join('')}</div>`;
  const act = [...d.sections.keys()].find(i => d.sections[i].kind === 'action');
  const body = d.sections.map((s, i) => {
    const h = i && !(s.kind === 'hero' && !d.sections.slice(0, i).some(x => x.kind === 'hero')) ? 'h2' : 'h1', items = s.items ?? [], btn = s.button ? `<div class="site-actions"><a class="site-button" href="#${s.kind !== 'action' && act !== undefined ? slug[act] : slug[i]}">${esc(s.button)}</a></div>` : '';
    const inner = s.kind === 'hero' ? `<h1>${esc(s.title)}</h1>${p(s.text, 'site-lead site-muted')}` : `<${h}>${esc(s.title)}</${h}>${p(s.text)}${s.kind === 'questions' ? items.map(x => `<details class="site-faq"><summary>${esc(x.title)}</summary>${p(x.text)}</details>`).join('') : s.kind === 'numbers' ? `<div class="site-grid3">${items.map(x => `<div><p class="site-price">${esc(x.title)}</p>${p(x.text, 'site-muted')}</div>`).join('')}</div>` : items.length ? cards(items, s.kind === 'steps') : ''}`;
    const rows = s.rows ? `<div class="site-scroll"><table class="site-table"><thead><tr>${s.rows[0].map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${s.rows.slice(1).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    return `  <section class="site-section${s.kind === 'hero' ? ' site-hero' : i % 2 ? '' : ' site-band'}" id="${slug[i]}"><div class="site-wrap${s.kind === 'text' || s.kind === 'questions' ? ' site-narrow' : ''}">${inner}${rows}${btn}</div></section>`;
  }).join('\n');
  const menu = d.sections.map((s, i) => ({ s, i })).filter(x => x.i && x.s.title.length <= 28).slice(0, 5).map(({ s, i }) => `<a href="#${slug[i]}">${esc(s.title)}</a>`).join('');
  const css = `${withLook('', { ...LOOK, ...(d.accent ? { accent: d.accent } : {}) })}\n\n${BASE_CSS}\n\n${sectionsCss(t)}\n.site-scroll { overflow-x: auto; } .site-table { width: 100%; border-collapse: collapse; } .site-table th, .site-table td { text-align: start; padding: 10px 12px; border-bottom: 1px solid #e5e5ea; }`;
  return `<!DOCTYPE html>\n<html lang="${esc(lang)}">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${esc(d.title)}</title>\n  <style>\n${css}\n  </style>\n</head>\n<body>\n  <header class="site-wrap site-header"><span class="site-brand">${esc(d.title)}</span>${menu ? `<nav class="site-menu" aria-label="${esc(t('Pages'))}">${menu}</nav>` : ''}</header>\n${body}\n</body>\n</html>\n`;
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
