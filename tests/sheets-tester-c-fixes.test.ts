// Fixes from the tester of the spill and chart work: long chains of spills stay fast, more formulas are known to
// spill, INDEX takes blocks of numbers, and charts survive empty, huge and overflowing data.
import { describe, expect, test } from 'vitest';
import { Calc, Err, parseRef, addr, mayArray, toFileFormula, type Val } from '../src/office/formula';
import { chartSvg, histogram } from '../src/office/chart';

function book(cells: Record<string, string>, names?: Record<string, string>) {
  const at = new Map<string, string>();
  for (const [k, v] of Object.entries(cells)) { const p = parseRef(k)!; at.set(`${p.r},${p.c}`, v); }
  const calc = new Calc({ raw: (_s, r, c) => at.get(`${r},${c}`) ?? '', sheets: () => ['S'], names: () => names,
    formulas: () => [...at].filter(([, v]) => v.startsWith('=')).map(([k, v]) => { const [r, c] = k.split(',').map(Number); return [r, c, v] as [number, number, string]; }) });
  const v = (a: string) => { const p = parseRef(a)!; const x: Val = calc.value('S', p.r, p.c); return x instanceof Err ? x.code : x; };
  return { calc, v, down: (a: string, n: number) => { const p = parseRef(a)!; return Array.from({ length: n }, (_, i) => v(addr(p.r + i, p.c))); } };
}

describe('spills', () => {
  test('a chain of 30 spills each reading the next one down is quick and right', () => {
    const cells: Record<string, string> = {};
    for (let i = 1; i < 30; i++) cells[`D${i}`] = `=SEQUENCE(1,3)+SUM(E${i + 1}:F${i + 1})`;
    cells.D30 = '=SEQUENCE(1,3)';
    const t0 = Date.now(), b = book(cells);
    expect(b.v('D29')).toBe(6);
    let sum = 0; for (let i = 30; i > 1; i--) sum = (2 + sum) + (3 + sum);
    expect(b.v('D1')).toBe(1 + sum);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
  test('CHOOSE of a range, and INDEX whose numbers may be 0, are known to spill', () => {
    expect(mayArray('=CHOOSE(2,B1,B1:B3)')).toBe(true);
    expect(mayArray('=INDEX(B1:C3,IF(D1=0,0,1),1)')).toBe(true);
    expect(mayArray('=INDEX(B:C,2)')).toBe(true);
    expect(mayArray('=INDEX(MYR,2)', { MYR: 'S!$B$1:$B$3' })).toBe(false);
    expect(mayArray('=INDEX(MYR,2)', { MYR: 'S!$B$1:$C$3' })).toBe(true);
    expect(mayArray('=INDEX(B:B,MATCH(A2,C:C,0))')).toBe(false);
    expect(mayArray('=VLOOKUP(A2,B:C,2,0)')).toBe(false);
    const b = book({ B1: '1', B2: '2', B3: '3', D1: '=CHOOSE(2,B1,B1:B3)' });
    expect(b.down('D2', 2)).toEqual([2, 3]);
  });
  test('INDEX with blocks of numbers, and area_num', () => {
    const cells = { B1: '10', B2: '20', B3: '30', C1: '1', C2: '2', C3: '3' };
    expect(book({ ...cells, E1: '=INDEX(B1:B3,{1;3})' }).down('E1', 2)).toEqual([10, 30]);
    expect(book({ ...cells, E1: '=INDEX(B1:C3,{1;2},{1;2})' }).down('E1', 2)).toEqual([10, 2]);
    expect(book({ ...cells, E1: '=INDEX(B1:C3,2,1,2)' }).v('E1')).toBe('#REF!');
    expect(book({ ...cells, E1: '=INDEX(B1:C3,2,1,1)' }).v('E1')).toBe(20);
  });
  test('LET names get their prefix next to a table reference', () => {
    expect(toFileFormula('LET(x,1,Table1[x]+x)')).toBe('_xlfn.LET(_xlpm.x,1,Table1[x]+_xlpm.x)');
  });
  test('20 nested lookups stay quick', () => {
    let f = 'A1'; for (let i = 0; i < 20; i++) f = `VLOOKUP(${f},A1:B2,1,0)`;
    const t0 = Date.now(); expect(book({ A1: '1', B1: '1', C1: `=${f}` }).v('C1')).toBe(1); expect(Date.now() - t0).toBeLessThan(300);
  });
});

describe('charts', () => {
  test('a scatter whose x values are all blank says there is nothing to chart', () => {
    const svg = chartSvg('scatter', { labels: ['a', 'b'], series: [{ name: 'X', values: [null, null] }, { name: 'Y', values: [1, 2] }] }, '', 300, 200);
    expect(svg).toContain('Select numbers to chart');
  });
  test('150,000 values chart without running out of stack', () => {
    const vals = Array.from({ length: 150_000 }, (_, i) => i % 97);
    expect(histogram({ labels: [], series: [{ name: 'x', values: vals }] }).series[0].values.reduce((a, b) => a! + b!, 0)).toBe(150_000);
    expect(chartSvg('scatter', { labels: vals.map(String), series: [{ name: 'y', values: vals }] }, '', 300, 200)).toMatch(/^<svg/);
  });
  test('values at the edge of what numbers can hold draw no NaN', () => {
    for (const k of ['bar', 'hbar', 'stacked', 'line', 'area'] as const) expect(chartSvg(k, { labels: ['a', 'b'], series: [{ name: 's', values: [1.7e308, -1.7e308] }] }, '', 300, 200)).not.toContain('NaN');
  });
  test('an area point with blanks on both sides still shows', () => {
    expect(chartSvg('area', { labels: ['a', 'b', 'c'], series: [{ name: 's', values: [null, 4, null] }] }, '', 300, 200)).toContain('<circle');
  });
});
