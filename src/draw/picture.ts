// A diagram as one SVG file of its own: Mermaid text, or boxes and links as plain data, laid out and drawn by the same
// code as on a page in Draw, then given the colours of a light or dark ground, a size at which its words can be read, and
// an id for each part. The same input always gives the same file. No window is needed; the kit's draw() is made of this.
import type { DrawInput, DrawOptions, Drawn } from '../../kit/src/types';
import { boundsOf } from './bounds';
import { contrast, lum, paleOn, rgbOf as rgb, type Namer, type Stands } from './base';
import { toPrims, toSvg, type Prim } from './display';
import { textWidth } from './measure';
import { FRONT, looksLikeMermaid, mermaidClip, parseMermaid, sizeOf, unquote, type MGraph, type MNode } from './mermaid';
import { cut, looksLikeSequence, parseSequence, sequenceClip, type SGraph } from './sequence';
import type { DPage } from './model';
import { neat, type Neat } from './neat';
import { Left } from './left';
import { hexOf } from '../formats/colour-names';
import { t } from '../i18n/say';

/** What the input says about a box or group: its id there, a guess, and its colours (color: the outline; fill 'none':
 *  see-through). */
interface Look { id: string; guess?: boolean; round?: boolean; color?: string; fill?: string; words?: string }
/** What was read: a flowchart or a sequence, what only this input says about its boxes, and what to tell. */
interface Plan { flow?: MGraph; seq?: SGraph; title?: string; /** the title is drawn, not only told */ heading?: boolean; /** no direction was asked for: the one that fits is taken */ free?: boolean; marks: Map<string, Look>; /** boxes whose words were broken into lines for their shape, with the words as they were */ said: Map<string, string>; ids: (string | undefined)[]; notes: string[]; /** what of the text is not drawn */ told?: string; /** what the host wrote that means nothing here */ odd: Set<string>; prefix: string }

const MOST_BOXES = 500, MOST_LINKS = 5000, MOST_LINE = 5000, HUGE = 16_000, MOST_MESSAGES = 2000, LONG = 300, LONG_LINK = 80;
/** The notes, in the words of the host's own table when it gives one (called by another name than t: the app shows none of them, so its translators need not have them). */
const say = t;
const hashOf = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36).padStart(7, '0'); };
/* (twice, from both ends: among many drawings 32 bits come out the same by chance) */
const longHash = (s: string) => hashOf(s) + hashOf(`${[...s].reverse().join('')} ${s.length}`);
const short = (s: string, most: number, p: Plan) => { if (s.length <= most) return s; const l = [...s]; if (l.length <= most) return s; const n = say('Very long words are cut short.'); if (!p.notes.includes(n)) p.notes.push(n); return `${l.slice(0, most - 1).join('').trimEnd()}…`; };
const few = (l: string[]) => l.slice(0, 5).map(s => (s.length > 40 ? `${s.slice(0, 39)}…` : s)).join(', ') + (l.length > 5 ? '…' : '');

/** Reads the input. What cannot be drawn at all throws a sentence for the person. */
export function readDiagram(input: string | DrawInput, o: DrawOptions): Plan {
  const max = Math.max(1, Math.floor(o.maxBoxes ?? MOST_BOXES)), p: Plan = { marks: new Map(), said: new Map(), ids: [], notes: [], odd: new Set(), prefix: o.idPrefix !== undefined ? prefixOf(o.idPrefix) : `d${longHash(typeof input === 'string' ? input : JSON.stringify([input?.boxes, input?.links, input?.direction, input?.title]))}` };
  for (const k of Object.keys(o)) if (!OPTIONS.has(k) && o[k as keyof DrawOptions] !== undefined) p.odd.add(k);
  if (o.font && familyOf(o.font.family) !== o.font.family.trim()) p.odd.add('font.family');
  if (typeof input === 'string') {
    /* (a line no person wrote, or hundreds of settings, would keep the reader busy for minutes) */
    const far = input.split(/\r?\n/).find(l => l.length > MOST_LINE) ?? (input.split('%%{').length > 200 ? '%%{' : ''); if (far) throw new Error(t('This line could not be read: {line}', { line: `${far.slice(0, 80)}…` }));
    if (looksLikeSequence(input)) { p.seq = parseSequence(input); p.title = p.seq.title ?? p.seq.about; tell(p, p.seq.left); fewer(p.seq, max, p); return p; }
    if (!looksLikeMermaid(input) && !input.trim()) throw new Error(say('There are no boxes to draw.'));
    p.flow = parseMermaid(input); styled(p.flow, p); p.title = p.flow.title;
    const title = /^title:\s*(.+)$/m.exec(FRONT.exec(input)?.[0] ?? '')?.[1]; if (title) p.title = unquote(title);
  } else { p.flow = graphOf(input, p); p.heading = !!p.title; }
  tell(p, p.flow.left);
  const g = p.flow, total = g.nodes.length;
  if (total > max) {
    g.nodes = g.nodes.slice(0, max); p.notes.push(say('Only the first {n} of {total} boxes are drawn.', { n: max, total }));
    const parts = new Map((g.parts ?? []).map(q => [q.id, q])), used = new Set<string>();
    for (const n of g.nodes) for (let q = n.in; q !== undefined && !used.has(q); q = parts.get(q)?.in) used.add(q);
    g.parts = g.parts?.filter(q => used.has(q.id));
    const there = new Set([...g.nodes.map(n => n.id), ...used]), kept = g.edges.map(e => there.has(e.a) && there.has(e.b));
    p.ids = p.ids.filter((_, i) => kept[i]); g.edges = g.edges.filter((_, i) => kept[i]);
  }
  shallow(g, p, max);
  if (g.edges.length > MOST_LINKS) { p.notes.push(say('Only the first {n} of {total} links are drawn.', { n: MOST_LINKS, total: g.edges.length })); g.edges = g.edges.slice(0, MOST_LINKS); }
  for (const n of g.nodes) n.label = short(n.label, LONG, p);
  for (const n of g.nodes) shaped(n, p);
  for (const e of g.edges) if (e.label) e.label = short(e.label, LONG_LINK, p);
  for (const q of g.parts ?? []) q.title = short(q.title, LONG_LINK, p);
  return p;
}
const OPTIONS = new Set(['theme', 'width', 'height', 'maxBoxes', 'minText', 'font', 'idPrefix', 'words', 'signal', 'timeoutMs', 'maxBytes']);
const familyOf = (s: string) => s.replace(/[^\p{L}\p{N} ,"'_-]/gu, '').slice(0, 200).trim();
/** What was not drawn, and what was asked for in words that are not known. */
function tell(p: Plan, left: Left) {
  if (left.told) p.notes.push(p.told = left.told);
  if (p.odd.size) p.notes.push(say('Not known, so not used: {what}', { what: few([...p.odd]) }));
}
/** Groups inside groups inside groups: each adds a frame round everything in it, so past a depth nobody draws by hand, or
 *  past as many as there may be boxes, what is in the inner ones is put straight into the last one that is kept. */
function shallow(g: MGraph, p: Plan, max: number) {
  const parts = g.parts ?? []; if (parts.length <= DEEP) return;
  const by = new Map(parts.map(q => [q.id, q])), depth = new Map<string, number>(), kept = new Set<string>();
  for (const q of parts) { const way = new Set<string>(); let at: string | undefined = q.id; while (at !== undefined && by.has(at) && !depth.has(at) && !way.has(at)) { way.add(at); at = by.get(at)!.in; } let d = at !== undefined ? depth.get(at) ?? 0 : 0; for (const id of [...way].reverse()) depth.set(id, ++d); }
  for (const q of parts) if (depth.get(q.id)! <= DEEP && kept.size < max) kept.add(q.id);
  if (kept.size === parts.length) return;
  /* (from the outside in, so each asks only the one round it) */
  const into = new Map<string, string | undefined>(), under = (id: string | undefined) => (id === undefined ? undefined : into.has(id) ? into.get(id) : id);
  for (const q of [...parts].sort((a, b) => depth.get(a.id)! - depth.get(b.id)!)) into.set(q.id, kept.has(q.id) ? q.id : under(q.in));
  for (const n of g.nodes) n.in = under(n.in); g.parts = parts.filter(q => kept.has(q.id)); for (const q of g.parts) q.in = under(q.in);
  /* (a link to a group that is not drawn goes to the one it is in, or nowhere) */
  const ends = g.edges.map(e => [under(e.a), under(e.b)] as const), stays = ends.map(([a, b], i) => a !== undefined && b !== undefined && (a !== b || g.edges[i].a === g.edges[i].b));
  p.ids = p.ids.filter((_, i) => stays[i]); g.edges = g.edges.flatMap((e, i) => (stays[i] ? [{ ...e, a: ends[i][0]!, b: ends[i][1]! }] : []));
  p.notes.push(say('Only {n} of {total} groups are drawn: there are too many, or too many inside each other.', { n: kept.size, total: parts.length }));
}
const DEEP = 12;
/** A sequence with no more people and messages than asked for. */
function fewer(g: SGraph, max: number, p: Plan) {
  const total = g.who.length, said = g.steps.filter(s => s.k === 'say').length;
  if (total > max) { p.notes.push(say('Only the first {n} of {total} boxes are drawn.', { n: max, total })); g.who = g.who.slice(0, max); const on = new Set(g.who.map(w => w.id)); g.steps = g.steps.filter(s => (s.k === 'say' ? on.has(s.a) && on.has(s.b) : s.k === 'note' ? s.at.every(x => on.has(x)) : s.k === 'on' || s.k === 'off' ? on.has(s.who) : true)); }
  if (said > MOST_MESSAGES) { p.notes.push(say('Only the first {n} of {total} messages are drawn.', { n: MOST_MESSAGES, total: said })); let n = 0, open = 0; g.steps = g.steps.filter(s => { if (s.k === 'say') return ++n <= MOST_MESSAGES; if (n < MOST_MESSAGES) { if (s.k === 'open') open++; else if (s.k === 'end') open--; return true; } return s.k === 'end' && open-- > 0; }); }
  for (const w of g.who) w.name = short(w.name, LONG, p); for (const s of g.steps) if ('text' in s) s.text = short(s.text, LONG, p); if (g.title) g.title = short(g.title, LONG, p);
}

const SHAPES: Record<string, MNode['shape']> = { box: 'box', round: 'box', circle: 'circle', diamond: 'diamond', slant: 'slant', database: 'server' };
const words = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const unknown = (c: string, p: Plan) => { const n = say('This colour is not known: {colour}', { colour: c.slice(0, 40) }); if (p.notes.length < 20 && !p.notes.includes(n)) p.notes.push(n); };
/** The colours that a Mermaid text gives its boxes and groups. */
function styled(g: MGraph, p: Plan) {
  for (const x of [...g.nodes, ...(g.parts ?? [])]) if (x.look) {
    const m: Look = { id: x.id }; for (const [from, to] of [['fill', 'fill'], ['stroke', 'color'], ['color', 'words']] as const) { const c = x.look[from]; if (!c) continue; const h = hexOf(c); if (!h) unknown(c, p); else if (h !== 'none' || to === 'fill') m[to] = h; }
    p.marks.set(x.id, m);
  }
}
/** The host's own beginning of every id, in letters an id may have. */
const prefixOf = (s: string) => { const all = s.replace(/[^A-Za-z0-9_-]+/g, '-'), c = all.length > 60 ? `${all.slice(0, 46)}${longHash(s)}` : all; return /^[A-Za-z]/.test(c) ? c : `d${c}`; };
/** Boxes and links given as data, as the flowchart the layout reads. */
function graphOf(d: DrawInput, p: Plan): MGraph {
  if (!d || typeof d !== 'object' || !Array.isArray(d.boxes) || !d.boxes.length) throw new Error(say('There are no boxes to draw.'));
  const g: MGraph = { dir: d.direction === 'right' ? 'LR' : 'TD', nodes: [], edges: [], left: new Left() }, at = new Map<string, string>(), groups = new Map<string, string>(), twice: string[] = [], lost: string[] = [];
  /* (a value that is not one of those there are is told, and the usual one is used; fields of the host's own are its business) */
  const odd = (what: string, v: unknown, ok: boolean) => { if (v !== undefined && v !== null && !ok) p.odd.add(`${what}: ${String(typeof v === 'object' ? typeof v : v).slice(0, 30)}`); };
  const text = (v: unknown) => typeof v === 'string' || typeof v === 'number', yes = (v: unknown) => typeof v === 'boolean';
  odd('links', d.links, Array.isArray(d.links)); odd('title', d.title, text(d.title));
  p.free = !d.direction; p.title = words(d.title).trim() || undefined; if (p.title) p.title = short(p.title, LONG, p);
  d.boxes.forEach((b, i) => {
    const id = words(b?.id); if (!id) throw new Error(say('Box {n} has no id.', { n: i + 1 }));
    if (at.has(id)) { twice.push(id); return; }
    const own = `b${i}`, known = b.color ? hexOf(words(b.color)) : null, color = known === 'none' ? null : known, label = words(b.label) || id; at.set(id, own);
    odd('shape', b.shape, typeof b.shape === 'string' && Object.hasOwn(SHAPES, b.shape)); odd('guess', b.guess, yes(b.guess)); odd('label', b.label, text(b.label)); odd('group', b.group, text(b.group));
    if (b.color && !color) unknown(words(b.color), p);
    const group = words(b.group).trim(); if (group && !groups.has(group)) { groups.set(group, `g${groups.size}`); p.marks.set(groups.get(group)!, { id: group }); }
    p.marks.set(own, { id, ...(b.guess === true ? { guess: true } : {}), ...(b.shape === 'round' ? { round: true } : {}), ...(color ? { color } : {}) });
    g.nodes.push({ id: own, label, shape: (b.shape && Object.hasOwn(SHAPES, b.shape) ? SHAPES[b.shape] : undefined) ?? 'box', ...(group ? { in: groups.get(group) } : {}) });
  });
  if (groups.size) g.parts = [...groups].map(([title, id]) => ({ id, title }));
  (Array.isArray(d.links) ? d.links : []).forEach((l, i) => {
    const from = words(l?.from), to = words(l?.to); if (!from || !to) throw new Error(say('Link {n} does not say which boxes it joins.', { n: i + 1 }));
    odd('arrow', l.arrow, l.arrow === 'to' || l.arrow === 'both' || l.arrow === 'none'); odd('guess', l.guess, yes(l.guess)); odd('label', l.label, text(l.label));
    const a = at.get(from), b = at.get(to); if (!a || !b) { lost.push(`${from} → ${to}`); return; }
    g.edges.push({ a, b, ...(words(l.label) ? { label: words(l.label) } : {}), dash: l.guess === true ? 'dash' : '', arrow: l.arrow === 'none' ? '' : l.arrow === 'both' ? 'both' : 'to' }); p.ids.push(words(l.id) || undefined);
  });
  if (twice.length) p.notes.push(say(twice.length === 1 ? '{n} box has the same id as another and is left out: {ids}' : '{n} boxes have the same id as another and are left out: {ids}', { n: twice.length, ids: few(twice) }));
  if (lost.length) p.notes.push(say(lost.length === 1 ? '{n} link goes to a box that is not there and is left out: {ids}' : '{n} links go to boxes that are not there and are left out: {ids}', { n: lost.length, ids: few(lost) }));
  return g;
}
/** Words broken into lines, and the size, that go well inside a circle or between slanting sides. */
function shaped(n: MNode, p: Plan) {
  const s = n.label, wide = (l: string[]) => Math.max(...l.map(x => textWidth(x, 11)));
  if (n.shape === 'circle') n.label = inCircle(s);
  else if (n.shape === 'slant') { if (!s.includes('\n') && wide([s]) < 190) n.wide = wide([s]) * 1.06 + 38; }
  else if (n.shape === 'diamond') {
    let least = Infinity;
    for (let w = 40; w <= 300; w += 10) { const l = cut(s, w, w, 11), one = l.length === 1, W = one ? (wide(l) + 12) / 0.74 : (wide(l) + 8) * 2, H = one ? 48 : l.length * 14.3 * 2 + 4; if (W + H * 2 < least) { least = W + H * 2; n.label = l.join('\n'); n.wide = Math.max(84, W); n.high = H; } if (one) break; }
  }
  if (n.label !== s) p.said.set(n.id, s);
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
/** The colour, moved towards black or white until it stands out from what is behind it. */
function seen(c: string, behind: string, least: number): string {
  const to = lum(behind) > 0.18 ? 0 : 255; let v = rgb(c);
  for (let k = 0; k < 40 && contrast(c, behind) < least; k++) { v = v.map(x => x + (to - x) * 0.08); c = `#${v.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}`.toUpperCase(); }
  return contrast(c, behind) < least ? (to ? '#FFFFFF' : '#000000') : c;
}
/** What a drawing stands on, and what the app's own drawing colours become there. */
export interface Colours { ground: string; of: Record<string, string> }
/** The drawing in the colours of its ground: words at a contrast of 4.5 to 1 or more, links and boxes 3 to 1. */
function painted({ prims, looks }: Laid, theme: 'light' | 'dark', backs: Map<string, string>, colours: Colours = { ground: GROUND[theme], of: theme === 'dark' ? DARK : {} }): Prim[] {
  const { ground } = colours, ink = colours.of['#16181D'] ?? '#16181D', filled: { x: number; y: number; w: number; h: number; c: string }[] = [], groups = new Set<string>(), as = (c: string) => colours.of[c.toUpperCase()] ?? c, done = new Map<string, string>();
  const on = (c: string, behind: string, least: number) => { const k = `${c}${behind}${least}`; let v = done.get(k); if (!v) done.set(k, v = seen(as(c), behind, least)); return v; };
  /* (a group's own fill is kept pale enough, or dark enough, for the links and words that stand on it) */
  const pale = (c: string) => paleOn(c, ground, ink);
  const texts = new Set(prims.flatMap(q => (q.t === 'text' ? [q.id] : []))); for (const q of prims) if (q.t === 'rect' && looks.has(q.id) && !texts.has(q.id)) groups.add(q.id);
  let id = '', behind = ground, own = false;
  return prims.map(p => {
    const m = looks.get(p.id); if (p.id !== id) { id = p.id; behind = ground; own = false; }
    if (p.t === 'text') {
      if (behind === ground && !own) { for (const f of filled) if (p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h) behind = f.c; own = true; if (behind !== ground) backs.set(p.id, behind); }
      return { ...p, color: m?.words && m.words !== 'none' ? seen(m.words, behind, 4.5) : m?.fill && m.fill !== 'none' ? (contrast('#16181D', behind) >= contrast('#FFFFFF', behind) ? '#16181D' : '#FFFFFF') : on(p.color, behind, 4.5) };
    }
    if (p.t !== 'rect' && p.t !== 'ellipse' && p.t !== 'poly') return p;
    /* (a thin bar, the line down from someone, is a line although it is drawn as a filled box; it and frames stay quiet) */
    const line = p.t === 'rect' && p.w <= 2, fill = p.fill ? (line ? on(p.fill, ground, 1.6) : m?.fill ? (groups.has(p.id) ? pale(p.fill) : p.fill) : as(p.fill)) : p.fill; if (fill && !line) { behind = fill; own = true; if (groups.has(p.id) && p.t === 'rect') filled.push({ x: p.x, y: p.y, w: p.w, h: p.h, c: fill }); }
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
  const parts: Drawn['parts'] = [], taken = new Set<string>(), again = new Map<string, number>(), boxes = new Map<string, string>(), titles = new Map<string, string>(), groups = new Set(p.flow?.parts?.map(q => q.id)); let links = 0;
  const own = (id: string | undefined) => (id === undefined ? undefined : p.marks.get(id)?.id ?? id);
  const plainly = (s: string) => { const l = s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, ''); return l === s && l.length <= 40 ? l : `${l.slice(0, 32)}${l ? '-' : ''}${hashOf(s)}`; };
  const name: Namer = (_prefix, s: Stands) => {
    /* (a group that has no name in the input has no id there either) */
    const of = s.part === 'link' && p.flow ? p.ids[links++] : s.of !== undefined && groups.has(s.of) && /^subgraph \d+$/.test(s.of) ? undefined : own(s.of);
    const base = [p.prefix, s.part, s.piece, ...(s.part === 'link' && of !== undefined ? [of] : [s.of !== undefined ? own(s.of) : undefined, own(s.from), own(s.to)]).filter(x => x !== undefined).map(x => plainly(x!))].filter(Boolean).join('_');
    let id = base, k = again.get(base) ?? 1; while (taken.has(id)) id = `${base}__${++k}`; again.set(base, k); taken.add(id);
    if ((s.part === 'box' || s.part === 'group') && s.of !== undefined && !s.piece) boxes.set(s.of, id); if (s.part === 'label' && s.of !== undefined && boxes.has(s.of)) titles.set(id, boxes.get(s.of)!);
    parts.push({ id, kind: s.part, name: line((s.of !== undefined ? p.said.get(s.of) : undefined) ?? s.name), ...(of !== undefined ? { of } : {}), ...(s.piece === 'line' || s.piece === 'busy' ? { piece: s.piece } : {}), ...(s.from !== undefined ? { from: s.from } : {}), ...(s.to !== undefined ? { to: s.to } : {}) });
    return id;
  };
  return { parts, name, boxes, titles, finish: () => parts.forEach(q => { if (q.from !== undefined) q.from = boxes.get(q.from) ?? q.from; if (q.to !== undefined) q.to = boxes.get(q.to) ?? q.to; }) };
}

/** In a sequence: a message ends at the edge of the bar of someone who is busy, not under it. */
function toBars(prims: Prim[], page: DPage, parts: Drawn['parts']): Prim[] {
  const kind = new Map(parts.map(q => [q.id, q.kind])), busy = page.boxes.filter(b => b.w === 9 && kind.get(b.id) === 'box'); if (!busy.length) return prims;
  return prims.map(q => {
    if (q.t !== 'poly' || kind.get(q.id) !== 'link') return q;
    const pts = q.pts.map(z => ({ ...z })), last = pts.length - 1, to = (i: number, side: number) => { for (const b of busy) if (pts[i].y >= b.y - b.h / 2 - 1 && pts[i].y <= b.y + b.h / 2 + 1 && Math.abs(b.x - pts[i].x) <= 9 && (b.x + side * 5 - pts[i].x) * side > 0) pts[i].x = b.x + side * 5; };
    const right = last === 1 ? pts[1].x > pts[0].x : null; to(0, right === false ? -1 : 1); to(last, right ? -1 : 1);
    return { ...q, pts };
  });
}
/** In a flowchart: links and their words where neat() found room for them, and filled groups behind everything. */
function neatly(prims: Prim[], page: DPage, n: Neat): Prim[] {
  const frames = new Set(page.boxes.filter(b => b.fill === 'none' && !b.text).map(b => b.id)), out = prims.filter(q => frames.has(q.id));
  for (const q of prims) {
    if (frames.has(q.id)) continue;
    const pts = n.routes.get(q.id), w = n.words.get(q.id);
    if (q.t === 'poly' && pts) { out.push({ ...q, pts }); if (w) for (const [i, s] of w.lines.entries()) out.push({ t: 'text', id: q.id, x: w.x, y: w.y + i * 12.5, s, size: 10, color: '#3F4652', anchor: 'middle' }); } else if (q.t !== 'text' || !w) out.push(q);
  }
  return out;
}

interface Laid { prims: Prim[]; box: { x: number; y: number; w: number; h: number }; parts: Drawn['parts']; /** by the id of the item in the drawing */ looks: Map<string, Look>; /** links were left running through boxes */ loose?: boolean }
const space = (prims: Prim[]) => boundsOf(prims, (s, size, bold) => textWidth(s, size, !!bold) * 1.04)!;
/** Laid out by the app's own layout, a flowchart in the direction asked for. When links or words are still in each other's
 *  way there, it is laid out again with wider groups and more room, a few times at most. */
function laid(p: Plan, dir?: MGraph['dir']): Laid {
  if (p.seq) return once(p).laid;
  let g: MGraph = { ...p.flow!, ...(dir ? { dir } : {}) }, best: ReturnType<typeof once> | null = null, least = Infinity, first = 0; const few = g.nodes.length <= 150 && g.edges.length <= 300;
  if (p.free !== undefined) g = inRows(g);
  for (let k = 0; k < (few && g.edges.length <= 100 ? 3 : g.nodes.length <= 300 ? 2 : 1); k++) {
    const now = once(p, g); const area = now.laid.box.w * now.laid.box.h, bad = now.faults + 1.5 * Math.log2(area / (first ||= area)); if (bad < least) { best = now; least = bad; } if (now.faults < 1 + g.nodes.length / 40) break;
    const tight = new Set(now.crossed); if (!few && !tight.size) break;
    g = { ...g, roomy: now.faults > tight.size * 2 || k > 1 ? (g.roomy ?? 1) * 1.3 : g.roomy, parts: g.parts?.map(q => (tight.has(q.id) ? { ...q, wide: Math.max(now.wide.get(q.id)! + 40, 2 * textWidth(q.title, 11) + 50) } : q)) };
  }
  return best!.laid;
}
function once(p: Plan, g?: MGraph): { laid: Laid; faults: number; crossed: string[]; wide: Map<string, number> } {
  const { parts, name, finish, boxes, titles } = naming(p), page: DPage = p.seq ? sequenceClip(p.seq, 0, 0, undefined, name).page : mermaidClip(g!, 0, 0, undefined, name).page;
  finish();
  const looks = new Map([...p.marks].flatMap(([own, m]) => { const id = boxes.get(own); return id ? [[id, m]] : []; })), n = p.seq ? null : neat(page, titles);
  /* (the grounds of a sequence's parts) */
  if (p.seq) for (const b of page.boxes) if (b.back && b.fill) looks.set(b.id, { id: '', fill: b.fill });
  for (const b of page.boxes) { const c = looks.get(b.id)?.color; if (c) b.color = c; }
  const drawn = () => { const l = toPrims(page).filter(q => q.t !== 'text' || q.s); return n ? neatly(l, page, n) : toBars(l, page, parts); };
  if (p.heading) {
    const { x, y, w } = space(drawn()), l = cut(p.title!, Math.max(260, w - 16), undefined, 15), wide = Math.max(...l.map(s => textWidth(s, 15)));
    page.texts.push({ id: name('DT:', { part: 'label', piece: 'title', name: p.title! }), text: l.join('\n'), x: x + w / 2 - wide / 2, y: y - 4 - (l.length - 1) * 19.5, size: 15, b: true });
  }
  const prims = drawn().map((q): Prim => {
    const m = looks.get(q.id); if (q.t === 'text' && RTL.test(q.s)) return { ...q, s: `\u2068${q.s}\u2069` };
    if (!m || (q.t !== 'rect' && q.t !== 'ellipse' && q.t !== 'poly')) return q;
    return { ...q, ...(m.fill ? { fill: m.fill === 'none' ? undefined : m.fill } : {}), ...(m.guess ? { dash: 'dash' as const } : {}), ...(m.round && q.t === 'rect' ? { r: Math.min(16, q.h / 2.2) } : {}) } as Prim;
  });
  for (const [title, f] of titles) { const m = looks.get(f); if (m?.words) looks.set(title, { id: '', words: m.words }); }
  const back = new Map([...boxes].map(([own, id]) => [id, own])), size = new Map(page.boxes.map(b => [b.id, b.w]));
  return { laid: { prims, box: space(prims), parts, looks, ...(n?.loose ? { loose: true } : {}) }, faults: n?.faults ?? 0, crossed: (n?.crossed ?? []).map(id => back.get(id)!), wide: new Map((n?.crossed ?? []).map(id => [back.get(id)!, size.get(id)!])) };
}

/** The diagram laid out and coloured but not yet drawn, for a host with a pen of its own (Visual Notes): `size` is how large
 *  its words should be, `width` the room there is. It runs the way asked for, or from left to right, unless its words
 *  would be much smaller so than the other way round. `scale` is what to draw it at. */
export function inkedDiagram(p: Plan, o: { width: number; size: number; colours: Colours }): { prims: Prim[]; box: Laid['box']; scale: number; kinds: Map<string, string> } {
  const full = o.size / 11, scaleOf = (l: Laid) => Math.min(full, o.width / l.box.w), first = p.seq ? undefined : p.free ? 'LR' : p.flow!.dir;
  /* (a page of notes is narrow: less space between the boxes than on a page of its own) */
  if (p.flow) p.flow = { ...p.flow, roomy: 0.6 };
  let best = laid(p, first), scale = scaleOf(best);
  if (first && scale < full * 0.8) { const other = laid(p, first === 'LR' || first === 'RL' ? 'TD' : 'LR'), s = scaleOf(other); if (s > scale * 1.15) { best = other; scale = s; } }
  return { prims: painted(best, 'light', new Map(), o.colours), box: best.box, scale, kinds: new Map(best.parts.map(q => [q.id, q.kind])) };
}

/** The picture. Larger than the space given only when its words could not be read otherwise, and then it says so. */
export function drawDiagram(p: Plan, o: DrawOptions): Drawn {
  const least = o.minText ?? 12, theme = o.theme === 'dark' ? 'dark' : 'light';
  const sized = (l: Laid) => { const small = l.prims.reduce((n, q) => (q.t === 'text' ? Math.min(n, q.size) : n), 15), need = least / small, room = Math.min((o.width ?? Infinity) / l.box.w, (o.height ?? Infinity) / l.box.h); return { need, room, fits: room >= need }; };
  let best = laid(p), z = sized(best);
  if (!z.fits && p.free) { const other = laid(p, 'LR'), y = sized(other); if (y.room / y.need > z.room / z.need) { best = other; z = y; } }
  const k = z.fits ? Math.min(z.room, Math.max(1, z.need)) : z.need, { x, y, w, h } = best.box, n1 = (v: number) => +v.toFixed(1), W = Math.max(1, Math.floor(w * k)), H = Math.max(1, Math.floor(h * k)), notes = [...p.notes];
  if (!z.fits) notes.push(say('It does not fit in the space given with words that can be read, so it is larger: {w} × {h}.', { w: W, h: H }));
  if (best.loose) notes.push(say('There are so many links that some may run through boxes.'));
  if (Math.max(W, H) > HUGE) notes.push(say('It is very large, {w} × {h}, and some programs show no picture larger than {most}: draw fewer boxes (maxBoxes) or draw it in parts.', { w: W, h: H, most: HUGE }));
  const ground = GROUND[theme], named = new Map(best.parts.map(q => [q.id, q.name])), backs = new Map<string, string>(), prims = painted(best, theme, backs); let body = '';
  for (let i = 0; i < prims.length;) {
    let j = i; while (j < prims.length && prims[j].id === prims[i].id) j++;
    const own = prims.slice(i, j), whole = own.some(q => q.t === 'text' && q.s.replace(/\u2069$/, '').endsWith('…')) ? named.get(prims[i].id) : '';
    /* (words beside a line stand out from what runs under them; words cut short are told in full when pointed at) */
    const halo = own.some(q => q.t === 'text') && !own.some(q => q.t !== 'text' && 'fill' in q && q.fill) ? ` stroke="${backs.get(prims[i].id) ?? ground}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"` : '';
    body += `<g id="${esc(prims[i].id)}"${halo}>${whole ? `<title>${esc(whole)}</title>` : ''}${clean(toSvg(own)).replace(/ data-id="[^"]*"/g, '')}</g>`; i = j;
  }
  const family = familyOf(o.font?.family ?? '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" role="img" viewBox="${n1(x)} ${n1(y)} ${n1(w)} ${n1(h)}" width="${W}" height="${H}" font-family="${esc(family || FONT)}"><title>${esc(line(p.title || t('Diagram')))}</title><rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${ground}"/>${body}</svg>`;
  return { svg, width: W, height: H, parts: best.parts, notes };
}
