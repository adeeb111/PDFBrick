import { describe, it, expect } from 'vitest';
import { analyse, compact } from '../src/office/dashboard-data';
import { useTable, locale } from '../src/i18n/i18n';

const sales = [
  ['Date', 'Region', 'Product', 'Customer', 'Amount', 'Units'],
  ['2026-01-05', 'East', 'Router', 'Acme', '$1,200', '2'],
  ['2026-01-20', 'West', 'Switch', 'Birch', '$800', '4'],
  ['2026-02-02', 'East', 'Switch', 'Cobalt', '$400', '2'],
  ['2026-02-18', 'North', 'Router', 'Delta', '$2,000', '3'],
  ['2026-03-09', 'West', 'Cable', 'Echo', '$150', '30'],
  ['2026-03-30', 'East', 'Router', 'Foxtrot', '$1,000', '1'],
];

describe('dashboard from data', () => {
  it('finds the amount, the months, the categories and the top rows', () => {
    const d = analyse(sales);
    if ('error' in d) throw new Error(d.error);
    expect(d.amount).toBe('Amount');
    expect(d.money).toBe(true);
    expect(d.rows).toBe(6);
    expect(d.kpis[0]).toMatchObject({ label: 'Total amount', value: 5550 });
    expect(d.kpis.find(k => k.label === 'Total units')?.value).toBe(42);
    expect(d.byMonth?.labels).toEqual(['Jan 26', 'Feb 26', 'Mar 26']);
    expect(d.byMonth?.values).toEqual([2000, 2400, 1150]);
    expect(d.byCat?.labels[0]).toBe('East');
    expect(d.byCat?.values[0]).toBe(2600);
    expect(d.top[0]).toEqual({ label: 'Delta', value: 2000 });
  });
  it('says what is missing', () => {
    expect(analyse([['Name'], ['a'], ['b']])).toHaveProperty('error');
    expect(analyse([['a', 'b']])).toHaveProperty('error');
  });
  it('writes numbers short', () => {
    expect(compact(5550, true)).toBe('$5,550');
    expect(compact(2_345_678, true)).toBe('$2.35M');
    expect(compact(42, false, true)).toBe('42');
  });
  it('writes numbers the way the chosen language does', () => {
    useTable('fr', {});
    try {
      const loc = locale();
      expect(compact(5550, true)).toBe(`$${(5550).toLocaleString(loc)}`);
      expect(compact(5550, true)).not.toBe('$5,550');
      expect(compact(2_345_678, true)).toBe(`$${new Intl.NumberFormat(loc, { notation: 'compact', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(2_345_678)}`);
      expect(compact(2_345_678, true)).not.toMatch(/\dM$/);
    } finally { useTable('en', {}); }
  });
});
