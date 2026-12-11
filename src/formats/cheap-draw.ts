// Drawings made from what the readers found: a HAR waterfall, a graph laid out, a family tree by generation. Each is a
// clip centred on 0,0 that Draw places on a new page, made of normal boxes, links and text the person can edit.
import { uid, type DPage, type DBox } from '../draw/model';
import type { Clip } from '../draw/features';
import type { Har, Graph, readGedcom } from './cheap';
import { tn, currentLang } from '../i18n/i18n';

const empty = (): DPage => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] });
const INK = '#16181D', MUTED = '#5B6270';
const PALETTE = ['#1F5FD6', '#E5484D', '#1E8E5A', '#B7791F', '#6B47D6', '#0F7B74', '#C2410C', '#5B6270'];
const clip = (page: DPage): Clip => ({ kind: 'pdfbrick-drawing', page });

// ---------------------------------------------------------------- HAR waterfall
export const WATERFALL_MAX = 150;
const PHASES: [keyof Har['entries'][number], string, string][] = [['blocked', 'Blocked', '#C9CED6'], ['dns', 'DNS', '#0F7B74'], ['connect', 'Connect', '#B7791F'], ['tls', 'TLS', '#6B47D6'], ['send', 'Send', '#5B6270'], ['wait', 'Wait (TTFB)', '#1E8E5A'], ['receive', 'Receive', '#1F5FD6']];

export function harWaterfall(title: string, h: Har): Clip {
  const p = empty(), list = h.entries.slice(0, WATERFALL_MAX);
  // in a HAR file the TLS time is part of the connect time (it happens inside it), so connect is drawn without it
  const parts = (e: Har['entries'][number]) => PHASES.map(([k, name, col]) => [k, name, col, k === 'connect' && e.tls > 0 && e.connect >= e.tls ? e.connect - e.tls : (e[k] as number)] as const);
  const end = Math.max(1, ...list.map(e => e.start + Math.max(e.total, parts(e).reduce((a, p) => a + p[3], 0))));
  const LABEL = 190, W = 520, ROW = 11, x0 = -(LABEL + W) / 2 + LABEL, top = -(list.length * ROW) / 2;
  const sx = (ms: number) => (ms / end) * W;
  p.texts.push({ id: uid('DT:'), text: title, x: x0 - LABEL, y: top - 46, size: 13, color: INK, b: true });
  p.texts.push({ id: uid('DT:'), text: h.total > list.length ? tn(h.entries.length, '{n} request, the first {drawn} drawn · {ms} ms from first to last', '{n} requests, the first {drawn} drawn · {ms} ms from first to last', { drawn: list.length, ms: Math.round(end).toLocaleString(currentLang()) }) : tn(h.entries.length, '{n} request · {ms} ms from first to last', '{n} requests · {ms} ms from first to last', { ms: Math.round(end).toLocaleString(currentLang()) }), x: x0 - LABEL, y: top - 30, size: 8, color: MUTED });
  PHASES.forEach(([, name, col], i) => {
    p.boxes.push({ id: uid('DB:'), text: '', shape: 'box', x: x0 + i * 70 + 4, y: top - 14, w: 8, h: 6, color: col, fill: col });
    p.texts.push({ id: uid('DT:'), text: name, x: x0 + i * 70 + 11, y: top - 10, size: 7, color: MUTED });
  });
  // a time scale every round step
  let step = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 30000, 60000].find(s => end / s <= 8) ?? 120000;
  /* past two minutes the step keeps growing, so a huge time still gets about eight lines */
  while (Number.isFinite(end) && end / step > 8) step *= 2;
  for (let t = 0, k = 0; t <= end && k <= 20; t += step, k++) {
    p.ink.push({ id: uid('K:'), col: '#E3E6EB', kind: 'pen', straight: true, pts: [[x0 + sx(t), top - 4, 0.5], [x0 + sx(t), top + list.length * ROW, 0.5]] });
    p.texts.push({ id: uid('DT:'), text: t >= 1000 ? `${t / 1000} s` : `${t} ms`, x: x0 + sx(t) + 2, y: top + list.length * ROW + 3, size: 6, color: MUTED });
  }
  list.forEach((e, i) => {
    const y = top + i * ROW + ROW / 2;
    const bad = e.status >= 400 || e.status === 0;
    p.texts.push({ id: uid('DT:'), text: `${e.status || 'fail'} ${e.method} ${e.host}${e.path}`.slice(0, 44), x: x0 - LABEL, y: y + 3, size: 6.5, color: bad ? '#A3261B' : INK, mono: true });
    let t = e.start;
    const phases: (readonly [string, string, string, number])[] = parts(e).filter(p => p[3] > 0);
    if (!phases.length && e.total) phases.push(['wait', 'Wait', '#1E8E5A', e.total]);
    for (const [, , col, d] of phases) {
      const w = Math.max(0.8, sx(d));
      p.boxes.push({ id: uid('DB:'), text: '', shape: 'box', x: x0 + sx(t) + w / 2, y, w, h: 7, color: col, fill: col });
      t += d;
    }
  });
  return clip(p);
}

// ---------------------------------------------------------------- graphs
export const GRAPH_DRAW_MAX = 600;
export function graphClip(title: string, g: Graph): { clip: Clip; laid: 'file' | 'spring' | 'circle'; drawn: number; linked: number } {
  const nodes = g.nodes.slice(0, GRAPH_DRAW_MAX), ids = new Set(nodes.map(n => n.id));
  // a node linked to itself keeps its link (drawn as a small loop)
  const edges = g.edges.filter(e => ids.has(e.a) && ids.has(e.b));
  const between = edges.filter(e => e.a !== e.b);
  const pos = new Map<string, [number, number]>();
  // a node with only one of x and y has no position: it is placed like the others without one
  const has = (n: Graph['nodes'][number]) => Number.isFinite(n.x) && Number.isFinite(n.y);
  const placed = nodes.filter(has);
  let laid: 'file' | 'spring' | 'circle' = 'circle';
  const spread = (k: 'x' | 'y') => Math.max(...placed.map(n => n[k]!)) - Math.min(...placed.map(n => n[k]!));
  if (placed.length >= nodes.length * 0.8 && placed.length > 1 && (spread('x') > 1 || spread('y') > 1)) { laid = 'file'; const lowest = Math.max(...placed.map(n => n.y!)) + 60, left = Math.min(...placed.map(n => n.x!)); let k2 = 0; nodes.forEach(n => pos.set(n.id, has(n) ? [n.x!, n.y!] : [left + (k2++) * 60, lowest])); }
  else {
    nodes.forEach((n, i) => { const a = (i / nodes.length) * Math.PI * 2; pos.set(n.id, [Math.cos(a) * 300, Math.sin(a) * 300]); });
    if (nodes.length <= 300) { laid = 'spring'; spring(nodes.map(n => n.id), between, pos); }
  }
  // fit into about 720 × 460
  const xs = [...pos.values()].map(p => p[0]), ys = [...pos.values()].map(p => p[1]);
  const x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys);
  const k = Math.min(720 / Math.max(1, x2 - x1), 460 / Math.max(1, y2 - y1), 2.5);
  const small = nodes.length > 80;
  const groups = [...new Set(nodes.map(n => n.group).filter(Boolean))] as string[];
  const p = empty(), box = new Map<string, DBox>();
  for (const n of nodes) {
    const [x, y] = pos.get(n.id)!, col = n.group ? PALETTE[groups.indexOf(n.group) % PALETTE.length] : '#1F5FD6';
    const label = n.label.slice(0, 40);
    const b: DBox = small ? { id: uid('DB:'), text: '', shape: 'circle', x: (x - (x1 + x2) / 2) * k, y: (y - (y1 + y2) / 2) * k, w: 8, h: 8, color: col, fill: col }
      : { id: uid('DB:'), text: label, shape: 'box', x: (x - (x1 + x2) / 2) * k, y: (y - (y1 + y2) / 2) * k, w: Math.max(56, Math.min(180, label.length * 5.6 + 18)), h: 26, color: col, fs: 9 };
    p.boxes.push(b); box.set(n.id, b);
    if (small && nodes.length <= 250) p.texts.push({ id: uid('DT:'), text: label.slice(0, 24), x: b.x + 6, y: b.y - 4, size: 6, color: INK });
  }
  for (const e of edges.slice(0, 4000)) p.links.push({ id: uid('DL:'), a: box.get(e.a)!.id, b: box.get(e.b)!.id, arrow: (e.directed ?? g.directed) ? 'to' : '', label: small ? undefined : e.label.slice(0, 30) || undefined, color: '#8A919E' });
  p.texts.push({ id: uid('DT:'), text: title, x: -360, y: -262, size: 13, color: INK, b: true });
  groups.slice(0, 8).forEach((gname, i) => p.texts.push({ id: uid('DT:'), text: `● ${gname.slice(0, 20)}`, x: -360 + i * 90, y: 252, size: 8, color: PALETTE[i % PALETTE.length] }));
  return { clip: clip(p), laid, drawn: nodes.length, linked: Math.min(edges.length, 4000) };
}

/** A spring layout (Fruchterman–Reingold), deterministic, for up to a few hundred nodes. */
function spring(ids: string[], edges: { a: string; b: string }[], pos: Map<string, [number, number]>) {
  const n = ids.length, area = 600 * 400, kk = Math.sqrt(area / Math.max(1, n));
  let t = 60;
  for (let it = 0; it < 160; it++) {
    const d = new Map(ids.map(id => [id, [0, 0] as [number, number]]));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = pos.get(ids[i])!, b = pos.get(ids[j])!;
      let dx = a[0] - b[0], dy = a[1] - b[1]; const dist = Math.hypot(dx, dy) || 0.01;
      const f = (kk * kk) / dist; dx = (dx / dist) * f; dy = (dy / dist) * f;
      d.get(ids[i])![0] += dx; d.get(ids[i])![1] += dy; d.get(ids[j])![0] -= dx; d.get(ids[j])![1] -= dy;
    }
    for (const e of edges) {
      const a = pos.get(e.a)!, b = pos.get(e.b)!;
      let dx = a[0] - b[0], dy = a[1] - b[1]; const dist = Math.hypot(dx, dy) || 0.01;
      const f = (dist * dist) / kk; dx = (dx / dist) * f; dy = (dy / dist) * f;
      d.get(e.a)![0] -= dx; d.get(e.a)![1] -= dy; d.get(e.b)![0] += dx; d.get(e.b)![1] += dy;
    }
    for (const id of ids) {
      const p = pos.get(id)!, v = d.get(id)!, len = Math.hypot(v[0], v[1]) || 1;
      p[0] += (v[0] / len) * Math.min(len, t); p[1] += (v[1] / len) * Math.min(len, t);
    }
    t *= 0.97;
  }
}

// ---------------------------------------------------------------- family tree
export const TREE_MAX = 400;
export function treeClip(title: string, g: ReturnType<typeof readGedcom>): { clip: Clip; drawn: number } {
  const fam = new Map(g.families.map(f => [f.id, f]));
  const byId = new Map(g.people.map(p => [p.id, p]));
  const parents = (id: string) => { const f = fam.get(byId.get(id)?.famc[0] ?? ''); return f ? [f.husb, f.wife].filter(x => byId.has(x)) : []; };
  const gen = new Map<string, number>();
  const genOf = (id: string, seen = new Set<string>()): number => {
    if (gen.has(id)) return gen.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const ps = parents(id), v = ps.length ? Math.max(...ps.map(p => genOf(p, seen))) + 1 : 0;
    gen.set(id, v); return v;
  };
  const people = g.people.slice(0, TREE_MAX);
  people.forEach(p => genOf(p.id));
  // a partner without parents in the file sits on their partner's row
  for (const f of g.families) if (gen.has(f.husb) && gen.has(f.wife)) { const m = Math.max(gen.get(f.husb)!, gen.get(f.wife)!); if (!parents(f.husb).length) gen.set(f.husb, m); if (!parents(f.wife).length) gen.set(f.wife, m); }
  const rows = new Map<number, string[]>();
  for (const p of people) { const r = gen.get(p.id)!; rows.set(r, [...(rows.get(r) ?? []), p.id]); }
  const x = new Map<string, number>();
  const W = 140, H = 84, p = empty(), box = new Map<string, DBox>();
  for (const r of [...rows.keys()].sort((a, b) => a - b)) {
    const ids = rows.get(r)!;
    const key = (id: string) => { const ps = parents(id).filter(q => x.has(q)); return ps.length ? ps.reduce((a, q) => a + x.get(q)!, 0) / ps.length : Infinity; };
    ids.sort((a, b) => key(a) - key(b));
    // partners side by side
    const ordered: string[] = [];
    for (const id of ids) {
      if (ordered.includes(id)) continue;
      ordered.push(id);
      for (const fid of byId.get(id)!.fams) { const f = fam.get(fid); const other = f && (f.husb === id ? f.wife : f.husb); if (other && ids.includes(other) && !ordered.includes(other)) ordered.push(other); }
    }
    ordered.forEach((id, i) => x.set(id, (i - (ordered.length - 1) / 2) * W));
    ordered.forEach(id => {
      const q = byId.get(id)!, life = [q.born && `b. ${q.born}`, q.died && q.died !== 'yes' && `d. ${q.died}`].filter(Boolean).join(' · ');
      const b: DBox = { id: uid('DB:'), text: `${(q.name || q.id).slice(0, 34)}${life ? `\n${life}` : ''}`, shape: 'box', x: x.get(id)!, y: r * H, w: 116, h: life ? 38 : 28, color: q.sex === 'F' ? '#C2410C' : q.sex === 'M' ? '#1F5FD6' : '#5B6270', fs: 8 };
      p.boxes.push(b); box.set(id, b);
    });
  }
  for (const f of g.families) {
    const a = box.get(f.husb), b = box.get(f.wife);
    if (a && b) p.links.push({ id: uid('DL:'), a: a.id, b: b.id, dash: 'dash', color: '#8A919E' });
    for (const k of f.kids) { const c = box.get(k), par = a ?? b; if (c && par) p.links.push({ id: uid('DL:'), a: par.id, b: c.id, curve: 'elbow', color: '#8A919E' }); }
  }
  const minY = Math.min(...p.boxes.map(b => b.y)), minX = Math.min(...p.boxes.map(b => b.x - b.w / 2));
  p.texts.push({ id: uid('DT:'), text: title, x: minX, y: minY - 44, size: 13, color: INK, b: true });
  p.texts.push({ id: uid('DT:'), text: tn(people.length, '{n} person by generation · dashed lines join partners', '{n} people by generation · dashed lines join partners'), x: minX, y: minY - 28, size: 8, color: MUTED });
  // centre on 0,0
  const cx = (Math.min(...p.boxes.map(b => b.x)) + Math.max(...p.boxes.map(b => b.x))) / 2, cy = (minY + Math.max(...p.boxes.map(b => b.y))) / 2;
  p.boxes.forEach(b => { b.x -= cx; b.y -= cy; }); p.texts.forEach(t => { t.x -= cx; t.y -= cy; });
  return { clip: clip(p), drawn: people.length };
}
