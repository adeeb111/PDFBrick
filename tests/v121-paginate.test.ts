// @vitest-environment happy-dom
// Cutting a long document into pages looks only at the lines near each page's end: hundreds of pages at once, not slower
// with every page, and no limit on how many words there are.
import { expect, it } from 'vitest';
import { paginate } from '../src/office/flow';
import type { Prim } from '../src/draw/display';

const word = (i: number, y: number) => ({ t: 'run', id: `w${i}`, x: (i % 10) * 40, y, s: 'word', size: 10, color: '#000000', font: 'f' }) as unknown as Prim;

it('a document of 300,000 words is cut into pages quickly, each line whole and in order', () => {
  const prims = Array.from({ length: 300_000 }, (_, i) => word(i, 12 + Math.floor(i / 10) * 12)), t = performance.now(), pages = paginate(prims, 0, 600), took = performance.now() - t;
  expect(pages.length).toBeGreaterThan(590); expect(pages.length).toBeLessThan(615);
  expect(pages.flat().map(p => p.id)).toEqual(prims.map(p => p.id));
  for (const p of pages) for (const q of p as { y: number }[]) if (q.y > 600) throw new Error(`below the page: ${q.y}`);
  /* (it took minutes when every page looked through every word) */
  expect(took).toBeLessThan(5000);
});
it('a box across three pages is drawn on each, and a table\'s heading row is repeated', () => {
  const lines = Array.from({ length: 90 }, (_, i) => word(i * 10, 20 + i * 20)), box = { t: 'rect', id: 'box', x: 0, y: 100, w: 50, h: 1400, r: 0, stroke: '#000000', fill: null, sw: 0 } as unknown as Prim;
  const rep = { ...box, id: '__rep:30', y: 300, h: 1300 } as unknown as Prim, pages = paginate([box, rep, ...lines], 0, 600);
  expect(pages.length).toBeGreaterThan(2);
  const parts = pages.flatMap(p => p.filter(q => q.id === 'box')) as { h: number }[];
  expect(parts.length).toBeGreaterThan(2); expect(parts.reduce((a, q) => a + q.h, 0)).toBeCloseTo(1400, 3);
  /* the row's word (y 320) on the first page and again at the top of those the table runs onto */
  expect(pages.filter(p => p.some(q => q.id === 'w150')).length).toBeGreaterThan(1);
});
