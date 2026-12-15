// Table to chart: Indian and apostrophe grouping, accounting negatives, dot grouping judged per column (backlog round 3).
import { describe, it, expect } from 'vitest';
import { cellNumber, columnDots, rowsToChart } from '../src/text/make';

describe('table to chart numbers', () => {
  it('reads Indian and apostrophe grouping (T48-5)', () => {
    expect(['1,23,456.78', '12,34,567', "1'234.56", "1'234,56", '1’000'].map(c => cellNumber(c))).toEqual([123456.78, 1234567, 1234.56, 1234.56, 1000]);
    expect(cellNumber('1,2,3')).toBeNull();
  });
  it('reads bracketed accounting negatives (T49-5)', () => {
    expect(['(1.234)', '(2.500)', '3.750', '($12.50)'].map(c => cellNumber(c))).toEqual([-1.234, -2.5, 3.75, -12.5]);
    expect(cellNumber('(1.234)', true)).toBe(-1234);
    expect(cellNumber('(-5)')).toBeNull();
  });
  it('reads trailing-minus negatives (T50-6)', () => {
    expect(['1.234-', '2,500-', '3.750'].map(c => cellNumber(c))).toEqual([-1.234, -2500, 3.75]);
    expect(cellNumber('1.234-', true)).toBe(-1234);
  });
  it('an all-negative column still makes a chart (T49-5, T50-6)', async () => {
    const spec = await rowsToChart([['', 'Loss'], ['Q1', '(1,200)'], ['Q2', '300-']]);
    expect(spec?.data.series[0].values).toEqual([-1200, -300]);
  });
  it('a column of plain decimals does not stop dot grouping in another column (T49-4)', () => {
    expect(columnDots([['1.200,50', '1.234'], ['3.5', '2.25']])).toEqual([true, false]);
    expect(columnDots([['1.234', '2.500'], ['1.200,50', '3,5']])).toEqual([true, true]);
    expect(columnDots([['1.234', '2.500']])).toEqual([false]);
  });
});
