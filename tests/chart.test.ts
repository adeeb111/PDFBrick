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
