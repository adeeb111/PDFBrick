// Drawing state per document and page, with its own undo history. Each change is one undo step
// (as in TopoDraw). Drawings reach the PDF only through the Document Controller when saved.
import { emptyPage, normalizePage, type DPage } from './model';

interface DocDrawings { pages: Map<number, DPage>; undo: string[]; redo: string[]; dirty: boolean }

const MAX_UNDO = 100;

export class DrawStore {
  private docs = new Map<string, DocDrawings>();
  private listeners = new Set<() => void>();

  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { this.listeners.forEach(f => f()); }

  private doc(docId: string): DocDrawings {
    let d = this.docs.get(docId);
    if (!d) { d = { pages: new Map(), undo: [], redo: [], dirty: false }; this.docs.set(docId, d); }
    return d;
  }

  private snapshot(d: DocDrawings) { return JSON.stringify([...d.pages]); }
  private restoreSnap(d: DocDrawings, s: string) { d.pages = new Map(JSON.parse(s) as [number, DPage][]); }

  /** Read-only view of a page (empty if never drawn on). */
  page(docId: string, index: number): DPage {
    const p = this.docs.get(docId)?.pages.get(index);
    return p ? normalizePage(p) : emptyPage();
  }

  allPages(docId: string): Map<number, DPage> { return this.docs.get(docId)?.pages ?? new Map(); }

  /** Replaces all drawings of a document (when a PDF with an embedded drawing opens). */
  load(docId: string, pages: Map<number, DPage>) {
    const d = this.doc(docId);
    d.pages = pages; d.undo = []; d.redo = []; d.dirty = false;
    this.emit();
  }

  /** Applies one change as one undo step. */
  change(docId: string, index: number, fn: (p: DPage) => void) {
    const d = this.doc(docId);
    d.undo.push(this.snapshot(d));
    if (d.undo.length > MAX_UNDO) d.undo.shift();
    d.redo = [];
    const p = normalizePage(structuredClone(d.pages.get(index) ?? emptyPage()));
    fn(p);
    d.pages.set(index, p);
    d.dirty = true;
    this.emit();
  }

  canUndo(docId: string) { return !!this.docs.get(docId)?.undo.length; }
  canRedo(docId: string) { return !!this.docs.get(docId)?.redo.length; }

  undo(docId: string) {
    const d = this.docs.get(docId);
    if (!d?.undo.length) return false;
    d.redo.push(this.snapshot(d));
    this.restoreSnap(d, d.undo.pop()!);
    d.dirty = true; this.emit(); return true;
  }

  redo(docId: string) {
    const d = this.docs.get(docId);
    if (!d?.redo.length) return false;
    d.undo.push(this.snapshot(d));
    this.restoreSnap(d, d.redo.pop()!);
    d.dirty = true; this.emit(); return true;
  }

  isDirty(docId: string) { return !!this.docs.get(docId)?.dirty; }
  markSaved(docId: string) { const d = this.docs.get(docId); if (d) { d.dirty = false; this.emit(); } }

  /** After pages are removed or reordered, drawings follow their pages. `map[old] = new` or -1. */
  remap(docId: string, map: number[]) {
    const d = this.docs.get(docId);
    if (!d) return;
    const next = new Map<number, DPage>();
    for (const [i, p] of d.pages) if (map[i] >= 0) next.set(map[i], p);
    d.pages = next; this.emit();
  }

  close(docId: string) { this.docs.delete(docId); }
}

export const drawings = new DrawStore();
