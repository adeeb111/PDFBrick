/* A PDFium engine run directly in Node, for tests that read a real PDF end to end (Rebuild, OCR): the Renderer's
   withDoc and pixels, without its worker. */
import { readFileSync } from 'fs';
import { init } from '@embedpdf/pdfium';
import { PdfiumNative, PdfEngine } from '@embedpdf/engines/pdfium';
import type { PdfDocumentObject } from '@embedpdf/models';

type E = { openDocumentBuffer: Function; closeDocument: Function; renderPageRaw: Function; getPageTextRuns: Function };
let made: Promise<E> | null = null;
function engine(): Promise<E> {
  made ??= (async () => {
    const M = await init({ wasmBinary: readFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm') } as never);
    const native = new PdfiumNative(M as never, { fontFallback: null } as never);
    return new PdfEngine(native as never, { imageConverter: (async () => new Blob()) as never }) as unknown as E;
  })();
  return made;
}

/** What Rebuild and the scan tools ask of the app's Renderer, on a real engine. */
export function nodeRenderer() {
  return {
    async withDoc<T>(bytes: Uint8Array, fn: (e: never, doc: PdfDocumentObject) => Promise<T>, password?: string): Promise<T> {
      const e = await engine();
      const doc = await e.openDocumentBuffer({ id: `t-${Math.random()}`, content: bytes.slice().buffer }, password === undefined ? undefined : { password }).toPromise();
      try { return await fn(e as never, doc); } finally { await e.closeDocument(doc).toPromise().catch(() => {}); }
    },
    async pixels(e: E, doc: PdfDocumentObject, index: number, scale: number) {
      return e.renderPageRaw(doc, doc.pages[index], { scaleFactor: scale, withAnnotations: true, withForms: true }).toPromise();
    },
  } as never;
}
