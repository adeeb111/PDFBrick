// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/app/state', () => ({ state: { zoom: 1, activeDoc: null }, renderer: {} }));
const { paragraph } = await import('../src/reader/aids');

/** A page of text spans with fixed boxes (happy-dom does no layout). */
function page(boxes: [number, number, number, number][]) {
  const p = document.createElement('div'); p.className = 'page';
  p.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 800, right: 600, bottom: 800, x: 0, y: 0 } as DOMRect);
  const t = document.createElement('div'); t.className = 'tlayer'; p.append(t);
  const spans = boxes.map(([x, y, w, h]) => {
    const s = document.createElement('span');
    s.getBoundingClientRect = () => ({ left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, x, y } as DOMRect);
    t.append(s); return s;
  });
  return { p, spans };
}

describe('spotlight paragraph', () => {
  it('takes the lines close together and stops at a gap', () => {
    const { p, spans } = page([
      [50, 100, 200, 12], [260, 100, 150, 12],
      [50, 115, 300, 12], [50, 130, 280, 12],
      [50, 200, 300, 12],
    ]);
    expect(paragraph(spans[2], p)).toEqual({ x: 50, y: 100, w: 360, h: 42 });
    expect(paragraph(spans[4], p)).toEqual({ x: 50, y: 200, w: 300, h: 12 });
  });

  it('keeps two columns at the same height apart', () => {
    const { p, spans } = page([[40, 100, 200, 12], [400, 100, 150, 12]]);
    expect(paragraph(spans[1], p)).toEqual({ x: 400, y: 100, w: 150, h: 12 });
  });

  it('copes with a dense page', () => {
    const boxes: [number, number, number, number][] = [];
    for (let line = 0; line < 400; line++) for (let w = 0; w < 10; w++) boxes.push([20 + w * 55, 10 + line * 14, 50, 12]);
    const { p, spans } = page(boxes);
    const t = performance.now();
    const r = paragraph(spans[5], p);
    expect(performance.now() - t).toBeLessThan(500);
    expect(r.y).toBe(10);
    expect(r.h).toBe(399 * 14 + 12);
  });
});
