// Read-only PDFium renderer. It mirrors the controller's current revision and never
// writes document state. Font fallback is off so the engine makes no network calls.

import { createPdfiumEngine } from '@embedpdf/engines/pdfium-worker-engine';
import { MatchFlag, PdfAnnotationSubtype, PdfActionType, type PdfDocumentObject, type SearchResult, type PdfLinkAnnoObject } from '@embedpdf/models';
import wasmUrl from '@embedpdf/pdfium/pdfium.wasm?url';

/** A link on a page, in page points: a page of this file, or a web or mail address. */
export interface PageLink { x: number; y: number; w: number; h: number; page?: number; uri?: string }

export type Engine = ReturnType<typeof createPdfiumEngine>;

export interface Loaded { revId: number; doc: PdfDocumentObject }

export class Renderer {
  private engine: Engine;
  private loaded = new Map<string, Loaded>();
  private pending = new Map<string, Promise<Loaded>>();
  private urls = new Map<string, string>(); // cache key -> object URL

  constructor() {
    this.engine = createPdfiumEngine(wasmUrl, { fontFallback: null });
  }

  /** Loads the given revision, replacing any older one for this document. */
  async sync(docId: string, revId: number, bytes: Uint8Array): Promise<Loaded> {
    const have = this.loaded.get(docId);
    if (have && have.revId === revId) return have;
    const key = `${docId}@${revId}`;
    const inflight = this.pending.get(key);
    if (inflight) return inflight;
    const p = (async () => {
      const buf = bytes.slice().buffer as ArrayBuffer;
      const doc = await this.engine.openDocumentBuffer({ id: key, content: buf }).toPromise();
      const old = this.loaded.get(docId);
      this.loaded.set(docId, { revId, doc });
      if (old) { this.dropUrls(docId); await this.engine.closeDocument(old.doc).toPromise().catch(() => {}); }
      return { revId, doc };
    })();
    this.pending.set(key, p);
    try { return await p; } finally { this.pending.delete(key); }
  }

  async close(docId: string) {
    const have = this.loaded.get(docId);
    this.loaded.delete(docId);
    this.dropUrls(docId);
    if (have) await this.engine.closeDocument(have.doc).toPromise().catch(() => {});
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
    const key = `${docId}@${l.revId}#${index}x${scale.toFixed(2)}`;
    const hit = this.urls.get(key);
    if (hit) return hit;
    const blob = await this.engine.renderPage(l.doc, l.doc.pages[index], { scaleFactor: scale, withAnnotations: true }).toPromise();
    const url = URL.createObjectURL(blob);
    this.urls.set(key, url);
    return url;
  }

  async search(docId: string, text: string, opts: { matchCase: boolean; wholeWord: boolean }): Promise<SearchResult[]> {
    const l = this.loaded.get(docId);
    if (!l || !text) return [];
    const flags: MatchFlag[] = [];
    if (opts.matchCase) flags.push(MatchFlag.MatchCase);
    if (opts.wholeWord) flags.push(MatchFlag.MatchWholeWord);
    const r = await this.engine.searchAllPages(l.doc, text, { flags }).toPromise();
    return r.results;
  }

  async pageText(docId: string, index: number): Promise<string> {
    const l = this.loaded.get(docId);
    if (!l) return '';
    return this.engine.extractText(l.doc, [index]).toPromise();
  }

  /** Text runs (words with font, size, colour and box) on one page, in page points. */
  async textRuns(docId: string, index: number) {
    const l = this.loaded.get(docId);
    if (!l) return [];
    const r = await this.engine.getPageTextRuns(l.doc, l.doc.pages[index]).toPromise();
    return r.runs;
  }

  /** Links on one page, in page points: a page in this file to go to, or a web or mail address. */
  async links(docId: string, index: number): Promise<PageLink[]> {
    const l = this.loaded.get(docId);
    if (!l) return [];
    const all = await this.engine.getPageAnnotations(l.doc, l.doc.pages[index]).toPromise();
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
