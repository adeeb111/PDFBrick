import { describe, it, expect } from 'vitest';
import { chartData, niceStep, chartSvg } from '../src/office/chart';

const num = (s: string) => (s.trim() !== '' && !isNaN(Number(s)) ? Number(s) : null);

describe('Sheets charts', () => {
  it('reads labels and series names from text headers', () => {
    const d = chartData([['Item', 'Jan', 'Feb'], ['Seeds', '12', '15'], ['Hose', '1', '']], num);
    expect(d.labels).toEqual(['Seeds', 'Hose']);
    expect(d.series.map(s => s.name)).toEqual(['Jan', 'Feb']);
    expect(d.series[1].values).toEqual([15, null]);
  });
  it('numbers points when there are no labels', () => {
    const d = chartData([['3'], ['5']], num);
    expect(d.labels).toEqual(['1', '2']);
    expect(d.series[0].values).toEqual([3, 5]);
  });
  it('has nothing to draw for empty cells', () => {
    expect(chartData([['', ''], ['', '']], num).series).toEqual([]);
  });
  it('picks tidy axis steps', () => {
    expect(niceStep(180)).toBe(50);
    expect(niceStep(0.9)).toBe(0.2);
    expect(niceStep(0)).toBe(1);
  });
  it('an axis fits its values: all below zero ends at 0, all zero or one value still spans a step', () => {
    const ticks = (cells: string[][]) => [...chartSvg('bar', chartData(cells, num), '', 400, 240).matchAll(/text-anchor="end"[^>]*>([^<]*)</g)].map(m => m[1]);
    const neg = ticks([['a', '-5'], ['b', '-3']]);
    expect(neg[0]).toBe('-5'); expect(neg[neg.length - 1]).toBe('0');
    expect(ticks([['a', '0'], ['b', '0']])).toEqual(['0', '0.2']);
    const one = ticks([['a', '7']]);
    expect(one[0]).toBe('0'); expect(Number(one[one.length - 1])).toBeGreaterThanOrEqual(7);
    expect(chartSvg('line', chartData([['a', '-2'], ['b', '']], num), '', 400, 240)).not.toContain('NaN');
  });
  it('draws every type and escapes text', () => {
    const d = chartData([['', 'A<b>'], ['x', '1'], ['y', '-2']], num);
    for (const t of ['bar', 'line', 'pie'] as const) {
      const s = chartSvg(t, d, 'Q1 & Q2', 400, 240);
      expect(s.startsWith('<svg')).toBe(true);
      expect(s).not.toContain('<b>');
      expect(s).toContain('Q1 &amp; Q2');
    }
  });
});
