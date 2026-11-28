// The Document Controller is the only place that changes a document.
// Tools describe a change as an Operation; the controller runs it on a copy,
// validates the result, and only then commits it as a new revision.
// Renderers (PDFium) and tools (pdf-lib, workers) never write state directly.

import { PDFDocument } from 'pdf-lib';

export interface Operation {
  /** Short machine name, e.g. "rotate". */
  kind: string;
  /** Human label shown in history, e.g. "Rotated pages 2–3". */
  label: string;
  /** Pure transform: old bytes in, new bytes out. Must not mutate its input. */
  run(bytes: Uint8Array): Promise<Uint8Array>;
}

export interface Revision {
  id: number;
  label: string;
  at: number;
  bytes: Uint8Array;
  pageCount: number;
}

export interface OpenDocument {
  id: string;
  name: string;
  revisions: Revision[];
  /** Index into revisions of the state the user sees. */
  cursor: number;
  /** Revision id that matches the file on disk; null if never saved. */
  savedRevisionId: number | null;
}

export interface ControllerLimits {
  /** Most revisions kept per document; the original is always kept. */
  maxRevisions: number;
  /** Byte budget for all revisions of one document. */
  maxRevisionBytes: number;
  /** An operation taking longer than this is abandoned. */
  operationTimeoutMs: number;
}

export const DEFAULT_LIMITS: ControllerLimits = {
  maxRevisions: 30,
  maxRevisionBytes: 300 * 1024 * 1024,
  operationTimeoutMs: 120_000,
};

export type ControllerEvent =
  | { type: 'opened' | 'changed' | 'closed' | 'saved'; docId: string }
  | { type: 'failed'; docId: string; message: string };

export class OperationError extends Error {}

/** Checks that bytes are a PDF that loads and has pages. Returns the page count. */
export async function validatePdf(bytes: Uint8Array): Promise<number> {
  if (bytes.byteLength < 8) throw new OperationError('The result is empty.');
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
  } catch (e) {
    throw new OperationError(`The result is not a readable PDF (${(e as Error).message}).`);
  }
  const n = doc.getPageCount();
  if (n < 1) throw new OperationError('The result has no pages.');
  return n;
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new OperationError(`${what} took longer than ${Math.round(ms / 1000)} s and was stopped.`)), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

export class DocumentController {
  private docs = new Map<string, OpenDocument>();
  private listeners = new Set<(e: ControllerEvent) => void>();
  private busy = new Set<string>();
  private nextRev = 1;
  private nextDoc = 1;

  constructor(private limits: ControllerLimits = DEFAULT_LIMITS) {}

  on(fn: (e: ControllerEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: ControllerEvent) {
    for (const fn of this.listeners) fn(e);
  }

  list(): OpenDocument[] {
    return [...this.docs.values()];
  }

  get(docId: string): OpenDocument {
    const d = this.docs.get(docId);
    if (!d) throw new OperationError('That document is no longer open.');
    return d;
  }

  current(docId: string): Revision {
    const d = this.get(docId);
    return d.revisions[d.cursor];
  }

  isDirty(docId: string): boolean {
    const d = this.get(docId);
    return d.savedRevisionId !== d.revisions[d.cursor].id;
  }

  async open(name: string, bytes: Uint8Array, fromDisk = true): Promise<string> {
    const copy = bytes.slice();
    const pageCount = await validatePdf(copy);
    const id = `doc${this.nextDoc++}`;
    const rev: Revision = { id: this.nextRev++, label: 'Opened', at: Date.now(), bytes: copy, pageCount };
    this.docs.set(id, { id, name, revisions: [rev], cursor: 0, savedRevisionId: fromDisk ? rev.id : null });
    this.emit({ type: 'opened', docId: id });
    return id;
  }

  close(docId: string) {
    this.get(docId);
    this.docs.delete(docId);
    this.emit({ type: 'closed', docId });
  }

  /** Runs an operation on a copy, validates it, then commits it as one undo step. */
  async apply(docId: string, op: Operation): Promise<Revision> {
    const d = this.get(docId);
    if (this.busy.has(docId)) throw new OperationError('Another change to this document is still running.');
    this.busy.add(docId);
    try {
      const base = d.revisions[d.cursor];
      const out = await withTimeout(op.run(base.bytes.slice()), this.limits.operationTimeoutMs, op.label);
      const pageCount = await validatePdf(out);
      // The document may have been closed while the operation ran.
      if (!this.docs.has(docId)) throw new OperationError('The document was closed before the change finished.');
      const rev: Revision = { id: this.nextRev++, label: op.label, at: Date.now(), bytes: out, pageCount };
      d.revisions = d.revisions.slice(0, d.cursor + 1); // drop the redo branch
      d.revisions.push(rev);
      d.cursor = d.revisions.length - 1;
      this.trim(d);
      this.emit({ type: 'changed', docId });
      return rev;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      this.emit({ type: 'failed', docId, message });
      throw e instanceof OperationError ? e : new OperationError(message);
    } finally {
      this.busy.delete(docId);
    }
  }

  canUndo(docId: string) { return this.get(docId).cursor > 0; }
  canRedo(docId: string) { const d = this.get(docId); return d.cursor < d.revisions.length - 1; }

  undo(docId: string) {
    const d = this.get(docId);
    if (d.cursor === 0) return false;
    d.cursor--;
    this.emit({ type: 'changed', docId });
    return true;
  }

  redo(docId: string) {
    const d = this.get(docId);
    if (d.cursor >= d.revisions.length - 1) return false;
    d.cursor++;
    this.emit({ type: 'changed', docId });
    return true;
  }

  /** Moves to any earlier or later revision (PDF Time Machine). */
  restore(docId: string, revisionId: number) {
    const d = this.get(docId);
    const i = d.revisions.findIndex(r => r.id === revisionId);
    if (i < 0) throw new OperationError('That version is no longer kept.');
    d.cursor = i;
    this.emit({ type: 'changed', docId });
  }

  /**
   * Saves through a writer that must write to a temporary file, re-read and
   * validate it, then swap it into place. The original is untouched on failure.
   */
  async save(docId: string, writer: AtomicWriter, name?: string) {
    const d = this.get(docId);
    const rev = d.revisions[d.cursor];
    await writer.writeAtomic(name ?? d.name, rev.bytes, validatePdf);
    d.savedRevisionId = rev.id;
    if (name) d.name = name;
    this.emit({ type: 'saved', docId });
  }

  private trim(d: OpenDocument) {
    const total = () => d.revisions.reduce((s, r) => s + r.bytes.byteLength, 0);
    // Keep the original (index 0) and the current one; drop the oldest in between.
    while (d.revisions.length > 2 && (d.revisions.length > this.limits.maxRevisions || total() > this.limits.maxRevisionBytes)) {
      d.revisions.splice(1, 1);
      d.cursor--;
    }
  }
}

export interface AtomicWriter {
  /** Write to a temp location, read it back, run `check`, then replace the target. */
  writeAtomic(name: string, bytes: Uint8Array, check: (b: Uint8Array) => Promise<unknown>): Promise<void>;
}

/** In-memory writer used by tests and the browser preview. */
export class MemoryWriter implements AtomicWriter {
  files = new Map<string, Uint8Array>();
  failNext = false;
  async writeAtomic(name: string, bytes: Uint8Array, check: (b: Uint8Array) => Promise<unknown>) {
    const temp = bytes.slice();
    if (this.failNext) { this.failNext = false; throw new OperationError('Disk is full.'); }
    await check(temp);
    this.files.set(name, temp);
  }
}
