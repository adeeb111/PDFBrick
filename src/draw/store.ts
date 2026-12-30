// Drawing state per document and page, with its own undo history. Each change is one undo step
// (as in TopoDraw). Drawings reach the PDF only through the Document Controller when saved.
import { emptyPage, isEmpty, normalizePage, type DPage } from './model';
import { insist } from '../core/controller';
import { may } from '../core/rights';

/** What is on a page beside highlights and notes, as text ('' for nothing): in a file that may not be edited those two
 *  can still be allowed. */
export function besideRemarks(p?: DPage): string {
  const q = normalizePage(structuredClone(p ?? emptyPage()));
  q.notes = []; q.ink = q.ink.filter(k => k.kind !== 'hl');
  return isEmpty(q) ? '' : JSON.stringify(q);
}
/** Stops a change the document does not allow before it is made: left in, the file could not be saved any more. */
function allowed(docId: string, before: DPage | undefined, after: DPage) {
  if (!may(docId, 'edit')) insist(docId, besideRemarks(before) === besideRemarks(after) ? 'annotate' : 'edit');
}

interface DocDrawings { /** how many of the undo steps were made before the pages were last moved */ floor?: number; /** counts the new changes, not undo and redo */ fresh?: number; pages: Map<number, DPage>; undo: string[]; redo: string[]; dirty: boolean; states: DrawState[];
  /** Counts the changes, so marking saved can be limited to the version that was written. */
  gen: number;
  /** How many undo steps there were when the drawings were last saved, so undo or redo back to that point is clean
   *  again; -1 when undo can no longer reach it (a new change after undoing past it, or a change undo does not cover). */
  saved: number;
  /** The pages as they were last saved, so a change that puts them back (the browser's own undo of typing is a change
   *  here) is clean too; null when that cannot be told (what saved was also undone, pages moved, a state captured). */
  clean: Map<number, DPage> | null;
  /** whether the drawing had changes before the last change (discard puts that back) */
  wasDirty?: boolean }
/** A captured state: every page of the drawing as it was, kept in the drawing's own file (TopoDraw's "Capture state"). */
export interface DrawState { id: string; at: number; label: string; pages: [number, DPage][] }
const MAX_STATES = 20, MAX_STATES_CHARS = 50_000_000;
/** The newest captured states that fit: at most 20 and about 50 MB together (states with pictures are large); the
 *  newest is always kept. */
function fitStates(states: DrawState[]): DrawState[] {
  const out = states.slice(-MAX_STATES);
  let size = out.reduce((n, st) => n + JSON.stringify(st.pages).length, 0);
  while (out.length > 1 && size > MAX_STATES_CHARS) size -= JSON.stringify(out.shift()!.pages).length;
  return out;
}

const MAX_UNDO = 100, MAX_UNDO_CHARS = 25_000_000;

/** The slide numbers on a page (the footer's, and those PowerPoint keeps up to date) set to the page it is now. */
export function numberSlide(p: DPage, i: number) {
  for (const f of p.frames) {
    if (f.flow) continue;
    if (f.html.includes('data-field="page"')) f.html = f.html.replace(/(<span\b[^>]*data-field="page"[^>]*>)\d+(?=<)/g, (_w, a) => `${a}${i + 1}`);
    else if (f.id.startsWith('FT:n')) f.html = f.html.replace(/>\d+</, `>${i + 1}<`);
  }
}

export class DrawStore {
  private docs = new Map<string, DocDrawings>();
  private listeners = new Set<() => void>();

  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { this.listeners.forEach(f => f()); }

  private doc(docId: string): DocDrawings {
    let d = this.docs.get(docId);
    if (!d) { d = { pages: new Map(), undo: [], redo: [], dirty: false, states: [], gen: 0, saved: 0, clean: new Map() }; this.docs.set(docId, d); }
    return d;
  }

  /** Whether the pages differ from the saved ones. Pages are replaced, not changed, so most are the same object. */
  private differs(d: DocDrawings): boolean {
    if (!d.clean) return true;
    const flat = (p?: DPage) => JSON.stringify(normalizePage(p ?? {}));
    for (const i of new Set([...d.pages.keys(), ...d.clean.keys()])) { const a = d.pages.get(i), b = d.clean.get(i); if (a !== b && flat(a) !== flat(b)) return true; }
    return false;
  }

  private snapshot(d: DocDrawings) { return JSON.stringify([...d.pages]); }
  private restoreSnap(d: DocDrawings, s: string) { d.pages = new Map(JSON.parse(s) as [number, DPage][]); }
  /** An undo step for one page only (most changes touch one page): {"i":3,"p":{…}} rather than every page. A step that
   *  is a list ([…]) is the whole drawing, as older files and captured states keep it. */
  private snapPage(d: DocDrawings, i: number) { return JSON.stringify({ i, p: d.pages.get(i) ?? null }); }
  /** Puts a step back and gives the step that undoes that. */
  private apply(d: DocDrawings, s: string): string {
    if (s.startsWith('{')) {
      const { i, p } = JSON.parse(s) as { i: number; p: DPage | null };
      const inverse = this.snapPage(d, i);
      if (p) d.pages.set(i, p); else d.pages.delete(i);
      return inverse;
    }
    const inverse = this.snapshot(d);
    this.restoreSnap(d, s);
    return inverse;
  }

  /** Read-only view of a page (empty if never drawn on). */
  page(docId: string, index: number): DPage {
    const p = this.docs.get(docId)?.pages.get(index);
    return p ? normalizePage(p) : emptyPage();
  }

  /** The drawing undo and redo steps, kept with a flatten so undoing it brings them back. */
  history(docId: string) { const d = this.docs.get(docId); return { undo: [...(d?.undo ?? [])], redo: [...(d?.redo ?? [])], floor: d?.floor }; }
  /** The pages were just moved: the steps so far were made before that (draw/commit.ts stepBack). */
  setFloor(docId: string) { const d = this.doc(docId); d.floor = d.undo.length; }
  /** Whether pages were moved, and nothing drawn since is left to undo. */
  atFloor(docId: string) { const d = this.docs.get(docId); return d?.floor !== undefined && d.undo.length <= d.floor; }
  /** That page change can no longer be undone: the steps before it are ordinary ones. */
  dropFloor(docId: string) { const d = this.docs.get(docId); if (d) d.floor = undefined; }
  /** Goes up with each new change, not with undo and redo. */
  freshCount(docId: string) { return this.docs.get(docId)?.fresh ?? 0; }
  /** The page the next step is on, or undefined (several pages, or none). */
  nextPage(docId: string, redo = false): number | undefined { const d = this.docs.get(docId), s = (redo ? d?.redo : d?.undo)?.at(-1), m = s && /^\{"i":(\d+)/.exec(s); return m ? Number(m[1]) : undefined; }
  allPages(docId: string): Map<number, DPage> { return this.docs.get(docId)?.pages ?? new Map(); }

  /** Replaces all drawings of a document (when a PDF with an embedded drawing opens). */
  load(docId: string, pages: Map<number, DPage>, history?: { undo: string[]; redo: string[]; floor?: number }) {
    const d = this.doc(docId); d.floor = history?.floor;
    d.pages = pages; d.undo = history ? [...history.undo] : []; d.redo = history ? [...history.redo] : []; d.dirty = false; d.gen++; d.saved = d.undo.length; d.clean = new Map(pages);
    this.emit();
  }

  /** Applies one change as one undo step. */
  change(docId: string, index: number, fn: (p: DPage) => void) {
    const d = this.doc(docId);
    if (!may(docId, 'edit')) { const p = normalizePage(structuredClone(d.pages.get(index) ?? emptyPage())); fn(p); allowed(docId, d.pages.get(index), p); }
    this.newStep(d);
    d.undo.push(this.snapPage(d, index));
    this.trimUndo(d);
    d.redo = []; d.wasDirty = d.dirty;
    const p = normalizePage(structuredClone(d.pages.get(index) ?? emptyPage()));
    fn(p);
    d.pages.set(index, p);
    d.dirty = this.differs(d); d.gen++;
    this.emit();
  }

  /** Changes several pages as one undo step (Line up on a deck, rehearsed times). */
  changeMany(docId: string, indexes: number[], fn: (p: DPage, index: number) => void) {
    if (!indexes.length) return;
    insist(docId, 'edit');
    const d = this.doc(docId);
    this.newStep(d); d.undo.push(this.snapshot(d)); this.trimUndo(d);
    d.redo = []; d.wasDirty = d.dirty;
    for (const i of indexes) { const p = normalizePage(structuredClone(d.pages.get(i) ?? emptyPage())); fn(p, i); d.pages.set(i, p); }
    d.dirty = this.differs(d); d.gen++;
    this.emit();
  }

  /** At most 100 steps, and no more than about 50 MB of them (a drawing with pictures makes large steps); the last five
   *  are kept whatever their size, so a drawing with large pictures can still be undone. */
  private trimUndo(d: DocDrawings) {
    let size = d.undo.reduce((n, u) => n + u.length, 0);
    while (d.undo.length > MAX_UNDO || (d.undo.length > 5 && size > MAX_UNDO_CHARS)) { size -= d.undo.shift()!.length; d.saved = d.saved > 0 ? d.saved - 1 : -1; if (d.floor) d.floor--; }
  }
  /** A new step drops the redo steps: a saved point among them can no longer be reached. */
  private newStep(d: DocDrawings) { d.fresh = (d.fresh ?? 0) + 1; if (d.floor !== undefined) d.floor = Math.min(d.floor, d.undo.length); if (d.saved > d.undo.length) d.saved = -1; }

  /** Takes back the last change as if it had not been made: no redo step, and the drawing as changed as it was before
   *  (a new text left empty). */
  discard(docId: string) {
    const d = this.docs.get(docId);
    if (!d?.undo.length) return;
    this.apply(d, d.undo.pop()!); d.fresh = (d.fresh ?? 1) - 1;
    d.dirty = !!d.wasDirty; d.gen++; this.emit();
  }

  canUndo(docId: string) { return !!this.docs.get(docId)?.undo.length; }
  canRedo(docId: string) { return !!this.docs.get(docId)?.redo.length; }

  undo(docId: string) {
    const d = this.docs.get(docId);
    if (!d?.undo.length) return false;
    d.redo.push(this.apply(d, d.undo.pop()!));
    d.dirty = d.undo.length !== d.saved && this.differs(d); d.gen++; this.emit(); return true;
  }

  redo(docId: string) {
    const d = this.docs.get(docId);
    if (!d?.redo.length) return false;
    d.undo.push(this.apply(d, d.redo.pop()!));
    d.dirty = d.undo.length !== d.saved && this.differs(d); d.gen++; this.emit(); return true;
  }

  isDirty(docId: string) { return !!this.docs.get(docId)?.dirty; }
  /** The change count now: pass it to markSaved to mark saved only that version. */
  version(docId: string) { return this.docs.get(docId)?.gen ?? 0; }
  /** Marks the drawings saved; given a version, only if nothing changed since it (a change made while they were being
   *  written stays unsaved). */
  markSaved(docId: string, version?: number) { const d = this.docs.get(docId); if (d && (version === undefined || version === d.gen)) { d.dirty = false; d.saved = d.undo.length; d.clean = new Map(d.pages); this.emit(); } }
  /** The drawings are no longer in the PDF (an undo went past the commit that put them there). */
  markUnsaved(docId: string) { const d = this.docs.get(docId); if (d) { d.saved = -1; d.clean = null; } if (d && !d.dirty) { d.dirty = true; d.gen++; this.emit(); } }

  /** After pages are removed or reordered, drawings follow their pages. `map[old] = new` or -1. */
  remap(docId: string, map: number[]) {
    const d = this.docs.get(docId);
    if (!d) return;
    /* the drawings kept as they were (capture) follow their pages too */
    d.states = d.states.map(s => ({ ...s, pages: [...this.follow(new Map(s.pages as [number, DPage][]), map)] }));
    const next = this.follow(d.pages, map);
    // the undo and redo steps follow their pages too, or an undo would put a page's old drawing on the page now in its
    // place; a step for a page that is gone is dropped
    const step = (s: string): string | null => {
      if (s.startsWith('{')) { const o = JSON.parse(s) as { i: number; p: DPage | null }, to = map[o.i] ?? o.i; return to < 0 ? null : JSON.stringify({ i: to, p: o.p }); }
      return JSON.stringify((JSON.parse(s) as [number, DPage][]).flatMap(([i, p]) => { const to = map[i] ?? i; return to < 0 ? [] : [[to, p]]; }));
    };
    d.undo = d.undo.map(step).filter((s): s is string => s !== null);
    d.redo = d.redo.map(step).filter((s): s is string => s !== null);
    d.pages = next; d.clean = null; this.emit();
  }
  /** Pages in their new places (see remap), with what points at a page pointing at its new number. */
  private follow(pages: Map<number, DPage>, map: number[]): Map<number, DPage> {
    const next = new Map<number, DPage>();
    for (const [i, p] of pages) if (map[i] >= 0) next.set(map[i], p); else if (map[i] === undefined) next.set(i, p);
    // a box that jumps to a page follows that page too (map covers the pages that have drawings; others shift alike)
    // (go is a page number, counted from 1)
    const moved = (g: number) => map[g] ?? g;
    for (const p of next.values()) for (const b of p.boxes) if (typeof b.go === 'number' && b.go >= 1) { const g = moved(b.go - 1); if (g < 0) delete b.go; else b.go = g + 1; }
    /* a link in a text box to another page (#page=3, read from a PowerPoint slide jump) follows it too; one to a page
       taken out stays as its words */
    for (const p of next.values()) for (const f of p.frames) if (f.html.includes('#page=')) f.html = f.html.replace(/<a\b([^>]*?)\shref="#page=(\d+)"([^>]*)>([\s\S]*?)<\/a>/g, (_w, a, n, z, inner) => { const g = moved(Number(n) - 1); return g < 0 ? inner : `<a${a} href="#page=${g + 1}"${z}>${inner}</a>`; });
    /* and so does a picture's link to another page */
    for (const p of next.values()) for (const c of p.pics) { const to = /^#page=(\d+)$/.exec(c.href ?? ''); if (!to) continue; const g = moved(Number(to[1]) - 1); if (g < 0) delete c.href; else c.href = `#page=${g + 1}`; }
    /* the slide number in a footer (or read from PowerPoint as one) is the slide's new number */
    for (const [i, p] of next) numberSlide(p, i);
    /* a section whose first slide was taken out starts at the next slide left, as in PowerPoint */
    for (const i of [...pages.keys()].sort((a, b) => b - a)) {
      const name = pages.get(i)!.section; if (!name || !(map[i] < 0)) continue;
      let j = i + 1; while (j < map.length && map[j] < 0) j++;
      if (j >= map.length || map[j] === undefined) continue;
      const to = next.get(map[j]) ?? emptyPage(); if (!to.section) { to.section = name; next.set(map[j], to); }
    }
    return next;
  }

  states(docId: string): DrawState[] { return this.docs.get(docId)?.states ?? []; }
  loadStates(docId: string, states: DrawState[]) { this.doc(docId).states = fitStates(states); this.emit(); }
  /** Keeps the drawing as it is now; the oldest goes when there are more than 20. */
  capture(docId: string, label: string) {
    const d = this.doc(docId);
    d.states = fitStates([...d.states, { id: `S${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: Date.now(), label: label.slice(0, 80), pages: structuredClone([...d.pages]) }]);
    // captured states are not undo steps, so undo never makes the drawings clean again until they are saved
    d.dirty = true; d.saved = -1; d.clean = null; d.gen++; this.emit();
  }
  /** Makes a captured state the drawing again, as one undo step. */
  restoreState(docId: string, id: string) {
    const d = this.doc(docId), st = d.states.find(x => x.id === id);
    if (!st) return false;
    this.newStep(d); d.undo.push(this.snapshot(d)); d.redo = []; this.trimUndo(d);
    d.pages = new Map(structuredClone(st.pages));
    d.dirty = this.differs(d); d.gen++; this.emit(); return true;
  }
  deleteState(docId: string, id: string) { const d = this.doc(docId); d.states = d.states.filter(x => x.id !== id); d.dirty = true; d.saved = -1; d.clean = null; d.gen++; this.emit(); }

  close(docId: string) { this.docs.delete(docId); }
}

export const drawings = new DrawStore();
