// @vitest-environment happy-dom
// Draw from the keyboard: a free text or note locked in place cannot be nudged or deleted (T47-2), and Delete pressed
// while a Draw menu is open is for the menu, not the drawing behind it (H5-18).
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

const key = (target: EventTarget, k: string, o: KeyboardEventInit = {}) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));

async function drawWith(name: string) {
  const { controller, state } = await import('../src/app/state');
  const { drawings } = await import('../src/draw/store');
  const { mountDraw, unmountDraw } = await import('../src/workspaces/draw');
  const pdf = await PDFDocument.create(); pdf.addPage([595, 842]);
  const id = await controller.open(name, await pdf.save());
  drawings.change(id, 0, q => {
    q.texts.push({ id: 'T1', text: 'hello', x: 10, y: 10, size: 12, color: '#000' } as never);
    q.notes.push({ id: 'N1', text: 'note', x: 50, y: 50 } as never);
  });
  Object.assign(state, { activeDoc: id, workspace: 'draw', atStart: false, currentPage: 0 });
  const el = document.createElement('div'); document.body.append(el);
  mountDraw(el);
  const p = () => drawings.page(id, 0);
  return { el, p, done: () => { unmountDraw(); el.remove(); } };
}

describe('Draw: Lock holds for free text and notes', () => {
  it('a locked text and note stay put under the arrows and stay on Delete', async () => {
    const { el, p, done } = await drawWith('lock.pdf');
    key(document.body, 'a', { ctrlKey: true });
    key(document.body, '2', { ctrlKey: true, code: 'Digit2' });
    expect(p().texts[0].lock).toBe(true);
    expect(p().notes[0].lock).toBe(true);
    const stage = el.querySelector<HTMLElement>('.drawstage')!; stage.focus();
    key(stage, 'ArrowRight');
    expect([p().texts[0].x, p().notes[0].x]).toEqual([10, 50]);
    key(stage, 'Delete');
    expect(p().texts.map(t => t.id)).toEqual(['T1']);
    expect(p().notes.map(n => n.id)).toEqual(['N1']);
    /* unlocked, the same keys move and delete them */
    key(document.body, '2', { ctrlKey: true, altKey: true, code: 'Digit2' });
    key(document.body, 'a', { ctrlKey: true });
    stage.focus();
    key(stage, 'ArrowRight');
    expect([p().texts[0].x, p().notes[0].x]).toEqual([11, 51]);
    key(stage, 'Delete');
    expect(p().texts.length + p().notes.length).toBe(0);
    done();
  });
});

describe('Draw: Delete with a menu open', () => {
  it('leaves the selection alone while a Draw menu is open, and deletes it once the menu is closed', async () => {
    const { el, p, done } = await drawWith('menu.pdf');
    key(document.body, 'a', { ctrlKey: true });
    const menu = el.querySelector<HTMLElement>('[data-menu="export"]')!;
    menu.hidden = false;
    const item = menu.querySelector<HTMLElement>('button')!; item.focus();
    key(item, 'Delete');
    key(item, 'Backspace');
    expect(p().texts.length).toBe(1);
    expect(p().notes.length).toBe(1);
    menu.hidden = true;
    key(el.querySelector('.drawstage')!, 'Delete');
    expect(p().texts.length + p().notes.length).toBe(0);
    done();
  });
});
