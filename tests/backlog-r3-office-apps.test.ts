// @vitest-environment happy-dom
// Round 3 (office): App Builder's charts, copied summary and a language tag from a hand-made app file.
import { describe, it, expect } from 'vitest';
import { mount, show, type App, type Block } from '../src/apps/runtime.js';

const app = (blocks: Block[], extra: Partial<App> = {}): App => ({ id: 'a', name: 'a', title: 'T', blocks, ...extra });
const drawn = (a: App) => { const el = document.createElement('div'); document.body.append(el); const m = mount(el, a); return { el, m }; };
const widths = (el: HTMLElement) => [...el.querySelectorAll('.pbchart rect')].map(r => Number(r.getAttribute('width')));

describe('bar and pie charts (T6-2, T119-1, T119-3)', () => {
  const parts = (fs: string[], type: 'bar' | 'pie' = 'bar', labels?: string[]): Block => ({ id: 'c', kind: 'chart', type, parts: fs.map((f, i) => ({ label: labels?.[i] ?? `P${i}`, formula: f })) });
  it('draws a negative bar on the other side of zero', () => {
    const { el } = drawn(app([parts(['=50', '=-50'])]));
    const rects = [...el.querySelectorAll('.pbchart rect')];
    const x = rects.map(r => Number(r.getAttribute('x'))), w = widths(el);
    expect(w[0]).toBeCloseTo(w[1]);
    expect(x[1] + w[1]).toBeCloseTo(x[0]);
  });
  it('keeps the good bars when one part is a mistake', () => {
    const { el } = drawn(app([parts(['=10', '=20', '=1/0'])]));
    const w = widths(el);
    expect(w.slice(0, 2).every(v => Number.isFinite(v) && v > 0)).toBe(true);
    expect(w[1]).toBeCloseTo(w[0] * 2);
  });
  it('shares a pie out by the good parts only', () => {
    const { el } = drawn(app([parts(['=10', '=30', '=1/0'], 'pie')]));
    const d = el.querySelector('.pbchart path')!.getAttribute('d')!;
    /* the first slice is a quarter of the pie, not nearly the whole of it */
    expect(d).toMatch(/A110,110 0 0 1/);
  });
  it('cuts a long label before writing it, so & is never cut in half', () => {
    const { el } = drawn(app([parts(['=1'], 'bar', [`${'a'.repeat(20)}&bbbb`])]));
    expect(el.querySelector('.pbchart text')!.textContent).toBe(`${'a'.repeat(20)}&b`);
  });
});

describe('copy summary (T119-2)', () => {
  it('says which boxes are ticked', () => {
    const { m } = drawn(app([{ id: '1', kind: 'tick', name: 'delivery', label: 'Include delivery', value: 1 }, { id: '2', kind: 'tick', name: 'gift', label: 'Gift wrap', value: 0 }]));
    expect(m.summary().split('\n')).toEqual(expect.arrayContaining(['Include delivery: ✓', 'Gift wrap: —']));
  });
});

describe('a language tag that is not one (T12-2)', () => {
  it('shows numbers instead of failing', () => {
    expect(show(1234.5, 'number', app([], { lang: '!!!' }))).toBe((1234.5).toLocaleString(undefined, { maximumFractionDigits: 4 }));
    const { el } = drawn(app([{ id: '1', kind: 'result', name: 'r', formula: '=2*3' }], { lang: '!!!' }));
    expect(el.textContent).toContain('6');
  });
});
