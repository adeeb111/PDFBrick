// A slide's items whatever they are (text boxes, shapes, pictures, tables, ink, words): where each one is, moving, lining
// up, ordering and grouping them, the clicks that bring them in, the deck's sections, and the boxes a new slide starts with.
import { mapInk, type Build, type DFrame, type DInk, type DPage, type Transition } from '../draw/model';
import { ROW_H } from '../draw/display';
import { alignItems, distribute, type Align, type DeckTheme } from './slide-tools';

export type ItemKind = 'cover' | 'pic' | 'box' | 'table' | 'frame' | 'text' | 'ink';
/** `fixed`: from the slide master, or kept as PowerPoint wrote it; never moved here. */
export interface SlideItem { id: string; kind: ItemKind; x: number; y: number; w: number; h: number; lock: boolean; fixed: boolean; words: string }

/** The lists in the order they are drawn, the back one first. */
const LISTS = [['cover', 'covers'], ['pic', 'pics'], ['box', 'boxes'], ['table', 'tables'], ['frame', 'frames'], ['text', 'texts'], ['ink', 'ink']] as const;
const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Everything on the slide, back to front (not its background, nor what is on the notes layer). */
export function itemsOf(p: DPage): SlideItem[] {
  const out: SlideItem[] = [];
  const add = (kind: ItemKind, it: { id: string; lock?: boolean; layer?: string }, x: number, y: number, w: number, h: number, words = '') => {
    if (it.layer !== 'notes' && !/^(CV:bg|LYbg)/.test(it.id)) out.push({ id: it.id, kind, x, y, w, h, lock: !!it.lock, fixed: /^(LY|KP)/.test(it.id), words: words.slice(0, 60) });
  };
  for (const c of p.covers) add('cover', c, c.x, c.y, c.w, c.h);
  for (const q of p.pics) add('pic', q, q.x, q.y, q.w, q.h);
  for (const b of p.boxes) add('box', b, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, b.text);
  for (const q of p.tables) add('table', q, q.x, q.y, q.cols.reduce((a, b) => a + b, 0), ROW_H(q) * q.rows.length, q.rows[0]?.join(' '));
  for (const f of p.frames) if (!f.flow) add('frame', f, f.x, f.y, f.w, f.h, plain(f.html));
  for (const q of p.texts) { const s = q.size || 12, l = q.text.split('\n'); add('text', q, q.x, q.y - s, Math.max(...l.map(a => a.length), 1) * s * 0.55, s * 1.3 * l.length, q.text); }
  for (const k of p.ink) { const xs = k.pts.map(a => a[0]), ys = k.pts.map(a => a[1]), lo = (v: number[]) => v.reduce((a, b) => Math.min(a, b), Infinity), hi = (v: number[]) => v.reduce((a, b) => Math.max(a, b), -Infinity); if (xs.length) add('ink', k, lo(xs), lo(ys), hi(xs) - lo(xs), hi(ys) - lo(ys)); }
  return out;
}

/** The slide without these items. */
export function without(p: DPage, hide: Set<string>): DPage {
  if (!hide.size) return p;
  const q = { ...p } as Record<string, unknown>;
  for (const [, key] of LISTS) q[key] = (p[key] as { id: string }[]).filter(x => !hide.has(x.id));
  return q as unknown as DPage;
}

/** Moves the items with these ids (locked and fixed ones stay). */
export function moveItems(p: DPage, ids: Set<string>, dx: number, dy: number) {
  for (const [kind, key] of LISTS) for (const it of p[key] as { id: string; lock?: boolean; x: number; y: number; pts?: [number, number, number][] }[]) {
    if (!ids.has(it.id) || it.lock || /^(LY|KP|CV:bg)/.test(it.id)) continue;
    if (kind === 'ink') mapInk(it as unknown as DInk, ([x, y, w]) => [x + dx, y + dy, w]); else { it.x += dx; it.y += dy; }
  }
}

/** These ids with those of the groups they are in. */
export function withGroups(p: DPage, ids: Iterable<string>): string[] {
  const out = new Set(ids);
  for (const g of p.groups ?? []) if (g.items.some(i => out.has(i))) for (const i of g.items) out.add(i);
  return [...out];
}

/** Lines items up or spaces them evenly; a group counts as one. False: not enough of them to space. */
export function arrange(p: DPage, ids: string[], how: Align | 'dist-h' | 'dist-v', slide: { w: number; h: number }): boolean {
  const every = itemsOf(p), stay = new Set(every.filter(i => i.lock || i.fixed).map(i => i.id)), all = every.filter(i => !stay.has(i.id)), left = new Set(withGroups(p, ids)), units: { ids: Set<string>; x: number; y: number; w: number; h: number }[] = [];
  for (const id of [...left]) {
    if (!left.has(id)) continue;
    const mine = new Set(withGroups(p, [id])); for (const i of mine) left.delete(i);
    /* (a group with a locked item stays whole, where it is) */
    if ([...mine].some(i => stay.has(i))) continue;
    const at = all.filter(i => mine.has(i.id)); if (!at.length) continue;
    const x = Math.min(...at.map(i => i.x)), y = Math.min(...at.map(i => i.y));
    units.push({ ids: mine, x, y, w: Math.max(...at.map(i => i.x + i.w)) - x, h: Math.max(...at.map(i => i.y + i.h)) - y });
  }
  const was = units.map(u => [u.x, u.y]);
  if (how === 'dist-h' || how === 'dist-v') { if (!distribute(units, how === 'dist-h')) return false; } else alignItems(units, how, slide);
  units.forEach((u, i) => moveItems(p, u.ids, u.x - was[i][0], u.y - was[i][1]));
  return true;
}

/** Items to the front or back, or one place, among items of their kind (each kind is drawn in its own layer). False:
 *  nothing moved. */
export function orderItems(p: DPage, ids: Set<string>, how: 'front' | 'back' | 'forward' | 'backward'): boolean {
  let moved = false;
  /* a locked item keeps its place in the stack too (Lock in place): it is never moved, and the others move around it */
  const locked = (x: { id: string }) => !!(x as { lock?: boolean }).lock;
  for (const [, key] of LISTS) {
    const list = p[key] as { id: string }[], out = [...list], mine = (x: { id: string }) => ids.has(x.id) && !locked(x) && !/^(CV:bg|LY|KP)/.test(x.id);
    if (!list.some(mine)) continue;
    /* (the background and what the master draws stay at the back) */
    const floor = list.filter(x => /^(CV:bg|LY)/.test(x.id)), own = out.filter(x => !/^(CV:bg|LY)/.test(x.id)), free = own.filter(x => !locked(x));
    let next: { id: string }[];
    if (how === 'front') next = [...free.filter(x => !mine(x)), ...free.filter(mine)];
    else if (how === 'back') next = [...free.filter(mine), ...free.filter(x => !mine(x))];
    else {
      next = free;
      for (const i of how === 'forward' ? [...next.keys()].reverse() : [...next.keys()]) {
        const j = how === 'forward' ? i + 1 : i - 1;
        if (mine(next[i]) && j >= 0 && j < next.length && !mine(next[j])) [next[i], next[j]] = [next[j], next[i]];
      }
    }
    for (const [i, x] of own.entries()) if (locked(x)) next.splice(i, 0, x);
    const all = [...floor, ...next];
    if (all.some((x, i) => x !== list[i])) { moved = true; list.splice(0, list.length, ...all); }
  }
  return moved;
}

/** An item given an exact place and size (its top left corner). A text box's height follows its words, and only text
 *  boxes, shapes, pictures and plain colour areas have a size of their own. */
export function placeItem(p: DPage, id: string, at: { x: number; y: number; w?: number; h?: number }) {
  const it = itemsOf(p).find(i => i.id === id); if (!it || it.lock || it.fixed) return;
  const size = (n: number | undefined, was: number) => (n !== undefined && n >= 1 ? n : was);
  if (it.kind === 'frame') { const f = p.frames.find(x => x.id === id)!; f.w = Math.max(10, size(at.w, f.w)); f.x = at.x; f.y = at.y; return; }
  if (it.kind === 'box') { const b = p.boxes.find(x => x.id === id)!; b.w = size(at.w, b.w); b.h = size(at.h, b.h); b.x = at.x + b.w / 2; b.y = at.y + b.h / 2; return; }
  if (it.kind === 'pic' || it.kind === 'cover') { const q = (it.kind === 'pic' ? p.pics : p.covers).find(x => x.id === id)!; q.w = size(at.w, q.w); q.h = size(at.h, q.h); q.x = at.x; q.y = at.y; return; }
  moveItems(p, new Set([id]), at.x - it.x, at.y - it.y);
}

/** These items as one group (those they were in are taken in whole). False: fewer than two that can be grouped. */
const fixed = (id: string) => /^(LY|KP|CV:bg|FT:)/.test(id);
/** Takes these items off the slide, with the lines, groups and builds that need them. Locked ones stay. */
export function removeItems(p: DPage, ids: Set<string>): boolean {
  const gone = new Set<string>();
  for (const [, k] of LISTS) (p[k] as { id: string; lock?: boolean }[]) = ((p[k] ?? []) as { id: string; lock?: boolean }[]).filter(x => { if (!ids.has(x.id) || x.lock || (fixed(x.id) && !x.id.startsWith('FT:'))) return true; gone.add(x.id); return false; });
  p.links = p.links.filter(l => { if ((ids.has(l.id) && !(l as { lock?: boolean }).lock) || gone.has(l.a) || gone.has(l.b)) { gone.add(l.id); return false; } return true; });
  if (p.groups) p.groups = p.groups.map(g => ({ ...g, items: g.items.filter(i => !gone.has(i)) })).filter(g => g.items.length > 1);
  if (p.builds?.some(b => [...b.ids, ...(b.out ?? [])].some(i => gone.has(i)))) { p.builds = p.builds.map(b => ({ ...b, ids: b.ids.filter(i => !gone.has(i)), ...(b.out ? { out: b.out.filter(i => !gone.has(i)) } : {}) })).filter(b => b.ids.length || b.out?.length); if (!p.builds.length) delete p.builds; p.buildEdit = true; }
  return gone.size > 0;
}
/** Copies these items a little lower and to the right; the copies' ids. */
export function duplicateItems(p: DPage, ids: Set<string>): string[] {
  const ren = new Map<string, string>(), fresh = (id: string) => { const n = `${id.split(':')[0]}:${Math.random().toString(36).slice(2, 10)}`; ren.set(id, n); return n; };
  for (const [, k] of LISTS) { const list = (p[k] ?? []) as { id: string; lock?: boolean }[]; for (const x of list.filter(x => ids.has(x.id) && !fixed(x.id))) { const c = { ...structuredClone(x), id: fresh(x.id) }; delete c.lock; list.push(c); } }
  for (const l of p.links.filter(l => ren.has(l.a) && ren.has(l.b))) p.links.push({ ...structuredClone(l), id: fresh(l.id), a: ren.get(l.a)!, b: ren.get(l.b)! });
  const made = [...ren.values()];
  moveItems(p, new Set(made), 12, 12);
  return made;
}
export function groupItems(p: DPage, ids: string[]): boolean {
  const ok = new Set(itemsOf(p).filter(i => !i.fixed && !i.id.startsWith('FT:')).map(i => i.id)), all = withGroups(p, ids).filter(i => ok.has(i));
  if (all.length < 2) return false;
  const mine = new Set(all);
  p.groups = [...(p.groups ?? []).filter(g => !g.items.some(i => mine.has(i))), { items: all }];
  return true;
}
export function ungroupItems(p: DPage, ids: string[]): boolean {
  const mine = new Set(ids), was = p.groups?.length ?? 0, rest = (p.groups ?? []).filter(g => !g.items.some(i => mine.has(i)));
  if (rest.length) p.groups = rest; else delete p.groups;
  return rest.length < was;
}

// ---------------------------------------------------------------- what each click shows
/** The kinds of item a click can bring in (what Present and PowerPoint's timing both know). */
export const canBuild = (i: SlideItem) => !i.fixed && !i.id.startsWith('FT:') && ['cover', 'pic', 'box', 'frame', 'ink'].includes(i.kind);
/** A click added at the end that brings the items in, or takes them away. False: none of them can be. */
export function addStep(p: DPage, ids: string[], effect: Build['effect'], dir: Build['dir'] | undefined, out: boolean): boolean {
  const ok = new Set(itemsOf(p).filter(canBuild).map(i => i.id)), mine = withGroups(p, ids).filter(i => ok.has(i));
  if (!mine.length) return false;
  p.builds = [...(p.builds ?? []), { ids: out ? [] : mine, ...(out ? { out: mine } : {}), effect, ...(effect === 'fly' ? { dir: dir ?? 'd' } : {}) }];
  p.buildEdit = true;
  return true;
}
export function moveStep(p: DPage, i: number, by: -1 | 1) {
  const b = p.builds, j = i + by; if (!b?.[i] || !b[j]) return;
  [b[i], b[j]] = [b[j], b[i]]; p.buildEdit = true;
}
export function dropStep(p: DPage, i: number) {
  if (!p.builds?.[i]) return;
  p.builds.splice(i, 1); if (!p.builds.length) delete p.builds;
  p.buildEdit = true;
}
export function setTransition(p: DPage, tr: Transition | undefined) { if (tr) p.transition = { ...tr }; else delete p.transition; p.trEdit = true; }

// ---------------------------------------------------------------- sections
export interface DeckSection { name: string; at: number; /** the slide after its last one */ end: number }
/** The deck's sections from the names slides carry (the slides before the first are in none). */
export function sectionsOf(names: (string | undefined)[]): DeckSection[] {
  const at = names.flatMap((n, i) => (n ? [i] : []));
  return at.map((a, i) => ({ name: names[a]!, at: a, end: at[i + 1] ?? names.length }));
}
/** The slides' new order (old numbers) with a section moved one place up or down, or null when it cannot go there. */
export function sectionOrder(count: number, secs: DeckSection[], i: number, by: -1 | 1): number[] | null {
  const a = secs[Math.min(i, i + by)], b = secs[Math.max(i, i + by)]; if (!a || !b) return null;
  const run = (from: number, to: number) => Array.from({ length: to - from }, (_, k) => from + k);
  return [...run(0, a.at), ...run(b.at, b.end), ...run(a.at, a.end), ...run(b.end, count)];
}

// ---------------------------------------------------------------- a new slide
export type SlideLayout = 'title' | 'content' | 'titleonly' | 'blank';
/** The boxes a new slide starts with, each with the words it shows until it is clicked. */
export function layoutFrames(kind: SlideLayout, size: { w: number; h: number }, words: { title: string; sub: string; text: string }, id: () => string, th?: Partial<DeckTheme>): DFrame[] {
  const k = Math.min(size.w / 960, size.h / 540), esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
  const px = (n: number) => Math.round(n * k * 10) / 10, font = (f?: string) => (f ? `;font-family:'${f}'` : '');
  const p = (s: string, fs: number, css: string, more = '') => `<p data-prompt="1"${more} style="font-size:${px(fs)}px;margin:0;${css}">${esc(s)}</p>`;
  if (kind === 'blank') return [];
  if (kind === 'title') return [
    { id: id(), ph: 'ctrTitle', x: px(80), y: size.h * 0.32, w: size.w - px(160), h: px(60), html: p(words.title, 44, `line-height:1;text-align:center;color:${th?.accent ?? '#16181D'}${font(th?.head)}`, ' data-style="title"') },
    { id: id(), ph: 'subTitle:1', x: px(120), y: size.h * 0.55, w: size.w - px(240), h: px(30), html: p(words.sub, 22, `line-height:1.2;text-align:center;color:${th?.text ?? '#5B6270'}${font(th?.body)}`) }];
  const title: DFrame = { id: id(), ph: 'title', x: px(60), y: px(36), w: size.w - px(120), h: px(44), html: p(words.title, 34, `line-height:1.1;color:${th?.accent ?? '#16181D'}${font(th?.head)}`, ' data-style="title"') };
  return kind === 'titleonly' ? [title] : [title, { id: id(), ph: 'body:1', x: px(60), y: px(120), w: size.w - px(120), h: px(30), html: p(words.text, 22, `line-height:1.3;color:${th?.text ?? '#16181D'}${font(th?.body)}`) }];
}
/** A box still showing only its prompt (Click to add a title): part of no show and no saved page. */
export const isUnfilled = (f: { html: string }) => /<p\b[^>]*\sdata-prompt=/.test(f.html);

/** The design on what is not a text box: plain words take its text colour, shapes its accent for their outline (one
 *  with a fill of its own keeps both). */
export function themeItems(p: DPage, th: DeckTheme) {
  for (const x of p.texts) if (!/^(LY|KP)/.test(x.id)) x.color = th.text;
  for (const b of p.boxes) if (!/^(LY|KP)/.test(b.id) && (!b.fill || b.fill === 'none')) b.color = th.accent;
  for (const l of p.links) if (!/^(LY|KP)/.test(l.id) && !l.lt) l.color = th.text;
}
