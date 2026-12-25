// What a scanned paper says about itself (src/scan/facts.ts): the papers here are made up.
import { describe, it, expect } from 'vitest';
import { linesOf, scanFacts, scanName, senderOf, dueOf, type Line } from '../src/scan/facts';

const L = (...rows: [number, string][]): Line[] => rows.map(([h, text], i) => ({ h, text, y: i * 30 }));
const day = '2026-12-25', kind = (k: string) => k[0].toUpperCase() + k.slice(1);

describe('facts of a scan', () => {
  it('a letter: the sender is the name that comes back, not the headline nor the person written to', () => {
    const f = scanFacts(L([30, 'Pay less. Keep more.'], [10, 'Dear Sample Person,'], [10, 'Move other balances to your Northwind account by'], [10, 'January 22, 2027 and lock in a low rate.'], [10, 'With a $10,000 balance you could keep $1,427.'],
      [18, 'Northwind.'], [10, 'Sample Person'], [10, 'PAY TO THE ORDER OF'], [10, 'MEMO'], [10, 'SIGNATURE'], [18, 'Northwind.'], [10, 'Sample Person'], [10, 'MEMO'], [10, 'SIGNATURE'], [18, 'Northwind.']), day);
    expect(f).toMatchObject({ from: 'Northwind', kind: 'letter', due: '2027-01-22' });
    /* (an example in a letter is not a total) */
    expect(f.amount).toBeUndefined();
    expect(scanName(f, day, kind)).toBe('Northwind letter 2026-12-25');
  });
  it('a receipt and a bill', () => {
    const r = scanFacts(L([24, 'GREENLEAF MARKET'], [10, 'Receipt No. 88213'], [10, 'Date: 2026-12-24'], [10, 'Bread 3.99'], [12, 'Total $16.13'], [10, 'Thank you for shopping']), day);
    expect(r).toMatchObject({ from: 'Greenleaf Market', kind: 'receipt', amount: 16.13, date: '2026-12-24' });
    expect(scanName(r, day, kind)).toBe('Greenleaf Market receipt 2026-12-24');
    const b = scanFacts(L([24, 'Harbour Power Inc.'], [10, 'Invoice No. 20418'], [10, 'Invoice date: December 10, 2026'], [12, 'Amount due $135.20'], [10, 'Due date: January 9, 2027']), day);
    expect(b).toMatchObject({ kind: 'invoice', amount: 135.2, due: '2027-01-09', date: '2026-12-10' });
    expect(scanName(b, day, kind)).toBe('Harbour Power invoice 2026-12-10');
  });
  it('says nothing it does not know', () => {
    const f = scanFacts(L([10, 'milk eggs bread'], [10, 'call the garage']), day);
    expect(f).toEqual({}); expect(scanName(f, day, kind)).toBeNull();
    expect(senderOf(L([10, 'Total'], [10, 'Total'], [10, 'Total'], [10, 'Total']))).toBeUndefined();
  });
  it('a day gone by is not one to come', () => {
    expect(dueOf('Pay by January 3, 2026. Offer ends March 1, 2027.', day)).toBe('2027-03-01');
    expect(dueOf('Printed on March 1, 2027.', day)).toBeUndefined();
  });
  it('columns side by side stay apart', () => {
    const w = (s: string, x: number, y: number) => ({ s, x, y, w: s.length * 6, h: 10 });
    expect(linesOf([w('Dear', 10, 10), w('Ann', 40, 10), w('5.24%', 300, 11), w('Next', 10, 30)]).map(l => l.text)).toEqual(['Dear Ann', '5.24%', 'Next']);
  });
});
