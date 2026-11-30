// Read-only PDFium renderer. It mirrors the controller's current revision and never
// writes document state. Font fallback is off so the engine makes no network calls.

import { createPdfiumEngine } from '@embedpdf/engines/pdfium-worker-engine';
import { MatchFlag, PdfAnnotationSubtype, PdfActionType, type PdfDocumentObject, type SearchResult, type PdfLinkAnnoObject } from '@embedpdf/models';
import wasmUrl from '@embedpdf/pdfium/pdfium.wasm?url';

/** A link on a page, in page points: a page of this file, or a web or mail address. */
export interface PageLink { x: number; y: number; w: number; h: number; page?: number; uri?: string }

export type Engine = ReturnType<typeof createPdfiumEngine>;

export interface Loaded { revId: number; doc: PdfDocumentObject }

/** Page pictures kept ready (about the pages near the view at two or three zoom levels). */
const MAX_PICTURES = 240;

export class Renderer {
  private engine: Engine;
  private loaded = new Map<string, Loaded>();
  private pending = new Map<string, Promise<Loaded>>();
  private urls = new Map<string, string>(); /* cache key -> object URL */
  private drawing = new Map<string, Promise<string>>(); /* renders in flight, by cache key */

  constructor() {
    // the engine's worker is made from a blob, where a relative address means nothing: in dev mode the wasm's address
    // is /node_modules/..., and without a full address the engine never starts and no page is drawn
    this.engine = createPdfiumEngine(new URL(wasmUrl, location.href).href, { fontFallback: null });
  }

  /** The revision each document last asked for: a slower, older load must not replace it. */
  private wanted = new Map<string, number>();
  /** Engine calls still running on each PDFium document, so it is not closed under them. */
  private inUse = new Map<PdfDocumentObject, Set<Promise<unknown>>>();

  private use<T>(doc: PdfDocumentObject, p: Promise<T>): Promise<T> {
    let set = this.inUse.get(doc);
    if (!set) this.inUse.set(doc, set = new Set());
    set.add(p);
    const done = () => { set!.delete(p); if (!set!.size) this.inUse.delete(doc); };
    p.then(done, done);
    return p;
  }

  /** Closes a PDFium document once nothing is reading it. */
  private async retire(doc: PdfDocumentObject) {
    for (let set = this.inUse.get(doc); set?.size; set = this.inUse.get(doc)) await Promise.allSettled([...set]);
    await this.engine.closeDocument(doc).toPromise().catch(() => {});
  }

  /** Loads the given revision, replacing any older one for this document. */
  async sync(docId: string, revId: number, bytes: Uint8Array): Promise<Loaded> {
    this.wanted.set(docId, revId);
    const have = this.loaded.get(docId);
    if (have && have.revId === revId) return have;
    const key = `${docId}@${revId}`;
    const inflight = this.pending.get(key);
    if (inflight) return inflight;
    const p = (async () => {
      const buf = bytes.slice().buffer as ArrayBuffer;
      let doc: PdfDocumentObject;
      try {
        doc = await this.engine.openDocumentBuffer({ id: key, content: buf }).toPromise();
      } catch (e) {
        // the old revision must not keep answering as if it were the current one
        if (this.wanted.get(docId) === revId) { const old = this.loaded.get(docId); this.loaded.delete(docId); this.dropUrls(docId); if (old) void this.retire(old.doc); }
        throw e;
      }
      const me = { revId, doc };
      if (this.wanted.get(docId) !== revId) {
        // closed meanwhile, or a newer revision was asked for: this one is not shown
        void this.retire(doc);
        const cur = this.loaded.get(docId);
        if (cur) return cur;
        throw new Error('Document is not loaded');
      }
      const old = this.loaded.get(docId);
      this.loaded.set(docId, me);
      if (old) { this.dropUrls(docId); void this.retire(old.doc); }
      return me;
    })();
    this.pending.set(key, p);
    try { return await p; } finally { this.pending.delete(key); }
  }

  async close(docId: string) {
    const have = this.loaded.get(docId);
    this.wanted.delete(docId);
    this.loaded.delete(docId);
    this.dropUrls(docId);
    if (have) await this.retire(have.doc);
  }

  get(docId: string) { return this.loaded.get(docId); }

  /**
   * Opens bytes in a private PDFium document, runs `fn`, and always closes it. Tools use this for
   * work pdf-lib can't do: encryption, true redaction, bookmarks, attachments, rendering pixels.
   */
  async withDoc<T>(bytes: Uint8Array, fn: (e: Engine, doc: PdfDocumentObject) => Promise<T>, password?: string): Promise<T> {
    const id = `tmp-${Math.random().toString(36).slice(2)}`;
    const doc = await this.engine.openDocumentBuffer({ id, content: bytes.slice().buffer as ArrayBuffer }, password ? { password } : undefined).toPromise();
    try { return await fn(this.engine, doc); }
    finally { await this.engine.closeDocument(doc).toPromise().catch(() => {}); }
  }

  /** RGBA pixels of a page (for blank-page checks, OCR, scan clean-up, compression previews). */
  async pixels(e: Engine, doc: PdfDocumentObject, index: number, scale: number) {
    const img = await e.renderPageRaw(doc, doc.pages[index], { scaleFactor: scale, withAnnotations: true }).toPromise();
    return img as unknown as { data: Uint8ClampedArray; width: number; height: number };
  }

  /** Renders one page to an object URL, cached per revision, page and scale. */
  async page(docId: string, index: number, scale: number): Promise<string> {
    const l = this.loaded.get(docId);
    if (!l) throw new Error('Document is not loaded');
    const key = `${docId}@${l.revId}#${index}x${scale.toFixed(4)}`;
    const hit = this.urls.get(key);
    // the most recently used pictures are kept (a picture shown again moves to the back of the queue)
    if (hit) { this.urls.delete(key); this.urls.set(key, hit); return hit; }
    // two asks for the same picture at once share one render, so no object URL goes untracked
    const going = this.drawing.get(key);
    if (going) return going;
    const p = (async () => {
      const blob = await this.use(l.doc, this.engine.renderPage(l.doc, l.doc.pages[index], { scaleFactor: scale, withAnnotations: true }).toPromise());
      const url = URL.createObjectURL(blob);
      // a newer revision may have replaced this one while it drew; only the current one is cached
      if (this.loaded.get(docId) === l) {
        this.urls.set(key, url);
        // a bounded cache: zooming in and out no longer keeps every size of every page forever. An image already on
        // screen keeps showing after its address is let go.
        while (this.urls.size > MAX_PICTURES) { const [k, u] = this.urls.entries().next().value as [string, string]; this.urls.delete(k); URL.revokeObjectURL(u); }
      }
      return url;
    })();
    this.drawing.set(key, p);
    try { return await p; } finally { this.drawing.delete(key); }
  }

  async search(docId: string, text: string, opts: { matchCase: boolean; wholeWord: boolean }): Promise<SearchResult[]> {
    const l = this.loaded.get(docId);
    if (!l) throw new Error('Document is not loaded');
    if (!text) return [];
    const flags: MatchFlag[] = [];
    if (opts.matchCase) flags.push(MatchFlag.MatchCase);
    if (opts.wholeWord) flags.push(MatchFlag.MatchWholeWord);
    const r = await this.use(l.doc, this.engine.searchAllPages(l.doc, text, { flags }).toPromise());
    return r.results;
  }

  async pageText(docId: string, index: number): Promise<string> {
    const l = this.loaded.get(docId);
    if (!l) throw new Error('Document is not loaded'); /* not the same as a page with no text */
    return this.use(l.doc, this.engine.extractText(l.doc, [index]).toPromise());
  }

  /** Text runs (words with font, size, colour and box) on one page, in page points. */
  async textRuns(docId: string, index: number) {
    const l = this.loaded.get(docId);
    if (!l) throw new Error('Document is not loaded');
    const r = await this.use(l.doc, this.engine.getPageTextRuns(l.doc, l.doc.pages[index]).toPromise());
    return r.runs;
  }

  /** Links on one page, in page points: a page in this file to go to, or a web or mail address. */
  async links(docId: string, index: number): Promise<PageLink[]> {
    const l = this.loaded.get(docId);
    if (!l) return [];
    const all = await this.use(l.doc, this.engine.getPageAnnotations(l.doc, l.doc.pages[index]).toPromise());
    return (all.filter(a => a.type === PdfAnnotationSubtype.LINK) as PdfLinkAnnoObject[]).flatMap((a): PageLink[] => {
      const t = a.target, r = a.rect;
      const at = { x: r.origin.x, y: r.origin.y, w: r.size.width, h: r.size.height };
      if (!t) return [];
      if (t.type === 'destination') return [{ ...at, page: t.destination.pageIndex }];
      if (t.action.type === PdfActionType.Goto) return [{ ...at, page: t.action.destination.pageIndex }];
      if (t.action.type === PdfActionType.URI) return [{ ...at, uri: t.action.uri }];
      return [];
    });
  }

  private dropUrls(docId: string) {
    for (const [k, u] of this.urls) if (k.startsWith(docId + '@')) { URL.revokeObjectURL(u); this.urls.delete(k); }
  }
}
