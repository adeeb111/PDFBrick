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

  it('the form fields of a page are told with its links, by name; a button and a signature field are not', async () => {
    const rect = { origin: { x: 1, y: 2 }, size: { width: 3, height: 4 } }, at = { x: 1, y: 2, w: 3, h: 4 };
    const { PdfAnnotationSubtype: S, PDF_FORM_FIELD_TYPE: F } = await import('@embedpdf/models');
    const field = (type: number, name: string) => ({ type: S.WIDGET, rect, field: { type, name } });
    engine.getPageAnnotations.mockImplementation(() => task(Promise.resolve([field(F.TEXTFIELD, 'name'), field(F.CHECKBOX, 'agree'), field(F.PUSHBUTTON, 'go'), field(F.SIGNATURE, 'sig'), { type: S.LINK, rect, target: { type: 'destination', destination: { pageIndex: 1 } } }])));
    const r = new Renderer(); await r.sync('f', 1, new Uint8Array(1));
    expect(await r.links('f', 0)).toEqual([{ ...at, field: 'name' }, { ...at, field: 'agree' }, { ...at, page: 1 }]);
  });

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

  describe('with a file still open, an engine that holds far more than it needs is started afresh', () => {
    const MB = 1024 * 1024, made = () => (engine as unknown as { destroy: ReturnType<typeof vi.fn> }).destroy;
    beforeEach(() => { (engine as unknown as Record<string, unknown>).destroy = vi.fn(); engine.openDocumentBuffer.mockClear(); engine.renderPage.mockClear(); });
    const small = new Uint8Array(MB), big = new Uint8Array(94 * MB);
    const opens = () => engine.openDocumentBuffer.mock.calls.map(c => (c[0] as { id: string }).id);

    it('after a large file was closed: the small one keeps its pages and pictures, and is opened again when next asked', async () => {
      const r = new Renderer(true);
      const was = await r.sync('s', 1, small), url = await r.page('s', 0, 1);
      await r.sync('b', 1, big); await r.close('b');
      await vi.advanceTimersByTimeAsync(14_000);
      expect(made()).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(made()).toHaveBeenCalledTimes(1);
      /* nothing is asked of the new engine for what is known already */
      expect(r.get('s')).toBe(was); expect(r.fileOf('s')?.key).toBe('s@1');
      expect(await r.sync('s', 1, small)).toBe(was);
      expect(await r.page('s', 0, 1)).toBe(url);
      expect(opens()).toEqual(['s@1', 'b@1']);
      /* three asks at once open it once */
      engine.extractText.mockImplementation(() => task(Promise.resolve('words'))); engine.getPageTextRuns.mockImplementation(() => task(Promise.resolve({ runs: [{}] })));
      const [text, shown] = await Promise.all([r.pageText('s', 0), r.page('s', 1, 1), r.page('s', 1, 2)]);
      expect([text, shown.startsWith('blob:')]).toEqual(['words', true]);
      expect(opens()).toEqual(['s@1', 'b@1', 's@1']);
      /* and that is the end of it: the new one holds only what it needs */
      await vi.advanceTimersByTimeAsync(60_000);
      expect(made()).toHaveBeenCalledTimes(1);
      await r.close('s'); expect(engine.closeDocument).toHaveBeenCalled();
    });
    it('never while a page is being drawn or a tool has a file open, and not for a little', async () => {
      const r = new Renderer(true);
      await r.sync('s', 1, small);
      let end!: (b: Blob) => void, free!: () => void;
      engine.renderPage.mockImplementationOnce(() => task(new Promise<Blob>(ok => { end = ok; })));
      const drawing = r.page('s', 0, 1);
      const tool = r.withDoc(big, () => new Promise<void>(ok => { free = ok; }));
      await vi.advanceTimersByTimeAsync(60_000); expect(made()).not.toHaveBeenCalled();
      end(new Blob(['x'])); await drawing;
      await vi.advanceTimersByTimeAsync(60_000); expect(made()).not.toHaveBeenCalled();
      free(); await tool;
      await vi.advanceTimersByTimeAsync(16_000); expect(made()).toHaveBeenCalledTimes(1);
      const q = new Renderer(true); await q.sync('s', 1, small);
      await q.withDoc(new Uint8Array(20 * MB), async () => 0);
      await vi.advanceTimersByTimeAsync(60_000); expect(made()).toHaveBeenCalledTimes(1);
    });
    it('a file changed or closed since is not opened as it was; the large one left open is', async () => {
      const r = new Renderer(true);
      await r.sync('s', 1, small); await r.sync('b', 1, big);
      await r.withDoc(new Uint8Array(94 * MB), async () => 0);
      await vi.advanceTimersByTimeAsync(16_000); expect(made()).toHaveBeenCalledTimes(1);
      /* (the one in use is opened at once, before it is asked for) */
      expect(opens()).toEqual(['s@1', 'b@1', expect.stringMatching(/^tmp-/), 'b@1']);
      engine.openDocumentBuffer.mockClear();
      await r.sync('s', 2, new Uint8Array(MB)); await r.page('s', 0, 1);
      expect(opens()).toEqual(['s@2']);
      await r.page('b', 0, 1); expect(opens()).toEqual(['s@2']);
      /* (closed while it is being opened again: nothing is left of it) */
      await r.page('s', 1, 1);
      await r.withDoc(new Uint8Array(94 * MB), async () => 0); await vi.advanceTimersByTimeAsync(16_000);
      let opened!: (d: unknown) => void; engine.openDocumentBuffer.mockImplementationOnce(() => task(new Promise(ok => { opened = ok; })));
      const asked = r.pageText('b', 0).then(() => 'read', () => 'closed'); await vi.advanceTimersByTimeAsync(0);
      await r.close('b'); opened(doc('b@1'));
      expect(await asked).toBe('closed'); expect(r.get('b')).toBeUndefined(); expect(r.fileOf('b')).toBeNull();
    });
    it('a file closed while it is being opened again, and opened once more meanwhile, is there', async () => {
      const r = new Renderer(true); await r.sync('b', 1, big);
      await r.withDoc(new Uint8Array(94 * MB), async () => 0);
      let opened!: (d: unknown) => void; engine.openDocumentBuffer.mockImplementationOnce(() => task(new Promise(ok => { opened = ok; })));
      await vi.advanceTimersByTimeAsync(16_000); expect(made()).toHaveBeenCalledTimes(1);
      await r.close('b'); const again = r.sync('b', 1, big); opened(doc('b@1')); await again;
      expect(r.get('b')).toBeDefined(); expect(await r.page('b', 0, 1)).toMatch(/^blob:/);
    });
  });
});
