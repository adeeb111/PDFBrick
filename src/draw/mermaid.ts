// Mermaid flowcharts ("graph TD" / "flowchart LR") into a TopoDraw drawing: boxes and links you
// can then move and edit. Sequence diagrams are read in sequence.ts; other Mermaid kinds are reported, not guessed.
import { contrast, paleOn, uid, type Namer } from './base';
import type { DBox, DLink, DPage, Shape } from './model';
import { crosses, linkRoute, routeCtx } from './display';
import { isWide, spaced, textWidth } from './measure';
import type { Clip } from './features';
import { looksLikeSequence, parseSequence, sequenceClip } from './sequence';
import { Left, themed } from './left';
import { hexOf } from '../formats/colour-names';
import { namedLetter } from '../text/entities';
import { t } from '../i18n/say';

/** in: the part (subgraph) it stands in */
export interface MNode { id: string; label: string; shape: Shape; in?: string; /** at least this wide, this high */ wide?: number; high?: number; /** the style it is given */ look?: MLook }
/** What style and classDef say about a box or a part, as written (stroke: its outline, color: its words). */
export interface MLook { fill?: string; stroke?: string; color?: string }
/** hidden: Mermaid's unseen link (~~~): it places the boxes but is not drawn */
export interface MEdge { a: string; b: string; label?: string; dash?: '' | 'dash' | 'dot'; arrow: '' | 'to' | 'both'; thick?: boolean; hidden?: boolean }
export type MDir = 'TD' | 'LR' | 'BT' | 'RL';
/** A part of the diagram (subgraph … end): its title, its own direction if it has one, and the part it stands in. A
 *  link may start or end at its id. */
export interface MPart { id: string; title: string; dir?: MDir; in?: string; /** at least this wide */ wide?: number; look?: MLook }
/** roomy: how many times the usual space there is between boxes. title: what it calls itself (accTitle). left: what is not drawn. */
export interface MGraph { dir: MDir; nodes: MNode[]; edges: MEdge[]; parts?: MPart[]; roomy?: number; title?: string; left: Left }

/** The text without a leading front-matter block (---, title: …, ---), which Mermaid's editor and docs sites add. */
export const FRONT = /^\s*---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
export const looksLikeMermaid = (t: string) => looksLikeFlowchart(t) || looksLikeSequence(t);
/** Mermaid text as a drawing round (cx, cy): a flowchart or a sequence diagram. told: what of it was not kept, if anything. */
export function mermaidDrawing(text: string, cx: number, cy: number, color?: string): Clip & { told: string } {
  if (looksLikeSequence(text)) { const s = parseSequence(text); return { ...sequenceClip(s, cx, cy, color), told: s.left.told }; }
  const g = parseMermaid(text), ids = new Map<string, string>(), titles = new Map<string, string>();
  const clip = mermaidClip(g, cx, cy, color, (prefix, s) => { const id = uid(prefix); if (s.of !== undefined) (s.part === 'label' ? titles : ids).set(s.of, id); return id; }), page = clip.page;
  const known = (c?: string) => { const h = c ? hexOf(c) : null; return h ?? undefined; }, boxes = new Map(page.boxes.map(b => [b.id, b])), texts = new Map(page.texts.map(x => [x.id, x]));
  /* the colours that style and classDef give; words with none of their own are dark or light, as can be read best */
  const paint = (x: MNode | MPart, group: boolean) => {
    const b = boxes.get(ids.get(x.id) ?? ''); if (!b || !x.look) return;
    const fill = known(x.look.fill), line = known(x.look.stroke), said = known(x.look.color), own = said === 'none' ? undefined : said;
    if (line && line !== 'none') b.color = line;
    if (fill && group && fill !== 'none') { b.fill = paleOn(fill, '#FFFFFF', '#16181D'); b.back = true; } else if (fill) b.fill = fill;
    const title = texts.get(titles.get(x.id) ?? ''), on = b.fill && b.fill !== 'none' ? b.fill : '#FFFFFF';
    if (group) { if (title && own && contrast(own, on) >= 3) title.color = own; return; }
    const words = own && contrast(own, on) >= 3 ? own : contrast('#FFFFFF', on) > contrast('#16181D', on) ? '#FFFFFF' : undefined; if (words) b.tc = words;
  };
  for (const n of g.nodes) paint(n, false); for (const q of g.parts ?? []) paint(q, true);
  return { ...clip, told: g.left.told };
}
const looksLikeFlowchart = (t: string) => /^\s*(?:%%[^\n]*\n\s*)*(graph|flowchart)\s+(TD|TB|LR|RL|BT)\b/i.test(t.replace(FRONT, '').replace(/%%\{[\s\S]*?\}%%/g, ''));

// ids may hold - and . (web-1, db.main), as long as the - does not start a link (-->, -.->); a node may end in a
// :::class (its look) and may be written A@{ shape: diamond, label: "Check" }
const NODE = /\s*([\p{L}\p{N}_](?:[\p{L}\p{N}_.]|-(?![-.>=~]))*)\s*(@\{.*?\}|\(\(\(.*?\)\)\)|\(\(.*?\)\)|\[\(.*?\)\]|\(\[.*?\]\)|\[\[.*?\]\]|\{\{.*?\}\}|\[.*?\]|\(.*?\)|\{.*?\}|>.*?\])?(?::::([\p{L}\p{N}_](?:[\p{L}\p{N}_]|-(?![-.>=~]))*))?/uy;
// longer links (--->, ====>, -..->) are the same links drawn longer; ~~~ is an unseen link
// (x--x and o--o, a mark at both ends, come in as links with both ends marked)
const EDGE = /\s*(<?)(-{2,}>|-{3,}|={2,}>|={3,}|-\.+->|-\.+-|--+[xo]|[xo]--+[xo]|~{3,})\s*(?:\|([^|]*)\|)?\s*/y;
// words written in a link (A -- words --> B, A--words---B, A ==words==> B, A -.words.-> B); tried where no plain link stands
const WORDED = [/\s*([<xo]?)--\s*([^\s-].*?)\s*(-{2,}[>xo]|-{3,})\s*/uy, /\s*([<xo]?)-\.+\s*([^\s.>-].*?)\s*\.+(->|-)\s*/uy, /\s*([<xo]?)==\s*([^\s=>].*?)\s*(={2,}>|={3,})\s*/uy];
// a link's own name (A e1@--> B), which says how it moves and is not drawn
const NAMED = /\s*([\p{L}\p{N}_-]+)@(?=[<xo]?[-=~])/uy;
const AMP = /\s*&\s*/y;

/** A letter written as its name or number: Mermaid's own #quot; #35; #9829; and HTML's &lt; &#60; &#x3C; &copy;. A name
 *  is read as a browser reads it; a number that is no letter (or half of a pair) stays as written. */
function entity(all: string, name: string): string {
  const num = /^#x([0-9a-f]+)$/i.exec(name)?.[1], dec = /^#?(\d+)$/.exec(name)?.[1];
  if (num || dec) { const v = num ? parseInt(num, 16) : Number(dec); return v > 0 && v <= 0x10ffff && !(v >= 0xd800 && v <= 0xdfff) ? String.fromCodePoint(v) : all; }
  const known: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: '\u00a0' };
  if (known[name.toLowerCase()]) return known[name.toLowerCase()];
  return namedLetter(name) ?? all;
}
export const unquote = (s: string) => s.trim().replace(/^"(.*)"$/s, '$1').replace(/<br\s*\/?>/gi, '\n').replace(/\\(["\\])/g, '$1')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]{1,31});/gi, entity).replace(/#(\d+|[a-z][a-z0-9]{1,31});/gi, entity);

/** The most links that & may make (A & B --> C & D joins each to each): a few lines of it could come to millions. */
const MOST_JOINED = 20_000;
/** Reads a Mermaid flowchart. Throws a plain message for anything it does not understand. */
export function parseMermaid(src: string): MGraph {
  // statements end at a line break, or a ; outside quotes and brackets ("A; B" in a label stays one label)
  const lines: string[] = [];
  // a %% comment runs to the end of the line, but not inside quotes ("100%% sure" is a label); a %%{init: …}%% block
  // may run over several lines, and an accDescr { … } block too: neither is drawn
  let block: RegExp | null = null;
  for (const row of src.replace(FRONT, '').split(/\r?\n/)) {
    if (block) { if (block.test(row)) block = null; continue; }
    if (/^\s*%%\{/.test(row) && !/\}%%/.test(row)) { block = /\}%%/; continue; }
    if (/^\s*accDescr\s*\{/.test(row) && !/\}/.test(row.replace(/^\s*accDescr\s*\{/, ''))) { block = /\}/; continue; }
    let cur = '', q = false, depth = 0;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (!q && ch === '%' && row[i + 1] === '%') break;
      /* (\" inside a quoted label is a quote in the words, not the label's end) */
      if (q && ch === '\\' && i + 1 < row.length) { cur += ch + row[i + 1]; i++; continue; }
      if (ch === '"') q = !q;
      else if (!q && '([{'.includes(ch)) depth++;
      else if (!q && ')]}'.includes(ch)) depth = Math.max(0, depth - 1);
      if (ch === ';' && !q && !depth) { lines.push(cur); cur = ''; } else cur += ch;
    }
    lines.push(cur);
  }
  for (let i = lines.length - 1; i >= 0; i--) { lines[i] = lines[i].trim(); if (!lines[i]) lines.splice(i, 1); }
  const head = /^(graph|flowchart)\s+(TD|TB|LR|RL|BT)\b/i.exec(lines[0] ?? '');
  if (!head) {
    const kind = /^(\w[\w-]*)/.exec(lines[0] ?? '')?.[1];
    throw new Error(kind ? t('This is a Mermaid "{kind}" diagram. PDFBrick turns flowcharts (graph TD or flowchart LR) and sequence diagrams into drawings.', { kind }) : t('Start with "graph TD" or "flowchart LR".'));
  }
  const dirRaw = head[2].toUpperCase();
  const dirOf = (d: string) => (d.toUpperCase() === 'TB' ? 'TD' : d.toUpperCase()) as MDir;
  const g: MGraph = { dir: dirOf(dirRaw), nodes: [], edges: [], left: new Left() };
  if (themed(FRONT.exec(src)?.[0] ?? '', src)) g.left.add('theme');
  if (/^\s*accDescr\s*[:{]/m.test(src)) g.left.add('about');
  // the parts read so far, the ones still open (innermost last), and what each names; `inside`: the part a box or a
  // part stands in. As in Mermaid, a box belongs to the part that ends first among those that name it
  const parts = new Map<string, MPart>(), open: { part: MPart; names: Set<string> }[] = [], inside = new Map<string, string>();
  const close = () => {
    const { part, names } = open.pop()!;
    for (const id of names) {
      if (inside.has(id)) continue;
      let up: string | undefined = part.id;
      while (up !== undefined && up !== id) up = inside.get(up);
      if (up === undefined) inside.set(id, part.id);
    }
    open[open.length - 1]?.names.add(part.id);
  };
  const byId = new Map<string, MNode>();
  const node = (id: string, shape?: string) => {
    open[open.length - 1]?.names.add(id);
    let n = byId.get(id);
    if (!n) { n = { id, label: id, shape: 'box' }; byId.set(id, n); g.nodes.push(n); }
    if (shape?.startsWith('@{')) {
      // the newer form: @{ shape: diamond, label: "Check" }
      const kind = /\bshape\s*:\s*([\w-]+)/.exec(shape)?.[1]?.toLowerCase() ?? '', label = /\blabel\s*:\s*("(?:[^"\\]|\\.)*"|[^,}]+)/.exec(shape)?.[1];
      if (label) n.label = unquote(label);
      n.shape = /^(diam|diamond|decision|question)$/.test(kind) ? 'diamond' : /^(circ|circle|sm-circ|small-circle|start|stop|dbl-circ|double-circle|fr-circ)$/.test(kind) ? 'circle'
        : /^(lean-r|lean-l|lean-right|lean-left|in-out|out-in)$/.test(kind) ? 'slant' : /^(cyl|cylinder|db|database)$/.test(kind) ? 'server' : 'box';
    } else if (shape) {
      const inner = shape.replace(/^(\(\(\(|\(\(|\[\(|\(\[|\[\[|\{\{|\[|\(|\{|>)/, '').replace(/(\)\)\)|\)\)|\)\]|\]\)|\]\]|\}\}|\]|\)|\})$/, '');
      const slant = /^\[[/\\]/.test(shape);
      n.label = unquote(slant ? inner.replace(/^[/\\]|[/\\]$/g, '') : inner);
      // {decision} and {{hexagon}} are diamonds, [/in or out/] a slanted box; [[subroutine]] stays a box
      n.shape = shape.startsWith('((') ? 'circle' : shape.startsWith('[(') ? 'server' : shape.startsWith('{') ? 'diamond' : slant ? 'slant' : 'box';
    }
    return n;
  };
  const names = new Set<string>(), classes = new Map<string, MLook>(), looks: [ids: string, look: MLook | string][] = [];
  const read = (css: string): MLook => {
    const look: MLook = {}; let more = false;
    for (const d of css.replace(/;\s*$/, '').split(/,(?![^(]*\))/)) { const i = d.indexOf(':'), k = d.slice(0, i).trim().toLowerCase(), v = d.slice(i + 1).replace(/!important/i, '').trim(); if (i > 0 && v && (k === 'fill' || k === 'stroke' || k === 'color')) look[k] = v; else if (d.trim()) more = true; }
    if (more) g.left.add('lines');
    return look;
  };
  let joined = 0;
  for (const raw of lines.slice(1)) {
    /* (what a named link looks like: e1@{ animate: true }) */
    if (names.has(/^([\p{L}\p{N}_-]+)@\{/u.exec(raw)?.[1] ?? '')) continue;
    // quoted words are set aside while the line is read, so what looks like a link or a bracket in them is neither
    const said: string[] = [], line = raw.replace(/"(?:\\.|[^"\\])*"/g, q => `\ue000${said.push(q) - 1}\ue001`), back = (x: string) => x.replace(/\ue000(\d+)\ue001/g, (_m, n: string) => said[Number(n)]);
    const sub = /^subgraph(?:\s+(.*))?$/.exec(raw), turn = /^direction\s+(TD|TB|LR|RL|BT)$/i.exec(raw);
    if (sub) {
      // subgraph id [title], subgraph id, subgraph words of a title, or no name at all
      const m = /^(.*?)\s*\[(.*)\]$/.exec(sub[1] ?? ''), name = unquote(m ? m[1] : sub[1] ?? ''), title = m ? unquote(m[2]) : name;
      const id = name && (m || !/\s/.test(name)) ? name : `subgraph ${parts.size + 1}`;
      const part = parts.get(id) ?? { id, title };
      parts.set(id, part); open.push({ part, names: new Set() });
      continue;
    }
    if (raw === 'end') { if (open.length) close(); continue; }
    if (turn) { if (open.length) open[open.length - 1].part.dir = dirOf(turn[1]); continue; }
    const styled = /^(classDef|class|style|linkStyle)\s+(\S+(?:\s*,\s*[^\s,:]+)*)(?:\s+(.*))?$/i.exec(raw), what = styled?.[1].toLowerCase();
    if (styled && what === 'classdef') { const look = read(styled[3] ?? ''); for (const n of styled[2].split(',')) classes.set(n.trim(), { ...classes.get(n.trim()), ...look }); continue; }
    if (styled && what) { if (what === 'linkstyle') g.left.add('lines'); else looks.push([styled[2], what === 'style' ? read(styled[3] ?? '') : (styled[3] ?? '').trim()]); continue; }
    const called = /^accTitle\s*:\s*(.+)$/i.exec(raw)?.[1]; if (called) { g.title = unquote(called); continue; }
    if (/^click\s/i.test(raw)) { g.left.add('web'); continue; }
    if (/^(direction\s|classDef\s|class\s|style\s|linkStyle\s|accTitle\s*:|accDescr\s*[:{])/i.test(raw)) continue;
    let pos = 0;
    const group = (): MNode[] | null => {
      const out: MNode[] = [];
      for (;;) {
        NODE.lastIndex = pos; const m = NODE.exec(line);
        if (!m) return out.length ? out : null;
        pos = NODE.lastIndex; out.push(node(m[1], m[2] && back(m[2]))); if (m[3]) looks.push([m[1], m[3]]);
        AMP.lastIndex = pos; if (!AMP.exec(line)) return out;
        pos = AMP.lastIndex;
      }
    };
    let left = group();
    if (!left) throw new Error(t('This line could not be read: {line}', { line: raw }));
    for (;;) {
      NAMED.lastIndex = pos; const called = NAMED.exec(line); if (called) { pos = NAMED.lastIndex; names.add(called[1]); }
      EDGE.lastIndex = pos; const e = EDGE.exec(line);
      let from = e?.[1] ?? '', op = e?.[2] ?? '', words = e?.[3];
      if (e) pos = EDGE.lastIndex;
      else for (const [k, W] of WORDED.entries()) { W.lastIndex = pos; const w = W.exec(line); if (w) { [, from, words] = w; op = (k === 1 ? '-.' : '') + w[3]; pos = W.lastIndex; break; } }
      if (!op) break;
      const right = group();
      if (!right) throw new Error(t('A link has nothing at its end: {line}', { line: raw }));
      const both = !!from || /^[xo]/.test(op);
      if (left.length * right.length > 1 && (joined += left.length * right.length) > MOST_JOINED) throw new Error(t('The & signs in this flowchart make more than {n} links: too many to draw.', { n: MOST_JOINED }));
      for (const a of left) for (const b of right) g.edges.push({ a: a.id, b: b.id, label: words ? unquote(back(words)) : undefined, dash: op.startsWith('-.') ? 'dot' : '', arrow: />$|-[xo]$/.test(op) ? (both ? 'both' : 'to') : '', thick: op.startsWith('=='), ...(op.startsWith('~') ? { hidden: true } : {}) });
      left = right;
    }
    if (pos < line.replace(/\s+$/, '').length) throw new Error(t('This line could not be read: {line}', { line: raw }));
  }
  while (open.length) close();
  if (parts.size) {
    // a part with nothing in it is drawn as a box with its title; a box that only names a part is that part
    const full = new Set(inside.values());
    for (const { id, title } of parts.values()) if (!full.has(id)) { node(id).label = title; parts.delete(id); }
    g.nodes = g.nodes.filter(n => !parts.has(n.id));
    for (const x of [...g.nodes, ...parts.values()]) if (inside.has(x.id)) x.in = inside.get(x.id);
    if (parts.size) g.parts = [...parts.values()];
  }
  if (!g.nodes.length) throw new Error(t('The flowchart has no boxes.'));
  const all = new Map<string, MNode | MPart>([...(g.parts ?? []), ...g.nodes].map(x => [x.id, x])), usual = classes.get('default');
  if (usual) for (const n of g.nodes) n.look = { ...usual };
  /* (a class first, a style of its own over it, wherever they stand) */
  for (const own of [false, true]) for (const [ids, l] of looks) if ((typeof l !== 'string') === own) for (const id of ids.split(',')) { const x = all.get(id.trim()), look = typeof l === 'string' ? classes.get(l) : l; if ((!x && !names.has(id.trim())) || (x && !look)) g.left.add('gone', x ? l as string : id.trim()); if (x && look && Object.keys(look).length) x.look = { ...x.look, ...look }; }
  return g;
}

/** Layers: each box one step below the boxes that point to it (links that loop back are skipped). */
export function layers(g: { dir?: MDir; nodes: { id: string }[]; edges: { a: string; b: string }[] }): Map<string, number> {
  const out = new Map<string, string[]>();
  g.nodes.forEach(n => out.set(n.id, []));
  g.edges.forEach(e => { if (e.a !== e.b) out.get(e.a)!.push(e.b); });
  const state = new Map<string, number>(), forward: [string, string][] = [];
  // depth first with a list of its own, not the call stack: a chain of ten thousand boxes is still laid out
  const visit = (start: string) => {
    const stack: [string, number][] = [[start, 0]];
    state.set(start, 1);
    while (stack.length) {
      const top = stack[stack.length - 1], [id, k] = top, next = out.get(id)!;
      if (k >= next.length) { state.set(id, 2); stack.pop(); continue; }
      top[1]++;
      const t = next[k];
      if (state.get(t) === 1) continue;
      forward.push([id, t]);
      if (!state.get(t)) { state.set(t, 1); stack.push([t, 0]); }
    }
  };
  g.nodes.forEach(n => { if (!state.get(n.id)) visit(n.id); });
  const L = new Map(g.nodes.map(n => [n.id, 0]));
  for (let k = 0; k < g.nodes.length; k++) { let moved = false; for (const [a, b] of forward) if (L.get(b)! < L.get(a)! + 1) { L.set(b, L.get(a)! + 1); moved = true; } if (!moved) break; }
  return L;
}

/* a wide letter (Chinese, Japanese, Korean) takes a whole em of the 11 pt box font, a narrow one about 6.6 pt; a label
   wider than the widest box wraps, and the box grows a line for each wrapped line, so no words are cut */
const across1 = (l: string) => [...spaced(l)].reduce((w, ch) => w + (isWide(ch) ? 11 : 6.6), 0);
export function sizeOf(n: MNode): { w: number; h: number } { const s = usualSize(n); return n.high && n.high > s.h ? { w: s.w, h: n.high } : s; }
function usualSize(n: MNode): { w: number; h: number } {
  const ls = n.label.split('\n'), longest = Math.max(...ls.map(across1));
  if (n.shape === 'circle') { const d = Math.max(56, longest + 22); return { w: d, h: d }; }
  const w = Math.max(84, n.wide ?? 0, Math.min(220, longest + 26)), rows = (room: number) => ls.reduce((c, l) => c + Math.max(1, Math.ceil(across1(l) / room)), 0);
  const lines = rows(w - 26), h = Math.max(36, lines * 15 + 18);
  /* the slanting sides of a diamond or a parallelogram leave less room than a box: long words get a bigger one */
  if (n.shape === 'diamond' && (lines > 1 || ls.some(l => textWidth(l, 11) > w * 0.72))) { const k = Math.max(w, 150); return { w: k, h: Math.max(h, rows(k * 0.5) * 15 * 2 + 10) }; }
  if (n.shape === 'slant' && lines > 1) return { w, h: Math.max(h, rows(w * 0.6) * 15 + 18) };
  return { w, h };
}

interface Item { id: string; w: number; h: number }
/** One level of the diagram: the boxes and parts that stand directly in it, in rows along its direction. */
interface Level { rows: Item[][]; dir: MDir; roomy: number; gaps: number[]; w: number; h: number; at: Map<string, { x: number; y: number }> }

/** The rows of a level, each ordered by where its neighbours sit, to cut crossings. */
function rowsOf(items: Item[], edges: { a: string; b: string; label?: string }[], dir: MDir, roomy = 1): Level {
  const L = layers({ nodes: items, edges }), rows: Item[][] = Array.from({ length: Math.max(...L.values()) + 1 }, () => []);
  items.forEach(n => rows[L.get(n.id)!].push(n));
  const at = new Map<string, number>();
  rows.forEach(r => r.forEach((n, i) => at.set(n.id, i)));
  const ups = new Map<string, string[]>(items.map(n => [n.id, []])), downs = new Map<string, string[]>(items.map(n => [n.id, []]));
  for (const e of edges) if (L.get(e.a) !== L.get(e.b)) { ups.get(e.b)!.push(e.a); downs.get(e.a)!.push(e.b); }
  for (let pass = 0; pass < 4; pass++) {
    const order = pass % 2 ? [...rows.keys()].reverse() : [...rows.keys()];
    for (const r of order) {
      const key = new Map(rows[r].map(n => { const ns = (pass % 2 ? downs : ups).get(n.id)!; return [n.id, ns.length ? ns.reduce((s, x) => s + at.get(x)!, 0) / ns.length : at.get(n.id)!]; }));
      rows[r].sort((a, b) => key.get(a.id)! - key.get(b.id)!); rows[r].forEach((n, i) => at.set(n.id, i));
    }
  }
  // side by side, the space between two rows is as wide as the longest words on a link between them
  const down = dir === 'TD' || dir === 'BT', gaps: number[] = rows.slice(1).map(() => (down ? 54 : 70) * roomy);
  if (!down) for (const e of edges) {
    const a = L.get(e.a)!, b = L.get(e.b)!;
    if (e.label && Math.abs(a - b) === 1) { const i = Math.min(a, b); gaps[i] = Math.max(gaps[i], textWidth(e.label, 10, false) + 24); }
  }
  const lv: Level = { rows, dir, roomy, gaps, w: 0, h: 0, at: new Map() };
  spread(lv);
  return lv;
}

/** Where each item of a level goes, measured from the level's middle, and how big the level is. */
function spread(lv: Level) {
  const { rows, dir, gaps } = lv, across = dir === 'TD' || dir === 'BT', beside = (across ? 40 : 28) * lv.roomy;
  const spans = rows.map(r => r.reduce((s, n) => s + (across ? n.w : n.h), 0) + (r.length - 1) * beside);
  const deep = rows.map(r => Math.max(...r.map(n => (across ? n.h : n.w))));
  const total = deep.reduce((s, d) => s + d, 0) + gaps.reduce((s, d) => s + d, 0), span = Math.max(...spans);
  let along = -total / 2;
  rows.forEach((r, ri) => {
    const mid = along + deep[ri] / 2, v = dir === 'BT' || dir === 'RL' ? -mid : mid;
    let side = -spans[ri] / 2;
    for (const n of r) {
      const extent = across ? n.w : n.h, u = side + extent / 2;
      lv.at.set(n.id, across ? { x: u, y: v } : { x: v, y: u });
      side += extent + beside;
    }
    along += deep[ri] + (gaps[ri] ?? 0);
  });
  [lv.w, lv.h] = across ? [span, total] : [total, span];
}

/* the space round what stands in a part, its title's size, and the height of a line of it */
const PAD = 20, TITLE = 11;
export const TITLE_ROW = 15;

/** The title of a part in lines no wider than the part, or than a wide box. */
function titleLines(title: string, room: number): string[] {
  return title.split('\n').flatMap(l => {
    const out: string[] = []; let cur = '';
    for (const w of l.split(' ')) { const next = cur ? `${cur} ${w}` : w; if (cur && textWidth(next, TITLE) > room) { out.push(cur); cur = w; } else cur = next; }
    return cur ? [...out, cur] : out;
  });
}

/** Places the flowchart around (cx, cy) as boxes and links. Each part is laid out on its own, in its own direction,
 *  and stands in the part round it as one box; a part with a box linked to the outside takes the direction of what is
 *  round it, as Mermaid does. `name` gives the items their ids. */
export function mermaidClip(g: MGraph, cx: number, cy: number, color = '#1F5FD6', name: Namer = uid): Clip {
  const ROOT = '', parts = g.parts ?? [], isPart = new Map(parts.map(q => [q.id, q]));
  const parent = new Map<string, string>([...g.nodes, ...parts].map(x => [x.id, x.in ?? ROOT]));
  /* a box or part and everything it stands in, innermost first, the whole diagram last */
  const chain = (id: string) => { const out = [id]; while (out[out.length - 1] !== ROOT) out.push(parent.get(out[out.length - 1]) ?? ROOT); return out; };
  const chains = new Map([...parent.keys()].map(id => [id, chain(id)]));

  // each link belongs to the innermost level that holds both its ends, between the two items of that level they are in
  const linked = new Map<string, { a: string; b: string; label?: string }[]>(), outside = new Set<string>(), loops = new Set<string>();
  for (const e of g.edges) {
    const A = chains.get(e.a)!, B = chains.get(e.b)!, held = new Set(B);
    const i = A.findIndex((id, k) => k > 0 && held.has(id)), level = A[i], j = B.indexOf(level);
    if (e.a === e.b) loops.add(parent.get(e.a)!);
    if (j < 1 || A[i - 1] === B[j - 1]) continue;
    const list = linked.get(level); if (list) list.push({ a: A[i - 1], b: B[j - 1], label: e.label }); else linked.set(level, [{ a: A[i - 1], b: B[j - 1], label: e.label }]);
    /* (a link to the part itself is no link out of it) */
    for (const id of [...A.slice(1, i), ...B.slice(1, j)]) outside.add(id);
  }
  const kids = new Map<string, (MNode | MPart)[]>([[ROOT, []], ...parts.map(q => [q.id, []] as [string, MPart[]])]);
  for (const x of [...g.nodes, ...parts]) kids.get(parent.get(x.id)!)!.push(x);

  // from the outermost level in for the directions, then from the innermost out for the sizes
  const order = [ROOT], dirs = new Map<string, MDir>([[ROOT, g.dir]]);
  for (let i = 0; i < order.length; i++) for (const k of kids.get(order[i])!) if (isPart.has(k.id)) {
    const q = isPart.get(k.id)!, round = dirs.get(order[i])!;
    order.push(k.id); dirs.set(k.id, outside.has(k.id) ? round : q.dir ?? round);
  }
  const levels = new Map<string, Level>(), sizes = new Map<string, { w: number; h: number; top: number; loop: number; title: string[] }>();
  const nodes = new Map(g.nodes.map(n => [n.id, n]));
  const at0 = new Map([...g.nodes, ...parts].map((x, i) => [x.id, i]));
  for (const id of [...order].reverse()) {
    const items = kids.get(id)!.sort((a, b) => at0.get(a.id)! - at0.get(b.id)!).map(k => ({ id: k.id, ...(nodes.has(k.id) ? sizeOf(nodes.get(k.id)!) : { w: sizes.get(k.id)!.w, h: sizes.get(k.id)!.h }) }));
    const lv = rowsOf(items, linked.get(id) ?? [], dirs.get(id)!, g.roomy);
    levels.set(id, lv);
    if (id === ROOT) continue;
    /* (a box linked to itself has its loop off its top right corner) */
    const loop = loops.has(id) ? 18 : 0, title = titleLines(isPart.get(id)!.title, Math.max(220, lv.w)), top = (title.length ? title.length * TITLE_ROW : 0) + loop;
    sizes.set(id, { w: Math.max(lv.w + loop + 2 * PAD, isPart.get(id)!.wide ?? 0, ...title.map(l => textWidth(l, TITLE) + 24)), h: lv.h + top + 2 * PAD, top, loop, title });
  }

  // the middle of every box and part on the page
  const spot = new Map<string, { x: number; y: number }>();
  const settle = () => {
    const mids = new Map([[ROOT, { x: cx, y: cy }]]);
    for (const id of order) { const m = mids.get(id)!; for (const [k, d] of levels.get(id)!.at) {
      const q = { x: m.x + d.x, y: m.y + d.y }, s = sizes.get(k);
      spot.set(k, q); if (s) mids.set(k, { x: q.x - s.loop / 2, y: q.y + s.top / 2 });
    } }
  };
  settle();
  if (parts.length) untangle(g, chains, order, levels, spot, settle);

  const p: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
  const boxes = new Map<string, DBox>();
  // a part is a see-through frame with its title in its top left corner, under the boxes that stand in it
  for (const id of order.slice(1)) {
    const s = sizes.get(id)!, m = spot.get(id)!;
    const b: DBox = { id: name('DB:', { part: 'group', of: id, name: isPart.get(id)!.title }), text: '', shape: 'box', x: m.x, y: m.y, w: s.w, h: s.h, color: '#9AA3AF', fill: 'none' };
    boxes.set(id, b); p.boxes.push(b);
    if (s.title.length) p.texts.push({ id: name('DT:', { part: 'label', of: id, name: isPart.get(id)!.title }), text: s.title.join('\n'), x: m.x - s.w / 2 + 10, y: m.y - s.h / 2 + 17, size: TITLE, b: true });
  }
  for (const id of order) for (const { id: k, w, h } of levels.get(id)!.rows.flat()) {
    const n = nodes.get(k); if (!n) continue;
    const b: DBox = { id: name('DB:', { part: 'box', of: k, name: n.label }), text: n.label, shape: n.shape, ...spot.get(k)!, w, h, color };
    boxes.set(k, b); p.boxes.push(b);
  }
  // a node linked to itself keeps its loop (the drawing shows it as a small loop)
  for (const e of g.edges) {
    if (e.hidden) continue;
    const l: DLink = { id: name('DL:', { part: 'link', name: e.label ?? '', from: e.a, to: e.b }), a: boxes.get(e.a)!.id, b: boxes.get(e.b)!.id, color: '#16181D', width: e.thick ? 2.5 : 1.5, curve: '', dash: e.dash ?? '', arrow: e.arrow };
    if (e.label) l.label = e.label.replace(/\s*\n\s*/g, ' ');
    p.links.push(l);
  }
  clearLinks(p);
  if (p.links.length <= 1500) clearTitles(p, order.slice(1).filter(id => sizes.get(id)!.title.length).map(id => boxes.get(id)!));
  return { kind: 'pdfbrick-drawing', page: p };
}

/** In a diagram with parts: turns the order within rows towards the boxes in other parts that they are linked to, as
 *  long as fewer links cross. */
function untangle(g: MGraph, chains: Map<string, string[]>, order: string[], levels: Map<string, Level>, spot: Map<string, { x: number; y: number }>, settle: () => void) {
  const E = g.edges.filter(e => e.a !== e.b);
  if (E.length > 600) return;
  const side = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  const crossings = () => {
    const S = E.map(e => [spot.get(e.a)!, spot.get(e.b)!] as const); let n = 0;
    for (let i = 0; i < S.length; i++) for (let j = 0; j < i; j++) { const [a, b] = S[i], [c, d] = S[j]; if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) n++; }
    return n;
  };
  let best = crossings();
  for (let round = 0; round < 2 && best; round++) for (const id of order) {
    const lv = levels.get(id)!;
    if (lv.rows.every(r => r.length < 2)) continue;
    const across = lv.dir === 'TD' || lv.dir === 'BT', sum = new Map<string, [number, number]>();
    const add = (from: string, to: string) => {
      const c = chains.get(from)!, i = c.indexOf(id), k = c[i - 1];
      if (i < 1 || chains.get(to)!.includes(k)) return;
      const s = sum.get(k) ?? [0, 0], q = spot.get(to)!; s[0] += across ? q.x : q.y; s[1]++; sum.set(k, s);
    };
    for (const e of E) { add(e.a, e.b); add(e.b, e.a); }
    const before = lv.rows.map(r => [...r]), key = (n: Item) => { const s = sum.get(n.id), q = spot.get(n.id)!; return s ? s[0] / s[1] : across ? q.x : q.y; };
    lv.rows.forEach(r => { const k = new Map(r.map(n => [n.id, key(n)])); r.sort((a, b) => k.get(a.id)! - k.get(b.id)!); });
    spread(lv); settle();
    const now = crossings();
    if (now < best) best = now; else { lv.rows = before; spread(lv); settle(); }
  }
}

/** Links that would lie on each other or run through a box: two links between the same boxes get a little space
 *  between them, and a link that no bend takes round a box goes round it in right angles, when there is a way. */
function clearLinks(p: DPage) {
  if (p.links.length > 1500) return;
  const ctx = routeCtx(p), box = ctx.byId;
  const holds = (o: DBox, b: DBox) => o !== b && Math.abs(o.x - b.x) <= (o.w - b.w) / 2 && Math.abs(o.y - b.y) <= (o.h - b.h) / 2;
  /* the boxes a link runs through */
  const through = (l: DLink) => {
    const A = box.get(l.a)!, B = box.get(l.b)!, pts = linkRoute(p, l, ctx)!.pts;
    const X = pts.map(q => q.x), Y = pts.map(q => q.y), lx = Math.min(...X), hx = Math.max(...X), ly = Math.min(...Y), hy = Math.max(...Y);
    const n = p.boxes.filter(o => o !== A && o !== B && o.x - o.w / 2 < hx + 1 && o.x + o.w / 2 > lx - 1 && o.y - o.h / 2 < hy + 1 && o.y + o.h / 2 > ly - 1 && !holds(o, A) && !holds(o, B)
      && pts.some((q, i) => i > 0 && crosses(pts[i - 1], q, { left: o.x - o.w / 2, right: o.x + o.w / 2, top: o.y - o.h / 2, bottom: o.y + o.h / 2 }))).length;
    return { n, pts, long: pts.reduce((s, q, i) => (i ? s + Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y) : 0), 0) };
  };
  const twins = new Map<string, DLink[]>();
  for (const l of p.links) if (l.a !== l.b) { const k = [l.a, l.b].sort().join(' '), t = twins.get(k); if (t) t.push(l); else twins.set(k, [l]); }
  for (const t of twins.values()) {
    const A = box.get(t[0].a)!, B = box.get(t[0].b)!;
    if (holds(A, B) || holds(B, A)) {
      // a link between a part and a box in it: from the nearest side of the part, straight in
      const [out, own] = holds(A, B) ? [A, B] : [B, A], dx = own.x - out.x, dy = own.y - out.y;
      const room = [out.w / 2 + dx - own.w / 2, out.w / 2 - dx - own.w / 2, out.h / 2 - dy - own.h / 2], k = room.indexOf(Math.min(...room));
      const po = k < 2 ? { u: k ? 1 : -1, v: dy / (out.h / 2) } : { u: dx / (out.w / 2), v: 1 }, pi = k < 2 ? { u: k ? 1 : -1, v: 0 } : { u: 0, v: 1 };
      for (const l of t) { l.ja = l.a === out.id ? po : pi; l.jb = l.b === out.id ? po : pi; }
      continue;
    }
    if (t.length < 2) continue;
    /* side by side along the edges that face each other */
    const down = Math.abs(B.y - A.y) - (A.h + B.h) / 2 >= Math.abs(B.x - A.x) - (A.w + B.w) / 2, s = Math.sign(down ? B.y - A.y : B.x - A.x) || 1;
    const ha = (down ? A.w : A.h) / 2, hb = (down ? B.w : B.h) / 2, step = Math.min(down ? 24 : 14, Math.min(ha, hb) * 1.4 / t.length);
    /* where the line between the two middles leaves each box */
    const gone = down ? (B.x - A.x) / (Math.abs(B.y - A.y) || 1) : (B.y - A.y) / (Math.abs(B.x - A.x) || 1);
    const lim = (v: number, h: number) => Math.max(-0.9, Math.min(0.9, v / h));
    t.forEach((l, i) => {
      if (linkRoute(p, l, ctx)!.pts.length > 2) return;
      const off = (i - (t.length - 1) / 2) * step, a = lim(gone * (down ? A.h : A.w) / 2 + off, ha), b = lim(-gone * (down ? B.h : B.w) / 2 + off, hb);
      const pa = down ? { u: a, v: s } : { u: s, v: a }, pb = down ? { u: b, v: -s } : { u: -s, v: b };
      [l.ja, l.jb] = l.a === A.id ? [pa, pb] : [pb, pa];
      if (through(l).n) { delete l.ja; delete l.jb; }
    });
  }
  const used: [number, number, number, number][] = [];
  /* how much of a route lies on the ones already chosen */
  const onUsed = (pts: { x: number; y: number }[]) => pts.reduce((sum, q, i) => {
    if (!i) return 0;
    const o = pts[i - 1], flat = Math.abs(o.y - q.y) < 1;
    for (const [x1, y1, x2, y2] of used) {
      if (flat ? Math.abs(y1 - y2) < 1 && Math.abs(y1 - q.y) < 6 : Math.abs(x1 - x2) < 1 && Math.abs(x1 - q.x) < 6) sum += Math.max(0, flat ? Math.min(Math.max(o.x, q.x), Math.max(x1, x2)) - Math.max(Math.min(o.x, q.x), Math.min(x1, x2)) : Math.min(Math.max(o.y, q.y), Math.max(y1, y2)) - Math.max(Math.min(o.y, q.y), Math.min(y1, y2)));
    }
    return sum;
  }, 0);
  let tried = 0;
  /* (a tangle of hundreds of links stays quick: after so many tries the rest keep their bend) */
  for (const l of p.links) if (l.a !== l.b && !l.ja && tried < 300) {
    const now = through(l);
    if (!now.n) continue;
    let best: { l: Partial<DLink>; score: number; pts: { x: number; y: number }[] } | null = null;
    const A = box.get(l.a)!, B = box.get(l.b)!, side = [{ u: 1, v: 0 }, { u: -1, v: 0 }, { u: 0, v: 1 }, { u: 0, v: -1 }];
    const tries: Partial<DLink>[] = [{}, ...side.flatMap(s => [0, 10, 20, 30].map(em => ({ ja: s, jb: s, em: s.u + s.v > 0 ? em : -em })))];
    /* and turning in the space just after its first box, or just before its last */
    const down = Math.abs(B.y - A.y) > Math.abs(B.x - A.x), far = (down ? Math.abs(B.y - A.y) - (A.h + B.h) / 2 : Math.abs(B.x - A.x) - (A.w + B.w) / 2) / 2;
    const s = down ? Math.sign(B.y - A.y) : Math.sign(B.x - A.x);
    if (far > 30) for (const near of [18, 28]) for (const w of [-1, 1]) tries.push({ ja: down ? { u: 0, v: s } : { u: s, v: 0 }, jb: down ? { u: 0, v: -s } : { u: -s, v: 0 }, em: w * (far - near) });
    for (const c of tries) {
      const r = through({ ...l, curve: 'elbow', ...c });
      const score = r.n * 5000 + Math.min(800, onUsed(r.pts) * 3) + r.long + r.pts.length * 20;
      if (!best || score < best.score) best = { l: c, score, pts: r.pts };
      tried++;
      if (score < now.long * 1.5 + 80) break;
    }
    /* (a long way round everything is worse to follow than a line under a box) */
    if (!best || best.score >= 5000 || best.score > now.long * 3 + 500) continue;
    Object.assign(l, { curve: 'elbow' }, best.l);
    best.pts.forEach((q, i) => { if (i) used.push([best!.pts[i - 1].x, best!.pts[i - 1].y, q.x, q.y]); });
  }
}

/** The title of a part (texts and parts in the same order) moves to its right corner or its middle when links run
 *  over its left corner. */
function clearTitles(p: DPage, parts: DBox[]) {
  const ctx = routeCtx(p), lines = p.links.map(l => linkRoute(p, l, ctx)!.pts);
  p.texts.forEach((x, i) => {
    const b = parts[i], rows = x.text.split('\n'), w = Math.max(...rows.map(r => textWidth(r, TITLE)));
    const over = (left: number) => { const o = { left: left - 2, right: left + w + 2, top: x.y - TITLE, bottom: x.y + (rows.length - 1) * TITLE_ROW + 3 }; return lines.filter(q => q.some((z, k) => k > 0 && crosses(q[k - 1], z, o))).length; };
    let least = over(x.x);
    for (const left of [b.x + b.w / 2 - 10 - w, b.x - w / 2]) if (least) { const n = over(left); if (n < least) { least = n; x.x = left; } }
  });
}
