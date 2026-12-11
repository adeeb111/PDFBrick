// @vitest-environment happy-dom
// Round-3 decisions: seasons, by the weather's months in the north (spring is March to May) (T78-5).
import { describe, it, expect } from 'vitest';
import { whenSaid } from '../src/agent/when';
import { askOf } from '../src/agent/ontology';
import type { Doc } from '../src/agent/find';

const now = new Date(2026, 11, 8);
const span = (q: string) => { const w = whenSaid(q, now); return w && [new Date(w.from).toDateString(), new Date(w.to).toDateString()]; };

describe('a season (T78-5)', () => {
  it.each([
    ['invoices from spring 2025', ['Sat Mar 01 2025', 'Sat May 31 2025']],
    ['invoices from summer 2025', ['Sun Jun 01 2025', 'Sun Aug 31 2025']],
    ['invoices from autumn 2025', ['Mon Sep 01 2025', 'Sun Nov 30 2025']],
    ['invoices from fall 2025', ['Mon Sep 01 2025', 'Sun Nov 30 2025']],
    ['invoices from winter 2025', ['Sun Dec 01 2024', 'Fri Feb 28 2025']],
    ['invoices from the summer', ['Mon Jun 01 2026', 'Mon Aug 31 2026']],
    ['invoices from this winter', ['Tue Dec 01 2026', 'Sun Feb 28 2027']],
    ['invoices from last winter', ['Mon Dec 01 2025', 'Sat Feb 28 2026']],
    ['invoices from last summer', ['Mon Jun 01 2026', 'Mon Aug 31 2026']],
  ])('%s', (q, want) => expect(span(q)).toEqual(want));
  it('a season word alone is not a time', () => {
    expect(whenSaid('did the price fall', now)).toBeNull();
    expect(whenSaid('the spring clean checklist', now)).toBeNull();
  });
  it('"all invoices from spring 2025" is a kind question with that time', () => {
    const docs: Doc[] = [{ path: 'C:/a/inv.pdf', name: 'inv.pdf', units: [{ where: 'Page 1', page: 1, text: 'Invoice INV-1. Date: April 2, 2025. Total: $100.00' }] }];
    const a = askOf('all invoices from spring 2025', docs, now);
    expect(a?.kind).toBe('invoice');
    expect(a?.span && new Date(a.span.from).getMonth()).toBe(2);
  });
});
