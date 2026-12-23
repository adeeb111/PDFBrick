// @vitest-environment happy-dom
// Moving a selection in Draw: the page is drawn once when the move starts and each frame only shifts the moved items
// (a page of many pen strokes dropped frames when it was rebuilt every frame). The rest of the page stays as drawn,
// the drawing order is kept, lines to a moved box follow it, and letting go moves the items for real.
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
    warm() { /* nothing to start */ }
  }
  return { Renderer, fitScale: (_w: number, _h: number, s: number) => s, MAX_RENDER_PIXELS: 16e6, MAX_VIEW_PIXELS: 64e6 };
});

/* frames run when the test says so */
let frames: FrameRequestCallback[] = [];
globalThis.requestAnimationFrame = (f: FrameRequestCallback) => { frames.push(f); return frames.length; };
globalThis.cancelAnimationFrame = () => { frames = []; };
const frame = () => { const f = frames; frames = []; f.forEach(x => x(0)); };

async function drawWith(name: string, fill: (q: import('../src/draw/model').DPage) => void) {
  const { controller, state } = await import('../src/app/state');
  const { drawings } = await import('../src/draw/store');
  const { mountDraw, unmountDraw } = await import('../src/workspaces/draw');
  const pdf = await PDFDocument.create(); pdf.addPage([595, 842]);
  const id = await controller.open(name, await pdf.save());
  drawings.change(id, 0, fill);
  Object.assign(state, { activeDoc: id, workspace: 'draw', atStart: false, currentPage: 0 });
  const el = document.createElement('div'); document.body.append(el);
  mountDraw(el);
  await new Promise(r => setTimeout(r, 0));
  frame();
  const svg = el.querySelector<SVGSVGElement>('svg.ink')!;
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 595, height: 842, right: 595, bottom: 842, x: 0, y: 0, toJSON() { return {}; } });
  const at = (type: string, target: Element, x: number, y: number) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 1 }));
  const ids = () => [...svg.querySelectorAll('[data-id]')].map(e => e.getAttribute('data-id'));
  return { svg, at, ids, p: () => drawings.page(id, 0), done: () => { unmountDraw(); el.remove(); } };
}

/* the shift a group is drawn with (the page's size in points is not a round number of pixels) */
const shift = (g: Element) => (g.getAttribute('transform')!.match(/^translate\((\S+) (\S+)\)$/) ?? []).slice(1).map(v => Math.round(Number(v) * 100) / 100);
const stroke = (id: string, y: number) => ({ id, col: '#000', kind: 'pen' as const, pts: [[20, y, 2], [200, y, 2]] as [number, number, number][] });

describe('Draw: moving a selection shifts it, without drawing the page again each frame', () => {
  it('pen strokes: the moved stroke is shifted, the others stay the same elements, order kept, and the drop moves it', async () => {
    const { svg, at, ids, p, done } = await drawWith('move-ink.pdf', q => {
      for (let i = 0; i < 40; i++) q.ink.push(stroke(`K${i}`, 30 + i * 10));
      q.texts.push({ id: 'T1', text: 'over', x: 30, y: 300, size: 12 } as never);
    });
    const before = ids();
    const hit = svg.querySelector('[data-id="K5"]')!;
    at('pointerdown', hit, 100, 80);
    frame();
    at('pointermove', svg, 130, 100);
    frame();
    const other = svg.querySelector('[data-id="K20"]')!;
    const moving = svg.querySelectorAll(':scope > g[data-moving]');
    expect(moving.length).toBe(1);
    expect(shift(moving[0])).toEqual([30, 20]);
    expect(moving[0].querySelector('[data-id="K5"]')).not.toBeNull();
    expect(ids()).toEqual(before);
    /* the next frame only shifts the group: the rest of the page is the same elements */
    at('pointermove', svg, 140, 110);
    frame();
    expect(svg.querySelector('[data-id="K20"]')).toBe(other);
    expect(moving[0].isConnected).toBe(true);
    expect(shift(moving[0])).toEqual([40, 30]);
    at('pointerup', svg, 140, 110);
    frame();
    expect(p().ink.find(k => k.id === 'K5')!.pts[0].slice(0, 2).map(Math.round)).toEqual([60, 110]);
    expect(p().ink.find(k => k.id === 'K6')!.pts[0].slice(0, 2)).toEqual([20, 90]);
    expect(svg.querySelector('g[data-moving]')).toBeNull();
    expect(ids()).toEqual(before);
    done();
  });

  it('a box with a line: the line is worked out again each frame and follows the box; drawing order kept', async () => {
    const { svg, at, ids, p, done } = await drawWith('move-box.pdf', q => {
      q.boxes.push({ id: 'B1', text: 'a', shape: 'box', x: 100, y: 100, w: 60, h: 30 } as never);
      q.boxes.push({ id: 'B2', text: 'b', shape: 'box', x: 400, y: 100, w: 60, h: 30 } as never);
      q.links.push({ id: 'L1', a: 'B1', b: 'B2', curve: '' } as never);
      for (let i = 0; i < 10; i++) q.ink.push(stroke(`K${i}`, 400 + i * 10));
    });
    const before = ids();
    const line = () => svg.querySelector('[data-id="L1"]')!.getAttribute('d');
    const d0 = line();
    at('pointerdown', svg.querySelector('[data-id="B1"]')!, 100, 100);
    frame();
    at('pointermove', svg, 100, 200);
    frame();
    expect(svg.querySelector(':scope > g[data-links] [data-id="L1"]')).not.toBeNull();
    expect(svg.querySelector(':scope > g[data-moving] [data-id="B1"]')).not.toBeNull();
    const d1 = line();
    expect(d1).not.toBe(d0);
    expect(ids()).toEqual(before);
    at('pointermove', svg, 100, 250);
    frame();
    expect(line()).not.toBe(d1);
    at('pointerup', svg, 100, 250);
    frame();
    expect(Math.round(p().boxes.find(b => b.id === 'B1')!.y)).toBe(250);
    expect(svg.querySelector('g[data-links], g[data-moving]')).toBeNull();
    expect(ids()).toEqual(before);
    done();
  });
});

describe('Draw: a new box', () => {
  it('dragged from corner to corner is as large as drawn; a click gives the usual size', async () => {
    const { svg, at, p, done } = await drawWith('new-box.pdf', () => {});
    document.querySelector<HTMLElement>('[data-tool="box"]')!.click();
    at('pointerdown', svg, 100, 100); at('pointermove', svg, 200, 160); at('pointermove', svg, 300, 180); at('pointerup', svg, 300, 180);
    const b = p().boxes[0], px = b.w / 200;
    expect([b.x / px, b.y / px, b.h / px].map(Math.round)).toEqual([200, 140, 80]);
    at('pointerdown', svg, 100, 400); at('pointerup', svg, 100, 400);
    expect([p().boxes[1].w, p().boxes[1].h]).toEqual([120, 50]);
    done();
  });
});
