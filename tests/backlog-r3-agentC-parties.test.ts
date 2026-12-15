// @vitest-environment happy-dom
// Backlog round 3 (agentC): who a document is from, to or between (ontology.ts partiesOf): the labels a name follows,
// labels with no colon, company endings, names with "&", "The", digits, titles and initials, and "between" clauses.
import { describe, it, expect } from 'vitest';
import { factsOf, sameName } from '../src/agent/ontology';
import type { Doc } from '../src/agent/find';

let n = 0;
const doc = (text: string): Doc => ({ path: `C:/p/${++n}/f.pdf`, name: 'f.pdf', units: [{ where: 'Page 1', page: 1, text }] });
const parties = (text: string) => factsOf(doc(text)).parties;
const inv = (s: string) => parties(`Invoice No. INV-1.\n${s}.\nTotal: $500.00.`);

describe('T61-6, T62-8, T74-23, T75-8, T76-16, T82-25, T83-25, T84-1: the labels a name follows', () => {
  it('reads a name after each label', () => {
    for (const label of ['issued by', 'sold by', 'de la part de', 'emisor', 'Pay to', 'Remit to', 'Payable to', 'Attention', 'Deliver to', 'Send to', 'Issued to', 'Invoice to',
      'To', 'Attn', 'Author', 'Prepared by', 'Buyer', 'Seller', 'Consignee', 'Recipient', 'Addressee', 'Payer', 'Beneficiary', 'Account holder', 'Remitter', 'Shipper',
      'Delivered to', 'Shipped to', 'Sent to', 'Addressed to', 'Mailed to', 'Insured', 'Policyholder', 'Claimant', 'Applicant', 'Borrower', 'Lender',
      'Signed by', 'Written by', 'Sent by', 'Approved by', 'Authorised by', 'Submitted by', 'Presented by', 'Delivered by', 'Paid by', 'Care of', 'C/o', 'FAO',
      'For', 'Member', 'Patient', 'Student', 'Guest', 'Owner', 'Manager', 'Director', 'Sender'])
      expect(inv(`${label}: John Smith`), label).toContain('John Smith');
  });
  it('reads "Dear John Smith," and "C/o John Smith" with no colon', () => {
    expect(parties('Dear John Smith,\nThank you for your order.')).toContain('John Smith');
    expect(inv('C/o John Smith')).toContain('John Smith');
  });
});

describe('T61-7: a label with no colon', () => {
  it('reads "From Acme Supplies", "Sold by Acme Supplies" and "Vendor Acme Supplies"', () => {
    expect(inv('From Acme Supplies')).toContain('Acme Supplies');
    expect(inv('Sold by Acme Supplies')).toContain('Acme Supplies');
    expect(inv('Vendor Acme Supplies')).toContain('Acme Supplies');
  });
  it('does not take ordinary words after "from" as a name', () => {
    expect(inv('Prices from last year apply')).toEqual([]);
  });
});

describe('T62-9, T80-11, T84-1: names with "&" or "and"', () => {
  it('keeps the whole name and records no tail', () => {
    expect(parties('Smith & Jones Ltd')).toEqual(['Smith & Jones Ltd']);
    expect(parties('Smith and Jones Ltd')).toEqual(['Smith and Jones Ltd']);
    expect(inv('From: Acme & Sons Ltd')).toEqual(['Acme & Sons Ltd']);
    expect(parties('John Smith & Co')).toEqual(['John Smith & Co']);
    expect(parties('Messrs Smith & Co')).toEqual(['Smith & Co']);
    expect(parties('M/s Smith & Co')).toEqual(['Smith & Co']);
  });
});

describe('T62-10, T76-18, T79-25, T84-1: company endings', () => {
  it('reads an ending in capitals', () => {
    expect(parties('ACME LTD')).toEqual(['ACME LTD']);
    expect(parties('Acme INC')).toEqual(['Acme INC']);
    expect(parties('Acme CORP')).toEqual(['Acme CORP']);
  });
  it('reads the endings of other countries, and charities and universities', () => {
    for (const e of ['AG', 'AB', 'AS', 'BV', 'NV', 'Oy', 'SA', 'Sdn Bhd', 'LP', 'PLLC', 'PC', 'SAS', 'SARL', 'Pty', 'Ltda', 'S.R.L.', 'S.p.A.', 'Trust', 'Foundation', 'University', 'Council', 'Charity'])
      expect(parties(`Acme ${e}`), e).toEqual([`Acme ${e}`]);
  });
  it('keeps a dotted ending whole after a label', () => {
    for (const e of ['S.A.', 'B.V.', 'N.V.', 'A.G.', 'S.A.R.L.', 'S.R.L.', 'K.K.', 'G.K.', 'Pte. Ltd.'])
      expect(parties(`Invoice. From: Acme ${e} Total: $500.00.`), e).toEqual([`Acme ${e}`]);
  });
  it('does not take capital words before a two-letter ending as a company', () => {
    expect(parties('PAID AS AGREED')).toEqual([]);
  });
  it('treats "Acme", "Acme S.A." and "The Acme Company" alike when matching names', () => {
    expect(sameName('Acme S.A.')).toBe('acme');
    expect(sameName('Acme Pte. Ltd.')).toBe('acme');
    expect(sameName('ACME LTD')).toBe('acme');
  });
});

describe('T63-11, T81-25, T84-1: names after "The", "Our" or "Invoice"', () => {
  it('keeps "The Coca-Cola Company" and finds a company after "Invoice." or "Our"', () => {
    expect(parties('The Coca-Cola Company')).toEqual(['The Coca-Cola Company']);
    expect(parties('Invoice. From: The Acme Company. Total: $500.00.')).toEqual(['The Acme Company']);
    expect(parties('Invoice. Acme Ltd. Total: $500.00.')).toEqual(['Acme Ltd']);
    expect(parties('Our Acme Ltd.')).toEqual(['Acme Ltd']);
  });
});

describe('T80-11, T82-25, T83-25: titles, initials, digits and notes', () => {
  it('reads titled and initialled names', () => {
    expect(inv('From: Dr. John Smith')).toEqual(['John Smith']);
    expect(inv('From: Mrs. Jane Smith')).toEqual(['Jane Smith']);
    expect(inv('From: A. B. Jones')).toEqual(['A. B. Jones']);
    expect(inv('From: J. R. R. Tolkien')).toEqual(['J. R. R. Tolkien']);
  });
  it('reads names that start with a digit', () => {
    expect(inv('From: 3M Ltd')).toEqual(['3M Ltd']);
    expect(inv('From: 8x8 Inc')).toEqual(['8x8 Inc']);
    expect(inv('From: 7-Eleven Inc')).toEqual(['7-Eleven Inc']);
  });
  it('leaves out a note in brackets and a c/o', () => {
    expect(inv('From: Acme Ltd (UK)')).toEqual(['Acme Ltd']);
    expect(inv('From: John Smith (CEO)')).toEqual(['John Smith']);
    expect(inv('From: John Smith (Accounts Dept)')).toEqual(['John Smith']);
    expect(inv('From: John Smith c/o Jane Smith')).toEqual(['John Smith', 'Jane Smith']);
  });
});

describe('T65-7: "between" with three parties', () => {
  it('reads each party', () => {
    expect(parties('This agreement is between Acme and Beta and Gamma.')).toEqual(['Acme', 'Beta', 'Gamma']);
    expect(parties('This agreement is between Acme, Beta and Gamma.')).toEqual(['Acme', 'Beta', 'Gamma']);
    expect(parties('This agreement is between Acme Ltd and Beta Corp and Gamma Inc.').sort()).toEqual(['Acme Ltd', 'Beta Corp', 'Gamma Inc']);
    expect(parties('This agreement is between Acme Ltd (the Supplier) and Jones Ltd (the Client).').sort()).toEqual(['Acme Ltd', 'Jones Ltd']);
  });
});
