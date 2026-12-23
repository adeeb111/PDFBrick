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
  it('a running balance is not added up, in any language and either order; what customers owe is', () => {
    const lines: [string, number, number][] = [['Rent', 900, 0], ['Pay', 0, 3200], ['Power', 80.5, 0], ['Food', 64.2, 0], ['Pay', 0, 3200], ['Rent', 900, 0]]; let b = 1000;
    const rows = lines.map(([d, o, i], k) => { b += i - o; return [`2026-0${1 + (k >> 1)}-1${k}`, d, o ? o.toFixed(2) : '', i ? i.toFixed(2) : '', b.toFixed(2)]; });
    for (const r of [rows, [...rows].reverse()]) {
      const d = analyse([['Date', 'Libell\u00e9', 'D\u00e9bit', 'Cr\u00e9dit', 'Solde'], ...r]); if ('error' in d) throw new Error(d.error);
      expect(d.kpis.filter(k => !k.count).map(k => k.value)).toEqual(expect.arrayContaining([1944.7, 6400])); expect(d.kpis.some(k => /solde/i.test(k.label))).toBe(false); expect(d.top[0].label).toBe('Rent');
    }
    /* sales beside their change run the same way, and are what is added up */
    const s = analyse([['Month', 'Sales', 'Change'], ...[100, 120, 90, 150, 170, 160].map((v, i, a) => [`2026-0${i + 1}`, String(v), i ? String(v - a[i - 1]) : ''])]); if ('error' in s) throw new Error(s.error); expect(s.kpis[0].value).toBe(790);
    const owed = analyse([['Customer', 'Orders', 'Balance'], ['A', '2', '100'], ['B', '3', '250'], ['C', '1', '90'], ['D', '4', '300']]); if ('error' in owed) throw new Error(owed.error); expect(owed.kpis[0].value).toBe(740);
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
