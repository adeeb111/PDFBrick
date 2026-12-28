// TopoDraw editing features that don't need the DOM: clipboard, paste detection, eraser cuts,
// lasso, format painter, templates, exports and drawing text for search. Ported from TopoDraw
// 2.9.2 including the DR292 review fixes (locked items are skipped, tables are bounded, etc.).
import { uid, bbOf, mapInk, parseTsv, type DPage, type DBox, type DText, type DTable, type DPic, type DInk, type DLink, type Shape } from './model';
import { boxInk, pageInk, toPrims, toSvg, ROW_H, withoutHidden, type Prim } from './display';
import { type Pt } from './geometry';
import { boundsOf } from './bounds';
import { cleanPage } from './clean-pics';
import { styled } from './linktypes';
import { GLYPH, GFILL, GHOLE, GTOP } from './glyphs';
import { t } from '../i18n/i18n';

// ---------------------------------------------------------------- selection helpers
type AnyItem = { id: string; lock?: boolean };
export const allItems = (p: DPage): AnyItem[] => [...p.boxes, ...p.texts, ...p.notes, ...p.links, ...p.ink, ...p.tables, ...p.pics, ...p.frames, ...(p.covers ?? [])];
const isLocked = (p: DPage, id: string) => !!allItems(p).find(i => i.id === id)?.lock;

export const tableSize = (t: DTable) => ({ w: t.cols.reduce((a, b) => a + b, 0), h: ROW_H(t) * t.rows.length });

/** Point on a page that an item is anchored to (used for marquee, lasso and search). */
export function anchorOf(p: DPage, id: string): Pt | null {
  const b = p.boxes.find(x => x.id === id); if (b) return { x: b.x, y: b.y };
  const t = p.texts.find(x => x.id === id) ?? p.notes.find(x => x.id === id); if (t) return { x: t.x, y: t.y };
  const tb = p.tables.find(x => x.id === id); if (tb) { const s = tableSize(tb); return { x: tb.x + s.w / 2, y: tb.y + s.h / 2 }; }
  const pic = p.pics.find(x => x.id === id) ?? p.frames.find(x => x.id === id) ?? p.covers?.find(x => x.id === id); if (pic) return { x: pic.x + pic.w / 2, y: pic.y + pic.h / 2 };
  return null;
}

// ---------------------------------------------------------------- clipboard
/** `from`: the document and page it was copied on: a box that jumps to a page keeps that only when pasted back there. */
export interface Clip { kind: 'pdfbrick-drawing'; page: DPage; from?: string }

export function copyItems(p: DPage, sel: Set<string>): Clip {
  const pick = <T extends { id: string }>(a: T[]) => structuredClone(a.filter(x => sel.has(x.id)));
  const boxes = pick(p.boxes), ids = new Set(boxes.map(b => b.id));
  return {
    kind: 'pdfbrick-drawing',
    page: {
      boxes, texts: pick(p.texts), notes: pick(p.notes), ink: pick(p.ink), tables: pick(p.tables), pics: pick(p.pics), frames: pick(p.frames), covers: pick(p.covers ?? []),
      // a line goes with the copy only when both its boxes do
      links: structuredClone(p.links.filter(l => sel.has(l.id) || (ids.has(l.a) && ids.has(l.b)))).filter(l => ids.has(l.a) && ids.has(l.b)),
    },
  };
}

/** Adds a copy of the clip to the page with new ids, offset by dx/dy. Returns the new ids. */
export function pasteClip(p: DPage, clip: Clip, dx: number, dy: number, here?: string): string[] {
  const c = structuredClone(clip.page), map = new Map<string, string>(), out: string[] = [];
  const re = <T extends { id: string }>(x: T, pre: Parameters<typeof uid>[0]) => { const n = uid(pre); map.set(x.id, n); out.push(n); x.id = n; return x; };
  for (const b of c.boxes) { re(b, 'DB:'); b.x += dx; b.y += dy; delete b.lock; if (!here || clip.from !== here) delete b.go; p.boxes.push(b); }
  for (const t of c.texts) { re(t, 'DT:'); t.x += dx; t.y += dy; p.texts.push(t); }
  for (const n of c.notes) { re(n, 'DN:'); n.x += dx; n.y += dy; p.notes.push(n); }
  // DR292: highlighter and arrow strokes keep their kind when copied
  for (const k of c.ink) { re(k, 'K:'); mapInk(k, q => [q[0] + dx, q[1] + dy, q[2]]); delete k.lock; p.ink.push(k); }
  for (const t of c.tables) { re(t, 'TB:'); t.x += dx; t.y += dy; delete t.lock; p.tables.push(t); }
  for (const i of c.pics) { re(i, 'DP:'); i.x += dx; i.y += dy; delete i.lock; p.pics.push(i); }
  /* (a copy is this page's own: no longer the PowerPoint master text or chart it was read from, so it is written fresh) */
  for (const f of c.frames ?? []) { re(f, 'TF:'); f.x += dx; f.y += dy; delete f.lock; delete f.src; delete f.mEdit; p.frames.push(f); }
  // a cover hides the page content under it, which does not travel with the copy: it is pasted only back on the page
  // it was copied from, never over unrelated content on another page or file
  if (here && clip.from === here) for (const v of c.covers ?? []) { re(v, 'CV:'); v.x += dx; v.y += dy; p.covers.push(v); }
  for (const l of c.links) { const a = map.get(l.a), b = map.get(l.b); if (!a || !b) continue; re(l, 'DL:'); l.a = a; l.b = b; p.links.push(l); }
  return out;
}

export type TextPaste = { k: 'table'; rows: string[][]; cut: string } | { k: 'cli'; text: string } | { k: 'text'; text: string };

/** Decides what plain text from the clipboard is: a table from Excel, CLI output, or words. */
export function classifyText(text: string): TextPaste {
  const t = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  const lines = t.split('\n');
  if (lines.length >= 1 && t.includes('\t') && lines.filter(l => l.includes('\t')).length >= Math.ceil(lines.length / 2)) {
    const { rows, cut } = parseTsv(t);
    if (rows[0]?.length > 1) return { k: 'table', rows, cut };
  }
  // router/terminal output: several lines with column alignment, prompts or ===/--- rules
  const cliish = lines.length >= 3 && lines.filter(l => /^\s{2,}\S|\s{3,}\S|^[=\-]{5,}|^[A-Z]:\S+[#>]|^\S+[#>]\s|^\*?[A-Z]:/.test(l)).length >= Math.ceil(lines.length / 3);
  return cliish ? { k: 'cli', text: t } : { k: 'text', text: t };
}

/** Makes a table item at x,y; column widths follow the longest cell, within limits. */
export function makeTable(rows: string[][], x: number, y: number, fs = 10, maxW?: number): DTable {
  const n = rows[0]?.length ?? 1;
  let cols = Array.from({ length: n }, (_, c) => Math.min(220, Math.max(40, Math.max(...rows.map(r => (r[c] ?? '').length)) * fs * 0.55 + 10)));
  const W = cols.reduce((a, b) => a + b, 0);
  if (maxW && W > maxW) cols = cols.map(w => Math.max(24, (w * maxW) / W));
  return { id: uid('TB:'), x, y, cols: cols.map(w => Math.round(w)), rows, header: rows.length > 1, fs };
}

/** DR292: a table pasted while a box is selected goes inside that box (box grows to fit). */
export function tableIntoBox(t: DTable, b: DBox) {
  const pad = 8, bb = bbOf(b), s0 = tableSize(t);
  const scale = Math.min(1, (Math.max(b.w, 160) - pad * 2) / s0.w);
  t.cols = t.cols.map(w => Math.round(w * scale));
  const s = tableSize(t);
  t.x = bb.left + pad; t.y = bb.top + 22; /* leave room for the box's name */
  const needH = s.h + 30, needW = s.w + pad * 2;
  if (b.h < needH || b.w < needW) { const left = bb.left, top = bb.top; b.w = Math.max(b.w, needW); b.h = Math.max(b.h, needH); b.x = left + b.w / 2; b.y = top + b.h / 2; }
  return t;
}

// ---------------------------------------------------------------- eraser
/** Cuts a stroke where the eraser touched it. Long two-point strokes are subdivided first, so the
 * eraser removes only the touched part instead of missing the line or deleting all of it (DR292). */
export function eraseStroke(k: DInk, pt: Pt, size: number): DInk[] | null {
  const r = Math.max(0.5, size);
  const dense: [number, number, number][] = [];
  for (let i = 0; i < k.pts.length; i++) {
    const a = k.pts[i]; dense.push(a);
    const b = k.pts[i + 1];
    if (!b) break;
    const steps = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r / 2));
    for (let s = 1; s < steps; s++) dense.push([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps, a[2] + ((b[2] - a[2]) * s) / steps]);
  }
  if (!dense.some(q => Math.hypot(q[0] - pt.x, q[1] - pt.y) < r)) return null;
  const parts: [number, number, number][][] = [[]];
  for (const q of dense) {
    if (Math.hypot(q[0] - pt.x, q[1] - pt.y) < r) { if (parts.at(-1)!.length) parts.push([]); }
    else parts.at(-1)!.push(q);
  }
  return parts.filter(s => s.length >= 2).map((pts, i) => ({ ...k, id: i === 0 ? k.id : uid('K:'), pts }));
}

// ---------------------------------------------------------------- lasso
function inPolygon(pt: Pt, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Items inside a lasso loop. Locked items are skipped; boxes inside a picked box come along (DR292). */
export function lassoPick(p: DPage, poly: Pt[]): Set<string> {
  const sel = new Set<string>();
  for (const it of allItems(p)) {
    if (it.lock) continue;
    const a = anchorOf(p, it.id);
    if (a && inPolygon(a, poly)) sel.add(it.id);
  }
  for (const k of p.ink) if (!k.lock && k.pts.every(q => inPolygon({ x: q[0], y: q[1] }, poly))) sel.add(k.id);
  for (const outer of p.boxes.filter(b => sel.has(b.id))) {
    const o = bbOf(outer);
    for (const b of p.boxes) if (!b.lock && b.x > o.left && b.x < o.right && b.y > o.top && b.y < o.bottom) sel.add(b.id);
  }
  // a link between two picked boxes is picked with them
  for (const l of p.links) if (sel.has(l.a) && sel.has(l.b)) sel.add(l.id);
  return sel;
}

/** A text box's words at another size (their own sizes, and the usual one where none is given). */
export function scaleWords(html: string, f: number): string {
  const px = (n: number) => `${Math.max(1, Math.round(n * f * 10) / 10)}px`;
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const e of d.body.querySelectorAll<HTMLElement>('[style*="font-size"]')) { const m = /^([\d.]+)(px|pt)$/.exec(e.style.fontSize); if (m) e.style.fontSize = px(Number(m[1]) * (m[2] === 'pt' ? 4 / 3 : 1)); }
  for (const e of d.body.querySelectorAll<HTMLElement>('p, li, div, td, th')) if (!e.style.fontSize && !e.parentElement!.closest('[style*="font-size"]') && !e.querySelector('p, li, div, td, th')) e.style.fontSize = px(11);
  return d.body.innerHTML;
}
/** Scales the picked items about a centre (lasso resize). */
export function scaleItems(p: DPage, sel: Set<string>, c: Pt, f: number) {
  const sx = (x: number) => c.x + (x - c.x) * f, sy = (y: number) => c.y + (y - c.y) * f;
  for (const b of p.boxes) if (sel.has(b.id) && !b.lock) { b.x = sx(b.x); b.y = sy(b.y); b.w *= f; b.h *= f; b.fs = (b.fs || (b.icon ? 10 : 11)) * f; }   /* the default size scales too, as the box does */
  for (const t of [...p.texts, ...p.notes]) if (sel.has(t.id) && !t.lock) { t.x = sx(t.x); t.y = sy(t.y); }
  for (const t of p.texts) if (sel.has(t.id) && !t.lock) t.size = (t.size || 12) * f;
  for (const k of p.ink) if (sel.has(k.id) && !k.lock) mapInk(k, q => [sx(q[0]), sy(q[1]), q[2] * f]);
  for (const t of p.tables) if (sel.has(t.id) && !t.lock) { t.x = sx(t.x); t.y = sy(t.y); t.cols = t.cols.map(w => w * f); t.fs = (t.fs || 10) * f; }
  for (const i of p.pics) if (sel.has(i.id) && !i.lock) { i.x = sx(i.x); i.y = sy(i.y); i.w *= f; i.h *= f; }
  for (const i of p.frames) if (sel.has(i.id) && !i.lock) { i.x = sx(i.x); i.y = sy(i.y); i.w *= f; i.h *= f; i.html = scaleWords(i.html, f); }
  for (const i of p.covers ?? []) if (sel.has(i.id)) { i.x = sx(i.x); i.y = sy(i.y); i.w *= f; i.h *= f; }
}

// ---------------------------------------------------------------- format painter
/** line: the format came from a line, so its look (type, colour, dash, weight) is copied whole, unset parts too.
 *  op: the opacity, there (even unset: solid) when the item it came from can have one, and then painted on whole */
export interface Fmt { color?: string; fill?: string; fs?: number; b?: boolean; shape?: Shape; dash?: DLink['dash']; arrow?: DLink['arrow']; width?: number; lt?: string; line?: boolean; op?: number }
export function formatOf(p: DPage, id: string): Fmt | null {
  const b = p.boxes.find(x => x.id === id); if (b) return { color: b.color, fill: b.fill, fs: b.fs, b: b.b, shape: b.shape, op: b.op };
  const l = p.links.find(x => x.id === id); if (l) return { color: l.color, dash: l.dash, arrow: l.arrow, width: l.width, lt: l.lt, line: true, op: l.op };
  const t = p.texts.find(x => x.id === id); if (t) return { color: t.color, fs: t.size, b: t.b, op: t.op };
  const k = p.ink.find(x => x.id === id); if (k) return { color: k.col, op: k.op };
  // tables carry their text size; text frames their fill and border colour
  const tb = p.tables.find(x => x.id === id); if (tb) return { fs: tb.fs };
  const fr = (p.frames ?? []).find(x => x.id === id); if (fr) return { fill: fr.fill, color: fr.border };
  return null;
}
/** Applies a copied format to the target. Locked items are left alone (DR292). */
export function applyFormat(p: DPage, id: string, f: Fmt): boolean {
  if (isLocked(p, id)) return false;
  /* the opacity goes on whole (a solid one makes the target solid); a table's or a text frame's format has none */
  const withOp = 'op' in f, putOp = (x: { op?: number }) => { if (!withOp) return; if (f.op === undefined) delete x.op; else x.op = f.op; };
  const own = [...p.boxes, ...p.links, ...p.texts, ...p.ink].find(x => x.id === id);
  if (own) putOp(own);
  const b = p.boxes.find(x => x.id === id);
  if (b) { Object.assign(b, { color: f.color ?? b.color, fill: f.fill ?? b.fill, fs: f.fs ?? b.fs, b: f.b ?? b.b }); if (f.shape && f.shape !== 'stamp' && b.shape !== 'stamp') b.shape = f.shape; return true; }
  const l = p.links.find(x => x.id === id);
  if (l && f.line) { Object.assign(l, { color: f.color, dash: f.dash, arrow: f.arrow ?? l.arrow, width: f.width, lt: f.lt }); return true; }
  if (l) { Object.assign(l, { color: f.color ?? l.color, dash: f.dash ?? l.dash, arrow: f.arrow ?? l.arrow, width: f.width ?? l.width }); return true; }
  const t = p.texts.find(x => x.id === id);
  if (t) { Object.assign(t, { color: f.color ?? t.color, size: f.fs ?? t.size, b: f.b ?? t.b }); return true; }
  const k = p.ink.find(x => x.id === id);
  if (k) { if (f.color) k.col = f.color; return true; }
  const tb = p.tables.find(x => x.id === id);
  if (tb) { if (f.fs) tb.fs = f.fs; return true; }
  const fr = (p.frames ?? []).find(x => x.id === id);
  if (fr) { if (f.fill) fr.fill = f.fill; if (f.color) fr.border = f.color; return true; }
  return false;
}

// ---------------------------------------------------------------- templates
export const TEMPLATES = [
  { id: 'ring', icon: 'ring', get label() { return t('Ring'); }, get hint() { return t('Routers in a ring'); } },
  { id: 'spine-leaf', icon: 'network', get label() { return t('Spine and leaf'); }, get hint() { return t('2 spines, 4 leaves'); } },
  { id: 'mpls', icon: 'path', get label() { return t('MPLS path'); }, get hint() { return t('PE, P, P, PE with CE ends'); } },
  { id: 'mobile-core', icon: 'antenna', get label() { return t('4G / 5G core'); }, get hint() { return t('UE, RAN, core and data network'); } },
  { id: 'ptp', icon: 'clock', get label() { return t('PTP tree'); }, get hint() { return t('Grandmaster, boundary and slave clocks'); } },
  { id: 'hub-spoke', icon: 'hub', get label() { return t('Hub-and-spoke WAN'); }, get hint() { return t('Head office, data centre and four branches'); } },
  { id: 'dual-homed', icon: 'network', get label() { return t('Dual-homed site'); }, get hint() { return t('Two routers, two providers, one LAN'); } },
  { id: 'wifi-floor', icon: 'wifi', get label() { return t('Wi-Fi floor plan'); }, get hint() { return t('Rooms, access points and their coverage'); } },
  { id: 'flowchart', icon: 'flow', get label() { return t('Flowchart'); }, get hint() { return t('Start, steps, a yes/no question and the end'); } },
  { id: 'org-chart', icon: 'org', get label() { return t('Org chart'); }, get hint() { return t('A lead, three managers and their teams'); } },
  { id: 'mind-map', icon: 'mind', get label() { return t('Mind map'); }, get hint() { return t('An idea in the middle with six branches'); } },
  { id: 'timeline', icon: 'timeline', get label() { return t('Timeline'); }, get hint() { return t('Five dated milestones along a line'); } },
  { id: 'swot', icon: 'quad', get label() { return t('SWOT'); }, get hint() { return t('Strengths, weaknesses, opportunities and threats'); } },
  { id: 'fishbone', icon: 'fish', get label() { return t('Cause and effect (fishbone)'); }, get hint() { return t('The problem at the head, causes on six bones'); } },
  { id: 'sequence', icon: 'sequence', get label() { return t('Sequence diagram'); }, get hint() { return t('User, app, API and database, with the calls between them'); } },
  { id: 'architecture', icon: 'server', get label() { return t('System architecture'); }, get hint() { return t('Users, load balancer, services, database, cache and queue'); } },
  { id: 'pipeline', icon: 'flow', get label() { return t('CI/CD pipeline'); }, get hint() { return t('Commit, build, test, review and deploy, with the way back'); } },
  { id: 'state-machine', icon: 'state', get label() { return t('State machine'); }, get hint() { return t('Draft, submitted, approved or rejected, done'); } },
  { id: 'er', icon: 'sheet', get label() { return t('Data model (ER)'); }, get hint() { return t('Customers, orders and items with their fields and links'); } },
  { id: 'dashboard', icon: 'chart', get label() { return t('Dashboard'); }, get hint() { return t('Four headline numbers, a chart spot and a top-five table'); } },
  { id: 'process-map', icon: 'lanes', get label() { return t('Process map (swimlanes)'); }, get hint() { return t('Who does which step: customer, sales, operations'); } },
  { id: 'roadmap', icon: 'roadmap', get label() { return t('Roadmap'); }, get hint() { return t('Four quarters, three workstreams, bars you stretch'); } },
  { id: 'funnel', icon: 'funnel', get label() { return t('Sales funnel'); }, get hint() { return t('Leads to customers, with the numbers at each stage'); } },
  { id: 'canvas', icon: 'quad', get label() { return t('Business model canvas'); }, get hint() { return t('The nine blocks: partners to revenue'); } },
  { id: 'journey', icon: 'journey', get label() { return t('Customer journey'); }, get hint() { return t('Five stages: what they do, think and where it hurts'); } },
  { id: 'experiment', icon: 'flask', get label() { return t('Experiment flow'); }, get hint() { return t('Question, hypothesis, method, data, analysis, conclusion'); } },
  { id: 'storyboard', icon: 'story', get label() { return t('Storyboard'); }, get hint() { return t('Six frames with shot and voice lines'); } },
] as const;
export type TemplateId = typeof TEMPLATES[number]['id'];

const BRANCH = ['#1F5FD6', '#1E8E5A', '#B7791F', '#6B47D6', '#0F7B74', '#C4320A'];
/** Builds a template centred on cx,cy. Returns a page fragment to merge with pasteClip. */
export function template(id: TemplateId, cx: number, cy: number, color = '#1F5FD6'): Clip {
  const p: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
  const box = (text: string, x: number, y: number, shape: Shape = 'router', w = 96, h = 38) => { const b: DBox = { id: uid('DB:'), text, shape, x: cx + x, y: cy + y, w, h, color }; p.boxes.push(b); return b; };
  const link = (a: DBox, b: DBox, extra: Partial<DLink> = {}) => p.links.push({ id: uid('DL:'), a: a.id, b: b.id, color: '#16181D', width: 1.5, curve: '', ...extra });
  const dev = (text: string, icon: string, x: number, y: number) => { const b: DBox = { id: uid('DB:'), text, shape: 'box', icon, x: cx + x, y: cy + y, w: 44, h: 44, color }; p.boxes.push(b); return b; };
  const note = (text: string, x: number, y: number, size = 12) => p.texts.push({ id: uid('DT:'), text, x: cx + x, y: cy + y, size, color: '#5B6270', b: true });
  const tinted = (o: Partial<DBox> & { text: string; x: number; y: number; w: number; h: number }) => { const b: DBox = { id: uid('DB:'), shape: 'box', color, ...o, x: cx + o.x, y: cy + o.y }; p.boxes.push(b); return b; };
  if (id === 'ring') {
    const n = 6, R = 150, rs = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return box(`R${i + 1}`, Math.cos(a) * R * 1.4, Math.sin(a) * R); });
    rs.forEach((r, i) => link(r, rs[(i + 1) % n]));
  } else if (id === 'spine-leaf') {
    const sp = [box('Spine 1', -90, -90, 'switch'), box('Spine 2', 90, -90, 'switch')];
    const lf = [-240, -80, 80, 240].map((x, i) => box(`Leaf ${i + 1}`, x, 90, 'switch'));
    for (const s of sp) for (const l of lf) link(s, l);
  } else if (id === 'mpls') {
    const ce1 = box('CE1', -330, 0, 'box', 70, 34), pe1 = box('PE1', -180, 0), p1 = box('P1', -60, 0), p2 = box('P2', 60, 0), pe2 = box('PE2', 180, 0), ce2 = box('CE2', 330, 0, 'box', 70, 34);
    link(ce1, pe1); link(pe1, p1, { label: 'LSP' }); link(p1, p2); link(p2, pe2); link(pe2, ce2);
    p.texts.push({ id: uid('DT:'), text: 'MPLS core', x: cx - 90, y: cy - 50, size: 12, color: '#5B6270', b: true });
  } else if (id === 'mobile-core') {
    const ue = box('UE', -330, 0, 'box', 60, 34), ran = box('eNB / gNB', -190, 0, 'box', 100, 38);
    const amf = box('MME / AMF', -20, -70, 'server', 100, 38), smf = box('SMF', 120, -70, 'server', 80, 38);
    const upf = box('SGW / UPF', 60, 50, 'server', 100, 38), dn = box('Data network', 250, 50, 'cloud', 110, 50);
    link(ue, ran, { dash: 'dash', label: 'Radio' }); link(ran, amf, { curve: 'elbow', label: 'N2 / S1-MME' }); link(amf, smf); link(ran, upf, { curve: 'elbow', label: 'N3 / S1-U' }); link(smf, upf, { dash: 'dot', label: 'N4' }); link(upf, dn, { label: 'N6 / SGi' });
  } else if (id === 'ptp') {
    const gm = box('Grandmaster', 0, -120, 'server', 110, 38);
    const bc = [box('Boundary clock 1', -150, 0, 'router', 130, 38), box('Boundary clock 2', 150, 0, 'router', 130, 38)];
    bc.forEach(b => link(gm, b, { curve: 'elbow', arrow: 'to' }));
    [[-230, 0], [-70, 0], [70, 1], [230, 1]].forEach(([x, k], i) => link(bc[k], box(`Slave ${i + 1}`, x, 120, 'box', 80, 34), { curve: 'elbow', arrow: 'to' }));
  } else if (id === 'hub-spoke') {
    const hub = dev('Head office', 'building', 0, -40), dc = dev('Data centre', 'rack', 0, -210), wan = dev('WAN', 'cloud', 0, 80);
    link(dc, hub, { label: 'Dark fibre' }); link(hub, wan, { label: '1 Gb/s' });
    [-270, -90, 90, 270].forEach((x, i) => link(wan, dev(`Branch ${i + 1}`, 'house', x, 170), { curve: 'elbow', label: i === 3 ? 'LTE backup' : '100 Mb/s', dash: i === 3 ? 'dash' : undefined }));
  } else if (id === 'dual-homed') {
    const isp = [dev('Provider A', 'internet', -160, -170), dev('Provider B', 'internet', 160, -170)];
    const r = [dev('Router 1', 'cpe', -160, -50), dev('Router 2', 'cpe', 160, -50)], fw = dev('Firewall', 'firewall', 0, 50), sw = dev('Core switch', 'switch', 0, 150);
    link(isp[0], r[0], { label: 'BGP' }); link(isp[1], r[1], { label: 'BGP' }); link(r[0], r[1], { dash: 'dash', label: 'VRRP' });
    r.forEach(x => link(x, fw, { curve: 'elbow' })); link(fw, sw);
    [-180, -60, 60, 180].forEach((x, i) => link(sw, dev(['Users', 'Servers', 'Printers', 'Wi-Fi'][i], ['users', 'server', 'pc', 'wifi'][i], x, 250), { curve: 'elbow' }));
  } else if (id === 'wifi-floor') {
    const rooms: [string, number, number, number, number][] = [['Reception', -240, -90, 200, 140], ['Open office', 0, -90, 260, 140], ['Meeting room', 230, -90, 180, 140], ['Kitchen', -240, 80, 200, 160], ['Desks', 0, 80, 260, 160], ['Server room', 230, 80, 180, 160]];
    rooms.forEach(([t, x, y, w, h]) => { tinted({ text: '', x, y, w, h, color: '#9AA1AD' }); note(t, x - w / 2 + 8, y - h / 2 + 16, 10); });
    [[-200, -60], [20, -40], [-150, 120], [60, 140]].forEach(([x, y], i) => {
      p.boxes.push({ id: uid('DB:'), text: '', shape: 'circle', x: cx + x, y: cy + y, w: 210, h: 170, color: '#1E8E5A', fill: '#E8F5EE' });
      dev(`AP ${i + 1}`, 'wifi', x, y);
    });
    note('Green circles: about where each access point reaches. Move them over your own floor plan picture.', -330, 200, 10);
  } else if (id === 'flowchart') {
    const st = tinted({ text: 'Start', shape: 'circle', x: 0, y: -210, w: 110, h: 46 }), a = tinted({ text: 'Do the first step', x: 0, y: -120, w: 170, h: 46 });
    const q = tinted({ text: 'Is it done?', x: 0, y: -20, w: 150, h: 58, color: '#B7791F' }), fix = tinted({ text: 'Fix what is missing', x: 230, y: -20, w: 170, h: 46 });
    const b = tinted({ text: 'Do the next step', x: 0, y: 90, w: 170, h: 46 }), end = tinted({ text: 'End', shape: 'circle', x: 0, y: 180, w: 110, h: 46 });
    link(st, a, { arrow: 'to' }); link(a, q, { arrow: 'to' }); link(q, b, { arrow: 'to', label: 'Yes' }); link(q, fix, { arrow: 'to', label: 'No' }); link(fix, a, { arrow: 'to', curve: 'elbow' }); link(b, end, { arrow: 'to' });
  } else if (id === 'org-chart') {
    const lead = tinted({ text: 'Name\nDirector', x: 0, y: -160, w: 150, h: 52 });
    [-250, 0, 250].forEach((x, i) => {
      const m = tinted({ text: `Name\n${['Operations', 'Engineering', 'Sales'][i]} manager`, x, y: -40, w: 170, h: 52 });
      link(lead, m, { curve: 'elbow' });
      [0, 1].forEach(k => link(m, tinted({ text: 'Name\nRole', x: x - 50 + k * 100, y: 80, w: 90, h: 48, color: '#5B6270' }), { curve: 'elbow' }));
    });
  } else if (id === 'mind-map') {
    const mid = tinted({ text: 'The big idea', shape: 'circle', x: 0, y: 0, w: 170, h: 90, fs: 15 });
    ['Why', 'Who', 'What', 'How', 'When', 'Risks'].forEach((t, i) => {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2, b = tinted({ text: t, x: Math.cos(a) * 290, y: Math.sin(a) * 180, w: 120, h: 42, color: BRANCH[i] });
      link(mid, b, { color: BRANCH[i], width: 2 });
    });
  } else if (id === 'timeline') {
    p.ink.push({ id: uid('K:'), col: '#9AA1AD', kind: 'pen', straight: true, pts: [[cx - 360, cy, 3], [cx + 360, cy, 3]] });
    ['Jan', 'Mar', 'Jun', 'Sep', 'Dec'].forEach((m, i) => {
      const x = -300 + i * 150, up = i % 2 === 0;
      const dot: DBox = { id: uid('DB:'), text: '', shape: 'circle', x: cx + x, y: cy, w: 16, h: 16, color, fill: color };
      p.boxes.push(dot);
      link(dot, tinted({ text: `${m}\nWhat happened`, x, y: up ? -80 : 80, w: 130, h: 52 }), { color: '#9AA1AD', width: 1 });
    });
  } else if (id === 'swot') {
    const q: [string, string, number, number, string, string][] = [['Strengths', 'What we do well', -150, -110, '#1E8E5A', '#E8F5EE'], ['Weaknesses', 'Where we fall short', 150, -110, '#B7791F', '#FBF2E2'], ['Opportunities', 'What could help us', -150, 110, '#1F5FD6', '#EAF1FD'], ['Threats', 'What could hurt us', 150, 110, '#C4320A', '#FCEDE8']];
    for (const [t, sub, x, y, c, f] of q) { tinted({ text: `${t}\n${sub}`, x, y, w: 290, h: 210, color: c, fill: f, fs: 14 }); }
    note('Internal', -330, -110, 11); note('External', -330, 110, 11);
  } else if (id === 'fishbone') {
    const line = (x1: number, y1: number, x2: number, y2: number, col = '#5B6270', w = 2) => p.ink.push({ id: uid('K:'), col, kind: 'pen', straight: true, pts: [[cx + x1, cy + y1, w], [cx + x2, cy + y2, w]] });
    line(-360, 0, 230, 0, '#3F4652', 3);
    tinted({ text: 'The problem\n(the effect)', x: 310, y: 0, w: 150, h: 70, color: '#C4320A', fill: '#FCEDE8', fs: 13 });
    ['People', 'Process', 'Equipment', 'Materials', 'Environment', 'Measurement'].forEach((t, i) => {
      const x = -250 + (i % 3) * 190, up = i < 3, y = up ? -170 : 170;
      line(x, y, x + 90, 0);
      tinted({ text: t, x, y: up ? y - 22 : y + 22, w: 120, h: 34, color: BRANCH[i] });
      // causes sit left of the bone, where it is still near its box
      note('• a cause', x - 125, up ? y + 52 : y - 66, 10); note('• another cause', x - 125, up ? y + 92 : y - 26, 10);
    });
  } else if (id === 'sequence') {
    const who = ['User', 'Web app', 'API', 'Database'], xs = [-300, -100, 100, 300];
    who.forEach((t, i) => { tinted({ text: t, x: xs[i], y: -220, w: 120, h: 40 }); p.ink.push({ id: uid('K:'), col: '#B8BEC8', kind: 'pen', straight: true, pts: [[cx + xs[i], cy - 200, 1], [cx + xs[i], cy + 230, 1]] }); });
    const msg = (a: number, b: number, y: number, t: string, back = false) => {
      p.ink.push({ id: uid('K:'), col: back ? '#5B6270' : '#16181D', kind: 'arrow', straight: true, pts: [[cx + xs[a] + (b > a ? 6 : -6), cy + y, 1.5], [cx + xs[b] + (b > a ? -6 : 6), cy + y, 1.5]] });
      p.texts.push({ id: uid('DT:'), text: t, x: cx + Math.min(xs[a], xs[b]) + 14, y: cy + y - 8, size: 11, color: back ? '#5B6270' : '#16181D' });
    };
    msg(0, 1, -150, 'Clicks Sign in'); msg(1, 2, -105, 'POST /login'); msg(2, 3, -60, 'Find user by email');
    msg(3, 2, -15, 'User row', true); msg(2, 1, 30, '200 OK + token', true); msg(1, 0, 75, 'Shows the dashboard', true);
    note('Solid: a call. Grey: the answer. Add steps with the Arrow pen (A).', -360, 200, 10);
  } else if (id === 'architecture') {
    const users = tinted({ text: 'Users\nbrowser, phone', shape: 'cloud', x: -320, y: 0, w: 130, h: 80, color: '#5B6270' });
    const lb = tinted({ text: 'Load balancer', x: -150, y: 0, w: 120, h: 44 });
    const api = [tinted({ text: 'Web / API 1', shape: 'server', x: 10, y: -60, w: 120, h: 44 }), tinted({ text: 'Web / API 2', shape: 'server', x: 10, y: 60, w: 120, h: 44 })];
    const auth = tinted({ text: 'Auth service', x: 190, y: -150, w: 120, h: 44, color: '#6B47D6' }), orders = tinted({ text: 'Orders service', x: 190, y: 0, w: 130, h: 44, color: '#6B47D6' });
    const q = tinted({ text: 'Queue', x: 190, y: 150, w: 110, h: 44, color: '#B7791F' }), worker = tinted({ text: 'Worker', x: 340, y: 150, w: 100, h: 44, color: '#B7791F' });
    const db = tinted({ text: 'Database', shape: 'server', x: 340, y: -40, w: 110, h: 50, color: '#1E8E5A' }), cache = tinted({ text: 'Cache', x: 340, y: -150, w: 100, h: 44, color: '#1E8E5A' });
    link(users, lb, { arrow: 'to', label: 'HTTPS' }); api.forEach(a => { link(lb, a, { arrow: 'to' }); link(a, auth, { arrow: 'to' }); link(a, orders, { arrow: 'to' }); });
    link(orders, db, { arrow: 'to' }); link(auth, cache, { arrow: 'to' }); link(orders, q, { arrow: 'to', label: 'jobs' }); link(q, worker, { arrow: 'to' }); link(worker, db, { arrow: 'to' });
  } else if (id === 'pipeline') {
    const st = ['Commit', 'Build', 'Unit tests', 'Review', 'Staging', 'Production'].map((t, i) => tinted({ text: t, x: -330 + i * 132, y: -30, w: 110, h: 46, color: i === 5 ? '#1E8E5A' : color }));
    st.slice(1).forEach((b, i) => link(st[i], b, { arrow: 'to' }));
    const fail = tinted({ text: 'Fix and push again', x: -66, y: 110, w: 160, h: 44, color: '#C4320A' });
    link(st[2], fail, { arrow: 'to', label: 'fails', curve: 'elbow' }); link(fail, st[0], { arrow: 'to', curve: 'elbow' });
    note('Each box: what runs, how long it takes and who is told when it fails.', -360, 200, 10);
  } else if (id === 'state-machine') {
    const s = (t: string, x: number, y: number, c = color) => tinted({ text: t, shape: 'circle', x, y, w: 120, h: 60, color: c });
    const d = s('Draft', -300, 0), sub = s('Submitted', -100, 0), ap = s('Approved', 120, -110, '#1E8E5A'), rj = s('Rejected', 120, 110, '#C4320A'), done = s('Done', 330, -110, '#5B6270');
    link(d, sub, { arrow: 'to', label: 'submit' }); link(sub, ap, { arrow: 'to', label: 'approve' }); link(sub, rj, { arrow: 'to', label: 'reject' });
    link(rj, d, { arrow: 'to', label: 'edit', curve: 'elbow' }); link(ap, done, { arrow: 'to', label: 'close' });
  } else if (id === 'er') {
    const ent = (t: string, fields: string[], x: number, y: number) => tinted({ text: [t, ...fields].join('\n'), x, y, w: 170, h: 30 + fields.length * 18, fill: '#F7F9FC', fs: 12 });
    const cu = ent('Customer', ['id  (key)', 'name', 'email'], -270, -40), or = ent('Order', ['id  (key)', 'customer_id', 'date', 'total'], 0, -40);
    const it = ent('Order item', ['id  (key)', 'order_id', 'product_id', 'quantity'], 270, -40), pr = ent('Product', ['id  (key)', 'name', 'price'], 270, 150);
    link(cu, or, { arrow: 'to', label: '1 to many' }); link(or, it, { arrow: 'to', label: '1 to many' }); link(pr, it, { arrow: 'to', label: '1 to many' });
  } else if (id === 'dashboard') {
    p.texts.push({ id: uid('DT:'), text: 'Monthly dashboard', x: cx - 380, y: cy - 240, size: 22, color: '#16181D', b: true });
    note('Month · team · updated by', -380, -212, 11);
    [['$0', 'Revenue'], ['0', 'New customers'], ['0%', 'On time'], ['0', 'Open issues']].forEach(([n, l], i) => tinted({ text: `${n}\n${l}`, x: -285 + i * 190, y: -130, w: 170, h: 84, color: BRANCH[i], fill: '#F7F9FC', fs: 18 }));
    tinted({ text: 'Chart: in Sheets select the cells ›\nChart › Brick, then Your drawings here', x: -95, y: 70, w: 380, h: 220, color: '#9AA1AD', fs: 12 });
    p.tables.push({ id: uid('DT:'), x: cx + 120, y: cy - 40, cols: [150, 110], rows: [['Top five', 'Value'], ['', ''], ['', ''], ['', ''], ['', ''], ['', '']], header: true, fs: 11 });
    note('Numbers that update: in Sheets, Live puts a cell here and keeps it current.', -380, 220, 10);
  } else if (id === 'process-map') {
    // lanes are drawn lines, not boxes, so the arrows between steps run straight across them
    const lanes = ['Customer', 'Sales', 'Operations'], top = -200, lh = 140, rule = (y: number) => p.ink.push({ id: uid('K:'), col: '#C8CDD6', kind: 'pen', straight: true, pts: [[cx - 380, cy + y, 1], [cx + 380, cy + y, 1]] });
    lanes.forEach((t, i) => { rule(top + i * lh); note(t, -375, top + i * lh + 22, 12); });
    rule(top + lanes.length * lh);
    p.ink.push({ id: uid('K:'), col: '#C8CDD6', kind: 'pen', straight: true, pts: [[cx - 270, cy + top, 1], [cx - 270, cy + top + lanes.length * lh, 1]] });
    const mid = (i: number) => top + i * lh + lh / 2;
    const a = tinted({ text: 'Asks for a quote', x: -170, y: mid(0), w: 140, h: 44 }), b = tinted({ text: 'Prepares the quote', x: -10, y: mid(1), w: 150, h: 44 });
    const c = tinted({ text: 'Accepts?', x: 110, y: mid(0), w: 110, h: 50, color: '#B7791F' }), d = tinted({ text: 'Delivers', x: 300, y: mid(2), w: 120, h: 44 });
    const e = tinted({ text: 'Closes the request', x: 300, y: mid(0), w: 150, h: 44, color: '#5B6270' });
    link(a, b, { arrow: 'to' }); link(b, c, { arrow: 'to' }); link(c, d, { arrow: 'to', label: 'Yes' }); link(c, e, { arrow: 'to', label: 'No' });
  } else if (id === 'roadmap') {
    ['Q1', 'Q2', 'Q3', 'Q4'].forEach((q, i) => { tinted({ text: q, x: -190 + i * 170, y: -200, w: 160, h: 34, color: '#5B6270', fill: '#F3F4F6' }); });
    const rows = ['Product', 'Marketing', 'Operations'];
    rows.forEach((t, r) => {
      note(t, -380, -130 + r * 120, 12);
      const bars: [number, number, string][] = [[0, 1.6, 'Workstream item'], [1.8, 1.2, 'Next item']];
      for (const [start, len, label] of bars.map(([a, b, l]) => [a + r * 0.4, b, l] as [number, number, string])) tinted({ text: label, x: -275 + start * 170 + (len * 170) / 2, y: -120 + r * 120, w: len * 170 - 8, h: 38, color: BRANCH[r], fill: ['#EAF1FD', '#E8F5EE', '#FBF2E2'][r] });
    });
    note('Stretch a bar to change its dates; colour shows the workstream.', -380, 220, 10);
  } else if (id === 'funnel') {
    [['Leads', '1,000'], ['Qualified', '400'], ['Proposals', '120'], ['Won', '30']].forEach(([t, n], i) => tinted({ text: `${t}: ${n}`, x: -60, y: -150 + i * 95, w: 520 - i * 110, h: 74, color: BRANCH[i], fill: ['#EAF1FD', '#E8F5EE', '#FBF2E2', '#F1ECFC'][i], fs: 15 }));
    note('Conversion', 270, -165, 12); ['40%', '30%', '25%'].forEach((c, i) => note(`↓ ${c}`, 270, -110 + i * 95, 12));
  } else if (id === 'canvas') {
    const cell = (t: string, x: number, y: number, w: number, h: number) => tinted({ text: t, x, y, w, h, color: '#5B6270', fill: '#FFFFFF', fs: 12 });
    cell('Key partners', -300, -50, 150, 340); cell('Key activities', -150, -135, 150, 170); cell('Key resources', -150, 35, 150, 170);
    cell('Value proposition', 0, -50, 150, 340); cell('Customer relationships', 150, -135, 150, 170); cell('Channels', 150, 35, 150, 170);
    cell('Customer segments', 300, -50, 150, 340); cell('Cost structure', -150, 205, 450, 100); cell('Revenue streams', 225, 205, 300, 100);
  } else if (id === 'journey') {
    ['Aware', 'Consider', 'Buy', 'Use', 'Recommend'].forEach((t, i) => {
      const x = -300 + i * 150;
      tinted({ text: t, x, y: -200, w: 135, h: 40, color: BRANCH[i] });
      ['Does', 'Thinks', 'Pain point'].forEach((r, k) => tinted({ text: r === 'Pain point' ? 'Where it hurts' : `${r}…`, x, y: -110 + k * 110, w: 135, h: 90, color: '#C8CDD6', fill: r === 'Pain point' ? '#FCEDE8' : '#FFFFFF', fs: 11 }));
    });
  } else if (id === 'experiment') {
    const st = ['Question', 'Hypothesis', 'Method', 'Data', 'Analysis', 'Conclusion'].map((t, i) => tinted({ text: t, x: -300 + (i % 3) * 300, y: i < 3 ? -90 : 90, w: 170, h: 54, color: BRANCH[i] }));
    link(st[0], st[1], { arrow: 'to' }); link(st[1], st[2], { arrow: 'to' }); link(st[2], st[5 - 0 - 2], { arrow: 'to', curve: 'elbow' });
    link(st[3], st[4], { arrow: 'to' }); link(st[4], st[5], { arrow: 'to' });
    note('Under each box: one line on what you did or found.', -360, 200, 10);
  } else if (id === 'storyboard') {
    for (let i = 0; i < 6; i++) {
      const x = -260 + (i % 3) * 260, y = i < 3 ? -120 : 120;
      tinted({ text: `Frame ${i + 1}`, x, y: y - 20, w: 220, h: 124, color: '#9AA1AD', fill: '#F7F9FC', fs: 11 });
      note('Shot: …   Voice: …', x - 110, y + 60, 10);
    }
  }
  return { kind: 'pdfbrick-drawing', page: p };
}

// ---------------------------------------------------------------- exports (visible items only)
// how wide text is: measured where a canvas is at hand, else counted (wide letters a full em, bold a little wider),
// so an exported picture's edges never cut a label off
let meter: CanvasRenderingContext2D | null | undefined;
function textW(t: string, size: number, bold = false): number {
  if (meter === undefined) meter = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  if (meter) { meter.font = `${bold ? 600 : 400} ${size}px "Noto Sans", "Segoe UI", sans-serif`; return meter.measureText(t).width * 1.04; }
  return [...t].reduce((n, ch) => n + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFF60]/.test(ch) ? 1 : 0.62), 0) * size * (bold ? 1.08 : 1);
}

export const drawnBounds = (p: DPage, opts: { notes: boolean; drawing: boolean }, prims: Prim[] = toPrims(p, opts)) => boundsOf(prims, textW);

/** A text box's HTML as XHTML, so it can sit inside an .svg file (an XML file: <br> and &nbsp; would break it). */
export function xhtml(html: string): string {
  if (typeof DOMParser !== 'undefined' && typeof XMLSerializer !== 'undefined') {
    const host = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstElementChild;
    if (host) { const ser = new XMLSerializer(); return Array.from(host.childNodes, n => ser.serializeToString(n)).join('').replace(/&nbsp;/g, '&#160;'); }
  }
  return html.replace(/<(br|hr|img|wbr)\b([^>]*?)\/?>/gi, '<$1$2/>').replace(/&nbsp;/g, '&#160;');
}

/** The page as an .svg file. `frames`: text boxes already laid out as words (Save as PNG draws those, since a picture
 *  holding HTML cannot be turned into a PNG), else each text box goes in as XHTML. `white`: a white page behind it. */
export function exportSvg(p: DPage, opts: { notes: boolean; drawing: boolean }, frames?: Map<string, Prim[]>, white = true): string | null {
  p = cleanPage(p);
  // worked out once: the bounds and the picture come from the same primitives
  const prims = toPrims(p, opts).flatMap(pr => (pr.t !== 'frame' ? [pr] : frames ? frames.get(pr.id) ?? [] : [{ ...pr, html: xhtml(pr.html) }]));
  const bb = drawnBounds(p, opts, prims);
  if (!bb) return null;
  // characters XML does not allow (control codes pasted into a text) are left out
  const body = toSvg(prims, new Set()).replace(/ data-id="[^"]*"/g, '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bb.x} ${bb.y} ${bb.w} ${bb.h}" width="${Math.round(bb.w)}" height="${Math.round(bb.h)}" font-family="Inter, Helvetica, Arial, sans-serif">${white ? `<rect x="${bb.x}" y="${bb.y}" width="${bb.w}" height="${bb.h}" fill="#fff"/>` : ''}${body}</svg>`;
}

/** A device icon as a picture draw.io can show: its path on the 24 x 24 grid, in the box's colour. */
function glyphUri(icon: string, color: string): string {
  const body = GFILL.has(icon) ? `<path d="${GLYPH[icon]} ${GHOLE[icon] ?? ''}" fill="${color}" fill-rule="evenodd"/>${GTOP[icon] ? `<path d="${GTOP[icon]}" fill="${color}" fill-rule="evenodd"/>` : ''}`
    : `<path d="${GLYPH[icon]}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`;
  return `data:image/svg+xml,${btoa(svg)}`;
}

/* (characters XML does not allow, control codes and halves of a letter, are left out, as in the other exports) */
const xmlEsc = (s: string) => s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#xa;');

/** draw.io (diagrams.net) file. Works for pages with only pictures or areas too (DR292). */
export function exportDrawio(p: DPage, opts: { notes: boolean; drawing: boolean }, name = 'PDFBrick drawing'): string {
  p = cleanPage(p);
  p = withoutHidden(p);
  const on = (l?: string) => (l === 'notes' ? opts.notes : opts.drawing);
  const cells: string[] = [], clear = (op: number | undefined, ...of: string[]) => (op !== undefined && op < 1 ? of.map(k => `${k}=${Math.round(op * 100)};`).join('') : '');
  /* a box with fields of its own: they stand under its words, as on the page, and are the shape's data (an <object> round it) */
  const cellOf = (b: DBox, style: string) => {
    const at = ` id="${xmlEsc(b.id)}"`, rows = Object.entries(b.props ?? {}).filter(([k, v]) => k && v), words = xmlEsc([b.text, ...rows.map(([k, v]) => `${k}: ${v}`)].join('\n')), used = new Set(['id', 'label', 'placeholders', 'link', 'tooltip', 'tags', 'xmlns']);
    const name = (k: string) => { const s = k.replace(/[^\p{L}\p{N}_.-]/gu, '_').replace(/^(?![\p{L}_])/u, '_'); let n = s, i = 2; while (used.has(n)) n = `${s}_${i++}`; used.add(n); return n; };
    const cell = `<mxCell${rows.length ? '' : `${at} value="${words}"`} style="${style}" vertex="1" parent="1"><mxGeometry x="${b.x - b.w / 2}" y="${b.y - b.h / 2}" width="${b.w}" height="${b.h}" as="geometry"/></mxCell>`;
    return rows.length ? `<object${at} label="${words}"${rows.map(([k, v]) => ` ${name(k)}="${xmlEsc(v)}"`).join('')}>${cell}</object>` : cell;
  };
  const shapeStyle: Record<string, string> = { box: 'rounded=1;', circle: 'ellipse;', router: 'rounded=1;arcSize=40;', server: 'shape=process;', switch: 'shape=process;', cloud: 'ellipse;shape=cloud;', stamp: 'ellipse;', diamond: 'rhombus;', slant: 'shape=parallelogram;perimeter=parallelogramPerimeter;' };
  // covers first, so they sit behind, as on the page
  for (const c of p.covers ?? []) cells.push(`<mxCell id="${xmlEsc(c.id)}" value="" style="rounded=0;fillColor=${c.fill};strokeColor=none;" vertex="1" parent="1"><mxGeometry x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" as="geometry"/></mxCell>`);
  const written = new Set<string>();
  for (const b of p.boxes) if (on(b.layer)) {
    written.add(b.id);
    const font = `fontSize=${b.fs ?? (b.icon ? 10 : 11)};fontStyle=${(b.b === false ? 0 : 1) + (b.i ? 2 : 0)};${b.tc ? `fontColor=${boxInk(b, pageInk(p))};` : ''}`;
    // a device: its icon as a picture, its name under it, as Draw shows it
    const icon = b.icon && GLYPH[b.icon] ? glyphUri(b.icon, b.color || '#1F5FD6') : '';
    if (icon) cells.push(cellOf(b, `shape=image;image=${icon};aspect=fixed;imageAspect=0;verticalLabelPosition=bottom;verticalAlign=top;labelBackgroundColor=none;whiteSpace=wrap;html=0;${font}`));
    else cells.push(cellOf(b, `${shapeStyle[b.shape] || ''}whiteSpace=wrap;html=0;strokeColor=${b.color || '#1F5FD6'};fillColor=${b.fill || '#FFFFFF'};${clear(b.op, 'fillOpacity', 'strokeOpacity')}${font}`));
  }
  // a line keeps its type's look (colour, dash, weight, curve), its ports, and is left out with a box that is left out
  const port = (j: DLink['ja'], k: 'exit' | 'entry') => (j ? `${k}X=${(j.u + 1) / 2};${k}Y=${(j.v + 1) / 2};${k}Dx=0;${k}Dy=0;` : '');
  if (opts.drawing) for (const l of p.links) if (written.has(l.a) && written.has(l.b)) {
    const st = styled(l), dash = l.radio ? 'dashed=1;dashPattern=2 3;' : st.dash === 'dot' ? 'dashed=1;dashPattern=1 3;' : st.dash ? 'dashed=1;' : '';
    const look = `${st.double ? 'shape=link;' : ''}${st.curved ? 'curved=1;' : ''}${dash}strokeColor=${st.color || '#16181D'};strokeWidth=${st.width || 1.5};${clear(l.op, 'strokeOpacity')}`;
    cells.push(`<mxCell id="${xmlEsc(l.id)}" value="${xmlEsc(l.label || '')}" style="${l.curve === 'elbow' ? 'edgeStyle=orthogonalEdgeStyle;' : ''}endArrow=${l.arrow === 'to' || l.arrow === 'both' ? 'block' : 'none'};startArrow=${l.arrow === 'from' || l.arrow === 'both' ? 'block' : 'none'};${look}${port(l.ja, 'exit')}${port(l.jb, 'entry')}" edge="1" parent="1" source="${xmlEsc(l.a)}" target="${xmlEsc(l.b)}"><mxGeometry relative="1" as="geometry"/></mxCell>`);
  }
  for (const t of p.texts) if (on(t.layer)) cells.push(`<mxCell id="${xmlEsc(t.id)}" value="${xmlEsc(t.text)}" style="text;align=left;verticalAlign=top;fontSize=${t.size || 12};fontColor=${t.color || '#16181D'};${t.mono ? 'fontFamily=Courier New;' : ''}${t.b ? 'fontStyle=1;' : ''}${clear(t.op, 'textOpacity')}" vertex="1" parent="1"><mxGeometry x="${t.x}" y="${t.y - (t.size || 12)}" width="${Math.max(40, Math.max(...t.text.split('\n').map(s => s.length)) * (t.size || 12) * 0.6)}" height="${t.text.split('\n').length * (t.size || 12) * 1.3}" as="geometry"/></mxCell>`);
  // text boxes as rich text cells, pen strokes as lines through their points
  for (const f of p.frames ?? []) if (on(f.layer)) cells.push(`<mxCell id="${xmlEsc(f.id)}" value="${xmlEsc(f.html)}" style="text;html=1;whiteSpace=wrap;align=left;verticalAlign=top;overflow=visible;${f.fill ? `fillColor=${f.fill};` : ''}${f.border ? `strokeColor=${f.border};` : ''}" vertex="1" parent="1"><mxGeometry x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" as="geometry"/></mxCell>`);
  for (const k of p.ink) if (on(k.layer) && k.pts.length > 1) {
    const w = k.pts.reduce((s, q) => s + (q[2] || 2), 0) / k.pts.length * (k.kind === 'marker' ? 2 : 1), pt = (q: number[], as: string) => `<mxPoint x="${q[0]}" y="${q[1]}"${as ? ` as="${as}"` : ''}/>`;
    const style = `endArrow=${k.kind === 'arrow' ? 'block' : 'none'};startArrow=none;${k.straight ? '' : 'curved=1;'}${k.dash ? 'dashed=1;' : ''}${k.kind === 'hl' ? 'opacity=35;' : clear(k.op, 'strokeOpacity')}strokeColor=${k.col};strokeWidth=${Math.round(w * 10) / 10};`;
    cells.push(`<mxCell id="${xmlEsc(k.id)}" value="" style="${style}" edge="1" parent="1"><mxGeometry relative="1" as="geometry">${pt(k.pts[0], 'sourcePoint')}${pt(k.pts[k.pts.length - 1], 'targetPoint')}${k.pts.length > 2 ? `<Array as="points">${k.pts.slice(1, -1).map(q => pt(q, '')).join('')}</Array>` : ''}</mxGeometry></mxCell>`);
  }
  if (opts.notes) for (const n of p.notes) cells.push(`<mxCell id="${xmlEsc(n.id)}" value="${xmlEsc(n.text)}" style="shape=note;whiteSpace=wrap;fillColor=#FFF4C2;strokeColor=#E2C94A;" vertex="1" parent="1"><mxGeometry x="${n.x}" y="${n.y}" width="160" height="${Math.max(60, 16 + 16 * n.text.split('\n').reduce((k, l) => k + Math.max(1, Math.ceil(l.length / 26)), 0))}" as="geometry"/></mxCell>`);   /* as tall as its wrapped lines */
  for (const t of p.tables) if (on(t.layer)) {
    const s = tableSize(t), html = `<table border="1" style="border-collapse:collapse">${t.rows.map((r, i) => `<tr>${r.map(c => `<${t.header && i === 0 ? 'th' : 'td'}>${c.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</${t.header && i === 0 ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</table>`;
    cells.push(`<mxCell id="${xmlEsc(t.id)}" value="${xmlEsc(html)}" style="text;html=1;overflow=fill;" vertex="1" parent="1"><mxGeometry x="${t.x}" y="${t.y}" width="${s.w}" height="${s.h}" as="geometry"/></mxCell>`);
  }
  for (const i of p.pics) if (on(i.layer)) cells.push(`<mxCell id="${xmlEsc(i.id)}" value="" style="shape=image;aspect=fixed;image=${i.src.replace(';base64', '')};" vertex="1" parent="1"><mxGeometry x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}" as="geometry"/></mxCell>`);
  return `<mxfile host="PDFBrick"><diagram name="${xmlEsc(name)}"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel></diagram></mxfile>`;
}

// ---------------------------------------------------------------- search
/** Every piece of words in a drawing: box names, fields, lines, texts, notes, table cells. */
export function drawingTexts(p: DPage): { id: string; text: string; at: Pt }[] {
  const out: { id: string; text: string; at: Pt }[] = [];
  for (const b of p.boxes) { out.push({ id: b.id, text: b.text, at: { x: b.x, y: b.y } }); for (const [k, v] of Object.entries(b.props || {})) out.push({ id: b.id, text: `${k}: ${v}`, at: { x: b.x, y: b.y } }); }
  for (const t of p.texts) out.push({ id: t.id, text: t.text, at: { x: t.x, y: t.y } });
  for (const n of p.notes) out.push({ id: n.id, text: n.text, at: { x: n.x, y: n.y } });
  for (const l of p.links) if (l.label) { const a = p.boxes.find(b => b.id === l.a), b = p.boxes.find(x => x.id === l.b); if (a && b) out.push({ id: l.id, text: l.label, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }); }
  for (const f of p.frames) { const d = typeof DOMParser !== 'undefined' ? new DOMParser().parseFromString(f.html, 'text/html').body.textContent ?? '' : f.html.replace(/<[^>]+>/g, ' '); out.push({ id: f.id, text: d.replace(/\s+/g, ' ').trim(), at: { x: f.x, y: f.y + 10 } }); }
  for (const t of p.tables) t.rows.forEach((r, ri) => r.forEach((c, ci) => { if (c) out.push({ id: t.id, text: c, at: { x: t.x + t.cols.slice(0, ci).reduce((a, b) => a + b, 0) + 4, y: t.y + ri * ROW_H(t) } }); }));
  return out.filter(x => x.text.trim());
}

export type { DText, DPic };
