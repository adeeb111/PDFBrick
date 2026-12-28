// Mermaid sequence diagrams ("sequenceDiagram") into a TopoDraw drawing: who takes part stands in a row, a line runs down
// from each, and every message is a link between two of those lines, in order from top to bottom. A line of the text that
// is not understood is named, never passed over.
import { paleOn, uid, type Namer, type Stands } from './base';
import type { DBox, DPage } from './model';
import { textWidth } from './measure';
import type { Clip } from './features';
import { FRONT, unquote } from './mermaid';
import { Left, themed } from './left';
import { hexOf, namedColour } from '../formats/colour-names';
import { t } from '../i18n/say';

export interface SWho { id: string; name: string; group?: number; /** a database, drawn as one */ store?: boolean }
type SStep = { k: 'say'; a: string; b: string; text: string; dash: boolean; arrow: '' | 'to' | 'from' | 'both'; lost?: boolean } | { k: 'note'; at: string[]; side: 'left' | 'right' | 'over'; text: string }
  | { k: 'on' | 'off'; who: string } | { k: 'open'; what: string; text: string; tint?: string } | { k: 'else'; text: string } | { k: 'end' }
  /** messages are numbered from here (from: the next number, by: the step), or no longer */ | { k: 'num'; on: boolean; from?: number; by?: number };
/** tints: the groups' own grounds, by their place. about: its title for screen readers. left: what is not drawn. */
export interface SGraph { who: SWho[]; steps: SStep[]; groups: string[]; tints: (string | undefined)[]; title?: string; about?: string; left: Left }

/* (the settings before it, %%{init: …}%%, and those of one taking part, @{ … }, may take several lines) */
const SETUP = /%%\{[\s\S]*?\}%%/g, HEAD = /^\s*(?:%%[^\n]*\n\s*)*sequenceDiagram\b/i, bare = (s: string) => s.replace(FRONT, '').replace(SETUP, '').replace(/^([^\S\n]*(?:create\s+)?(?:participant|actor)\b(?:[^\n@]|@(?!\{))*@\{)([^}]*)(?=\})/gim, (_m, a: string, b: string) => a + b.replace(/\s+/g, ' '));
export const looksLikeSequence = (s: string) => HEAD.test(bare(s));
/* who, how, to whom, and the words. The () of a "central connection" stands beside the arrow; /|- \|- //- and \\- are
   half arrows with their head at the start. (No > in the second name: in "app-xml->>B" the -x is part of a name.) */
const ARROW = /^(.+?)\s*(?:\(\))?\s*(<<-{1,2}>>|-{1,2}(?:>>|>|[xX]|\)|\|[\\/]|\\\\|\/\/)|(?:[\\/]\||\/\/|\\\\)-{1,2})\s*(?:([+-])|\(\))?\s*([^<>:]+?)\s*(?::\s*(.*))?$/u;
const OPEN = /^(loop|alt|opt|par_over|par|critical|break|rect)\b\s*(.*)$/i, WORDS = /^(?:(?:participant|actor|create|destroy|activate|deactivate|loop|alt|opt|par_over|par|critical|break|rect|else|and|option|box|title)\s|note\s+(?:left of|right of|over)\s|autonumber\b|end$)/i;
/** The statements of a line (a very long gap in it is one space: reading it would take minutes): a ; ends one where another follows it ("A->>B: this; or that" is one, and so is "#9829;"). */
const statements = (line: string): string[] => line.replace(/\s{20,}/g, ' ').split(/(?<![#&]\w+);/).reduce<string[]>((l, x) => { const y = x.trim(), m = ARROW.exec(y); if (l.length && !/^sequenceDiagram$/i.test(l[l.length - 1]) && y && !WORDS.test(y) && m?.[5] === undefined) l[l.length - 1] += `;${x}`; else l.push(y); return l; }, []);

/** Reads a Mermaid sequence diagram. Throws a plain message for a line it does not understand. */
export function parseSequence(src: string): SGraph {
  const g: SGraph = { who: [], steps: [], groups: [], tints: [], left: new Left() }, by = new Map<string, SWho>(), wrap = (s: string) => unquote(s.replace(/^\s*(?:no)?wrap:\s*/i, ''));
  const title = /^\s*---[ \t]*\r?\n[\s\S]*?^title:\s*(.+)$/m.exec(FRONT.exec(src)?.[0] ?? '')?.[1]; if (title) g.title = unquote(title);
  const who = (id: string, name?: string) => { let w = by.get(id); if (!w) { w = { id, name: name ?? id, ...(group ? { group } : {}) }; by.set(id, w); g.who.push(w); } else if (name) w.name = name; return w; };
  /* a ground of its own (rect rgb(…), box blue …), as it looks on white */
  const tint = (c: string) => { const h = c && hexOf(c); if (h === null) g.left.add('tint', c); return h && h !== 'none' ? h : undefined; };
  if (themed(FRONT.exec(src)?.[0] ?? '', src)) g.left.add('theme');
  const stack: string[] = []; let group = 0, skip = false, begun = false;
  for (const raw of bare(src).split(/\r?\n/).flatMap(l => (/^\s*%%/.test(l) ? [] : statements(l)))) {
    if (skip) { if (/\}/.test(raw)) skip = false; continue; }
    const row = raw.replace(/(?<![#&]\w+);+$/, '').trim(); if (!row) continue;
    if (!begun) { begun = true; const rest = row.replace(/^sequenceDiagram\b[\s:]*/i, ''); if (rest === row) throw new Error(t('This is not a Mermaid sequence diagram.')); if (!rest) continue; }
    let m: RegExpExecArray | null; const line = row.replace(/^sequenceDiagram\b[\s:]*/i, '');
    if (/^accDescr\s*[:{]/i.test(line)) g.left.add('about');
    if (/^accDescr\s*\{/i.test(line)) { skip = !/\}/.test(line); continue; }
    if ((m = /^accTitle\s*:\s*(.+)$/i.exec(line))) { g.about = unquote(m[1]); continue; }
    if (/^(?:acc(?:Title|Descr)\s*:|(?:links?|properties|details)\s+[^/\\+()<>:,;\s-])/i.test(line)) { if (!/^acc/i.test(line)) g.left.add('web'); continue; }
    if ((m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { g.title = unquote(m[1]); continue; }
    if ((m = /^autonumber\b\s*(off\b)?\s*(\d*\.?\d+)?\s*(\d*\.?\d+)?/i.exec(line))) { g.steps.push({ k: 'num', on: !m[1], ...(m[2] ? { from: Number(m[2]), by: Number(m[3] ?? 1) } : {}) }); continue; }
    if ((m = /^(?:create\s+)?(participant|actor)\s+(.+?)(?:\s*@\{(.*)\})?(?:\s+as\s+(.+))?$/i.exec(line))) { const as = m[4] ?? /["'\s,]?alias["']?\s*:\s*("[^"]*"|'[^']*'|[^,]+)/i.exec(m[3] ?? '')?.[1].replace(/^'(.*)'$/, '$1'); const w = who(m[2].trim(), as ? unquote(as) : undefined), type = /["'\s,]?type["']?\s*:\s*["']?(\w+)/i.exec(m[3] ?? '')?.[1].toLowerCase() ?? m[1].toLowerCase(); if (type === 'database') w.store = true; else if (type !== 'participant') g.left.add('who'); if (/^create\s/i.test(line)) g.left.add('born'); continue; }
    if (/^destroy\s+/i.test(line)) { g.left.add('born'); continue; }
    if ((m = /^box\b\s*(.*)$/i.exec(line))) { const c = /^(?:(?:rgb|hsl)a?\([^)]*\)|[a-z]+)(?=\s|$)/i.exec(m[1])?.[0] ?? ''; const own = /\(|^transparent$/i.test(c) || namedColour(c); g.groups.push(unquote(own ? m[1].slice(c.length) : m[1])); g.tints.push(own ? tint(c) : undefined); group = g.groups.length; stack.push('box'); continue; }
    if ((m = OPEN.exec(line))) { const what = m[1].toLowerCase().replace('par_over', 'par'); stack.push(what); const ground = what === 'rect' ? tint(m[2].trim()) : undefined; g.steps.push({ k: 'open', what, text: what === 'rect' ? '' : wrap(m[2]), ...(ground ? { tint: ground } : {}) }); continue; }
    if ((m = /^(else|and|option)\b\s*(.*)$/i.exec(line))) { if (!stack.length) throw new Error(t('Not understood: {line}', { line: line.slice(0, 80) })); g.steps.push({ k: 'else', text: wrap(m[2]) }); continue; }
    if (/^end$/i.test(line)) { const o = stack.pop(); if (!o) throw new Error(t('Not understood: {line}', { line })); if (o === 'box') group = 0; else g.steps.push({ k: 'end' }); continue; }
    if ((m = /^(activate|deactivate)\s+(.+)$/i.exec(line))) { g.steps.push({ k: m[1].toLowerCase() === 'activate' ? 'on' : 'off', who: who(m[2].trim()).id }); continue; }
    if ((m = /^note\s+(left of|right of|over)\s+([^:]+):\s*(.*)$/i.exec(line))) { const at = m[2].split(',').map(s => who(s.trim()).id); g.steps.push({ k: 'note', at, side: m[1].toLowerCase().split(' ')[0] as 'over', text: wrap(m[3]) }); continue; }
    if ((m = ARROW.exec(line))) {
      const a = who(m[1].trim()).id, b = who(m[4].trim()).id, s = m[2].toLowerCase();
      g.steps.push({ k: 'say', a, b, text: wrap(m[5] ?? ''), dash: s.includes('--'), arrow: s.startsWith('<<') ? 'both' : !s.startsWith('-') ? 'from' : /^-{1,2}>$/.test(s) ? '' : 'to', ...(s.endsWith('x') ? { lost: true } : {}) });
      if (m[3] === '+') g.steps.push({ k: 'on', who: b }); if (m[3] === '-') g.steps.push({ k: 'off', who: a });
      continue;
    }
    throw new Error(t('Not understood: {line}', { line: line.slice(0, 80) }));
  }
  if (!g.who.length) throw new Error(t('This sequence diagram has nobody in it.'));
  while (stack.length) if (stack.pop() !== 'box') g.steps.push({ k: 'end' });
  return g;
}

const FS = 12, ROW = 15, GREY = '#8E95A1', LIFE = '#C2C8D0', INK = '#16181D';
/* (letters as they are read: an emoji or a letter with its marks stays whole) */
const letters = (s: string) => (typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment) : [...s]);
/** The words in lines of `w`; one longer than `most` (an address, a sentence written without spaces) is broken there. */
export const cut = (s: string, w: number, most = w, size = FS): string[] => s.split('\n').flatMap(p => {
  const out: string[] = []; let now = '';
  for (const x of p.split(/\s+/)) {
    const y = now ? `${now} ${x}` : x; if (textWidth(y, size) <= w) { now = y; continue; }
    if (textWidth(x, size) <= most) { if (now) out.push(now); now = x; continue; }
    if (now) now += ' '; for (const c of letters(x)) { if (now && textWidth(now + c, size) > most) { out.push(now.trimEnd()); now = c; } else now += c; }
  }
  out.push(now); return out;
});

/** Places it round (cx, cy). `name` gives the items their ids. */
export function sequenceClip(g: SGraph, cx: number, cy: number, color = '#1F5FD6', name: Namer = uid): Clip {
  const p: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] }, n = g.who.length, at = new Map(g.who.map((w, i) => [w.id, i]));
  const names = g.who.map(w => cut(w.name, 130, 230)), wide = names.map(l => Math.max(72, ...l.map(s => textWidth(s, FS) + 26))), counted = g.steps.some(s => s.k === 'num' && s.on) ? 28 : 0, high = Math.max(...names.map(l => l.length * ROW + 18));
  /* room between two neighbours for their names, what they say to each other and their notes */
  const gap = Array.from({ length: Math.max(0, n - 1) }, (_, i) => Math.max(110, (wide[i] + wide[i + 1]) / 2 + 24)), MOST = 230;
  for (const s of g.steps) {
    if (s.k === 'say') { const i = Math.min(at.get(s.a)!, at.get(s.b)!), j = Math.max(at.get(s.a)!, at.get(s.b)!), need = Math.min(MOST, Math.max(...cut(s.text, MOST).map(x => textWidth(x, FS)))) + 40 + counted; if (i === j) { if (i < n - 1) gap[i] = Math.max(gap[i], need + 30); } else for (let k = i; k < j; k++) gap[k] = Math.max(gap[k], need / (j - i)); }
    if (s.k === 'note' && s.side !== 'over') { const i = at.get(s.at[0])!, k = s.side === 'right' ? i : i - 1; if (k >= 0 && k < n - 1) gap[k] = Math.max(gap[k], 190); }
  }
  const x: number[] = [0]; for (let i = 1; i < n; i++) x.push(x[i - 1] + gap[i - 1]);
  /* a group's frame, and its name in as many lines as fit in it */
  const teams = g.groups.flatMap((name, i) => { const l = g.who.flatMap((w, k) => (w.group === i + 1 ? [k] : [])); if (!l.length) return []; const a = Math.min(...l), b = Math.max(...l), L = x[a] - wide[a] / 2 - 10, R = x[b] + wide[b] / 2 + 10; return [{ L, R, tint: g.tints[i], name: name ? cut(name, R - L - 16, undefined, 11) : [] }]; });
  const grouped = teams.length ? 11 + ROW * Math.max(1, ...teams.map(q => q.name.length)) : 0, top = grouped + (g.title ? 30 : 0), life0 = top + high; let y = life0 + 20;
  const says: { a: string; b: string; y: number; s: SStep & { k: 'say' }; no?: number }[] = [], notes: DBox[] = [], active: { who: string; y1: number; y2: number; deep: number }[] = [], on = new Map<string, { y: number; deep: number }[]>();
  const frames: { what: string; text: string; tint?: string; y1: number; y2: number; l: number; r: number; cuts: { y: number; text: string }[] }[] = [], open: typeof frames = [];
  let no = 1, by = 1, count = false, last = y;
  /* how far to the left and right each part of the text (loop, alt…) reaches: its people, notes and what one says to oneself */
  const reach = new Map<SStep, { l: number; r: number }>(), inside: { l: number; r: number }[] = [];
  const far = (l: number, r: number) => { for (const f of inside) { f.l = Math.min(f.l, l); f.r = Math.max(f.r, r); } };
  const noteAt = (s: SStep & { k: 'note' }) => { const ids = s.at.map(q => at.get(q)!), i = Math.min(...ids), j = Math.max(...ids), over = s.side === 'over', w = over ? Math.max(130, x[j] - x[i] + (i === j ? 0 : 60), i === j ? Math.min(200, textWidth(s.text, FS) + 24) : 0) : 160; return { w, x: over ? (x[i] + x[j]) / 2 : s.side === 'right' ? x[i] + 14 + w / 2 : x[i] - 14 - w / 2 }; };
  for (const s of g.steps) {
    if (s.k === 'open') { const f = { l: Infinity, r: -Infinity }; reach.set(s, f); inside.push(f); }
    else if (s.k === 'end') { const f = inside.pop(); if (f && f.r > f.l) far(f.l - 7, f.r + 7); }
    else if (s.k === 'note') { const q = noteAt(s); far(q.x - q.w / 2 - 8, q.x + q.w / 2 + 8); }
    else if (s.k === 'say') { const i = at.get(s.a)!, j = at.get(s.b)!; far(Math.min(x[i], x[j]) - 46, Math.max(x[i], x[j]) + 46); if (i === j) far(x[i], x[i] + 18 + Math.max(36, ...cut(s.text, MOST).map(q => textWidth(q, FS))) + counted); }
  }
  for (const f of reach.values()) if (f.r < f.l) { f.l = x[0] - 46; f.r = x[n - 1] + 46; }
  for (const s of g.steps) {
    if (s.k === 'say') { const l = cut(s.text, Math.max(MOST, Math.abs(x[at.get(s.a)!] - x[at.get(s.b)!]) - 30)), h = s.text || count ? l.length * ROW : 0; y += h + 8; says.push({ a: s.a, b: s.b, y, s: { ...s, text: l.join('\n') }, ...(count ? { no } : {}) }); no = Math.round((no + by) * 100) / 100; last = y; y += s.a === s.b ? 30 : 14; }
    else if (s.k === 'note') {
      const q = noteAt(s), l = cut(s.text, q.w - 20), h = l.length * ROW + 12;
      notes.push({ id: name('DB:', { part: 'label', piece: 'note', name: s.text }), text: l.join('\n'), shape: 'box', x: q.x, y: y + 4 + h / 2, w: q.w, h, color: '#B7791F', fill: '#FFF7DB', fs: 11 }); y += h + 16; last = y - 12;
    } else if (s.k === 'num') { count = s.on; no = s.from ?? no; by = s.by ?? by; }
    else if (s.k === 'on') { const l = on.get(s.who) ?? []; l.push({ y: last, deep: l.length }); on.set(s.who, l); }
    else if (s.k === 'off') { const o = on.get(s.who)?.pop(); if (o) active.push({ who: s.who, y1: o.y, y2: Math.max(last, o.y + 12), deep: o.deep }); }
    else if (s.k === 'open') { const q = reach.get(s)!, tag = s.what === 'rect' ? 0 : textWidth(s.what, 11) + 30, l = s.text ? cut(`[${s.text}]`, Math.max(60, q.r - q.l - tag), undefined, 11) : [], f = { what: s.what, text: l.join('\n'), tint: s.tint, y1: y, y2: y, ...q, cuts: [] as { y: number; text: string }[] }; frames.push(f); open.push(f); y += s.what === 'rect' ? 6 : 24 + Math.max(0, l.length - 1) * ROW; }
    else if (s.k === 'else') { const f = open[open.length - 1]; if (f) { const l = s.text ? cut(`[${s.text}]`, Math.max(60, f.r - f.l - 16), undefined, 11) : []; y += 4; f.cuts.push({ y, text: l.join('\n') }); y += 18 + Math.max(0, l.length - 1) * ROW; } }
    else { const f = open.pop(); if (f) { f.y2 = y + 4; y += 14; } }
  }
  const end = y + 8; for (const [who, l] of on) for (const o of l) active.push({ who, y1: o.y, y2: end - 4, deep: o.deep });
  const line = new Map<string, DBox>(), box = (q: Partial<DBox> & { x: number; y: number; w: number; h: number }, stands: Stands): DBox => { const b: DBox = { id: name('DB:', stands), text: '', shape: 'box', ...q }; p.boxes.push(b); return b; };
  /* (a ground is kept pale enough for the words and lines on it, as a flowchart's groups are) */
  const ground = (c?: string): Partial<DBox> => (c ? { fill: paleOn(c, '#FFFFFF', INK), back: true } : { fill: 'none' });
  for (const { L, R, tint, name: team } of teams) { box({ x: (L + R) / 2, y: (top - grouped + end + 8) / 2, w: R - L, h: end + 8 - (top - grouped), color: '#C9CED6', ...ground(tint) }, { part: 'group', name: team.join(' ') }); if (team.length) p.texts.push({ id: name('DT:', { part: 'label', piece: 'group', name: team.join(' ') }), text: team.join('\n'), x: L + 8, y: top - grouped + 17, size: 11, b: true, color: '#5B6270' }); }
  for (const f of frames) {
    const L = f.l, R = f.r, tag = f.what === 'rect' ? '' : f.what;
    box({ x: (L + R) / 2, y: (f.y1 + f.y2) / 2, w: R - L, h: f.y2 - f.y1, color: GREY, ...ground(f.tint) }, { part: 'group', name: f.text.replace(/\n/g, ' ') || f.what });
    if (tag) { const w = textWidth(tag, 11) + 16; box({ text: tag, x: L + w / 2, y: f.y1 + 9, w, h: 18, color: GREY, fill: '#EEF1F5', fs: 11 }, { part: 'label', piece: 'group', name: tag }); if (f.text) p.texts.push({ id: name('DT:', { part: 'label', piece: 'group', name: f.text.replace(/\n/g, ' ') }), text: f.text, x: L + w + 8, y: f.y1 + 13, size: 11, color: '#5B6270' }); }
    for (const c of f.cuts) { p.ink.push({ id: name('K:', { part: 'group', piece: 'cut', name: c.text.replace(/\n/g, ' ') }), col: GREY, kind: 'pen', straight: true, dash: 'dash', pts: [[L, c.y, 1], [R, c.y, 1]] }); if (c.text) p.texts.push({ id: name('DT:', { part: 'label', piece: 'group', name: c.text.replace(/\n/g, ' ') }), text: c.text, x: L + 8, y: c.y + 13, size: 11, color: '#5B6270' }); }
  }
  g.who.forEach((w, i) => { line.set(w.id, box({ x: x[i], y: (life0 + end) / 2, w: 1, h: end - life0, color: LIFE, fill: LIFE }, { part: 'box', of: w.id, piece: 'line', name: w.name })); });
  for (const a of active) box({ x: x[at.get(a.who)!] + a.deep * 4, y: (a.y1 + a.y2) / 2, w: 9, h: a.y2 - a.y1, color, fill: '#FFFFFF' }, { part: 'box', of: a.who, piece: 'busy', name: g.who[at.get(a.who)!].name });
  g.who.forEach((w, i) => box({ text: names[i].join('\n'), ...(w.store ? { shape: 'server' as const } : {}), x: x[i], y: top + high / 2, w: wide[i], h: high, color, fill: '#FFFFFF', fs: FS }, { part: 'box', of: w.id, name: w.name }));
  p.boxes.push(...notes);
  const mid = (life0 + end) / 2, half = (end - life0) / 2;
  for (const q of says) {
    const i = at.get(q.a)!, j = at.get(q.b)!, ends = { name: q.s.text.replace(/\n/g, ' '), from: q.a, to: q.b }, said = [q.no === undefined ? '' : `${q.no}. `, q.s.text].join(''), l = said ? said.split('\n') : [];
    if (i === j) { const round: [number, number, number][] = [[x[i] + 5, q.y, 1.4], [x[i] + 34, q.y, 1.4], [x[i] + 34, q.y + 16, 1.4], [x[i] + 6, q.y + 16, 1.4]]; p.ink.push({ id: name('K:', { part: 'link', ...ends }), col: INK, kind: q.s.arrow ? 'arrow' : 'pen', straight: true, ...(q.s.dash ? { dash: 'dash' as const } : {}), pts: q.s.arrow === 'from' ? round.reverse() : round }); if (l.length) p.texts.push({ id: name('DT:', { part: 'label', ...ends }), text: l.join('\n'), x: x[i] + 8, y: q.y - 5 - (l.length - 1) * ROW, size: FS }); continue; }
    const v = (q.y - mid) / half, s = j > i ? 1 : -1;
    p.links.push({ id: name('DL:', { part: 'link', ...ends }), a: line.get(q.a)!.id, b: line.get(q.b)!.id, color: q.s.lost ? '#A6321F' : INK, width: 1.4, curve: '', dash: q.s.dash ? 'dash' : '', arrow: q.s.arrow, ja: { u: s, v }, jb: { u: -s, v } });
    if (l.length) p.texts.push({ id: name('DT:', { part: 'label', ...ends }), text: l.join('\n'), x: (x[i] + x[j]) / 2 - Math.max(...l.map(z => textWidth(z, FS))) / 2, y: q.y - 5 - (l.length - 1) * ROW, size: FS });
  }
  if (g.title) p.texts.push({ id: name('DT:', { part: 'label', piece: 'title', name: g.title }), text: g.title, x: (x[0] + x[n - 1]) / 2 - textWidth(g.title, 15) / 2, y: 12, size: 15, b: true });
  const X = cx - (x[0] + x[n - 1]) / 2, Y = cy - end / 2;
  for (const b of p.boxes) { b.x += X; b.y += Y; } for (const q of p.texts) { q.x += X; q.y += Y; } for (const k of p.ink) k.pts = k.pts.map(([a, b, w]) => [a + X, b + Y, w]);
  return { kind: 'pdfbrick-drawing', page: p };
}
