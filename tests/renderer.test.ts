import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// a stand-in PDFium engine: each call answers with a task whose promise the test controls
const engine = vi.hoisted(() => ({
  openDocumentBuffer: vi.fn(), closeDocument: vi.fn(), renderPage: vi.fn(), getPageAnnotations: vi.fn(), extractText: vi.fn(), getPageTextRuns: vi.fn(),
}));
vi.mock('@embedpdf/pdfium/pdfium.wasm?url', () => ({ default: '/pdfium.wasm' }));
vi.mock('@embedpdf/engines/pdfium-worker-engine', () => ({ createPdfiumEngine: () => engine }));
vi.stubGlobal('location', { href: 'http://localhost/' });

const { Renderer } = await import('../src/engine/pdfium');
const task = <T>(p: Promise<T>) => ({ toPromise: () => p });
const doc = (id: string, pages = 2) => ({ id, pages: Array.from({ length: pages }, (_, i) => ({ index: i })) });

describe('Renderer', () => {
  let revoked: string[];
  beforeEach(() => {
    vi.useFakeTimers();
    revoked = [];
    let n = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++n}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(u => { revoked.push(u); });
    engine.openDocumentBuffer.mockImplementation(({ id }: { id: string }) => task(Promise.resolve(doc(id))));
    engine.closeDocument.mockImplementation(() => task(Promise.resolve(true)));
    engine.renderPage.mockImplementation(() => task(Promise.resolve(new Blob(['x']))));
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('a crashed engine is started again, the open document reloaded, and the page drawn', async () => {
    const r = new Renderer();
    await r.sync('d', 1, new Uint8Array([1, 2, 3]));
    let first = true;
    engine.renderPage.mockImplementation(() => task(first ? (first = false, Promise.reject(new Error('RuntimeError: unreachable'))) : Promise.resolve(new Blob(['x']))));
    const opens = engine.openDocumentBuffer.mock.calls.length;
    await expect(r.page('d', 0, 1)).resolves.toMatch(/^blob:/);
    expect(engine.openDocumentBuffer.mock.calls.length).toBe(opens + 1);
    /* (a bad page is not a crash: it is said, not restarted) */
    engine.renderPage.mockImplementation(() => task(Promise.reject(new Error('Page 9 is not in this document'))));
    await expect(r.page('d', 1, 1)).rejects.toThrow(/Page 9/);
    expect(engine.openDocumentBuffer.mock.calls.length).toBe(opens + 1);
  });

  it('closes a document after a time limit when an engine call never ends', async () => {
    const r = new Renderer();
    await r.sync('a', 1, new Uint8Array([1]));
    engine.extractText.mockImplementation(() => task(new Promise(() => {})));
    void r.pageText('a', 0);
    let closed = false;
    const done = r.close('a').then(() => { closed = true; });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(closed).toBe(false);
    await vi.advanceTimersByTimeAsync(15_000);
    await done;
    expect(closed).toBe(true);
    expect(engine.closeDocument).toHaveBeenCalled();
  });

  it('links on a document that is not loaded is an error, not "no links"', async () => {
    await expect(new Renderer().links('nope', 0)).rejects.toThrow(/not loaded/);
  });

  it('a page that is not there is a clear error', async () => {
    const r = new Renderer();
    await r.sync('a', 1, new Uint8Array([1]));
    await expect(r.page('a', 5, 1)).rejects.toThrow('Page 6 is not in this document');
    await expect(r.textRuns('a', -1)).rejects.toThrow('Page 0 is not in this document');
    expect(engine.renderPage).not.toHaveBeenCalled();
  });

  it('a newer revision lets the old pictures go a little later, not while they may still be loading', async () => {
    const r = new Renderer();
    await r.sync('a', 1, new Uint8Array([1]));
    const url = await r.page('a', 0, 1);
    await r.sync('a', 2, new Uint8Array([2]));
    expect(revoked).not.toContain(url);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(revoked).toContain(url);
  });

  it('keeps the cache under its byte limit', async () => {
    const r = new Renderer();
    await r.sync('a', 1, new Uint8Array([1]));
    engine.renderPage.mockImplementation(() => task(Promise.resolve({ size: 80 * 1024 * 1024 } as Blob)));
    const first = await r.page('a', 0, 1);
    await r.page('a', 0, 2);
    await r.page('a', 0, 3);
    await vi.advanceTimersByTimeAsync(10_000);
    /* three pictures of 80 MB pass the 192 MB limit: the oldest goes */
    expect(revoked).toEqual([first]);
  });

  it('draws a giant page at a lower scale: 16 megapixels for a thumbnail, 64 for the page view (PT-348)', async () => {
    const { MAX_VIEW_PIXELS } = await import('../src/engine/pdfium');
    engine.openDocumentBuffer.mockImplementation(({ id }: { id: string }) => task(Promise.resolve({ id, pages: [
      { index: 0, size: { width: 50000, height: 50000 } }, { index: 1, size: { width: 2e9, height: 2e9 } }, { index: 2, size: { width: 612, height: 792 } },
    ] })));
    const r = new Renderer();
    await r.sync('a', 1, new Uint8Array([1]));
    const scaleOf = (n: number) => (engine.renderPage.mock.calls[n][2] as { scaleFactor: number }).scaleFactor;
    /* the 0.2 thumbnail was 10,000 x 10,000 pixels */
    await r.page('a', 0, 0.2);
    expect(50000 * scaleOf(0)).toBeLessThanOrEqual(4000);
    await r.page('a', 1, 3);
    expect((2e9 * scaleOf(1)) ** 2).toBeLessThanOrEqual(MAX_VIEW_PIXELS * 1.0001);
    /* a normal page keeps the scale asked, even at 400% on a sharp screen */
    await r.page('a', 2, 4 * (96 / 72) * 2);
    expect(scaleOf(2)).toBe(4 * (96 / 72) * 2);
  });

  it('sends the engine a file that is its whole buffer as it is, and only the file of a view into a larger one', async () => {
    const r = new Renderer(), whole = new Uint8Array([1, 2, 3]);
    await r.sync('w', 1, whole);
    expect(engine.openDocumentBuffer.mock.lastCall![0].content).toBe(whole.buffer);
    const view = new Uint8Array([9, 1, 2, 3, 9]).subarray(1, 4);
    await r.withDoc(view, async () => 0);
    const sent = engine.openDocumentBuffer.mock.lastCall![0].content as ArrayBuffer;
    expect(sent).not.toBe(view.buffer);
    expect([...new Uint8Array(sent)]).toEqual([1, 2, 3]);
  });
});
