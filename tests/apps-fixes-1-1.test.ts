// Web apps: numbers as people write them, Excel's rounding, mistakes shown rather than hidden, sheets taken over faithfully.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { parse, evaluate, compute, show, readNumber, type App } from '../src/apps/runtime.js';
import { appFromCells } from '../src/apps/from-sheet';

const f = (s: string, scope: Record<string, unknown> = {}) => evaluate(parse(s), scope);
afterEach(() => { vi.useRealTimers(); });

describe('numbers typed in', () => {
  it('reads them in each way of writing', () => {
    expect(['1,234.50', '1.234,50', '12,5', '1,234', '$ 5', '13%', '(5)', '-3', '1,234,567', '12,34,567', '', '1e3'].map(x => readNumber(x, false))).toEqual([1234.5, 1234.5, 12.5, 1234, 5, 0.13, -5, -3, 1234567, 1234567, 0, 1000]);
    expect(['12,5', '1,234', '1.234', '0.125', '1 234,5', '1.234.567'].map(x => readNumber(x, true))).toEqual([12.5, 1.234, 1234, 0.125, 1234.5, 1234567]);
    expect(['১২.৫', '١٢٫٥', '۱۲'].map(x => readNumber(x, false))).toEqual([12.5, 12.5, 12]);
    expect(['abc', '1-2', '5 apples'].map(x => readNumber(x, false))).toEqual([NaN, NaN, NaN]);
  });
  it('in the language of the app', () => {
    const app = (lang: string): App => ({ id: 'a', name: 'a', title: '', lang, blocks: [{ id: '1', kind: 'number', name: 'x', value: '0' }, { id: '2', kind: 'result', name: 't', formula: '=x*2' }] });
    expect([compute(app('fr'), { x: '12,5' }, {}).shown['2'], compute(app('en'), { x: '1,250' }, {}).shown['2'], compute(app('en'), { x: 'abc' }, {}).shown['2']]).toEqual([25, 2500, '#ERR']);
  });
});

describe('formulas', () => {
  it('rounds as Excel does', () => {
    expect(['ROUND(1.005,2)', 'ROUND(-2.5,0)', 'ROUND(1234,-2)', 'ROUNDUP(1.1*3,1)', 'FLOOR(0.3,0.1)', 'ROUNDDOWN(-2.9,0)'].map(x => f(x))).toEqual([1.01, -3, 1200, 3.3, 0.3, -2]);
  });
  it('shows a mistake instead of an answer that looks right', () => {
    expect(['IF(1/0>1,"yes","no")', '1/0=1', 'SUM(1,1/0)', 'SUMPRODUCT(a,b)'].map(x => f(x, { a: [1, 2], b: [1] }))).toEqual(['#ERR', '#ERR', '#ERR', '#ERR']);
    expect([f('IFERROR(1/0,7)'), f('IF(0=0,0,1/0)'), f('SUMPRODUCT(a,a,a)', { a: [1, 2] }), f('IF(c,1,2)', { c: '0' }), f('c=0.1', { c: '0.10' }), f('"a""b"')]).toEqual([7, 0, 9, 2, true, 'a"b']);
  });
  it('knows today here, not in Greenwich', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 7, 23, 30)); expect(f('TODAY()')).toBe('2026-12-07');
    vi.setSystemTime(new Date(2026, 11, 7, 0, 30)); expect(f('TODAY()')).toBe('2026-12-07');
  });
  it('writes money and shares plainly', () => {
    const a = { id: '', name: '', title: '', lang: 'en', blocks: [] } as App;
    expect([show(-5, 'money', a), show(1.005, 'money', a), show(0.1325, 'percent', a)]).toEqual(['-$5.00', '$1.01', '13.25%']);
  });
});

describe('an app from cells', () => {
  const make = (cells: Record<string, string>, range: { r1: number; c1: number; r2: number; c2: number }) => { let n = 0; return appFromCells({ raw: (r, c) => cells[`${String.fromCharCode(65 + c)}${r + 1}`] ?? '', range, title: 'T' }, () => `b${n++}`); };
  const result = (a: App) => { const r = compute(a, {}, {}); return r.shown[a.blocks.filter(b => b.kind === 'result').pop()!.id]; };
  it('brings in what the formulas read outside the cells chosen, formulas and percentages too', () => {
    const { app, unknown } = make({ A1: 'Price', B1: '100', A2: 'Total', B2: '=B1*(1+E1)+E2', E1: '13%', E2: '=E3*2', E3: '4' }, { r1: 0, c1: 0, r2: 1, c2: 1 });
    expect(unknown).toEqual([]); expect(result(app)).toBeCloseTo(121, 9);
  });
  it('never takes another sheet\'s cell for one of this sheet', () => {
    const { app, unknown } = make({ A1: 'Total', B1: "=Rates!B3+'My sheet'!$C$4+1", B3: '999' }, { r1: 0, c1: 0, r2: 0, c2: 1 });
    expect(unknown).toEqual(['Rates!B3', "'My sheet'!$C$4"]); expect(result(app)).toBe('#ERR');
  });
  it('adds up a long column whole, and says what it cannot read', () => {
    const cells: Record<string, string> = { A1: 'Sum', B1: '=SUM(C1:C900)' }; for (let i = 1; i <= 900; i++) cells[`C${i}`] = '1';
    expect(result(make(cells, { r1: 0, c1: 0, r2: 0, c2: 1 }).app)).toBe(900);
    expect(make({ A1: 'Sum', B1: '=SUM(C:C)' }, { r1: 0, c1: 0, r2: 0, c2: 1 }).unknown).toEqual(['=SUM(C:C)']);
  });
});
