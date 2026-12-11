// Backlog round 3 (secure group): PDFium restarts: what the old engine answers late is dropped (PB-D02), and the
// documents that could not be loaded again are named (PB-D04).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const engine = vi.hoisted(() => ({
  openDocumentBuffer: vi.fn(), closeDocument: vi.fn(), renderPage: vi.fn(), getPageAnnotations: vi.fn(), extractText: vi.fn(), getPageTextRuns: vi.fn(),
}));
vi.mock('@embedpdf/pdfium/pdfium.wasm?url', () => ({ default: '/pdfium.wasm' }));
vi.mock('@embedpdf/engines/pdfium-worker-engine', () => ({ createPdfiumEngine: () => engine }));
vi.stubGlobal('location', { href: 'http://localhost/' });

const { Renderer } = await import('../src/engine/pdfium');
const task = <T>(p: Promise<T>) => ({ toPromise: () => p });

describe('PDFium restart', () => {
  beforeEach(() => {
    engine.closeDocument.mockImplementation(() => task(Promise.resolve(true)));
  });
  afterEach(() => { vi.restoreAllMocks(); engine.openDocumentBuffer.mockReset(); engine.closeDocument.mockReset(); });

  it('a document the old engine opens after the restart does not replace the one the new engine opened (PB-D02)', async () => {
    const r = new Renderer();
    const old = { id: 'old', pages: [{ index: 0 }] }, made: { id: string }[] = [];
    let release!: (d: unknown) => void;
    /* a first load, so the restart has the document to load again */
    engine.openDocumentBuffer.mockImplementationOnce(() => task(Promise.resolve({ id: 'first', pages: [] })));
    await r.sync('d', 1, new Uint8Array([1]));
    /* a load of revision 2 on the old engine that answers only after the restart */
    engine.openDocumentBuffer.mockImplementationOnce(() => task(new Promise(res => { release = res; })));
    const late = r.sync('d', 2, new Uint8Array([2]));
    engine.openDocumentBuffer.mockImplementation(({ id }: { id: string }) => { const d = { id, pages: [{ index: 0 }] }; made.push(d); return task(Promise.resolve(d)); });
    await r.restart();
    const fresh = (await r.sync('d', 2, new Uint8Array([2]))).doc;
    expect(made).toContain(fresh);
    release(old);
    await late;
    expect(r.get('d')?.doc).toBe(fresh);
    expect(engine.closeDocument.mock.calls.some(c => c[0] === fresh)).toBe(false);
  });

  it('the documents that could not be loaded again are named (PB-D04)', async () => {
    const r = new Renderer(), told: string[][] = [];
    r.onLost = ids => told.push(ids);
    engine.openDocumentBuffer.mockImplementation(({ id }: { id: string }) => task(Promise.resolve({ id, pages: [] })));
    await r.sync('a', 1, new Uint8Array([1]));
    await r.sync('b', 1, new Uint8Array([2]));
    engine.openDocumentBuffer.mockImplementation(({ id }: { id: string }) => task(id.startsWith('b@') ? Promise.reject(new Error('bad file')) : Promise.resolve({ id, pages: [] })));
    await r.restart();
    expect(told).toEqual([['b']]);
  });
});
