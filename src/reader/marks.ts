// Highlights made while reading. They show at once, over the page's picture; the file itself is changed when the person
// pauses (putting a mark into a long PDF writes and checks the whole file, which took seconds after each one, and a
// second highlight made meanwhile was refused).
import { controller, state } from '../app/state';
import { drawings } from '../draw/store';
import { commitDrawings, inVersion, onlySavedSince, staleIn, stepBack } from '../draw/commit';
import type { DInk } from '../draw/model';
import { reads } from '../app/reader';
import { without, type Box } from './mark-boxes';

const PAUSE = 2500, LONGEST = 60_000;
/** The marks not seen in a page's picture yet, for each document. */
const waiting = new Map<string, Set<string>>();
const timers = new Map<string, ReturnType<typeof setTimeout>>(), since = new Map<string, number>(), running = new Map<string, Promise<boolean>>();
let active = 0, held = false, hooked = false;
function hook() {
  if (hooked) return;
  hooked = true;
  const on = () => { active = performance.now(); };
  for (const k of ['pointermove', 'wheel', 'keydown']) addEventListener(k, on, { capture: true, passive: true });
  addEventListener('pointerdown', () => { held = true; on(); }, true);
  for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { held = false; on(); }, true);
  let was = '';
  drawings.on(() => { const id = state.activeDoc, now = id ? `${id}@${drawings.version(id)}` : ''; if (now !== was) { was = now; paintAll(); } });
}

const boxOf = (k: DInk): Box | null => (k.kind === 'hl' && k.flat && k.pts.length > 1 ? { x: k.pts[0][0], y: k.pts[0][1] - k.pts[0][2] / 2, w: k.pts[k.pts.length - 1][0] - k.pts[0][0], h: k.pts[0][2] } : null);
const inkOf = (b: Box, id: string, col: string): DInk => ({ id, col, kind: 'hl', straight: true, flat: true, pts: [[b.x, b.y + b.h / 2, b.h], [b.x + b.w, b.y + b.h / 2, b.h]], layer: 'drawing' });

/** Marks these lines, page by page, as one step for each page. False when all of it had that colour already. */
export function mark(docId: string, lines: Map<number, Box[]>, col: string): boolean {
  hook();
  const wait = waiting.get(docId) ?? new Set<string>(); waiting.set(docId, wait);
  let n = 0, recoloured = false;
  for (const [i, list] of lines) {
    const there = drawings.page(docId, i).ink, same = there.filter(k => k.col === col).map(boxOf).filter((b): b is Box => !!b);
    const add = list.flatMap(b => without(b, same)).map(b => inkOf(b, `K:hl${Date.now().toString(36)}${n++}`, col));
    if (!add.length) continue;
    /* another colour under it gives way: two coats mix into a third colour */
    const under = there.filter(k => k.col !== col && !k.lock && boxOf(k) && without(boxOf(k)!, list).some((b, _, all) => all.length > 1 || b.w < boxOf(k)!.w - 1) || (k.col !== col && !k.lock && !!boxOf(k) && !without(boxOf(k)!, list).length));
    drawings.change(docId, i, p => {
      if (under.length) p.ink = p.ink.flatMap(k => (under.some(u => u.id === k.id) ? without(boxOf(k)!, list).map((b, j) => { const id = j ? `${k.id}_${j}${n++}` : k.id; if (wait.has(k.id)) wait.add(id); return inkOf(b, id, k.col); }) : [k]));
      p.ink.push(...add);
    });
    add.forEach(k => wait.add(k.id));
    recoloured ||= under.length > 0;
  }
  if (!n) return false;
  paintAll();
  later(docId, recoloured ? 0 : PAUSE);
  return true;
}

/** `ready`: when the time is up, whatever the person is doing. */
function later(docId: string, ms: number, ready = !ms) {
  clearTimeout(timers.get(docId));
  if (!since.has(docId)) since.set(docId, performance.now());
  timers.set(docId, setTimeout(() => {
    const idle = performance.now() - active;
    if (!ready && (held || (idle < PAUSE - 100 && performance.now() - since.get(docId)! < LONGEST))) later(docId, Math.max(200, PAUSE - idle));
    else void flush(docId);
  }, ms));
}

/** Puts the marks into the PDF now. */
export async function flush(docId: string): Promise<boolean> {
  clearTimeout(timers.get(docId)); timers.delete(docId);
  const now = running.get(docId); if (now) { await now; return flush(docId); }
  if (!controller.list().some(d => d.id === docId)) { waiting.delete(docId); since.delete(docId); return false; }
  if (!drawings.isDirty(docId)) { since.delete(docId); return true; }
  /* in Edit and Draw the drawings are put in as those do it */
  if (state.activeDoc === docId && !state.atStart && state.workspace !== 'home') return true;
  if (controller.isBusy(docId)) { later(docId, 400); return false; }
  since.delete(docId);
  const p = commitDrawings(docId, 'editable', true).catch(() => false); running.set(docId, p);
  try { return await p; } finally { running.delete(docId); if (drawings.isDirty(docId) && await p) later(docId, PAUSE); }
}

/** Ctrl+Z and Ctrl+Y while reading take back one highlight, not every one put in together. False: nothing drawn to undo. */
export function step(docId: string, redo: boolean): boolean {
  if (!reads(docId)) return false;
  /* pressed while the file is being written: done right after, not lost */
  const now = running.get(docId); if (now) { void now.then(() => step(docId, redo)); return true; }
  if (!(redo ? drawings.canRedo(docId) : drawings.canUndo(docId))) return false;
  hook(); stepBack(docId, redo); paintAll();
  /* (a moment for the next press: each writing of a long file takes a while) */
  if (drawings.isDirty(docId)) later(docId, 600, true);
  return true;
}

/** Whether what changed since that version is only marks: the words on the page are where they were. */
export const onlyMarks = (docId: string, rev: number) => onlySavedSince(docId, rev);

/** A picture from this version would bring back a highlight already undone: the page keeps the one it has until the next. */
export const outdated = (docId: string, rev: number, page: number) => staleIn(docId, rev, page);
/** A page's picture was drawn from this version: the marks in it need no copy over it. */
export function drawn(pg: HTMLElement, docId: string, rev: number) {
  const wait = waiting.get(docId); if (!wait?.size) return;
  for (const id of [...wait]) if (inVersion(rev, Number(pg.dataset.i), id)) wait.delete(id);
  paint(pg, docId);
}
export function paint(pg: HTMLElement, docId: string) {
  pg.querySelector('.inkcopy')?.remove();
  const wait = waiting.get(docId), i = Number(pg.dataset.i), page = wait?.size ? drawings.allPages(docId).get(i) : undefined;
  const list = page?.ink.filter(k => wait!.has(k.id)) ?? []; if (!list.length) return;
  const box = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), { w, h } = { w: Number(pg.dataset.w), h: Number(pg.dataset.h) };
  box.setAttribute('class', 'inkcopy'); box.setAttribute('viewBox', `0 0 ${w} ${h}`); box.setAttribute('preserveAspectRatio', 'none'); box.setAttribute('aria-hidden', 'true');
  for (const k of list) { const b = boxOf(k)!, r = document.createElementNS(box.namespaceURI, 'rect'); for (const [a, v] of Object.entries({ x: b.x, y: b.y, width: b.w, height: b.h, fill: k.col, 'fill-opacity': 0.35 })) r.setAttribute(a, String(v)); box.append(r); }
  pg.querySelector('img')!.after(box);
}
function paintAll() { const id = state.activeDoc; if (id) document.querySelectorAll<HTMLElement>('.viewer .page').forEach(pg => { if (pg.querySelector('img')?.getAttribute('src')) paint(pg, id); }); }
