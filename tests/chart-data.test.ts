import { describe, it, expect } from 'vitest';
import { readChart, shapesOfContent, axisNumber, type Shape, type Word } from '../src/inspect/chart-data';

const page = { w: 612, h: 792 };
const word = (text: string, x: number, y: number, w = 20, h = 8): Word => ({ text, x, y, w, h });
/* a value axis 0..30 from y=100 to y=400 (10 points a unit), at x=40 */
const axis = [word('0', 40, 96), word('10', 40, 196), word('20', 40, 296), word('30', 40, 396)];
const bar = (x: number, v: number, color = '#4472c4'): Shape => ({ kind: 'box', color, box: { x, y: 100, w: 30, h: v * 10 } });

describe('chart data', () => {
  it('reads axis numbers', () => {
    expect(axisNumber('1,200')).toBe(1200);
    expect(axisNumber('$4.5')).toBe(4.5);
    expect(axisNumber('20%')).toBe(20);
    expect(axisNumber('3k')).toBe(3000);
    expect(axisNumber('Q1')).toBeUndefined();
  });
  it('bars with years under them', () => {
    const r = readChart([bar(100, 12), bar(160, 15), bar(220, 19), bar(280, 24)], [...axis, word('2022', 105, 85), word('2023', 165, 85), word('2024', 225, 85), word('2025', 285, 85)], page);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.kind).toBe('bars');
    expect(r.scaled).toBe(true);
    expect(r.categories).toEqual(['2022', '2023', '2024', '2025']);
    expect(r.series[0].values).toEqual([12, 15, 19, 24]);
  });
  it('two series side by side, named by the legend', () => {
    const shapes = [bar(100, 10), bar(131, 20, '#ed7d31'), bar(200, 15), bar(231, 25, '#ed7d31'),
      { kind: 'box', color: '#4472c4', box: { x: 400, y: 500, w: 8, h: 8 } }, { kind: 'box', color: '#ed7d31', box: { x: 400, y: 480, w: 8, h: 8 } }] as Shape[];
    const r = readChart(shapes, [...axis, word('North', 115, 85), word('South', 215, 85), word('Sales', 412, 500), word('Costs', 412, 480)], page);
    if (!r.ok) throw new Error(r.why);
    expect(r.categories).toEqual(['North', 'South']);
    expect(r.series.map(s => [s.name, s.values])).toEqual([['Sales', [10, 15]], ['Costs', [20, 25]]]);
  });
  it('a line through points', () => {
    const line: Shape = { kind: 'line', color: '#000000', pts: [{ x: 100, y: 150 }, { x: 200, y: 250 }, { x: 300, y: 330 }] };
    const r = readChart([line], [word('0', 40, 96), word('10', 40, 196), word('20', 40, 296), word('Jan', 95, 85), word('Feb', 195, 85), word('Mar', 295, 85)], page);
    if (!r.ok) throw new Error(r.why);
    expect(r.kind).toBe('lines');
    expect(r.categories).toEqual(['Jan', 'Feb', 'Mar']);
    expect(r.series[0].values).toEqual([5, 15, 23]);
  });
  it('without axis numbers, shares of the tallest; a bent scale is refused', () => {
    const r = readChart([bar(100, 10), bar(160, 20), bar(220, 5)], [], page);
    if (!r.ok) throw new Error(r.why);
    expect(r.scaled).toBe(false);
    expect(r.series[0].values).toEqual([50, 100, 25]);
    const log = [word('1', 40, 96), word('10', 40, 196), word('100', 40, 296), word('1000', 40, 396)];
    expect(readChart([bar(100, 10), bar(160, 20), bar(220, 5)], log, page)).toEqual({ ok: false, why: 'scale' });
    expect(readChart([], [], page)).toEqual({ ok: false, why: 'none' });
  });
  it('reads boxes and lines from page content, with cm and q/Q', () => {
    const { shapes } = shapesOfContent('q 1 0 0 1 50 0 cm 0.2 0.4 0.8 rg 10 100 30 60 re f Q 1 0 0 RG 0 0 m 10 10 l 20 5 l S');
    expect(shapes[0]).toEqual({ kind: 'box', color: '#3366cc', box: { x: 60, y: 100, w: 30, h: 60 } });
    expect(shapes[1].kind).toBe('line');
    expect(shapes[1].color).toBe('#ff0000');
    expect(shapes[1].pts).toHaveLength(3);
  });
});
