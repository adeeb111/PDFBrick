// Mermaid flowcharts ("graph TD" / "flowchart LR") into a TopoDraw drawing: boxes and links you
// can then move and edit. Only flowcharts; other Mermaid diagram kinds are reported, not guessed.
import { uid, type DBox, type DLink, type DPage, type Shape } from './model';
import type { Clip } from './features';
import { t } from '../i18n/i18n';

export interface MNode { id: string; label: string; shape: Shape }
/** hidden: Mermaid's unseen link (~~~): it places the boxes but is not drawn */
export interface MEdge { a: string; b: string; label?: string; dash?: '' | 'dot'; arrow: '' | 'to' | 'both'; thick?: boolean; hidden?: boolean }
export interface MGraph { dir: 'TD' | 'LR' | 'BT' | 'RL'; nodes: MNode[]; edges: MEdge[] }

/** The text without a leading front-matter block (---, title: …, ---), which Mermaid's editor and docs sites add. */
const FRONT = /^\s*---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
export const looksLikeMermaid = (t: string) => /^\s*(?:%%[^\n]*\n\s*)*(graph|flowchart)\s+(TD|TB|LR|RL|BT)\b/i.test(t.replace(FRONT, ''));

// ids may hold - and . (web-1, db.main), as long as the - does not start a link (-->, -.->); a node may end in a
// :::class (its look, not kept) and may be written A@{ shape: diamond, label: "Check" }
const NODE = /\s*([\p{L}\p{N}_](?:[\p{L}\p{N}_.]|-(?![-.>=~]))*)\s*(@\{.*?\}|\(\(.*?\)\)|\[\(.*?\)\]|\(\[.*?\]\)|\[\[.*?\]\]|\{\{.*?\}\}|\[.*?\]|\(.*?\)|\{.*?\}|>.*?\])?(?::::[\p{L}\p{N}_-]+)?/uy;
// longer links (--->, ====>, -..->) are the same links drawn longer; ~~~ is an unseen link
// (x--x and o--o, a mark at both ends, come in as links with both ends marked)
const EDGE = /\s*(<?)(-{2,}>|-{3,}|={2,}>|={3,}|-\.+->|-\.+-|--+[xo]|[xo]--+[xo]|~{3,})\s*(?:\|([^|]*)\|)?\s*/y;
const AMP = /\s*&\s*/y;

/** A letter written as its name or number: Mermaid's own #quot; #35; #9829; and HTML's &lt; &#60; &#x3C; &copy;. A name
 *  is read as the browser reads it; a number that is no letter (or half of a pair) stays as written. */
function entity(all: string, name: string): string {
  const num = /^#x([0-9a-f]+)$/i.exec(name)?.[1], dec = /^#?(\d+)$/.exec(name)?.[1];
  if (num || dec) { const v = num ? parseInt(num, 16) : Number(dec); return v > 0 && v <= 0x10ffff && !(v >= 0xd800 && v <= 0xdfff) ? String.fromCodePoint(v) : all; }
  const known: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: '\u00a0' };
  if (known[name.toLowerCase()]) return known[name.toLowerCase()];
  if (typeof DOMParser === 'undefined') return all;
  const v = new DOMParser().parseFromString(`<p>&${name};</p>`, 'text/html').body.textContent ?? '';
  return v && v !== `&${name};` ? v : all;
}
const unquote = (s: string) => s.trim().replace(/^"(.*)"$/s, '$1').replace(/<br\s*\/?>/gi, '\n').replace(/\\(["\\])/g, '$1')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]{1,31});/gi, entity).replace(/#(\d+|[a-z][a-z0-9]{1,31});/gi, entity);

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
    const kind = /^(\w+)/.exec(lines[0] ?? '')?.[1];
    throw new Error(kind ? t('This is a Mermaid "{kind}" diagram. PDFBrick turns flowcharts (graph TD or flowchart LR) into drawings.', { kind }) : t('Start with "graph TD" or "flowchart LR".'));
  }
  const dirRaw = head[2].toUpperCase();
  const g: MGraph = { dir: dirRaw === 'TB' ? 'TD' : dirRaw as MGraph['dir'], nodes: [], edges: [] };
  const byId = new Map<string, MNode>();
  const node = (id: string, shape?: string) => {
    let n = byId.get(id);
    if (!n) { n = { id, label: id, shape: 'box' }; byId.set(id, n); g.nodes.push(n); }
    if (shape?.startsWith('@{')) {
      // the newer form: @{ shape: diamond, label: "Check" }
      const kind = /\bshape\s*:\s*([\w-]+)/.exec(shape)?.[1]?.toLowerCase() ?? '', label = /\blabel\s*:\s*("(?:[^"\\]|\\.)*"|[^,}]+)/.exec(shape)?.[1];
      if (label) n.label = unquote(label);
      n.shape = /^(diam|diamond|decision|question)$/.test(kind) ? 'diamond' : /^(circ|circle|sm-circ|small-circle|start|stop|dbl-circ|double-circle|fr-circ)$/.test(kind) ? 'circle'
        : /^(lean-r|lean-l|lean-right|lean-left|in-out|out-in)$/.test(kind) ? 'slant' : /^(cyl|cylinder|db|database)$/.test(kind) ? 'server' : 'box';
    } else if (shape) {
      const inner = shape.replace(/^(\(\(|\[\(|\(\[|\[\[|\{\{|\[|\(|\{|>)/, '').replace(/(\)\)|\)\]|\]\)|\]\]|\}\}|\]|\)|\})$/, '');
      const slant = /^\[[/\\]/.test(shape);
      n.label = unquote(slant ? inner.replace(/^[/\\]|[/\\]$/g, '') : inner);
      // {decision} and {{hexagon}} are diamonds, [/in or out/] a slanted box; [[subroutine]] stays a box
      n.shape = shape.startsWith('((') ? 'circle' : shape.startsWith('[(') ? 'server' : shape.startsWith('{') ? 'diamond' : slant ? 'slant' : 'box';
    }
    return n;
  };
  for (const raw of lines.slice(1)) {
    // words written inside a link (A -- words --> B, A -- words --- B) become its label
    const line = raw
      .replace(/--\s+([^-|>][^|>]*?)\s+(-{2,}>|-{3,})/g, '$2|$1|').replace(/-\.\s+(.+?)\s+\.(->|-)/g, '-.$2|$1|').replace(/==\s+(.+?)\s+(={2,}>|={3,})/g, '$2|$1|');
    if (/^(subgraph|end$|direction\s|classDef\s|class\s|style\s|linkStyle\s|click\s|accTitle\s*:|accDescr\s*[:{])/i.test(line)) continue;
    let pos = 0;
    const group = (): MNode[] | null => {
      const out: MNode[] = [];
      for (;;) {
        NODE.lastIndex = pos; const m = NODE.exec(line);
        if (!m) return out.length ? out : null;
        pos = NODE.lastIndex; out.push(node(m[1], m[2]));
        AMP.lastIndex = pos; if (!AMP.exec(line)) return out;
        pos = AMP.lastIndex;
      }
    };
    let left = group();
    if (!left) throw new Error(t('This line could not be read: {line}', { line: raw }));
    for (;;) {
      EDGE.lastIndex = pos; const e = EDGE.exec(line);
      if (!e) break;
      pos = EDGE.lastIndex;
      const right = group();
      if (!right) throw new Error(t('A link has nothing at its end: {line}', { line: raw }));
      const op = e[2], both = e[1] === '<' || /^[xo]/.test(op);
      for (const a of left) for (const b of right) g.edges.push({ a: a.id, b: b.id, label: e[3] ? unquote(e[3]) : undefined, dash: op.startsWith('-.') ? 'dot' : '', arrow: />$|-[xo]$/.test(op) ? (both ? 'both' : 'to') : '', thick: op.startsWith('=='), ...(op.startsWith('~') ? { hidden: true } : {}) });
      left = right;
    }
    if (pos < line.replace(/\s+$/, '').length) throw new Error(t('This line could not be read: {line}', { line: raw }));
  }
  if (!g.nodes.length) throw new Error(t('The flowchart has no boxes.'));
  return g;
}

/** Layers: each box one step below the boxes that point to it (links that loop back are skipped). */
export function layers(g: MGraph): Map<string, number> {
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

/** Places the flowchart around (cx, cy) as boxes and links. */
export function mermaidClip(g: MGraph, cx: number, cy: number, color = '#1F5FD6'): Clip {
  const L = layers(g), depth = Math.max(...L.values()) + 1;
  const rows: MNode[][] = Array.from({ length: depth }, () => []);
  g.nodes.forEach(n => rows[L.get(n.id)!].push(n));
  // a few passes of ordering each row by where its neighbours sit, to cut crossings
  const at = new Map<string, number>();
  const index = () => rows.forEach(r => r.forEach((n, i) => at.set(n.id, i)));
  index();
  const nbrs = (id: string, up: boolean) => g.edges.filter(e => (up ? e.b : e.a) === id).map(e => (up ? e.a : e.b)).filter(x => L.get(x)! !== L.get(id)!);
  for (let pass = 0; pass < 4; pass++) {
    const order = pass % 2 ? [...rows.keys()].reverse() : [...rows.keys()];
    for (const r of order) {
      const key = (n: MNode) => { const ns = nbrs(n.id, pass % 2 === 0); return ns.length ? ns.reduce((s, x) => s + at.get(x)!, 0) / ns.length : at.get(n.id)!; };
      rows[r].sort((a, b) => key(a) - key(b)); index();
    }
  }
  // a wide letter (Chinese, Japanese, Korean) takes a whole em of the 11 pt box font, a narrow one about 6.6 pt; a label
  // wider than the widest box wraps, and the box grows a line for each wrapped line, so no words are cut
  const wide = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFF60]/;
  const across1 = (l: string) => [...l].reduce((w, ch) => w + (wide.test(ch) ? 11 : 6.6), 0);
  const size = (n: MNode) => {
    const ls = n.label.split('\n'), longest = Math.max(...ls.map(across1));
    if (n.shape === 'circle') { const d = Math.max(56, longest + 22); return { w: d, h: d }; }
    const w = Math.max(84, Math.min(220, longest + 26)), lines = ls.reduce((c, l) => c + Math.max(1, Math.ceil(across1(l) / (w - 26))), 0);
    return { w, h: Math.max(36, lines * 15 + 18) };
  };
  const across = g.dir === 'TD' || g.dir === 'BT';
  const p: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
  const boxes = new Map<string, DBox>();
  const rowSpan = rows.map(r => r.reduce((s, n) => s + (across ? size(n).w : size(n).h), 0) + (r.length - 1) * (across ? 40 : 28));
  const rowDepth = rows.map(r => Math.max(...r.map(n => (across ? size(n).h : size(n).w))));
  const gap = across ? 54 : 70;
  const total = rowDepth.reduce((s, d) => s + d, 0) + (depth - 1) * gap;
  let along = -total / 2;
  rows.forEach((r, ri) => {
    const mid = along + rowDepth[ri] / 2;
    let side = -rowSpan[ri] / 2;
    for (const n of r) {
      const s = size(n), extent = across ? s.w : s.h;
      const u = side + extent / 2, v = g.dir === 'BT' || g.dir === 'RL' ? -mid : mid;
      const b: DBox = { id: uid('DB:'), text: n.label, shape: n.shape, x: cx + (across ? u : v), y: cy + (across ? v : u), w: s.w, h: s.h, color };
      boxes.set(n.id, b); p.boxes.push(b);
      side += extent + (across ? 40 : 28);
    }
    along += rowDepth[ri] + gap;
  });
  // a node linked to itself keeps its loop (the drawing shows it as a small loop)
  for (const e of g.edges) {
    if (e.hidden) continue;
    const l: DLink = { id: uid('DL:'), a: boxes.get(e.a)!.id, b: boxes.get(e.b)!.id, color: '#16181D', width: e.thick ? 2.5 : 1.5, curve: '', dash: e.dash ?? '', arrow: e.arrow };
    if (e.label) l.label = e.label;
    p.links.push(l);
  }
  return { kind: 'pdfbrick-drawing', page: p };
}
