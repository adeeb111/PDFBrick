// Draw ▸ Arrange: front and back within a kind, align, space evenly, lock and hide (hidden items not drawn).
import { describe, it, expect } from 'vitest';
import { align, spaceEvenly, restack, setFlag, hiddenCount, boundsOf } from '../src/draw/arrange';
import { toPrims, linkRoute, ROW_H } from '../src/draw/display';
import type { DPage, DBox, DTable } from '../src/draw/model';

const box = (id: string, x: number, y: number, w = 40, h = 20, lock = false): DBox => ({ id, text: id, shape: 'box', x, y, w, h, ...(lock ? { lock } : {}) });
const page = (...boxes: DBox[]): DPage => ({ boxes, links: [], texts: [], notes: [], ink: [], tables: [], pics: [], frames: [], covers: [] } as unknown as DPage);

describe('Draw arrange', () => {
  it('aligns edges and middles; a locked item stays as the anchor', () => {
    const p = page(box('a', 50, 50), box('b', 200, 90, 80), box('c', 120, 300, 40, 20, true));
    align(p, ['a', 'b', 'c'], 'left');
    expect(['a', 'b'].map(id => boundsOf(p, id)![0])).toEqual([30, 30]);
    expect(boundsOf(p, 'c')![0]).toBe(100);
    align(p, ['a', 'b'], 'middle');
    expect(boundsOf(p, 'a')![1] + 10).toBe(boundsOf(p, 'b')![1] + 10);
  });

  it('spaces three or more evenly whatever their sizes', () => {
    const p = page(box('a', 20, 0, 40), box('b', 70, 0, 20), box('c', 300, 0, 60));
    spaceEvenly(p, ['c', 'a', 'b'], 'x');
    const [a, b, c] = ['a', 'b', 'c'].map(id => boundsOf(p, id)!);
    expect(b[0] - a[2]).toBeCloseTo(c[0] - b[2]);
    expect([a[0], c[2]]).toEqual([0, 330]);
  });

  it('brings to front and sends to back within the kind, keeping their own order', () => {
    const p = page(box('a', 0, 0), box('b', 0, 0), box('c', 0, 0), box('d', 0, 0));
    restack(p, new Set(['a', 'c']), 'front');
    expect(p.boxes.map(b => b.id)).toEqual(['b', 'd', 'a', 'c']);
    restack(p, new Set(['c']), 'back');
    expect(p.boxes.map(b => b.id)).toEqual(['c', 'b', 'd', 'a']);
  });

  it('hides items (and the lines of a hidden box) from what is drawn, and shows them again', () => {
    const p = page(box('a', 0, 0), box('b', 100, 0));
    p.links.push({ id: 'l', a: 'a', b: 'b' });
    setFlag(p, new Set(['a']), 'hide', true);
    expect(hiddenCount(p)).toBe(1);
    const ids = new Set(toPrims(p).map(x => (x as { id?: string }).id));
    expect([ids.has('a'), ids.has('b'), ids.has('l')]).toEqual([false, true, false]);
    setFlag(p, 'all', 'hide', false);
    expect(hiddenCount(p)).toBe(0);
  });

  it('bends a straight line round a box in its way, and straightens it when the box moves', () => {
    const p = page(box('a', 0, 0), box('b', 300, 0), box('c', 150, 0));
    const l = { id: 'l', a: 'a', b: 'b' };
    const r = linkRoute(p, l)!;
    expect(r.pts.length).toBeGreaterThan(2);
    expect(r.pts.some(q => q.x > 130 && q.x < 170 && q.y > -10 && q.y < 10)).toBe(false);
    p.boxes[2].y = 200;
    expect(linkRoute(p, l)!.pts.length).toBe(2);
    expect(linkRoute(p, { ...l, ja: { u: 1, v: 0 } })!.pts.length).toBe(2);
  });

  it('takes a table to be as tall as its rows are drawn, at any text size', () => {
    for (const fs of [undefined, 14, 24]) {
      const t: DTable = { id: 't', x: 10, y: 20, cols: [60, 40], rows: [['a', 'b'], ['c', 'd'], ['e', 'f']], header: true, ...(fs ? { fs } : {}) };
      const p = { ...page(), tables: [t] } as DPage;
      const drawn = toPrims(p).reduce((m, q) => (q.t === 'rect' ? Math.max(m, q.y + q.h) : m), 0);
      expect(boundsOf(p, 't')).toEqual([10, 20, 110, 20 + 3 * ROW_H(t)]);
      expect(drawn).toBe(20 + 3 * ROW_H(t));
    }
  });
});
