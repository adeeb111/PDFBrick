import { describe, it, expect } from 'vitest';
import { readChart, withSigns, shapesOfContent, axisNumber, type Shape, type Word } from '../src/inspect/chart-data';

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
  it('a smoothed line is read once at each name, not at each of its pieces', () => {
    /* y = 100 + 10 v, v from 5 to 20 over x 100..400, drawn as 60 pieces */
    const pts = Array.from({ length: 61 }, (_, i) => ({ x: 100 + i * 5, y: 150 + i * 2.5 }));
    const r = readChart([{ kind: 'line', color: '#000000', pts }], [...axis, word('Q1', 92, 85, 16), word('Q2', 192, 85, 16), word('Q3', 292, 85, 16), word('Q4', 392, 85, 16)], page);
    if (!r.ok) throw new Error(r.why);
    expect([r.categories, r.series[0].values, r.unsure]).toEqual([['Q1', 'Q2', 'Q3', 'Q4'], [5, 10, 15, 20], ['curve']]);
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

describe('chart data, review cases (PB-05 to PB-08, PB-13, PB-14)', () => {
  const ax = [0, 10, 20, 30, 40].map(v => word(String(v), 40, 96 + v * 7.5));
  const b = (x: number, v: number, color = '#4472c4', y = 100, w = 30): Shape => ({ kind: 'box', color, box: { x, y, w, h: v * 7.5 } });
  const values = (r: ReturnType<typeof readChart>) => (r.ok ? r.series.map(s => s.values) : r.why);
  it('bars touching each other are each their own category', () => {
    const r = readChart([b(100, 10), b(130, 20), b(160, 40)], [...ax, word('A', 110, 85), word('B', 140, 85), word('C', 170, 85)], page);
    expect(values(r)).toEqual([[10, 20, 40]]);
    expect(r.ok && r.categories).toEqual(['A', 'B', 'C']);
  });
  it('grouped bars close together keep every category, and a missing bar stays missing', () => {
    const r = readChart([b(100, 10), b(130, 20, '#ed7d31'), b(165, 30), b(195, 40, '#ed7d31')], [...ax, word('A', 120, 85), word('B', 185, 85)], page);
    expect(values(r)).toEqual([[10, 30], [20, 40]]);
    expect(r.ok && r.categories).toEqual(['A', 'B']);
    const gap = readChart([b(100, 10), b(130, 20, '#ed7d31'), b(200, 30, '#ed7d31'), b(260, 15), b(290, 25, '#ed7d31')], [...ax, word('A', 120, 85), word('B', 205, 85), word('C', 280, 85)], page);
    expect(values(gap)).toEqual([[10, null, 15], [20, 30, 25]]);
  });
  it('a stacked chart is refused, not half read', () => {
    const r = readChart([b(100, 10), b(100, 20, '#ed7d31', 175), b(160, 20), b(160, 30, '#ed7d31', 250), b(220, 30), b(220, 40, '#ed7d31', 325)], ax, page);
    expect(r).toEqual({ ok: false, why: 'stacked' });
  });
  it('two charts on one page are refused; a busy drawing is not worked through', () => {
    const r = readChart([b(100, 10), b(160, 20), b(220, 30), b(100, 10, '#ed7d31', 500), b(160, 20, '#ed7d31', 500), b(220, 5, '#ed7d31', 500)], [], page);
    expect(r).toEqual({ ok: false, why: 'many' });
    const many = Array.from({ length: 20_001 }, (_, i): Shape => ({ kind: 'box', color: '#000000', box: { x: i % 600, y: 10, w: 1, h: 1 } }));
    expect(readChart(many, [], page)).toEqual({ ok: false, why: 'busy' });
  });
  it('negative axis numbers', () => {
    expect(axisNumber('(100)')).toBe(-100);
    expect(axisNumber('-1,200')).toBe(-1200);
    expect(axisNumber('100-')).toBe(-100);
    expect(axisNumber('($2.5k)')).toBe(-2500);
  });
  it('bars lying down read top to bottom', () => {
    const hb = (y: number, v: number): Shape => ({ kind: 'box', color: '#4472c4', box: { x: 100, y, w: v * 7.5, h: 20 } });
    const axisBelow = [0, 10, 20, 30].map(v => word(String(v), 90 + v * 7.5, 80));
    const r = readChart([hb(300, 30), hb(260, 20), hb(220, 10)], [...axisBelow, word('Top', 60, 305), word('Mid', 60, 265), word('Low', 60, 225)], page);
    expect(r.ok && r.kind).toBe('hbars');
    expect(r.ok && r.categories).toEqual(['Top', 'Mid', 'Low']);
    expect(values(r)).toEqual([[30, 20, 10]]);
  });
  it('a wide legend key (matplotlib draws 20 by 7) is a key, not a bar: two bars side by side are not a stacked chart', () => {
    const key = (y: number, color: string): Shape => ({ kind: 'box', color, box: { x: 300, y, w: 20, h: 7 } });
    const r = readChart([b(100, 10), b(160, 20), b(220, 30), b(130, 5, '#ed7d31'), b(190, 15, '#ed7d31'), b(250, 25, '#ed7d31'), key(480, '#4472c4'), key(466, '#ed7d31')], [...ax, word('North', 328, 479), word('South', 328, 465)], page);
    expect(r.ok && r.series.map(s => s.name)).toEqual(['North', 'South']);
    expect(values(r)).toEqual([[10, 20, 30], [5, 15, 25]]);
  });
  it('bars below zero are negative values, with the names under the chart', () => {
    /* an axis from -10 to 30, 5 points a unit, its zero at y=150 */
    const neg = [-10, 0, 10, 20, 30].map(v => word(String(v), 40, 146 + v * 5)), names = ['Jan', 'Feb', 'Mar'].map((n, i) => word(n, 105 + i * 60, 80));
    const z = (x: number, v: number, color = '#4472c4'): Shape => ({ kind: 'box', color, box: { x, y: 150 + Math.min(0, v) * 5, w: 30, h: Math.abs(v) * 5 } });
    const one = readChart([z(100, 12), z(160, -8), z(220, 20)], [...neg, ...names], page);
    expect(one.ok && one.categories).toEqual(['Jan', 'Feb', 'Mar']); expect(values(one)).toEqual([[12, -8, 20]]);
    /* one series all above, the other not: neither is lost */
    expect(values(readChart([z(100, 12), z(160, 8), z(220, 20), z(130, 5, '#ed7d31'), z(190, -5, '#ed7d31'), z(250, -10, '#ed7d31')], [...neg, ...names], page))).toEqual([[12, 8, 20], [5, -5, -10]]);
    /* the common line is not the axis's zero (floating bars): not read as values below it */
    expect(readChart([z(100, 12), z(160, -8), z(220, 20)], [...neg.map(w => ({ ...w, text: String(Number(w.text) + 50) })), ...names], page).ok).toBe(false);
  });
  it('a minus drawn apart from its number belongs to it', () => {
    expect(withSigns([word('\u2212', 33, 103, 4.6, 0.8), word('5', 38, 100, 5), word('5', 38, 200, 5)]).map(w => w.text)).toEqual(['-5', '5']);
    /* a span of numbers is a bar's name: its dash is no minus */
    expect(withSigns([word('18', 30, 100, 11), word('\u2013', 43, 103, 5, 0.8), word('24', 50, 100, 11)]).map(w => w.text)).toEqual(['18', '\u2013', '24']);
  });
  it('the dash of a range of years is no minus', () => {
    expect(withSigns([word('2019', 20, 100, 20), word('\u2013', 42, 103, 5, 0.8), word('2020', 49, 100, 20)]).map(w => w.text)).toEqual(['2019', '\u2013', '2020']);
  });
  it('says what it is less sure of', () => {
    const r = readChart([b(100, 10), b(160, 20), b(220, 30)], ax, page);
    expect(r.ok && r.unsure).toEqual(['names']);
  });
});
