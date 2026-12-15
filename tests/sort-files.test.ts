import { describe, it, expect } from 'vitest';
import { classify, learn, forgetCat, emptyLearned, factsOf, readDate, readAmount, wordsOf } from '../src/library/sort';

const f = (name: string, text = '', path = `C:/d/${name}`) => ({ path, name, text });

describe('categories', () => {
  it('by type first', () => {
    expect(classify(f('deck.pptx')).cat).toBe('slides');
    expect(classify(f('budget.xlsx')).cat).toBe('sheet');
    expect(classify(f('IMG_2041.jpg')).cat).toBe('picture');
    expect(classify(f('receipt-costco.jpg')).cat).toBe('receipt');
    expect(classify(f('book.epub')).cat).toBe('book');
    expect(classify({ ...f('novel.pdf', 'Copyright 2020. All rights reserved. ISBN 978-0-00-000000-0 Table of Contents Chapter 1'), pages: 240 }).cat).toBe('book');
    expect(classify(f('index.html', 'Invoice number 4 amount due $10')).cat).toBe('web');
    expect(classify(f('app.py')).cat).toBe('code');
    expect(classify(f('config.yaml')).cat).toBe('code');
  });
  it('by the words on the first pages', () => {
    expect(classify(f('ACME-0412.pdf', 'ACME Supplies Invoice Number 0412 Bill To Ann Lee Subtotal 1,100.00 HST 140.00 Total Due $1,240.00')).cat).toBe('invoice');
    expect(classify(f('scan.pdf', 'Thank you for your purchase Cashier 4 VISA **** 1234 Approved Total 23.10')).cat).toBe('receipt');
    expect(classify(f('nov.pdf', 'Account Summary Statement period Nov 1 - Nov 30 Opening balance 2,000.00 Closing balance 1,500.00')).cat).toBe('statement');
    expect(classify(f('lease.pdf', 'Residential Lease Agreement between the Landlord and the Tenant. Governing law Ontario. Effective date')).cat).toBe('contract');
    expect(classify(f('5g.pdf', 'Abstract We study latency. Keywords 5G. Introduction ... References doi:10.1109/x')).cat).toBe('paper');
    expect(classify(f('note.pdf', 'Dear Ms Lee, thank you for your letter. Kind regards, Bo')).cat).toBe('letter');
    expect(classify(f('cv.pdf', 'Curriculum Vitae Work Experience Education Skills')).cat).toBe('resume');
    expect(classify(f('router.pdf', 'User Guide Installation Troubleshooting Safety instructions')).cat).toBe('manual');
  });
  it('French and Spanish too', () => {
    expect(classify(f('f.pdf', 'FACTURE no 12 Montant total 120,00 €')).cat).toBe('invoice');
    expect(classify(f('c.pdf', 'Contrato entre las partes')).cat).toBe('contract');
  });
  it('text files by their words, else notes; nothing clear is other', () => {
    expect(classify(f('inv.txt', 'Invoice number 4 Amount due $10.00')).cat).toBe('invoice');
    expect(classify(f('todo.md', 'buy milk')).cat).toBe('notes');
    expect(classify(f('x.pdf', 'lorem ipsum')).cat).toBe('other');
  });
});

describe('learning from files moved by hand', () => {
  it("a category of one's own works the same, and can be forgotten", () => {
    let l = learn(emptyLearned(), f('a.pdf', 'tax slip T4 employer'), 'u_taxes');
    expect(classify(f('a.pdf', 'tax slip T4 employer'), l).cat).toBe('u_taxes');
    l = forgetCat(l, 'u_taxes');
    expect(classify(f('a.pdf', 'tax slip T4 employer'), l).cat).toBe('other');
  });
  it('a moved file stays; files like it follow', () => {
    const a = f('Hydro Ottawa Nov.pdf', 'Hydro Ottawa electricity usage kWh meter reading account'), b = f('Hydro Ottawa Oct.pdf', 'Hydro Ottawa electricity usage kWh meter reading', 'C:/d/b.pdf');
    expect(classify(a).cat).toBe('other');
    let l = learn(emptyLearned(), a, 'statement');
    expect(classify(a, l)).toMatchObject({ cat: 'statement', manual: true });
    l = learn(l, f('Hydro Ottawa Sep.pdf', 'Hydro Ottawa electricity usage kWh meter', 'C:/d/c.pdf'), 'statement');
    expect(classify(b, l).cat).toBe('statement');
  });
  it('words are the telling ones', () => { expect(wordsOf('Hydro Ottawa.pdf', 'the total page Hydro usage')).toEqual(expect.arrayContaining(['hydro', 'ottawa', 'usage'])); });
});

describe('facts', () => {
  it('the total after "total", its currency, the date, the sender', () => {
    expect(factsOf('ACME Supplies Inc. Invoice 0412 Date: 2026-11-30 Subtotal $1,100.00 Total Due $1,240.00')).toMatchObject({ amount: 1240, currency: '$', date: '2026-11-30', party: 'ACME Supplies Inc.' });
    expect(factsOf('Montant total 1.234,56 €').amount).toBe(1234.56);
    expect(factsOf('Pay $5.00 or $120.50 now').amount).toBe(120.5);
  });
  it('a title is not a sender', () => { expect(factsOf('Residential Lease Agreement between the Landlord').party).toBeUndefined(); });
  it('a due or end date', () => {
    expect(factsOf('Lease ... This lease expires on March 31, 2027.').due).toBe('2027-03-31');
    expect(factsOf('Payment due: 15/12/2026').due).toBe('2026-12-15');
  });
  it('dates written many ways', () => {
    expect(readDate('on 30/11/2026')).toBe('2026-11-30');
    expect(readDate('on 11/30/2026')).toBe('2026-11-30');
    expect(readDate('Nov 30, 2026')).toBe('2026-11-30');
    expect(readDate('30 novembre 2026')).toBe('2026-11-30');
    expect(readDate('no date')).toBeUndefined();
  });
  it('amounts written many ways', () => {
    expect(readAmount('1,234.56')).toBe(1234.56);
    expect(readAmount('1.234,56')).toBe(1234.56);
    expect(readAmount('1 234,56')).toBe(1234.56);
    expect(readAmount('12')).toBe(12);
    expect(readAmount('1,2,3')).toBeUndefined();
  });
});
