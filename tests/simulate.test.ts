import { describe, it, expect } from 'vitest';
import { model, simulate, formatLike, mentions, asFormulas } from '../src/inspect/simulate';

const invoice = [
  ['Item', 'Qty', 'Price', 'Amount'],
  ['Cable', '2', '$10.00', '$20.00'],
  ['Router', '1', '$1,200.00', '$1,200.00'],
  ['Subtotal', '', '', '$1,220.00'],
  ['Shipping', '', '', '$30.00'],
  ['Total', '', '', '$1,250.00'],
];

describe('the simulator', () => {
  it('reads how a table works', () => {
    const m = model(invoice);
    expect(m.start).toBe(1);
    expect(m.products).toEqual([{ c: 3, a: 1, b: 2 }]);
    expect(m.totals.map(t => [t.r, t.cols.get(3)])).toEqual([[3, 'since'], [5, 'every']]);
  });
  it('carries a change through the line and every total, written as the table writes numbers', () => {
    const r = simulate(invoice, new Map([['1,1', '5']]));
    expect(r.rows[1][3]).toBe('$50.00');
    expect(r.rows[3][3]).toBe('$1,250.00');
    expect(r.rows[5][3]).toBe('$1,280.00');
    expect(r.changed.map(c => c.why)).toEqual(['edit', 'line', 'total', 'total']);
  });
  it('leaves a typed-over total as typed', () => {
    const r = simulate(invoice, new Map([['1,1', '5'], ['3,3', '$999.00']]));
    expect(r.rows[3][3]).toBe('$999.00');
  });
  it('handles section totals and a grand total of them', () => {
    const t = [['Region', 'Q1'], ['North', '100'], ['South', '50'], ['Subtotal', '150'], ['East', '20'], ['Subtotal', '20'], ['Grand total', '170']];
    const r = simulate(t, new Map([['4,1', '25']]));
    expect(r.rows[5][1]).toBe('25'); expect(r.rows[6][1]).toBe('175');
  });
  it('writes numbers like their cell', () => {
    expect(formatLike(1234.5, '€ 1.000,00')).toBe('€ 1.234,50');
    expect(formatLike(-1234.5, '(1,000.00)')).toBe('(1,234.50)');
    expect(formatLike(2.46e6, '2.5M')).toBe('2.5M');
    expect(formatLike(1234, '1000')).toBe('1234');
  });
  it('keeps the cell’s digits, grouping and sign (tester round)', () => {
    /* Arabic and Bengali digits stayed ASCII, and Arabic separators came out as "3,456.78٬٤٥٦٫٧٨" */
    expect(formatLike(3456.78, '٣٬٤٥٦٫٧٨')).toBe('٣٬٤٥٦٫٧٨');
    expect(formatLike(3000, '১,২৩৪')).toBe('৩,০০০');
    /* a minus after the number made every result negative ("5-" for 5) */
    expect(formatLike(5, '1,234-')).toBe('5');
    expect(formatLike(-5, '1,234-')).toBe('5-');
    expect(formatLike(-7, '−1,234')).toBe('−7');
    /* South Asian grouping, and no "-$0.00" for a value that rounds to nothing */
    expect(formatLike(100000, '₹1,23,45,678.00')).toBe('₹1,00,000.00');
    expect(formatLike(-0.001, '$0.00')).toBe('$0.00');
    const r = simulate([['Item', 'Amount'], ['A', '১০০'], ['B', '২০০'], ['মোট', '৩০০']], new Map([['1,1', '১৫০']]));
    expect(r.rows[3][1]).toBe('৩৫০');
  });
  it('finds the old totals said elsewhere in the document', () => {
    const r = simulate(invoice, new Map([['1,1', '5']]));
    const m = mentions([{ paras: [{ text: 'Please pay $1,250.00 by Friday.' }, { text: 'Ref $11,250.00' }] }], r.changed);
    expect(m).toEqual([{ page: 1, was: '$1,250.00', now: '$1,280.00', text: 'Please pay $1,250.00 by Friday.' }]);
  });
  it('turns the table into working formulas for Sheets', () => {
    const f = asFormulas(invoice);
    expect(f[1][3]).toBe('=B2*C2');
    expect(f[3][3]).toBe('=SUM(D2:D3)');
    expect(f[5][3]).toBe('=SUM(D2:D3,D5:D5)');
    expect(f[2][2]).toBe('1200');
    expect(f[4][3]).toBe('30');
  });
});
