// @vitest-environment happy-dom
// Backlog round 3 (agentC): the questions Ask answers from the files' facts (ontology.ts askOf, planOf, filterBy):
// amounts asked for, words that ask, kinds, sums, payment status, what ends or is due, and which company is meant.
import { describe, it, expect } from 'vitest';
import { askOf, filterBy, planOf, runPlan, kindOf, amountsIn } from '../src/agent/ontology';
import type { Doc } from '../src/agent/find';

const doc = (path: string, text: string, modified?: number): Doc => ({ path, name: path.split('/').pop()!, modified, units: [{ where: 'Page 1', page: 1, text }] });
const DOCS: Doc[] = [
  doc('C:/q/sup-1.pdf', 'Acme Supplies Ltd. Invoice INV-11. Date: March 4, 2026. Total: $100.00'),
  doc('C:/q/sup-2.pdf', 'Acme Supplies Ltd. Invoice INV-12. Date: March 20, 2026. Total: $600.00 Balance due: $600.00 Due date: April 3, 2026'),
  doc('C:/q/sup-3.pdf', 'Acme Supplies Ltd. Invoice INV-13. Date: November 2, 2026. Total: $5,000.00 Paid in full.'),
  doc('C:/q/log-1.pdf', 'Acme Logistics Ltd. Invoice INV-90. Date: March 9, 2026. Total: $750.00'),
  doc('C:/q/lease.pdf', 'This Lease Agreement is made between Harbour Properties Inc. and Northwind Traders. The parties agree. Governing law: Ontario. This agreement terminates on June 30, 2026. In witness whereof.'),
  doc('C:/q/plan.xlsx', 'Budget 2026, Q1 Q2 Q3 Q4'),
  doc('C:/q/deck.pptx', 'Quarterly review'),
];
const now = new Date(2026, 11, 7);
const ask = (q: string) => askOf(q, DOCS, now);
const names = (q: string) => { const a = ask(q); return a && filterBy(a, DOCS).map(r => r.d.name); };

describe('amounts asked for (T53-4, T57-6, T60-2, T63-7, T77-2, T76-14, T78-3, T60-5, T70-1, T70-2, T61-14, T65-6)', () => {
  it('reads signs, brackets and other groupings', () => {
    expect(amountsIn('invoices over -$500').over).toBe(-500);
    expect(amountsIn('invoices over ($500)').over).toBe(-500);
    expect(amountsIn('invoices under -$500').under).toBe(-500);
    expect(amountsIn('invoices over 500-').over).toBe(-500);
    expect(amountsIn('invoices over 1.234,56').over).toBe(1234.56);
    expect(amountsIn("invoices over 1'234.56").over).toBe(1234.56);
    expect(amountsIn('invoices over $1 234').over).toBe(1234);
  });
  it('reads M, million and thousand', () => {
    expect(amountsIn('over $5M').over).toBe(5_000_000);
    expect(amountsIn('over $1.5m').over).toBe(1_500_000);
    expect(amountsIn('over 500 thousand').over).toBe(500_000);
    expect(amountsIn('under 2 million').under).toBe(2_000_000);
    expect(amountsIn('over $5k').over).toBe(5000);
  });
  it('reads a range', () => {
    expect(names('invoices from Acme Supplies between $500 and $1000')).toEqual(['sup-2.pdf']);
    expect(names('invoices between $500 and $1000')).toEqual(['sup-2.pdf', 'log-1.pdf']);
    expect(amountsIn('invoices between 2025 and 2026').over).toBeUndefined();
  });
  it('reads every currency before the figure', () => {
    for (const c of ['₩', '₽', '₺', '₴', '₱', '₫', '₪', '₸', '₾', '₼', '₡', '₲', '₵', '₦', '₨', '៛', '₮', '₭', '฿', '₿', '₤', '₣', '₧', 'ƒ', '¥', 'US$', 'R$', 'NZ$', 'HK$', 'A$', 'CA$', 'JPY ', 'AUD ']) {
      const a = ask(`invoices from Acme Supplies over ${c}500`);
      expect(a?.over, c).toBe(500);
    }
  });
  it('takes a currency said after the amount as part of it', () => {
    for (const w of ['rupees', 'yen', 'pounds', 'francs', 'INR', 'JPY', 'AUD', 'dollars', 'USD']) expect(ask(`invoices from Acme Supplies over 500 ${w}`)?.over, w).toBe(500);
  });
});

describe('words that ask (T59-1, T63-4, T63-13, T61-5, T62-1, T76-19)', () => {
  it('lists by kind with plural time words, today and yesterday', () => {
    for (const q of ['invoices from the last 30 days', 'invoices from the last 2 months', 'invoices from the last 2 weeks', 'invoices from the last 2 years', 'invoices from yesterday', 'invoices from today', 'invoices from the last 365 days']) expect(ask(q)?.kind, q).toBe('invoice');
  });
  it('lists by kind with question and polite words', () => {
    for (const q of ['please list the invoices', 'can you show me the invoices', 'could you list the invoices', 'invoices during March', 'invoices from the past month', 'whats the invoices']) expect(ask(q)?.kind, q).toBe('invoice');
    expect(ask('the invoices and the contracts')).toBeNull();
    expect(ask('the server migration report')).toBeNull();
  });
  it('knows "ones"', () => {
    expect(ask('all the ones from Acme Supplies')?.party).toBe('Acme Supplies Ltd');
    expect(ask('how much the november ones invoices')?.sum).toBe(true);
  });
  it('takes "dated", "signed", "issued" and the like with a time', () => {
    for (const q of ['invoices dated March 4, 2026', 'invoices dated 4 March 2026', 'contracts dated March 2026', 'contracts signed in March', 'invoices issued in March', 'invoices received in March', 'letters sent in March', 'reports created in March', 'contracts submitted in March', 'invoices posted in March', 'invoices mailed in March']) expect(ask(q)?.span, q).toBeTruthy();
    expect(ask('signed contracts')).toBeNull();
  });
});

describe('payment status asked as a list (T61-1)', () => {
  it('unpaid, outstanding, pending and overdue', () => {
    expect(names('unpaid invoices from Acme Supplies')).toEqual(['sup-2.pdf']);
    expect(names('invoices from Acme Supplies that are outstanding')).toEqual(['sup-2.pdf']);
    expect(names('pending invoices from Acme Supplies')).toEqual(['sup-2.pdf']);
    expect(names('overdue invoices from Acme Supplies')).toEqual(['sup-2.pdf']);
    expect(names('unpaid invoices')).toEqual(['sup-2.pdf']);
  });
  it('settled and closed', () => {
    expect(names('settled invoices from Acme Supplies')).toEqual(['sup-3.pdf']);
    expect(names('closed invoices from Acme Supplies')).toEqual(['sup-3.pdf']);
  });
  it('a sum of what is outstanding is still a sum of what is owed', () => {
    expect(ask('how much is outstanding for Acme Supplies')).toMatchObject({ sum: true, owed: true, status: undefined });
  });
});

describe('what ends or comes due (T60-1, T76-19)', () => {
  it('plans the due list without "which"', () => {
    for (const q of ['contracts that end this year', 'contracts ending this year', 'contracts expiring this year', 'contracts that expired this year', 'contracts terminated this year', 'contracts up for renewal this year']) {
      const p = planOf(q, DOCS, now);
      expect(p?.op, q).toBe('due');
      expect(runPlan(p!, DOCS).map(r => r.label), q).toEqual(['lease.pdf']);
    }
  });
  it('is not "the end of March"', () => {
    expect(planOf('invoices from the end of March', DOCS, now)).toBeNull();
  });
});

describe('kinds (T60-11, T62-19, T62-11)', () => {
  it('lists expenses, payments, costs and purchases as the files with a total', () => {
    for (const q of ['all expenses from Acme Supplies', 'all payments from Acme Supplies', 'all purchases from Acme Supplies']) expect(names(q), q).toEqual(['sup-1.pdf', 'sup-2.pdf', 'sup-3.pdf']);
    expect(ask('all purchase orders from Acme Supplies')).toBeNull();
  });
  it('lists spreadsheets and slides', () => {
    expect(names('all spreadsheets')).toEqual(['plan.xlsx']);
    expect(names('show me the workbooks')).toEqual(['plan.xlsx']);
    expect(names('all slides')).toEqual(['deck.pptx']);
  });
  it('takes one heading word as the kind', () => {
    expect(kindOf(doc('C:/q/inv.pdf', 'INVOICE\nFrom: Acme Ltd\nTotal: $100.00\nDate: March 4, 2026\n'))).toBe('invoice');
    expect(kindOf(doc('C:/q/r.pdf', 'Receipt\nThanks'))).toBe('receipt');
    expect(kindOf(doc('C:/q/n.pdf', 'Notes from the meeting about the invoice'))).toBe('other');
  });
});

describe('sums (T68-20, T74-8, T75-12, T77-1, T78-16, T79-11, T81-1)', () => {
  it('reads each wording as a sum', () => {
    for (const q of ['what did Acme Supplies charge us', 'what did Acme Supplies bill us', 'what did Acme Supplies cost', 'what is the value of the Acme Supplies invoices', 'what fees did Acme Supplies charge', 'what is due for Acme Supplies', 'what is owing to Acme Supplies', 'what did Acme Supplies invoices come to altogether', 'Acme Supplies invoices combined', 'what did Acme Supplies invoices come to', 'tally the Acme Supplies invoices', 'calculate the Acme Supplies invoices', 'work out the Acme Supplies invoices', 'tot up the Acme Supplies invoices', 'add the Acme Supplies invoices', 'figure out the Acme Supplies invoices']) expect(ask(q)?.sum, q).toBe(true);
    expect(ask('what is due for Acme Supplies')?.owed).toBe(true);
  });
  it('counts with "count up" and "count"', () => {
    expect(planOf('count up the invoices', DOCS, now)?.op).toBe('count');
    expect(planOf('count the invoices', DOCS, now)?.op).toBe('count');
  });
});

describe('which company is meant (T63-1, T63-3)', () => {
  it('takes the whole name said over a longer one that shares its first word', () => {
    expect(ask('invoices from Acme Supplies')?.party).toBe('Acme Supplies Ltd');
    expect(ask('invoices from Acme Logistics')?.party).toBe('Acme Logistics Ltd');
  });
  it('lists only that company\'s files, and every Acme for "Acme" alone', () => {
    expect(names('invoices from Acme Logistics')).toEqual(['log-1.pdf']);
    expect(names('invoices from Acme Supplies')).toEqual(['sup-1.pdf', 'sup-2.pdf', 'sup-3.pdf']);
    expect(names('invoices from Acme')).toEqual(['sup-1.pdf', 'sup-2.pdf', 'sup-3.pdf', 'log-1.pdf']);
  });
});
