// The Document Controller is the only place that changes a document.
// Tools describe a change as an Operation; the controller runs it on a copy,
// validates the result, and only then commits it as a new revision.
// Renderers (PDFium) and tools (pdf-lib, workers) never write state directly.

import { PDFDocument } from 'pdf-lib';
import { readingOf } from './reading';
import { t } from '../i18n/i18n';
import { withoutUnusedObjects } from './gc';
import { may, needOf, refused, rightsOf, type What } from './rights';

export interface Operation {
  /** Short machine name, e.g. "rotate". */
  kind: string;
  /** Human label shown in history, e.g. "Rotated pages 2–3". */
  label: string;
  /** Pure transform: old bytes in, new bytes out. Must not mutate its input. `signal` is aborted when the change
   *  runs past its time limit: a long change checks it (stopIfAborted) between pages or pictures and stops. */
  run(bytes: Uint8Array, signal?: AbortSignal): Promise<Uint8Array>;
  /** For a change that only removes or reorders pages: where each page goes (`[old] = new`, or -1 when removed), from
   *  the page count before it. Drawings then move with their pages instead of being flattened first. */
  pageMap?: (count: number) => number[];
  /** The only pages this change can make look different (0-based), when it knows them (a drawing saved into its
   *  pages): the page view then draws just those again. Left out, every page may have changed. */
  touched?: number[];
  /** What the document must allow for it, when its kind does not say (core/rights.ts): highlights alone, say. */
  needs?: What;
}

/* changes that leave every page looking as it did */
const SAME_LOOK = new Set(['attach', 'bookmarks', 'page-labels', 'metadata', 'properties', 'size-tidy', 'size-thumbs', 'size-attach']);
/** The pages a change keeps, as [old, new], and how many pages it leaves; null for a change that may change the look. */
function pairsOf(op: Operation, count: number): { pairs: [number, number][]; count: number } | null {
  if (SAME_LOOK.has(op.kind)) return { pairs: [...Array(count).keys()].map(i => [i, i] as [number, number]), count };
  if (op.pageMap) { const m = op.pageMap(count), pairs = m.map((j, i) => [i, j] as [number, number]).filter(([, j]) => j >= 0); return { pairs, count: new Set(pairs.map(p => p[1])).size }; }
  return null;
}

export interface Revision {
  id: number;
  label: string;
  at: number;
  bytes: Uint8Array;
  pageCount: number;
  /** The version a flatten keeps editable drawings against: never taken out from between two others (Undo would then
   *  jump past the flatten and leave the drawings behind); over the budgets it goes with every version before it. */
  keep?: boolean;
  /** The pages this version changed from the one before it, when the change knew them (Operation.touched). */
  touched?: number[];
}

export interface OpenDocument {
  id: string;
  name: string;
  revisions: Revision[];
  /** Index into revisions of the state the user sees. */
  cursor: number;
  /** Revision id that matches the file on disk; null if never saved. */
  savedRevisionId: number | null;
  /** the revision it was opened as (trimmed away in a very large file) */
  openedRevisionId?: number;
}

export interface ControllerLimits {
  /** Most revisions kept per document; the original is always kept. */
  maxRevisions: number;
  /** Byte budget for all revisions of one document. */
  maxRevisionBytes: number;
  /** Byte budget for the revisions of every open document together (undo history beyond it is let go, oldest
   *  first, in the document being changed). */
  maxTotalBytes?: number;
  /** An operation taking longer than this is abandoned. */
  operationTimeoutMs: number;
}

/** The largest PDF that can be opened. */
export const MAX_OPEN_BYTES = 512 * 1024 * 1024;

// a PC with little memory keeps less undo history (navigator.deviceMemory is in GB, and only some browsers give it)
const MEM_GB = typeof navigator !== 'undefined' ? (navigator as { deviceMemory?: number }).deviceMemory ?? 8 : 8;
const MB = 1024 * 1024;
export const DEFAULT_LIMITS: ControllerLimits = {
  maxRevisions: 30,
  maxRevisionBytes: (MEM_GB <= 4 ? 80 : 150) * MB,
  maxTotalBytes: (MEM_GB <= 4 ? 200 : 400) * MB,
  operationTimeoutMs: 120_000,
};

export type ControllerEvent =
  | { type: 'opened' | 'changed' | 'closed' | 'saved'; docId: string }
  | { type: 'failed'; docId: string; message: string };

export class OperationError extends Error {}

/** Throws, in plain words, unless the document allows all of these (core/rights.ts). */
export function insist(docId: string, ...whats: What[]) {
  const no = whats.find(w => !may(docId, w));
  if (no) throw new OperationError(refused(no, rightsOf(docId)));
}

/** Checks that bytes are a PDF that loads and has pages. Returns the page count. `opening`: a file the person opened,
 *  described as their file (the other wording is for a tool's result), with the parser's own detail kept to the
 *  console. */
export async function validatePdf(bytes: Uint8Array, opening = false): Promise<number> {
  return (await loadChecked(bytes, opening)).n;
}

async function loadChecked(bytes: Uint8Array, opening: boolean): Promise<{ doc: PDFDocument; n: number }> {
  if (bytes.byteLength < 8) throw new OperationError(opening ? (bytes.byteLength ? t('the PDF is damaged or cut short.') : t('the file is empty.')) : t('The result is empty.'));
  let doc: PDFDocument;
  try {
    /* (the file being opened was just read to see whether it is whole; a locked one fails here with its own words) */
    const read = opening ? await readingOf(bytes) : null;
    doc = read && !read.isEncrypted ? read : await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
  } catch (e) {
    if (!opening) throw new OperationError(t('The result is not a readable PDF ({why}).', { why: (e as Error).message }));
    console.warn('[PDFBrick open]', e);
    throw new OperationError(/encrypt/i.test((e as Error).message) ? t('it is locked with a password PDFBrick could not use.') : t('the PDF is damaged or cut short.'));
  }
  // the page tree is read here, lazily: a file cut short loads and then fails on its pages (PB-R1-006)
  let n: number;
  try { n = doc.getPageCount(); }
  catch (e) {
    if (!opening) throw new OperationError(t('The result is not a readable PDF ({why}).', { why: (e as Error).message }));
    console.warn('[PDFBrick open]', e);
    throw new OperationError(t('the PDF is damaged or cut short.'));
  }
  if (n < 1) throw new OperationError(opening ? t('the PDF has no pages (it may be damaged).') : t('The result has no pages.'));
  return { doc, n };
}

/** A change's result (or a new document), checked as validatePdf does, with objects nothing points to dropped
 *  (withoutUnusedObjects): an old form answer or a deleted page's content is not kept unseen in the file. */
async function checkedAndTidy(bytes: Uint8Array, opening = false): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const { doc, n } = await loadChecked(bytes, opening);
  const tidy = await withoutUnusedObjects(doc, bytes);
  if (!tidy) return { bytes, pageCount: n };
  /* (written again by pdf-lib: checked again, the way every kept revision is) */
  return { bytes: tidy, pageCount: await validatePdf(tidy) };
}

function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a === b) return true;
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Thrown inside an operation whose time ran out; the person sees the time-limit message, not this. */
export class Abandoned extends OperationError {}

/** Called by a long operation between steps: stops it once its time limit has passed. */
export function stopIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new Abandoned('abandoned');
}

/** Runs `run` with a time limit. When the time runs out the promise rejects at once and `signal` is aborted, so
 *  the work itself stops at its next check instead of computing on unseen. `onSettled` is told when the work has
 *  really ended (at once, or later for abandoned work). */
function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number, what: string, onSettled?: (p: Promise<unknown>) => void, stop?: AbortSignal): Promise<T> {
  const ac = new AbortController();
  const p = run(ac.signal);
  onSettled?.(p);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ac.abort();
      reject(new OperationError(t('{what} took longer than {n} s and was abandoned; the file is unchanged.', { what, n: Math.round(ms / 1000) })));
    }, ms);
    const cancel = () => { ac.abort(); clearTimeout(timer); reject(new OperationError(t('Stopped. Nothing was changed.'))); };
    if (stop?.aborted) cancel(); else stop?.addEventListener('abort', cancel, { once: true });
    p.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); }).finally(() => stop?.removeEventListener('abort', cancel));
  });
}

export class DocumentController {
  private docs = new Map<string, OpenDocument>();
  private listeners = new Set<(e: ControllerEvent) => void>();
  private busy = new Set<string>();
  /** Operations still running, abandoned ones included (they stop at their next check). */
  private running = new Set<Promise<unknown>>();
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

  /** Low memory: undo history kept to half the usual budgets (Settings ▸ Performance). */
  setLowMemory(low: boolean) {
    const per = DEFAULT_LIMITS.maxRevisionBytes, all = DEFAULT_LIMITS.maxTotalBytes ?? per * 3;
    this.limits = { ...this.limits, maxRevisionBytes: low ? per / 2 : per, maxTotalBytes: low ? all / 2 : all };
    for (const d of this.docs.values()) this.trim(d);
  }
  /** Bytes the open documents and their undo history take. */
  memoryUsed() { let n = 0; for (const d of this.docs.values()) for (const r of d.revisions) n += r.bytes.byteLength; return n; }

  list(): OpenDocument[] {
    return [...this.docs.values()];
  }

  get(docId: string): OpenDocument {
    const d = this.docs.get(docId);
    if (!d) throw new OperationError(t('That document is no longer open.'));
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
    // one limit wherever a file comes from (picker, recovery, project, terminal): larger ones would not fit in memory
    if (bytes.byteLength > MAX_OPEN_BYTES) throw new OperationError(t('{name} is larger than {mb} MB, more than PDFBrick can open.', { name, mb: Math.round(MAX_OPEN_BYTES / 1048576) }));
    /* a file from disk is kept as it is; a new one (a tool's copy, a crash copy) is tidied like a change */
    let copy: Uint8Array = bytes.slice(), pageCount: number;
    if (fromDisk) pageCount = await validatePdf(bytes, true);
    else ({ bytes: copy, pageCount } = await checkedAndTidy(copy));
    const id = `doc${this.nextDoc++}`;
    const rev: Revision = { id: this.nextRev++, label: t('Opened'), at: Date.now(), bytes: copy, pageCount };
    this.docs.set(id, { id, name, revisions: [rev], cursor: 0, savedRevisionId: fromDisk ? rev.id : null, openedRevisionId: rev.id });
    this.emit({ type: 'opened', docId: id });
    return id;
  }

  close(docId: string) {
    const d = this.get(docId);
    this.docs.delete(docId);
    /* the record lets go of its files: a view left behind that still holds it (a button of Inspect's did) kept the whole
       file, and every version of it, in memory after it was closed. Work under way has the version it is on, and
       finishes with it; anything that asks the record itself is told the document is closed, never given an empty file */
    d.revisions = d.revisions.map(({ bytes: _gone, ...r }) => Object.defineProperty(r, 'bytes', { enumerable: false, get: () => { throw new OperationError(t('That document is no longer open.')); } }) as Revision);
    this.emit({ type: 'closed', docId });
  }

  /** Runs an operation on a copy, validates it, then commits it as one undo step. */
  /** Changes whose result must look as before, page for page, are drawn and compared before they are kept (set by
   *  the app, which has a page renderer; not in tests). */
  private changeCheck: ((before: Uint8Array, after: Uint8Array, pages: number, pairs: [number, number][], stop: AbortSignal) => Promise<string | null>) | null = null;
  useChangeCheck(f: NonNullable<DocumentController['changeCheck']>) { this.changeCheck = f; }

  /** `stop`: Cancel. The change ends at once and the document stays as it is (a change that goes on computing is told to
   *  stop, and what it ends with is thrown away). */
  async apply(docId: string, op: Operation, stop?: AbortSignal): Promise<Revision> {
    const d = this.get(docId);
    insist(docId, needOf(op));
    if (this.busy.has(docId)) throw new OperationError(t('Another change to this document is still running.'));
    this.busy.add(docId);
    try {
      const base = d.revisions[d.cursor];
      // a change that runs past its time limit is abandoned: the document
      // is free again at once (undo, redo and other changes work), and whatever the runaway change ends with later is
      // thrown away, since it works on its own copy of the bytes
      // the abandoned change is also told to stop (its signal is aborted), so it does not compute on unseen
      const { out, pageCount, same } = await withTimeout(async signal => {
        const made = await op.run(base.bytes.slice(), signal);
        stopIfAborted(signal);
        /* a change that changes nothing stays that (no undo step), so it is neither checked nor written again */
        if (sameBytes(made, base.bytes)) return { out: made, pageCount: base.pageCount, same: true };
        const { bytes: out, pageCount } = await checkedAndTidy(made);
        stopIfAborted(signal);
        return { out, pageCount, same: out !== made && sameBytes(out, base.bytes) };
      }, this.limits.operationTimeoutMs, op.label, p => this.track(p), stop);
      /* checked before it is kept: a change that should leave the look alone (properties, bookmarks, attachments,
         tidying) or only move or remove pages has each page it keeps drawn and compared with where it came from. The
         check has its own time limit: one too slow to finish says nothing against the change, is told to stop, and
         says itself how many pages it did not get to (core/verify.ts) */
      const pairs = this.changeCheck && !same ? pairsOf(op, base.pageCount) : null;
      if (pairs) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const enough = new AbortController();
        /* (cancelled: the change is not kept, so nothing is said of its pages) */
        stop?.addEventListener('abort', () => enough.abort('cancelled'), { once: true });
        const why = await Promise.race([this.changeCheck!(base.bytes, out, pairs.count, pairs.pairs, enough.signal), new Promise<null>(r => { stop?.addEventListener('abort', () => r(null), { once: true }); timer = setTimeout(() => { enough.abort(); r(null); }, Math.min(60_000, this.limits.operationTimeoutMs)); })]).finally(() => clearTimeout(timer));
        if (why) throw new OperationError(t('{label}: checked before keeping it, and left as it was ({why}).', { label: op.label, why }));
      }
      if (stop?.aborted) throw new OperationError(t('Stopped. Nothing was changed.'));
      // The document may have been closed while the operation ran.
      if (!this.docs.has(docId)) throw new OperationError(t('The document was closed before the change finished.'));
      // undo and redo wait for a change to finish, but a change must never land on a different revision than the
      // one it started from
      if (d.revisions[d.cursor] !== base) throw new OperationError(t('The document changed while this was running, so it was not applied.'));
      // a change that changes nothing (a page moved up when it is already first, a file already compact, no margins
      // to trim) is no undo step and leaves the file saved
      if (same) return base;
      const rev: Revision = { id: this.nextRev++, label: op.label, at: Date.now(), bytes: out, pageCount, ...(op.touched ? { touched: op.touched } : {}) };
      d.revisions = d.revisions.slice(0, d.cursor + 1); /* drop the redo branch */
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

  private track(p: Promise<unknown>) {
    const q = p.then(() => undefined, () => undefined).finally(() => this.running.delete(q));
    this.running.add(q);
  }

  /** Resolves when every operation has really ended, abandoned ones included (used by tests). */
  async settled() { while (this.running.size) await Promise.all([...this.running]); }

  /** Lets go of every version but the one shown: nothing can be undone to what was before (a confidential redaction). */
  forgetOthers(docId: string) {
    const d = this.get(docId), now = d.revisions[d.cursor];
    d.revisions = [now]; d.cursor = 0;
    this.emit({ type: 'changed', docId });
  }

  /** True while a change is running on the document: undo, redo and restore wait for it. */
  isBusy(docId: string) { return this.busy.has(docId); }

  canUndo(docId: string) { return this.get(docId).cursor > 0; }
  /** Whether Redo may go on to the next version: not over something new drawn since it was undone (draw/commit.ts). */
  mayRedo: ((docId: string) => boolean) | null = null;
  canRedo(docId: string) { const d = this.get(docId); return d.cursor < d.revisions.length - 1 && this.mayRedo?.(docId) !== false; }

  undo(docId: string) {
    const d = this.get(docId);
    if (d.cursor === 0 || this.busy.has(docId)) return false;
    d.cursor--;
    this.emit({ type: 'changed', docId });
    return true;
  }

  redo(docId: string) {
    const d = this.get(docId);
    if (!this.canRedo(docId) || this.busy.has(docId)) return false;
    d.cursor++;
    this.emit({ type: 'changed', docId });
    return true;
  }

  /** Moves to any earlier or later revision (PDF Time Machine). False while a change is running, as undo and redo. */
  restore(docId: string, revisionId: number) {
    const d = this.get(docId);
    const i = d.revisions.findIndex(r => r.id === revisionId);
    if (i < 0) throw new OperationError(t('That version is no longer kept.'));
    if (this.busy.has(docId)) return false;
    d.cursor = i;
    this.emit({ type: 'changed', docId });
    return true;
  }

  /**
   * Saves through a writer that must write to a temporary file, re-read and
   * validate it, then swap it into place. The original is untouched on failure.
   */
  async save(docId: string, writer: AtomicWriter, name?: string) {
    const d = this.get(docId);
    const rev = d.revisions[d.cursor];
    // the revision was checked when it was made, so a read-back that matches it byte for byte needs no second parse
    await writer.writeAtomic(name ?? d.name, rev.bytes, async b => sameBytes(b, rev.bytes) ? 1 : validatePdf(b));
    d.savedRevisionId = rev.id;
    if (name) d.name = name;
    this.emit({ type: 'saved', docId });
  }

  rename(docId: string, name: string) { const d = this.get(docId); if (!name || d.name === name) return; d.name = name; this.emit({ type: 'changed', docId }); }

  private trim(d: OpenDocument) {
    const total = () => d.revisions.reduce((s, r) => s + r.bytes.byteLength, 0);
    const all = () => [...this.docs.values()].reduce((s, o) => s + o.revisions.reduce((t, r) => t + r.bytes.byteLength, 0), 0);
    const over = () => total() > this.limits.maxRevisionBytes || (this.limits.maxTotalBytes !== undefined && all() > this.limits.maxTotalBytes);
    const drop = (k: number) => { d.revisions.splice(k, 1); if (k < d.cursor) d.cursor--; };
    // Keep the original (index 0), the current one, the one that matches the file on disk (undo can go back to what
    // was saved). The oldest before the current one go first, then the far end of the redo branch, so a document undone
    // to its start still has a limit.
    const keep = (r: Revision, i: number) => i === 0 || i === d.cursor || r.id === d.savedRevisionId;
    // What goes next of the versions before the current one: the oldest, by itself. Where that is, or lies after, one a
    // flatten keeps its drawings against, history is cut there instead: that one and all before it go, so the steps
    // left are whole ones. The version just before the current one is not cut: the last flatten can always be undone.
    const next = (o: OpenDocument): { from: number; n: number } | null => {
      const k = o.revisions.findIndex((r, i) => i > 0 && i < o.cursor && r.id !== o.savedRevisionId && !(r.keep && i === o.cursor - 1));
      const f = o.revisions.findIndex((r, i) => i < o.cursor - 1 && !!r.keep);
      if (f >= 0 && (k < 0 || f <= k)) return { from: 0, n: f + 1 };
      return k < 0 ? null : { from: k, n: 1 };
    };
    const cut = (o: OpenDocument, { from, n }: { from: number; n: number }) => { o.revisions.splice(from, n); o.cursor -= n; };
    // The all-documents budget is shared: over it, the oldest undo steps of any open document go first (by time, those
    // a document keeps aside), so the file being worked on keeps its undo while idle tabs give up their oldest steps.
    // Only this document was trimmed before, and it lost all its steps at once while the others kept theirs (R5C-07).
    const cap = this.limits.maxTotalBytes;
    while (cap !== undefined && all() > cap) {
      let pick: { o: OpenDocument; go: { from: number; n: number }; at: number } | null = null;
      for (const o of this.docs.values()) {
        const go = next(o), at = go ? o.revisions[go.from + go.n - 1].at : 0;
        if (go && (!pick || at < pick.at)) pick = { o, go, at };
      }
      if (!pick) break;
      cut(pick.o, pick.go);
    }
    while (d.revisions.length > 2 && (d.revisions.length > this.limits.maxRevisions || over())) {
      const go = next(d);
      if (go) { cut(d, go); continue; }
      let k = d.revisions.length - 1;
      /* (with a flatten still to redo, always the last one: none goes from between two others) */
      if (!d.revisions.some((r, i) => i >= d.cursor && r.keep)) while (k > d.cursor && keep(d.revisions[k], k)) k--;
      if (k <= d.cursor) break;
      drop(k);
    }
    // Each revision is a whole copy of the file, so with a large file the original and the saved copy alone can pass
    // the budget. Then the original goes, and then the saved copy (it is on disk; undo just cannot reach back to it):
    // the budget holds, and only the current revision (and the one before a flatten just made) is always there.
    while (over() && d.revisions.length > 1) {
      const free = (r: Revision, i: number) => i !== d.cursor && !r.keep;
      let k = d.revisions.findIndex((r, i) => free(r, i) && r.id !== d.savedRevisionId);
      if (k < 0) k = d.revisions.findIndex(free);
      if (k < 0) break;
      drop(k);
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
    if (this.failNext) { this.failNext = false; throw new OperationError(t('Disk is full.')); }
    await check(temp);
    this.files.set(name, temp);
  }
}
