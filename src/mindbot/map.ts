// The map in MindBot's part of Ask's Memory window: what you told MindBot, as points and links. You in the middle;
// what you told it about yourself around you; what those people and things are linked to further out. Drawn once, as
// still SVG (nothing moves), and loaded only when the map is asked for. Ported from MindBot (site/mind-map.ts at the
// pinned commit); its data is MindBot's own (bot.mind().map).
import type { Mind } from 'mindbot';
import { esc } from '../core/esc';
import { en } from '../agent/en';

export function drawMindMap(box: HTMLElement, map: Mind['map'], pick: (id: string) => void): void {
  const cx = 320, cy = 210;
  const at = new Map<string, { x: number; y: number }>();
  const you = map.nodes.find(n => n.kind === 'you');
  const touches = (n: { id: string }, m: string) => map.links.some(l => (l.from === m && l.to === n.id) || (l.to === m && l.from === n.id));
  /* the first ring: what you told about yourself, and every person; the outer ring: what those are linked to */
  const near = map.nodes.filter(n => n !== you && (touches(n, 'you') || n.kind === 'person'));
  const far = map.nodes.filter(n => n !== you && !near.includes(n));
  if (you) at.set(you.id, { x: cx, y: cy });
  near.forEach((n, k) => { const a = -Math.PI / 2 + (2 * Math.PI * k) / Math.max(near.length, 1); at.set(n.id, { x: cx + 160 * Math.cos(a), y: cy + 120 * Math.sin(a) }); });
  /* the outer ring: beside what each is linked to, fanned out when several share one */
  const fan = new Map<string, number>();
  far.forEach((n, k) => {
    const l = map.links.find(x => (x.from === n.id && at.has(x.to)) || (x.to === n.id && at.has(x.from)));
    const by = l ? (l.from === n.id ? l.to : l.from) : '';
    const p = by ? at.get(by)! : null;
    const i = fan.get(by) ?? 0; fan.set(by, i + 1);
    const base = p && (p.x !== cx || p.y !== cy) ? Math.atan2(p.y - cy, p.x - cx) : -Math.PI / 2 + (2 * Math.PI * k) / Math.max(far.length, 1);
    const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.35;
    at.set(n.id, { x: cx + 290 * Math.cos(a), y: cy + 215 * Math.sin(a) });
  });
  const pos = (id: string) => at.get(id) ?? { x: cx, y: cy };
  const labels = map.links.length <= 24;
  const lines = map.links.map(l => {
    const a = pos(l.from), b = pos(l.to);
    return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"/>${labels ? `<text class="rel" x="${((a.x + b.x) / 2).toFixed(1)}" y="${((a.y + b.y) / 2 - 4).toFixed(1)}">${esc(l.label)}</text>` : ''}`;
  }).join('');
  const dots = map.nodes.map(n => {
    const p = pos(n.id), r = n.kind === 'you' ? 30 : n.kind === 'person' ? 22 : 7;
    const text = n.kind === 'thing' ? `<text x="${p.x.toFixed(1)}" y="${(p.y + 20).toFixed(1)}">${esc(n.label)}</text>` : `<text x="${p.x.toFixed(1)}" y="${(p.y + 4).toFixed(1)}">${esc(n.label.length > 11 ? `${n.label.slice(0, 10)}…` : n.label)}</text>`;
    return `<g class="pt ${n.kind}" data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(en('{name}: show its facts', { name: n.label }))}"><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}"/>${text}</g>`;
  }).join('');
  /* fitted to what is drawn, so a small map is not a small drawing in a big empty box */
  const xs = [...at.values()].map(p => p.x), ys = [...at.values()].map(p => p.y), pad = 48;
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(Math.max(...xs) - x0 + pad, 240), h = Math.max(Math.max(...ys) - y0 + pad + 12, 160);
  box.innerHTML = `<svg viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}" style="max-height:${Math.round(h * 1.2)}px" role="img" aria-label="${esc(en('Map of what you told MindBot'))}"><g class="links">${lines}</g>${dots}</svg><p class="hint">${esc(en('Tap a point to see its facts.'))}</p>`;
  const go = (e: Event) => { const g = (e.target as Element).closest<SVGGElement>('g.pt'); if (g?.dataset.id) pick(g.dataset.id); };
  box.addEventListener('click', go);
  box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });
}
