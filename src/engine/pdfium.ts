// Read-only PDFium renderer. It mirrors the controller's current revision and never
// writes document state. Font fallback is off so the engine makes no network calls.

import { t } from '../i18n/i18n';
import { createPdfiumEngine } from '@embedpdf/engines/pdfium-worker-engine';
import { MatchFlag, PdfAnnotationSubtype, PdfActionType, Task, PdfErrorCode, type PdfErrorReason, type PdfDocumentObject, type SearchResult, PDF_FORM_FIELD_TYPE, type PdfLinkAnnoObject, type PdfWidgetAnnoObject } from '@embedpdf/models';
import wasmUrl from '@embedpdf/pdfium/pdfium.wasm?url';
import { closeChars } from './text-chars';
import { within, TimeLimit } from '../core/time-limit';

/** A link on a page, in page points: a page of this file, or a web or mail address. */
export interface PageLink { x: number; y: number; w: number; h: number; page?: number; uri?: string; /** a form field to fill in, by its name */ field?: string }

export type Engine = ReturnType<typeof createPdfiumEngine>;

export interface Loaded { revId: number; doc: PdfDocumentObject }

/** The engine measures a page's text from the corner of its crop box as written, but draws only the part inside the media
 *  box: on a page whose crop box reaches past it, found words and what Redact covers stood beside their place. */
export function shownBoxes<D extends { pages: PdfDocumentObject['pages'] }>(doc: D): D {
  for (const p of doc.pages) {
    const c = p.boxes?.crop, m = p.boxes?.media; if (!c || !m) continue;
    const b = { left: Math.max(c.left, m.left), right: Math.min(c.right, m.right), bottom: Math.max(c.bottom, m.bottom), top: Math.min(c.top, m.top) };
    p.boxes!.crop = b.right > b.left && b.top > b.bottom ? b : { ...m };
  }
  return doc;
}

/* a PC with little memory keeps fewer pictures ready (navigator.deviceMemory is in GB, and only some browsers give it;
   the same reading as the undo history's in core/controller.ts) */
const MEM_GB = typeof navigator !== 'undefined' ? (navigator as { deviceMemory?: number }).deviceMemory ?? 8 : 8;
/** Page pictures kept ready (about the pages near the view at two or three zoom levels). */
const MAX_PICTURES = MEM_GB <= 2 ? 60 : MEM_GB <= 4 ? 120 : 240;
/** And at most this many bytes of them: at high zoom one picture is many megabytes, so a count alone is no limit. */
const MAX_PICTURE_BYTES = (MEM_GB <= 2 ? 48 : MEM_GB <= 4 ? 96 : 192) * 1024 * 1024;
/** How long closing a document waits for engine calls still running on it before closing it anyway. */
const RETIRE_WAIT_MS = 15_000;
/* how long one page may take to draw, and a file to open, before the engine is taken as stuck (a hostile or broken
   page that never ends) and started again: every other page, thumbnail and tool waits behind it in the one worker.
   Generous, for a slow PC that is busy with other work and the largest pages (64 megapixels). */
const DRAW_LIMIT_MS = 180_000;
const OPEN_LIMIT_MS = 300_000;
/** How long the app's own engine waits, with no file open and nothing reading one, before it is ended. */
const REST_MS = 15_000;
/** With files still open it is started afresh once it once held this much more than they need (its memory never shrinks:
 *  after a large file was closed, or a page drawn very large, it stayed at that until the last file was closed). */
const SPARE_BYTES = 64 * 1024 * 1024;
/** How long a picture's address stays valid after it is let go: an image that was just handed it may still be
 *  loading, and revoking the address at once would leave that page blank. */
const REVOKE_DELAY_MS = 10_000;

/** The most pixels one page picture may have. A page can claim any size (50,000 points square, or far more with a
 *  user unit): drawn at the scale asked, its thumbnail was 10,000 pixels square and its page view gigabytes. A
 *  picture drawn smaller than the page (a thumbnail or preview) gets 16 megapixels; one drawn at full size or more (the
 *  page view) gets 64, so an ordinary page at 400% on a sharp screen (about 55) is not made blurry. */
export const MAX_RENDER_PIXELS = 16_000_000;
export const MAX_VIEW_PIXELS = 64_000_000;

/** The scale to draw a page of w x h points at: the one asked, lowered until the picture fits its limit. The views
 *  size a picture by its page, not by its pixels, so a lower scale only makes a giant page less sharp. */
export function fitScale(w: number, h: number, scale: number): number {
  const area = w * h * scale * scale, max = scale < 1 ? MAX_RENDER_PIXELS : MAX_VIEW_PIXELS;
  return area > max ? Math.sqrt(max / w) / Math.sqrt(h) : scale;
}

const revokeLater =(url: string) => { setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS); };

/** The file's bytes as the engine takes them. The engine's worker is sent a copy of what it is given (the message is
 *  cloned, not handed over), so a file that is its whole buffer is passed as it is: copying it here first only made
 *  one more copy of the whole file for a moment. A view into a larger buffer is copied, so only the file is sent. */
const bufferOf = (bytes: Uint8Array): ArrayBuffer =>
  bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength && bytes.buffer instanceof ArrayBuffer ? bytes.buffer : bytes.slice().buffer as ArrayBuffer;

/** The engine's extractText reads a page's text into a buffer it never ends when the page has no text at all, so a
 *  page with only pictures came back as random characters (different each time). A page whose text runs are empty is
 *  given empty text instead; the others are read as before. */
function safeExtractText(engine: Engine): Engine['extractText'] {
  return (doc, pageIndexes) => {
    const task = new Task<string, PdfErrorReason>();
    (async () => {
      const out: string[] = [];
      for (const i of pageIndexes) {
        const text = await engine.extractText(doc, [i]).toPromise(), page = doc.pages[i];
        // only text that might be the unended buffer is checked against the page's text runs
        out.push(text.trim() && page && !(await engine.getPageTextRuns(doc, page).toPromise()).runs.length ? '' : text);
      }
      return out.join('\n\n');
    })().then(t => task.resolve(t), e => task.reject({ code: PdfErrorCode.Unknown, message: String((e as Error)?.message ?? e) }));
    return task;
  };
}

export class Renderer {
  /* the engine (a worker and 4.6 MB of WebAssembly) starts on first use, or in a quiet moment after the window is
     shown (warm): it was started before the first window, even for the start screen, Tools or Settings */
  private made: Engine | null = null;
  /** `rests`: with the last file closed the engine is ended, and a fresh one started in its place, for its memory never
   *  shrinks: it stayed at the most any file had taken (about 460 MB after one of 120 MB) until PDFBrick was closed. With
   *  files open it is renewed the same way when it holds far more than they need (renew). */
  constructor(private rests = false) {}
  private resting: ReturnType<typeof setTimeout> | undefined;
  /** Files open in a private document of a tool's (withDoc), and their bytes. */
  private lent = 0; private lentBytes = 0;
  private restSoon() {
    clearTimeout(this.resting); if (!this.rests || !this.made) return;
    this.resting = setTimeout(() => {
      if (!this.made || this.lent || this.pending.size || this.inUse.size || this.drawing.size || this.restarting) return;
      if (!this.loaded.size) { this.dispose(); this.warm(); }
      else if (this.high - this.held() > Math.max(SPARE_BYTES, this.held() * 0.75)) this.renew();
    }, REST_MS);
  }
  /** What the engine was given to hold at once, at its most, since it started: files, and the picture being drawn. Its own
   *  size cannot be asked for; this is what it grew for. */
  private high = 0;
  /** The bytes of the files it holds now. */
  private held() { let n = this.lentBytes; for (const [id, f] of this.files) { const l = this.loaded.get(id); if (l && this.owner.get(l.doc) === this.made) n += f.bytes.byteLength; } return n; }
  private noteHigh(more = 0) { this.high = Math.max(this.high, this.held() + more); }
  /** A fresh engine in the place of one that holds far more than the open files need. Nothing is running in it (restSoon
   *  looked), and nobody notices: the files stay loaded as they are known here (their pages' sizes, their pictures), and
   *  each is opened in the new engine when something is next asked of it (awake). The one in use is opened at once: a file
   *  of 100 MB takes a second, which the next page would wait for. */
  private renew() {
    const old = this.made; this.made = null; this.high = 0;
    try { (old as unknown as { destroy?: () => unknown } | null)?.destroy?.(); } catch { /* already gone */ }
    this.warm();
    if (this.loaded.has(this.used)) void this.awake(this.used).catch(() => { /* asked again, and said, when it is needed */ });
  }
  /** The document last asked for. */
  private used = '';
  /** The document as the engine of now has it, at once when it does (a call then begins before anything else can happen). */
  private ready(docId: string): Loaded | Promise<Loaded> { this.used = docId; const l = this.loaded.get(docId); return l && this.owner.get(l.doc) === this.made ? l : this.awake(docId); }
  /** The document as the engine of now has it: opened again first when the engine it was opened in was renewed. */
  private async awake(docId: string): Promise<Loaded> {
    for (;;) {
      const l = this.loaded.get(docId), f = this.files.get(docId);
      if (!l) throw new Error(t('Document is not loaded'));
      if (!f || f.revId !== l.revId || this.owner.get(l.doc) === this.made) return l;
      const key = `${docId}@${l.revId}`;
      let p = this.pending.get(key);
      if (!p) {
        p = this.reopen(docId, l, f.bytes, key);
        this.pending.set(key, p);
        const mine = p, done = () => { if (this.pending.get(key) === mine) this.pending.delete(key); };
        p.then(done, done);
      }
      await p;
    }
  }
  private async reopen(docId: string, was: Loaded, bytes: Uint8Array, key: string): Promise<Loaded> {
    const engine = this.engine;
    let doc: PdfDocumentObject;
    this.noteHigh(bytes.byteLength);
    try { doc = shownBoxes(await within(engine.openDocumentBuffer({ id: key, content: bufferOf(bytes) }).toPromise(), OPEN_LIMIT_MS, t('Opening the file'), () => this.stuck(engine))); }
    /* (replaced while it opened: awake looks again, and asks the new one) */
    catch (e) { if (engine !== this.made) return was; throw e; }
    if (engine !== this.made) return was;
    this.owner.set(doc, engine);
    /* (closed, or changed, meanwhile) */
    if (this.loaded.get(docId) !== was) { void this.retire(doc); return was; }
    const me = { revId: was.revId, doc };
    this.loaded.set(docId, me);
    return me;
  }
  private get engine(): Engine { return this.made ??= this.make(); }
  private set engine(e: Engine) { this.made = e; }
  private loaded = new Map<string, Loaded>();
  private pending = new Map<string, Promise<Loaded>>();
  private urls = new Map<string, string>(); /* cache key -> object URL */
  private sizes = new Map<string, number>(); /* cache key -> picture bytes */
  private bytes = 0;
  private drawing = new Map<string, Promise<string>>(); /* renders in flight, by cache key */

  /** Ends the engine, its worker and all the memory it took (WebAssembly memory only grows while it lives): the next
   *  call starts a new one. For a reader of its own, such as the folder index's, let go when its work is done. */
  dispose() {
    clearTimeout(this.resting);
    const e = this.made; this.made = null; this.high = 0;
    for (const id of [...this.loaded.keys()]) this.dropUrls(id);
    this.loaded.clear(); this.pending.clear(); this.inUse.clear(); this.drawing.clear(); this.files.clear(); this.wanted.clear();
    try { (e as unknown as { destroy?: () => unknown } | null)?.destroy?.(); } catch { /* already gone */ }
  }
  /** Starts the engine now, so the first file opens at once (called when the app is idle after starting). */
  warm() { void this.engine; }
  private make(): Engine {
    // the engine's worker is made from a blob, where a relative address means nothing: in dev mode the wasm's address
    // is /node_modules/..., and without a full address the engine never starts and no page is drawn
    const engine = createPdfiumEngine(new URL(wasmUrl, location.href).href, { fontFallback: null });
    // the engine itself is left as it is; this one answers extractText safely and passes everything else on
    /* (a picture drawn takes four bytes a dot in the engine while it is made: whoever draws it, a tool too) */
    const drawn = (_doc: unknown, p?: { size?: { width: number; height: number } }, o?: { scaleFactor?: number }) => { const k = o?.scaleFactor ?? 1; this.noteHigh((p?.size?.width ?? 0) * (p?.size?.height ?? 0) * k * k * 4); };
    return Object.assign(Object.create(engine) as Engine, {
      extractText: safeExtractText(engine),
      renderPage: ((...a: Parameters<Engine['renderPage']>) => { drawn(...a); return engine.renderPage(...a); }) as Engine['renderPage'],
      renderPageRaw: ((...a: Parameters<Engine['renderPageRaw']>) => { drawn(...a); return engine.renderPageRaw(...a); }) as Engine['renderPageRaw'],
    });
  }

  /** The engine's worker has failed (out of memory on a huge page, a crash in PDFium): a new engine, every open
   *  document loaded into it again from the bytes kept for it, and the pictures drawn by the old one let go. The
   *  documents themselves are never touched: they are in the controller. */
  private restarting: Promise<void> | null = null;
  /** Told which documents (by id) could not be loaded again after a restart, so the person can be told. */
  onLost?: (docIds: string[]) => void;
  restart(): Promise<void> {
    return this.restarting ??= (async () => {
      const old = this.engine, open = [...this.files.entries()];
      try { (old as unknown as { destroy?: () => unknown }).destroy?.(); } catch { /* already gone */ }
      this.engine = this.make(); this.high = 0;
      for (const id of [...this.loaded.keys()]) this.dropUrls(id);
      this.loaded.clear(); this.pending.clear(); this.inUse.clear(); this.drawing.clear();
      const lost: string[] = [];
      for (const [id] of open) {
        /* (asked just before each: one closed, or changed, while the others were opened is not opened as it was) */
        const f = this.files.get(id); if (!f || this.wanted.get(id) !== f.revId) continue;
        await this.sync(id, f.revId, f.bytes).catch(() => { if (this.wanted.has(id)) lost.push(id); });
      }
      if (lost.length) { try { this.onLost?.(lost); } catch { /* a listener's fault is not the engine's */ } }
    })().finally(() => { this.restarting = null; });
  }
  /** The engine each PDFium document was opened in: one from an engine since replaced is gone with it, and must never
   *  be closed in the new one (a document there may have the same id). */
  private owner = new WeakMap<PdfDocumentObject, Engine>();
  /** A failure that means the engine itself is gone, not that one page or file is bad. */
  private static crashed = (e: unknown) => /RuntimeError|unreachable|memory access out of bounds|out of memory|Aborted\(|worker (?:terminated|crashed|error)|OOM/i.test(String((e as Error)?.message ?? e));

  /** An engine call ran past its time limit: that engine is stuck on something (it answers one call at a time), so
   *  it is replaced, unless it was already. The call that ran out fails with `TimeLimit`; the rest go on in the new one. */
  private stuck(engine: Engine) { if (engine === this.made) void this.restart(); }
  static timedOut = (e: unknown) => e instanceof TimeLimit;

  /** The revision each document last asked for: a slower, older load must not replace it. */
  private wanted = new Map<string, number>();
  /** Engine calls still running on each PDFium document, so it is not closed under them. */
  private inUse = new Map<PdfDocumentObject, Set<Promise<unknown>>>();

  private use<T>(doc: PdfDocumentObject, p: Promise<T>): Promise<T> {
    let set = this.inUse.get(doc);
    if (!set) this.inUse.set(doc, set = new Set());
    set.add(p);
    const done = () => { set!.delete(p); if (!set!.size) { this.inUse.delete(doc); this.restSoon(); } };
    p.then(done, done);
    return p;
  }

  /** Closes a PDFium document once nothing is reading it, or after a time limit: an engine call that never ends
   *  (a failed worker) must not keep a closing tab waiting for ever. */
  private async retire(doc: PdfDocumentObject) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<'late'>(r => { timer = setTimeout(() => r('late'), RETIRE_WAIT_MS); });
    try {
      for (let set = this.inUse.get(doc); set?.size; set = this.inUse.get(doc)) {
        if (await Promise.race([Promise.allSettled([...set]), limit]) === 'late') break;
      }
    } finally { clearTimeout(timer); }
    this.inUse.delete(doc);
    /* (`made`, never `engine`: asking for that would start a new one after this reader was let go) */
    const e = this.owner.get(doc) ?? this.made;
    if (!e || e !== this.made) return;
    await e.closeDocument(doc).toPromise().catch(() => {});
  }

  /** The page object for an index, or a clear error for a page that is not there (deleted meanwhile). */
  private pageAt(doc: PdfDocumentObject, index: number) {
    const p = Number.isInteger(index) ? doc.pages[index] : undefined;
    if (!p) throw new Error(t('Page {n} is not in this document', { n: index + 1 }));
    return p;
  }

  /** Loads the given revision, replacing any older one for this document. */
  private files = new Map<string, { revId: number; bytes: Uint8Array }>();
  async sync(docId: string, revId: number, bytes: Uint8Array): Promise<Loaded> {
    this.wanted.set(docId, revId); this.used = docId;
    const have = this.loaded.get(docId);
    if (have && have.revId === revId) return have;
    const key = `${docId}@${revId}`;
    const inflight = this.pending.get(key);
    /* (closed while it was opened again in a renewed engine, and now wanted once more: that opening came to nothing) */
    if (inflight) { const l = await inflight; return this.loaded.has(docId) || this.wanted.get(docId) !== revId ? l : this.sync(docId, revId, bytes); }
    const p = (async (): Promise<Loaded> => {
      const buf = bufferOf(bytes), engine = this.engine;
      this.noteHigh(bytes.byteLength);
      /* (the reader was let go, or the document closed, while it opened: nothing is started again for it) */
      const again = () => { if (!this.made || this.wanted.get(docId) !== revId) throw new Error(t('Document is not loaded')); return this.loaded.get(docId) ?? this.sync(docId, revId, bytes); };
      let doc: PdfDocumentObject;
      try {
        doc = shownBoxes(await within(engine.openDocumentBuffer({ id: key, content: buf }).toPromise(), OPEN_LIMIT_MS, t('Opening the file'), () => this.stuck(engine)));
      } catch (e) {
        /* (the engine was replaced while it opened: the new one is asked) */
        if (engine !== this.made) return again();
        // the old revision must not keep answering as if it were the current one
        if (this.wanted.get(docId) === revId) { const old = this.loaded.get(docId); this.loaded.delete(docId); this.files.delete(docId); this.dropUrls(docId); if (old) void this.retire(old.doc); }
        throw e;
      }
      /* a document opened by an engine that has since been replaced is gone with it: what the new engine has, or
         is opening, answers instead */
      if (engine !== this.made) return again();
      this.owner.set(doc, engine);
      const me = { revId, doc };
      if (this.wanted.get(docId) !== revId) {
        // closed meanwhile, or a newer revision was asked for: this one is not shown
        void this.retire(doc);
        const cur = this.loaded.get(docId);
        if (cur) return cur;
        throw new Error(t('Document is not loaded'));
      }
      const old = this.loaded.get(docId);
      this.loaded.set(docId, me);
      this.files.set(docId, { revId, bytes });
      if (old) { this.dropUrls(docId); void this.retire(old.doc); }
      return me;
    })();
    this.pending.set(key, p);
    try { return await p; } finally { if (this.pending.get(key) === p) this.pending.delete(key); this.restSoon(); }
  }

  /** The file of the revision loaded for a document (its text is read letter by letter from it: text-chars.ts). */
  widthOf(docId: string, index: number): number { return this.loaded.get(docId)?.doc.pages[index]?.size.width ?? 0; }
  fileOf(docId: string): { key: string; bytes: Uint8Array } | null {
    const f = this.files.get(docId), l = this.loaded.get(docId);
    return f && l && f.revId === l.revId ? { key: `${docId}@${f.revId}`, bytes: f.bytes } : null;
  }

  async close(docId: string) {
    this.files.delete(docId);
    closeChars(`${docId}@`);
    const have = this.loaded.get(docId);
    this.wanted.delete(docId);
    this.loaded.delete(docId);
    this.dropUrls(docId);
    if (have) await this.retire(have.doc);
    this.restSoon();
  }

  get(docId: string) { return this.loaded.get(docId); }

  /**
   * Opens bytes in a private PDFium document, runs `fn`, and always closes it. Tools use this for
   * work pdf-lib can't do: encryption, true redaction, bookmarks, attachments, rendering pixels.
   */
  async withDoc<T>(bytes: Uint8Array, fn: (e: Engine, doc: PdfDocumentObject) => Promise<T>, password?: string): Promise<T> {
    const id = `tmp-${Math.random().toString(36).slice(2)}`, engine = this.engine;
    this.lent++; this.lentBytes += bytes.byteLength; this.noteHigh();
    try {
      const doc = shownBoxes(await within(engine.openDocumentBuffer({ id, content: bufferOf(bytes) }, password ? { password } : undefined).toPromise(), OPEN_LIMIT_MS, t('Opening the file'), () => this.stuck(engine)));
      try { return await fn(engine, doc); }
      finally { if (engine === this.made) await engine.closeDocument(doc).toPromise().catch(() => {}); }
    } finally { this.lent--; this.lentBytes -= bytes.byteLength; this.restSoon(); }
  }

  /** RGBA pixels of a page (for blank-page checks, OCR, scan clean-up, compression previews). The engine gives them
   *  as a Uint8ClampedArray of their own, exactly width x height x 4 long, so `new ImageData(px.data, …)` takes them
   *  without a copy. */
  async pixels(e: Engine, doc: PdfDocumentObject, index: number, scale: number) {
    const img = await within(e.renderPageRaw(doc, this.pageAt(doc, index), { scaleFactor: scale, withAnnotations: true, withForms: true }).toPromise(), DRAW_LIMIT_MS, t('Drawing a page'), () => this.stuck(e));
    return img as unknown as { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };
  }

  /** Renders one page to an object URL, cached per revision, page and scale. When the engine itself has failed, it is
   *  started again once and the page drawn again. */
  async page(docId: string, index: number, scale: number): Promise<string> {
    try { return await this.drawPage(docId, index, scale); }
    catch (e) {
      if (!Renderer.crashed(e)) throw e;
      await this.restart();
      return this.drawPage(docId, index, scale);
    }
  }
  private async drawPage(docId: string, index: number, scale: number): Promise<string> {
    const known = this.loaded.get(docId);
    if (!known) throw new Error(t('Document is not loaded'));
    const pg = this.pageAt(known.doc, index);
    scale = fitScale(pg.size?.width ?? 0, pg.size?.height ?? 0, scale);
    const key = `${docId}@${known.revId}#${index}x${scale.toPrecision(6)}`;
    const hit = this.urls.get(key);
    // the most recently used pictures are kept (a picture shown again moves to the back of the queue)
    if (hit) { this.urls.delete(key); this.urls.set(key, hit); return hit; }
    // two asks for the same picture at once share one render, so no object URL goes untracked
    const going = this.drawing.get(key);
    if (going) return going;
    const p = (async () => {
      // withForms: PDFium's page drawing leaves out form fields (their boxes and the answers typed in them); they are
      // drawn by the form layer, as other readers show them
      const at = this.ready(docId), l = at instanceof Promise ? await at : at, engine = this.engine;
      if (l.revId !== known.revId) throw new Error(t('Document is not loaded'));
      const blob = await this.use(l.doc, within(engine.renderPage(l.doc, this.pageAt(l.doc, index), { scaleFactor: scale, withAnnotations: true, withForms: true }).toPromise(), DRAW_LIMIT_MS, t('Drawing a page'), () => this.stuck(engine)));
      const url = URL.createObjectURL(blob);
      // a newer revision may have replaced this one while it drew; only the current one is cached
      if (this.loaded.get(docId) === l) {
        this.urls.set(key, url);
        this.sizes.set(key, blob.size);
        this.bytes += blob.size;
        // a bounded cache, by count and by bytes: zooming in and out no longer keeps every size of every page forever.
        // An image already on screen keeps showing after its address is let go. The newest picture always stays.
        while (this.urls.size > 1 && (this.urls.size > MAX_PICTURES || this.bytes > MAX_PICTURE_BYTES)) this.forget(this.urls.keys().next().value as string);
      } else revokeLater(url); /* not cached, so let go once its image has had time to load */
      return url;
    })();
    this.drawing.set(key, p);
    try { return await p; } finally { this.drawing.delete(key); }
  }

  async search(docId: string, text: string, opts: { matchCase: boolean; wholeWord: boolean }): Promise<SearchResult[]> {
    const at = this.ready(docId), l = at instanceof Promise ? await at : at;
    if (!text) return [];
    const flags: MatchFlag[] = [];
    if (opts.matchCase) flags.push(MatchFlag.MatchCase);
    if (opts.wholeWord) flags.push(MatchFlag.MatchWholeWord);
    const r = await this.use(l.doc, this.engine.searchAllPages(l.doc, text, { flags }).toPromise());
    return r.results;
  }

  async pageText(docId: string, index: number): Promise<string> {
    const at = this.ready(docId), l = at instanceof Promise ? await at : at;
    this.pageAt(l.doc, index);
    return this.use(l.doc, this.engine.extractText(l.doc, [index]).toPromise());
  }

  /** Text runs (words with font, size, colour and box) on one page, in page points. */
  async textRuns(docId: string, index: number) {
    const at = this.ready(docId), l = at instanceof Promise ? await at : at;
    const r = await this.use(l.doc, this.engine.getPageTextRuns(l.doc, this.pageAt(l.doc, index)).toPromise());
    return r.runs;
  }

  /** Links on one page, in page points: a page in this file to go to, or a web or mail address. */
  async links(docId: string, index: number): Promise<PageLink[]> {
    const at = this.ready(docId), l = at instanceof Promise ? await at : at;
    const all = await this.use(l.doc, this.engine.getPageAnnotations(l.doc, this.pageAt(l.doc, index)).toPromise());
    /* (a button does something else, and a signature field is signed, not filled in) */
    const F = PDF_FORM_FIELD_TYPE, fill: number[] = [F.TEXTFIELD, F.CHECKBOX, F.RADIOBUTTON, F.COMBOBOX, F.LISTBOX];
    const fields = (all.filter(a => a.type === PdfAnnotationSubtype.WIDGET) as PdfWidgetAnnoObject[]).filter(a => fill.includes(a.field?.type)).map((a): PageLink => ({ x: a.rect.origin.x, y: a.rect.origin.y, w: a.rect.size.width, h: a.rect.size.height, field: a.field.name }));
    return fields.concat((all.filter(a => a.type === PdfAnnotationSubtype.LINK) as PdfLinkAnnoObject[]).flatMap((a): PageLink[] => {
      const t = a.target, r = a.rect;
      const at = { x: r.origin.x, y: r.origin.y, w: r.size.width, h: r.size.height };
      if (!t) return [];
      if (t.type === 'destination') return [{ ...at, page: t.destination.pageIndex }];
      if (t.action.type === PdfActionType.Goto) return [{ ...at, page: t.action.destination.pageIndex }];
      if (t.action.type === PdfActionType.URI) return [{ ...at, uri: t.action.uri }];
      return [];
    }));
  }

  /** Takes one picture out of the cache. Its address is let go a little later, not at once: a page that was just
   *  given it may still be loading it. */
  private forget(key: string) {
    const u = this.urls.get(key);
    if (u === undefined) return;
    this.urls.delete(key);
    this.bytes -= this.sizes.get(key) ?? 0;
    this.sizes.delete(key);
    revokeLater(u);
  }

  private dropUrls(docId: string) {
    for (const k of [...this.urls.keys()]) if (k.startsWith(docId + '@')) this.forget(k);
  }
}
