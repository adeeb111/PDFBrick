// A diagram as one SVG file of its own: Mermaid text, or boxes and links as plain data, laid out and drawn by the same
// code as on a page in Draw, then given the colours of a light or dark ground, a size at which its words can be read, and
// an id for each part. The same input always gives the same file. No window is needed; the kit's draw() is made of this.
import type { DrawInput, DrawOptions, Drawn } from '../../kit/src/types';
import { boundsOf } from './bounds';
import type { Namer, Stands } from './base';
import { toPrims, toSvg, type Prim } from './display';
import { textWidth } from './measure';
import { FRONT, looksLikeMermaid, mermaidClip, parseMermaid, sizeOf, unquote, type MGraph, type MNode } from './mermaid';
import { cut, looksLikeSequence, parseSequence, sequenceClip, type SGraph } from './sequence';
import type { DPage } from './model';
import { NAMED } from '../formats/colour-names';
import { t } from '../i18n/say';

/** What was read: a flowchart or a sequence, what only this input says about its boxes, and what to tell. */
interface Plan { flow?: MGraph; seq?: SGraph; title?: string; /** the title is drawn, not only told */ heading?: boolean; /** no direction was asked for: the one that fits is taken */ free?: boolean; marks: Map<string, { id: string; guess?: boolean; round?: boolean; color?: string }>; ids: (string | undefined)[]; notes: string[]; hash: string }

const MOST_BOXES = 500, MOST_LINKS = 5000, MOST_LINE = 5000, MOST_MESSAGES = 2000, LONG = 300, LONG_LINK = 80;
/** The notes are plain English, as the kit's other sentences. */
const say = (s: string, v: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (m, k: string) => (Object.hasOwn(v, k) ? String(v[k]) : m));
const hashOf = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36).padStart(7, '0'); };
const short = (s: string, most: number, p: Plan) => { if (s.length <= most) return s; const l = [...s]; if (l.length <= most) return s; const n = say('Very long words are cut short.'); if (!p.notes.includes(n)) p.notes.push(n); return `${l.slice(0, most - 1).join('').trimEnd()}…`; };
const few = (l: string[]) => l.slice(0, 5).map(s => (s.length > 40 ? `${s.slice(0, 39)}…` : s)).join(', ') + (l.length > 5 ? '…' : '');

/** Reads the input. What cannot be drawn at all throws a sentence for the person. */
export function readDiagram(input: string | DrawInput, o: DrawOptions): Plan {
  const max = Math.max(1, Math.floor(o.maxBoxes ?? MOST_BOXES)), p: Plan = { marks: new Map(), ids: [], notes: [], hash: hashOf(typeof input === 'string' ? input : JSON.stringify([input?.boxes, input?.links, input?.direction, input?.title])) };
  if (typeof input === 'string') {
    /* (a line no person wrote, or hundreds of settings, would keep the reader busy for minutes) */
    const far = input.split(/\r?\n/).find(l => l.length > MOST_LINE) ?? (input.split('%%{').length > 200 ? '%%{' : ''); if (far) throw new Error(t('This line could not be read: {line}', { line: `${far.slice(0, 80)}…` }));
    if (looksLikeSequence(input)) { p.seq = parseSequence(input); p.title = p.seq.title; fewer(p.seq, max, p); return p; }
    if (!looksLikeMermaid(input) && !input.trim()) throw new Error(say('There are no boxes to draw.'));
    p.flow = parseMermaid(input);
    const title = /^title:\s*(.+)$/m.exec(FRONT.exec(input)?.[0] ?? '')?.[1]; if (title) p.title = unquote(title);
  } else { p.flow = graphOf(input, p); p.heading = !!p.title; }
  const g = p.flow, total = g.nodes.length;
  if (total > max) {
    g.nodes = g.nodes.slice(0, max); p.notes.push(say('Only the first {n} of {total} boxes are drawn.', { n: max, total }));
    const parts = new Map((g.parts ?? []).map(q => [q.id, q])), used = new Set<string>();
    for (const n of g.nodes) for (let q = n.in; q !== undefined && !used.has(q); q = parts.get(q)?.in) used.add(q);
    g.parts = g.parts?.filter(q => used.has(q.id));
    const there = new Set([...g.nodes.map(n => n.id), ...used]), kept = g.edges.map(e => there.has(e.a) && there.has(e.b));
    p.ids = p.ids.filter((_, i) => kept[i]); g.edges = g.edges.filter((_, i) => kept[i]);
  }
  if (g.edges.length > MOST_LINKS) { p.notes.push(say('Only the first {n} of {total} links are drawn.', { n: MOST_LINKS, total: g.edges.length })); g.edges = g.edges.slice(0, MOST_LINKS); }
  for (const n of g.nodes) n.label = short(n.label, LONG, p);
  for (const e of g.edges) if (e.label) e.label = short(e.label, LONG_LINK, p);
  for (const q of g.parts ?? []) q.title = short(q.title, LONG_LINK, p);
  return p;
}
/** A sequence with no more people and messages than asked for. */
function fewer(g: SGraph, max: number, p: Plan) {
  const total = g.who.length, said = g.steps.filter(s => s.k === 'say').length;
  if (total > max) { p.notes.push(say('Only the first {n} of {total} boxes are drawn.', { n: max, total })); g.who = g.who.slice(0, max); const on = new Set(g.who.map(w => w.id)); g.steps = g.steps.filter(s => (s.k === 'say' ? on.has(s.a) && on.has(s.b) : s.k === 'note' ? s.at.every(x => on.has(x)) : s.k === 'on' || s.k === 'off' ? on.has(s.who) : true)); }
  if (said > MOST_MESSAGES) { p.notes.push(say('Only the first {n} of {total} messages are drawn.', { n: MOST_MESSAGES, total: said })); let n = 0, open = 0; g.steps = g.steps.filter(s => { if (s.k === 'say') return ++n <= MOST_MESSAGES; if (n < MOST_MESSAGES) { if (s.k === 'open') open++; else if (s.k === 'end') open--; return true; } return s.k === 'end' && open-- > 0; }); }
  for (const w of g.who) w.name = short(w.name, LONG, p); for (const s of g.steps) if ('text' in s) s.text = short(s.text, LONG, p); if (g.title) g.title = short(g.title, LONG, p);
}

const SHAPES: Record<string, MNode['shape']> = { box: 'box', round: 'box', circle: 'circle', diamond: 'diamond', slant: 'slant', database: 'server' };
const words = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
/** A colour as #RRGGBB, given so, as #RGB or by its CSS name. */
const hex = (c: string): string | null => { const s = c.trim().toLowerCase(); return /^#[0-9a-f]{6}$/.test(s) ? s.toUpperCase() : /^#[0-9a-f]{3}$/.test(s) ? s.replace(/[0-9a-f]/g, '$&$&').toUpperCase() : Object.hasOwn(NAMED, s) ? NAMED[s] : null; };
/** Boxes and links given as data, as the flowchart the layout reads. */
function graphOf(d: DrawInput, p: Plan): MGraph {
  if (!d || typeof d !== 'object' || !Array.isArray(d.boxes) || !d.boxes.length) throw new Error(say('There are no boxes to draw.'));
  const g: MGraph = { dir: d.direction === 'right' ? 'LR' : 'TD', nodes: [], edges: [] }, at = new Map<string, string>(), groups = new Map<string, string>(), twice: string[] = [], lost: string[] = [];
  p.free = !d.direction; p.title = words(d.title).trim() || undefined; if (p.title) p.title = short(p.title, LONG, p);
  d.boxes.forEach((b, i) => {
    const id = words(b?.id); if (!id) throw new Error(say('Box {n} has no id.', { n: i + 1 }));
    if (at.has(id)) { twice.push(id); return; }
    const own = `b${i}`, color = b.color ? hex(words(b.color)) : null, label = words(b.label) || id; at.set(id, own);
    if (b.color && !color) { const n = say('This colour is not known: {colour}', { colour: words(b.color).slice(0, 40) }); if (p.notes.length < 20 && !p.notes.includes(n)) p.notes.push(n); }
    const group = words(b.group).trim(); if (group && !groups.has(group)) groups.set(group, `g${groups.size}`);
    p.marks.set(own, { id, ...(b.guess === true ? { guess: true } : {}), ...(b.shape === 'round' ? { round: true } : {}), ...(color ? { color } : {}) });
    const n = short(label, LONG, p);
    g.nodes.push({ id: own, label: b.shape === 'circle' ? inCircle(n) : n, shape: SHAPES[b.shape ?? 'box'] ?? 'box', ...(group ? { in: groups.get(group) } : {}) });
  });
  if (groups.size) g.parts = [...groups].map(([title, id]) => ({ id, title }));
  (Array.isArray(d.links) ? d.links : []).forEach((l, i) => {
    const from = words(l?.from), to = words(l?.to); if (!from || !to) throw new Error(say('Link {n} does not say which boxes it joins.', { n: i + 1 }));
    const a = at.get(from), b = at.get(to); if (!a || !b) { lost.push(`${from} → ${to}`); return; }
    g.edges.push({ a, b, ...(words(l.label) ? { label: words(l.label) } : {}), dash: l.guess === true ? 'dash' : '', arrow: l.arrow === 'none' ? '' : l.arrow === 'both' ? 'both' : 'to' }); p.ids.push(words(l.id) || undefined);
  });
  if (twice.length) p.notes.push(say(twice.length === 1 ? '{n} box has the same id as another and is left out: {ids}' : '{n} boxes have the same id as another and are left out: {ids}', { n: twice.length, ids: few(twice) }));
  if (lost.length) p.notes.push(say(lost.length === 1 ? '{n} link goes to a box that is not there and is left out: {ids}' : '{n} links go to boxes that are not there and are left out: {ids}', { n: lost.length, ids: few(lost) }));
  return g;
}
/** Words in lines that fill a circle, instead of one as wide as they are long. */
function inCircle(s: string): string {
  if (textWidth(s, 11) <= 70 && !s.includes('\n')) return s;
  for (let w = 60; ; w += 10) { const l = cut(s, w, w, 11); if (l.length * 15 <= w * 0.72 || w > 900) return l.join('\n'); }
}
/** Boxes that no link touches stand in rows under each other, equally wide, not all in one line. */
function inRows(g: MGraph): MGraph {
  const tied = new Set(g.edges.flatMap(e => [e.a, e.b])), free = new Map<string, string[]>();
  for (const n of g.nodes) if (!tied.has(n.id)) { const k = n.in ?? '', l = free.get(k); if (l) l.push(n.id); else free.set(k, [n.id]); }
  const loose = [...free.values()].filter(l => l.length > 4), wide = new Map<string, number>(), nodes = new Map(g.nodes.map(n => [n.id, n]));
  for (const l of loose) { const most = l.reduce((m, id) => Math.max(m, sizeOf(nodes.get(id)!).w), 0); for (const id of l) wide.set(id, most); }
  const more = loose.flatMap(l => { const wide = Math.ceil(Math.sqrt(l.length * (g.dir === 'TD' ? 1 : 2.5))); return l.slice(wide).map((b, i) => ({ a: l[i], b, arrow: '' as const, hidden: true })); });
  return more.length ? { ...g, nodes: g.nodes.map(n => (wide.has(n.id) ? { ...n, wide: wide.get(n.id) } : n)), edges: [...g.edges, ...more] } : g;
}

// ---------------------------------------------------------------- colours
/** The app's own drawing colours on a dark ground; any other colour is only made light enough to be seen. */
const DARK: Record<string, string> = { '#FFFFFF': '#25272C', '#16181D': '#E9EDF4', '#3F4652': '#C6CDD9', '#5B6270': '#AEB7C6', '#1F5FD6': '#7FAEFF', '#9AA3AF': '#6F7B8E', '#C9CED6': '#6F7B8E', '#8E95A1': '#8793A6', '#C2C8D0': '#5F6B7E', '#EEF1F5': '#363940', '#B7791F': '#D9A441', '#FFF7DB': '#3A3320', '#A6321F': '#F08A78' };
const GROUND = { light: '#FFFFFF', dark: '#17181B' };
const rgb = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const lum = (c: string) => { const [r, g, b] = rgb(c).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** The colour, moved towards black or white until it stands out from what is behind it. */
function seen(c: string, behind: string, least: number): string {
  const to = lum(behind) > 0.18 ? 0 : 255; let v = rgb(c);
  for (let k = 0; k < 40 && contrast(c, behind) < least; k++) { v = v.map(x => x + (to - x) * 0.08); c = `#${v.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}`.toUpperCase(); }
  return contrast(c, behind) < least ? (to ? '#FFFFFF' : '#000000') : c;
}
/** The drawing in the colours of its ground: words at a contrast of 4.5 to 1 or more, links and boxes 3 to 1. */
function painted(prims: Prim[], theme: 'light' | 'dark'): Prim[] {
  const ground = GROUND[theme], as = (c: string) => (theme === 'dark' ? DARK[c.toUpperCase()] ?? c : c), done = new Map<string, string>();
  const on = (c: string, behind: string, least: number) => { const k = `${c}${behind}${least}`; let v = done.get(k); if (!v) done.set(k, v = seen(as(c), behind, least)); return v; };
  let id = '', behind = ground;
  return prims.map(p => {
    if (p.id !== id) { id = p.id; behind = ground; }
    if (p.t === 'text') return { ...p, color: on(p.color, behind, 4.5) };
    if (p.t !== 'rect' && p.t !== 'ellipse' && p.t !== 'poly') return p;
    /* (a thin bar, the line down from someone, is a line although it is drawn as a filled box; it and frames stay quiet) */
    const line = p.t === 'rect' && p.w <= 2, fill = p.fill ? (line ? on(p.fill, ground, 1.6) : as(p.fill)) : p.fill; if (fill && !line) behind = fill;
    return { ...p, stroke: on(p.stroke, ground, line ? 1.6 : p.t === 'rect' && !p.fill ? 2.4 : 3), fill } as Prim;
  });
}

// ---------------------------------------------------------------- the file
/* (characters an XML file may not hold, and halves of a letter, are left out) */
const clean = (s: string) => s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
const esc = (s: string) => clean(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
const FONT = 'Helvetica, Arial, "Liberation Sans", "Noto Sans", sans-serif';
const line = (s: string) => clean(s).replace(/\s+/g, ' ').trim();

/** Gives each item its id: what it stands for in letters an id may have, one of each. */
function naming(p: Plan) {
  const parts: Drawn['parts'] = [], taken = new Set<string>(), again = new Map<string, number>(), boxes = new Map<string, string>(), groups = new Set(p.flow?.parts?.map(q => q.id)); let links = 0;
  const own = (id: string | undefined) => (id === undefined ? undefined : p.marks.get(id)?.id ?? id);
  const plainly = (s: string) => { const l = s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, ''); return l === s && l.length <= 40 ? l : `${l.slice(0, 32)}${l ? '-' : ''}${hashOf(s)}`; };
  const name: Namer = (_prefix, s: Stands) => {
    const of = s.part === 'link' && p.flow ? p.ids[links++] : s.of !== undefined && groups.has(s.of) ? undefined : own(s.of);
    const base = ['d' + p.hash, s.part, s.piece, ...[s.of !== undefined ? of ?? s.of : undefined, own(s.from), own(s.to)].filter(x => x !== undefined).map(x => plainly(x!))].filter(Boolean).join('-');
    let id = base, k = again.get(base) ?? 1; while (taken.has(id)) id = `${base}-${++k}`; again.set(base, k); taken.add(id);
    if ((s.part === 'box' || s.part === 'group') && s.of !== undefined && !s.piece) boxes.set(s.of, id);
    parts.push({ id, kind: s.part, name: line(s.name), ...(of !== undefined ? { of } : {}), ...(s.from !== undefined ? { from: s.from } : {}), ...(s.to !== undefined ? { to: s.to } : {}) });
    return id;
  };
  return { parts, name, finish: () => parts.forEach(q => { if (q.from !== undefined) q.from = boxes.get(q.from) ?? q.from; if (q.to !== undefined) q.to = boxes.get(q.to) ?? q.to; }) };
}

/** Two things that a page in Draw leaves to the hand: of two links between the same boxes each has its words on its own
 *  side, and a message ends at the edge of the bar of someone who is busy, not under it. */
function tidied(prims: Prim[], page: DPage, parts: Drawn['parts']): Prim[] {
  const pairs = new Map<string, string[]>(), other = new Map<string, string>();
  for (const l of page.links) { const k = [l.a, l.b].sort().join(' '), q = pairs.get(k); if (q) q.push(l.id); else pairs.set(k, [l.id]); }
  for (const l of pairs.values()) if (l.length === 2) { other.set(l[0], l[1]); other.set(l[1], l[0]); }
  const lineOf = new Map(prims.flatMap(q => (q.t === 'poly' && other.has(q.id) && q.pts.length === 2 ? [[q.id, q.pts]] : [])));
  const kind = new Map(parts.map(q => [q.id, q.kind])), busy = page.boxes.filter(b => b.w === 9 && kind.get(b.id) === 'box');
  return prims.map(q => {
    const own = lineOf.get(q.id), twin = lineOf.get(other.get(q.id) ?? '');
    if (q.t === 'text' && own && twin && kind.get(q.id) === 'link') {
      const [mx, my] = [(own[0].x + own[1].x) / 2, (own[0].y + own[1].y) / 2], dx = mx - (twin[0].x + twin[1].x) / 2, dy = my - (twin[0].y + twin[1].y) / 2;
      const level = Math.abs(own[0].x - own[1].x) > Math.abs(own[0].y - own[1].y), slope = level ? Math.abs((own[1].y - own[0].y) / (own[1].x - own[0].x)) * textWidth(q.s, q.size, false) / 2 : 0;
      return level ? { ...q, x: mx, y: dy > 0 ? my + 13 + slope : my - 5 - slope, anchor: 'middle' } : { ...q, x: dx > 0 ? mx + 7 : mx - 7 - textWidth(q.s, q.size, false), y: my + 3, anchor: 'start' };
    }
    if (q.t !== 'poly' || !busy.length || kind.get(q.id) !== 'link') return q;
    const pts = q.pts.map(z => ({ ...z })), last = pts.length - 1, to = (i: number, side: number) => { for (const b of busy) if (pts[i].y >= b.y - b.h / 2 - 1 && pts[i].y <= b.y + b.h / 2 + 1 && Math.abs(b.x - pts[i].x) <= 9 && (b.x + side * 5 - pts[i].x) * side > 0) pts[i].x = b.x + side * 5; };
    const right = last === 1 ? pts[1].x > pts[0].x : null; to(0, right === false ? -1 : 1); to(last, right ? -1 : 1);
    return { ...q, pts };
  });
}

interface Laid { prims: Prim[]; box: { x: number; y: number; w: number; h: number }; parts: Drawn['parts'] }
const space = (prims: Prim[]) => boundsOf(prims, (s, size, bold) => textWidth(s, size, !!bold) * 1.04)!;
/** Laid out by the app's own layout, a flowchart in the direction asked for. */
function laid(p: Plan, dir?: MGraph['dir']): Laid {
  const { parts, name, finish } = naming(p), g = p.flow && { ...p.flow, ...(dir ? { dir } : {}) };
  const page: DPage = p.seq ? sequenceClip(p.seq, 0, 0, undefined, name).page : mermaidClip(p.free === undefined ? g! : inRows(g!), 0, 0, undefined, name).page;
  finish();
  const marks = new Map([...p.marks.values()].map(m => [m.id, m])), look = new Map(parts.flatMap(q => { const m = q.kind === 'box' && q.of !== undefined ? marks.get(q.of) : undefined; return m ? [[q.id, m]] : []; }));
  for (const b of page.boxes) { const c = look.get(b.id)?.color; if (c) b.color = c; }
  if (p.heading) {
    const { x, y, w } = space(toPrims(page)), l = cut(p.title!, Math.max(260, w - 16), undefined, 15), wide = Math.max(...l.map(s => textWidth(s, 15)));
    page.texts.push({ id: name('DT:', { part: 'label', piece: 'title', name: p.title! }), text: l.join('\n'), x: x + w / 2 - wide / 2, y: y - 4 - (l.length - 1) * 19.5, size: 15, b: true });
  }
  const prims = tidied(toPrims(page), page, parts).map((q): Prim => {
    const m = look.get(q.id); if (q.t === 'text' && RTL.test(q.s)) return { ...q, s: `\u2068${q.s}\u2069` };
    if (!m || (q.t !== 'rect' && q.t !== 'ellipse' && q.t !== 'poly')) return q;
    return { ...q, ...(m.guess ? { dash: 'dash' as const } : {}), ...(m.round && q.t === 'rect' ? { r: Math.min(16, q.h / 2.2) } : {}) };
  });
  return { prims, box: space(prims), parts };
}

/** The picture. Larger than the space given only when its words could not be read otherwise, and then it says so. */
export function drawDiagram(p: Plan, o: DrawOptions): Drawn {
  const least = o.minText ?? 12, theme = o.theme === 'dark' ? 'dark' : 'light';
  const sized = (l: Laid) => { const small = l.prims.reduce((n, q) => (q.t === 'text' ? Math.min(n, q.size) : n), 15), need = least / small, room = Math.min((o.width ?? Infinity) / l.box.w, (o.height ?? Infinity) / l.box.h); return { need, room, fits: room >= need }; };
  let best = laid(p), z = sized(best);
  if (!z.fits && p.free) { const other = laid(p, 'LR'), y = sized(other); if (y.room / y.need > z.room / z.need) { best = other; z = y; } }
  const k = z.fits ? Math.min(z.room, Math.max(1, z.need)) : z.need, { x, y, w, h } = best.box, n1 = (v: number) => +v.toFixed(1), W = Math.max(1, Math.floor(w * k)), H = Math.max(1, Math.floor(h * k)), notes = [...p.notes];
  if (!z.fits) notes.push(say('It does not fit in the space given with words that can be read, so it is larger: {w} × {h}.', { w: W, h: H }));
  const ground = GROUND[theme], named = new Map(best.parts.map(q => [q.id, q.name])), prims = painted(best.prims, theme); let body = '';
  for (let i = 0; i < prims.length;) {
    let j = i; while (j < prims.length && prims[j].id === prims[i].id) j++;
    const own = prims.slice(i, j), whole = own.some(q => q.t === 'text' && q.s.replace(/\u2069$/, '').endsWith('…')) ? named.get(prims[i].id) : '';
    /* (words beside a line stand out from what runs under them; words cut short are told in full when pointed at) */
    const halo = own.some(q => q.t === 'text') && !own.some(q => q.t !== 'text' && 'fill' in q && q.fill) ? ` stroke="${ground}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"` : '';
    body += `<g id="${esc(prims[i].id)}"${halo}>${whole ? `<title>${esc(whole)}</title>` : ''}${clean(toSvg(own)).replace(/ data-id="[^"]*"/g, '')}</g>`; i = j;
  }
  const family = (o.font?.family ?? '').replace(/[^\p{L}\p{N} ,"'_-]/gu, '').slice(0, 200).trim();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" role="img" viewBox="${n1(x)} ${n1(y)} ${n1(w)} ${n1(h)}" width="${W}" height="${H}" font-family="${esc(family || FONT)}"><title>${esc(line(p.title || t('Diagram')))}</title><rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${ground}"/>${body}</svg>`;
  return { svg, width: W, height: H, parts: best.parts, notes };
}
