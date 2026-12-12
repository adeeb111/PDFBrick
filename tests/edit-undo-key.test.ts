// @vitest-environment happy-dom
// Edit: Ctrl+Z with no text box being typed in does what Edit's own Undo button does (its title says Ctrl+Z): it takes
// back the last change to the boxes. It once went past Edit to the window's Undo, which stepped the PDF back instead:
// a box moved or deleted stayed as it was, and a slide added earlier vanished while its boxes stayed in the drawing.
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';

vi.mock('../src/engine/pdfium', () => {
  class Renderer {
    loaded = new Map<string, unknown>();
    async sync(id: string, revId: number) { const l = { revId, doc: { pages: [{ index: 0, size: { width: 595, height: 842 } }] } }; this.loaded.set(id, l); return l; }
    get(id: string) { return this.loaded.get(id); }
    async page() { return 'data:,'; }
    async close() { /* nothing held */ }
    async textRuns() { return []; }
    async links() { return []; }
    async pageText() { return ''; }
  }
  return { Renderer, fitScale: (_w: number, _h: number, s: number) => s, MAX_RENDER_PIXELS: 16e6, MAX_VIEW_PIXELS: 64e6 };
});

describe('Edit: Ctrl+Z outside a text box', () => {
  it('undoes the last change to the boxes, not a step of the PDF', async () => {
    const { controller, state } = await import('../src/app/state');
    const { drawings } = await import('../src/draw/store');
    const { mountEdit, unmountEdit } = await import('../src/workspaces/edit');
    const pdf = await PDFDocument.create(); pdf.addPage([595, 842]);
    const id = await controller.open('a.pdf', await pdf.save());
    /* a PDF change first (as Add slide makes), then a box change */
    await controller.apply(id, { kind: 'x', label: 'x', async run() { const d = await PDFDocument.create(); d.addPage([595, 842]); d.addPage([595, 842]); return d.save(); } });
    const revBefore = controller.current(id).id;
    drawings.change(id, 0, q => { q.texts.push({ id: 't1', text: 'hello', x: 10, y: 10, size: 12, color: '#000' } as never); });
    expect(drawings.page(id, 0).texts.length).toBe(1);
    Object.assign(state, { activeDoc: id, workspace: 'edit', atStart: false, currentPage: 0 });
    const el = document.createElement('div'); document.body.append(el);
    mountEdit(el);
    const e = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    expect(drawings.page(id, 0).texts.length).toBe(0);
    expect(e.defaultPrevented).toBe(true);
    expect(controller.current(id).id).toBe(revBefore);
    const y = new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(y);
    expect(drawings.page(id, 0).texts.length).toBe(1);
    /* typing in a field keeps the field's own undo */
    const inp = document.createElement('input'); el.append(inp);
    const z2 = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
    inp.dispatchEvent(z2);
    expect(drawings.page(id, 0).texts.length).toBe(1);
    expect(z2.defaultPrevented).toBe(false);
    /* a sheet window over Edit keeps its own Ctrl+Z */
    const sheet = layerWithGrid();
    const z3 = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
    sheet.grid.dispatchEvent(z3);
    expect(drawings.page(id, 0).texts.length).toBe(1);
    expect(sheet.got).toEqual(['z']);
    sheet.wrap.remove();
    unmountEdit(); el.remove();
  });
});

/** A full-window view (as Sheets is) on top, with a focusable grid that records the keys that reach it. */
function layerWithGrid() {
  const wrap = document.createElement('div'); wrap.className = 'sheetapp';
  const grid = document.createElement('div'); grid.tabIndex = 0; wrap.append(grid); document.body.append(wrap);
  const got: string[] = [];
  grid.addEventListener('keydown', e => got.push(e.key));
  return { wrap, grid, got };
}

describe('Draw: keys under a window on top', () => {
  it('Ctrl+Z in a sheet window over Draw is the sheet\'s, not the drawing\'s', async () => {
    const { controller, state } = await import('../src/app/state');
    const { drawings } = await import('../src/draw/store');
    const { mountDraw, unmountDraw } = await import('../src/workspaces/draw');
    const pdf = await PDFDocument.create(); pdf.addPage([595, 842]);
    const id = await controller.open('d.pdf', await pdf.save());
    drawings.change(id, 0, q => { q.texts.push({ id: 't2', text: 'hi', x: 10, y: 10, size: 12, color: '#000' } as never); });
    Object.assign(state, { activeDoc: id, workspace: 'draw', atStart: false, currentPage: 0 });
    const el = document.createElement('div'); document.body.append(el);
    mountDraw(el);
    const sheet = layerWithGrid();
    const z = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
    sheet.grid.dispatchEvent(z);
    expect(drawings.page(id, 0).texts.length).toBe(1);
    expect(sheet.got).toEqual(['z']);
    sheet.wrap.remove();
    /* with nothing on top, Ctrl+Z is Draw's */
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(drawings.page(id, 0).texts.length).toBe(0);
    unmountDraw(); el.remove();
  });
});
