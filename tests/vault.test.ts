import { describe, it, expect } from 'vitest';
import { parseQuery, matches, comingUp, related, idsOf, amountsIn, isEmpty, type Doc } from '../src/library/vault';

const d = (o: Partial<Doc>): Doc => ({ path: o.name ?? 'x', name: 'x.pdf', text: '', cat: 'other', ...o });
const copyOf = (x: Doc): Doc => ({ ...x });
const acme1 = d({ name: 'ACME-0412.pdf', cat: 'invoice', party: 'ACME Supplies', amount: 1240, date: '2026-11-30', text: 'ACME Supplies Invoice Number 0412 Widgets $620.00 Bolts $480.00 Total $1,240.00' });
const acme2 = d({ name: 'ACME-0398.pdf', cat: 'invoice', party: 'ACME Supplies', amount: 380, date: '2025-10-30', text: 'Invoice Number 0398 Item $120.00 Total $380.00' });
const northline = d({ name: 'Northline.pdf', cat: 'invoice', party: 'Northline', amount: 96.1, date: '2026-11-18', due: '2099-01-01', text: 'Northline Invoice Amount due $96.10' });
const receipt = d({ name: 'paid.pdf', cat: 'receipt', party: 'ACME Supplies', amount: 1240, text: 'Payment received for invoice 0412 $1,240.00' });

describe('reading a search', () => {
  it('the example: every invoice from this company containing a charge above $500', () => {
    const q = parseQuery('Find every invoice from ACME containing a charge above $500');
    expect(q).toMatchObject({ cats: ['invoice'], from: 'ACME', anyMin: 500, words: [] });
    expect([acme1, acme2, northline, receipt].filter(x => matches(x, q))).toEqual([acme1]);
  });
  it('totals, years, dates and words', () => {
    expect(parseQuery('invoices over $1k in 2026')).toMatchObject({ cats: ['invoice'], min: 1000, after: '2026-01-01', before: '2026-12-31' });
    expect(parseQuery('receipts under 50 widgets')).toMatchObject({ cats: ['receipt'], max: 50, words: ['widgets'] });
    expect(parseQuery('contracts due soon')).toMatchObject({ cats: ['contract'], due: 'soon' });
    expect(parseQuery('"bill to" lease after Jan 1, 2026')).toMatchObject({ phrases: ['bill to'], cats: ['contract'], after: '2026-01-01' });
  });
  it('tags', () => {
    expect(parseQuery('cat:receipt from:ACME_Supplies amount>=100 any>50 before:2026-06 year:2025')).toMatchObject({ cats: ['receipt'], from: 'ACME Supplies', min: 100, anyMin: 50, after: '2025-01-01', before: '2025-12-31' });
    expect(parseQuery('total:<20')).toMatchObject({ max: 20 });
  });
  it('French and Spanish words for categories', () => { expect(parseQuery('factures de ACME').cats).toEqual(['invoice']); expect(parseQuery('contratos').cats).toEqual(['contract']); });
  it('the French and Spanish examples', () => {
    expect(parseQuery('factures de ACME plus de 500 $')).toMatchObject({ cats: ['invoice'], from: 'ACME', min: 500 });
    expect(parseQuery('facturas de ACME más de 500 $')).toMatchObject({ cats: ['invoice'], from: 'ACME', min: 500 });
  });
  it('empty', () => { expect(isEmpty(parseQuery('  the  '))).toBe(true); });
});

describe('matching', () => {
  it('total vs any amount', () => {
    expect(matches(acme2, parseQuery('over 300'))).toBe(true);
    expect(matches(acme2, parseQuery('charge above 300'))).toBe(true);
    expect(matches(acme2, parseQuery('item above 400'))).toBe(false);
  });
  it('dates and words', () => {
    expect(matches(acme1, parseQuery('in 2025'))).toBe(false);
    expect(matches(acme1, parseQuery('widgets'))).toBe(true);
    expect(matches(northline, parseQuery('due:any'))).toBe(true);
  });
  it('every amount with a currency', () => { expect(amountsIn('a $1,200.50 b €40 c 99 d CAD 7')).toEqual([1200.5, 40, 7]); });
});

describe('dates coming up and related files', () => {
  it('soonest first, within the window', () => {
    const soon = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), later = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
    expect(comingUp([{ due: later, n: 1 }, { due: '2099-01-01', n: 2 }, { due: soon, n: 3 }, { n: 4 }]).map(x => x.n)).toEqual([3, 1]);
  });
  it('the same sender, and files that mention a number', () => {
    expect(idsOf(acme1)).toContain('0412');
    /* the same files as new objects (the list is built again each time): never itself */
    const r = related(copyOf(acme1), [acme1, acme2, northline, receipt]);
    expect(r.sameFrom).toEqual([acme2]);
    expect(r.mentions).toEqual([receipt]);
  });
});
