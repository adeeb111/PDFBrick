// @vitest-environment happy-dom
// Round-3 backlog: comparisons in Ask (src/agent/compare.ts and its use in chat.ts).
import { describe, expect, it } from 'vitest';
import { compare, sidesOf } from '../src/agent/compare';
import { respond } from '../src/agent/chat';
import type { Doc } from '../src/agent/find';

const now = new Date(2026, 11, 8);
const doc = (name: string, text: string): Doc => ({ path: `C:/x/${name}`, name, modified: now.getTime(), units: [{ where: 'Page 1', page: 1, text }] });
const D = [doc('c1.pdf', 'Contract between Acme Ltd and Us. Date: December 1, 2026. Total: $1,000.00'), doc('c2.pdf', 'Contract between Globex Ltd and Us. Date: November 3, 2026. Total: $500.00'),
  doc('i1.pdf', 'Invoice INV-1. From: Initech. Date: November 4, 2026. Amount due: $9,000.00'), doc('i2.pdf', 'Invoice INV-2. From: Acme. Date: December 4, 2026. Amount due: $2,000.00'),
  doc('rent.txt', 'The monthly rent is $1,450.')];

describe('the sides of a comparison', () => {
  it('a kind Ask tells files apart by is carried to the other side (T65-13)', () => {
    expect(sidesOf('compare December contracts with November')).toEqual(['December contracts', 'November contracts']);
    /* the November side is no longer every November file with a total (the invoice's $9,000 with the contract's $500) */
    const c = compare('compare December contracts with November', D, now);
    expect(c === null || c.right.total === 500).toBe(true);
  });
  it('"how do X compare to Y" (T65-14)', () => expect(compare('how do December invoices compare to November invoices', D, now)).toMatchObject({ left: { total: 2000 }, right: { total: 9000 } }));
  it('a month\'s full stop does not end the sentence (T69-2)', () => expect(compare('Compare Dec. invoices with November', D, now)).toMatchObject({ left: { total: 2000 }, right: { total: 9000 } }));
  it('"with" parts the sides before "and" (T72-14)', () => expect(sidesOf('compare sales and marketing with engineering')).toEqual(['sales and marketing', 'engineering']));
  it('a file in another currency is told apart from a file with no total (T66-12)', () => {
    const c = compare('compare December invoices with November', [...D, doc('eu.pdf', 'Invoice INV-7. From: Euro GmbH. Invoice date: November 9, 2026. Amount due: €5,000.00')], now)!;
    expect([c.right.total, c.right.without, c.right.other]).toEqual([9000, 1, 1]);
  });
});

describe('a second question after a comparison (T68-28)', () => {
  it('is answered too', async () => {
    const r = await respond('Compare December invoices with November? What is the rent?', { docs: async () => D.slice(2), attached: [], model: false, now });
    expect(r.kind).toBe('multi');
    expect(JSON.stringify(r)).toContain('1,450');
  });
});
