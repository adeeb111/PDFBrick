// @vitest-environment happy-dom
// Print Studio closed while a sheet's preview is still being drawn: the picture that arrives afterwards is let go too.
// It was kept in the closed window's list after that list had been emptied, so its address (a whole page picture)
// stayed held until PDFBrick was closed, once for each time this happened.
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

const gates: (() => void)[] = [];
vi.mock('../src/engine/pdfium', () => {
  class Renderer {
    async withDoc<T>(_bytes: Uint8Array, fn: (e: unknown, d: unknown) => Promise<T>): Promise<T> {
      const doc = { pages: [0, 1, 2].map(index => ({ index, size: { width: 612, height: 792 } })) };
      const engine = { renderPage: () => ({ toPromise: () => new Promise<Blob>(ok => gates.push(() => ok(new Blob(['png'], { type: 'image/png' })))) }) };
      return fn(engine, doc);
    }
    async sync() { throw new Error('not used'); }
    get() { return undefined; }
    async close() { /* nothing held */ }
  }
  return { Renderer, fitScale: (_w: number, _h: number, s: number) => s, MAX_RENDER_PIXELS: 16e6, MAX_VIEW_PIXELS: 64e6 };
});

const until = async (ok: () => boolean) => { for (let i = 0; i < 400 && !ok(); i++) await new Promise(r => setTimeout(r, 10)); };

describe('Print Studio preview pictures', () => {
  it('a sheet drawn after the window closed is not left held', async () => {
    const made: string[] = [], freed = new Set<string>();
    let n = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => { const u = `blob:test/${++n}`; made.push(u); return u; });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(u => { freed.add(u); });
    const pdf = await PDFDocument.create(); for (let i = 0; i < 3; i++) pdf.addPage([612, 792]);
    const { printBytes } = await import('../src/app/print');
    void printBytes('a.pdf', await pdf.save());
    await until(() => gates.length > 0 && !!document.querySelector('.printdlg [data-x]'));
    expect(gates.length).toBeGreaterThan(0);
    /* the window is closed with the sheet still drawing; then the drawing finishes */
    (document.querySelector('.printdlg [data-x]') as HTMLElement).click();
    expect(document.querySelector('.printdlg')).toBeNull();
    gates.splice(0).forEach(g => g());
    await until(() => made.length > 0);
    await new Promise(r => setTimeout(r, 50));
    expect(made.length).toBeGreaterThan(0);
    expect(made.filter(u => !freed.has(u))).toEqual([]);
  });
});
