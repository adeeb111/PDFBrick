// Round-3 backlog: Your files' facts (sort.ts) and the amounts they share with the Vault (money.ts).
import { describe, it, expect } from 'vitest';
import { factsOf, readDate, readAmount, classify } from '../src/library/sort';
/* ("1.234" is read by this PC's decimal mark, T57-5: set to a comma here) */
import { setDecimalMark } from '../src/library/number-style';

const f = (name: string, text = '') => ({ path: `C:/d/${name}`, name, text });

describe('amounts written many ways (T46-2, T51-3, T56-1)', () => {
  it('apostrophe grouping, as in Switzerland', () => {
    expect(readAmount("1'234.56")).toBe(1234.56);
    expect(factsOf("Total: €1'234.56")).toMatchObject({ amount: 1234.56, currency: '€' });
    expect(factsOf("Paid €1'234.56 for services").amount).toBe(1234.56);
  });
  it('a negative total stays negative', () => {
    expect(readAmount('-1,234.56')).toBe(-1234.56);
    expect(readAmount('(1,234.56)')).toBe(-1234.56);
    expect(readAmount('1,234.56-')).toBe(-1234.56);
    expect(factsOf('Total: -1,234.56').amount).toBe(-1234.56);
    expect(factsOf('Total: -$1,234.56')).toMatchObject({ amount: -1234.56, currency: '$' });
    expect(factsOf('Total: 1,234.56-').amount).toBe(-1234.56);
    expect(factsOf('Total: (1,234.56)').amount).toBe(-1234.56);
    /* a dash between the label and the amount is not a sign */
    expect(factsOf('Total - $50.00').amount).toBe(50);
  });
  it('an ungrouped amount of 1,000 or more is read whole', () => {
    expect(factsOf('Total: $1234.56').amount).toBe(1234.56);
    expect(factsOf('Total: $12345.67').amount).toBe(12345.67);
    expect(factsOf('Total: $1000.00').amount).toBe(1000);
    expect(factsOf('Paid $1234567.89 in full').amount).toBe(1234567.89);
    expect(factsOf('Total: $1,234.567').amount).toBe(1234.567);
    expect(factsOf('Total: $999.99').amount).toBe(999.99);
  });
  it('Indian grouping', () => { expect(readAmount('1,23,456.78')).toBe(123456.78); expect(factsOf('Total: ₹1,23,456.78').amount).toBe(123456.78); });
  it('still refuses what is not a number', () => { expect(readAmount('1,2,3')).toBeUndefined(); setDecimalMark(','); expect(readAmount('1.234')).toBe(1234); setDecimalMark(); });
});

describe('the total and its currency (T59-9, T60-3, T60-10, T65-11, T75-1)', () => {
  it('a currency after the number, or as a code', () => {
    expect(factsOf('Total 1,234.56 EUR')).toMatchObject({ amount: 1234.56, currency: 'EUR' });
    expect(factsOf('Total: USD 1,234.56')).toMatchObject({ amount: 1234.56, currency: 'USD' });
    expect(factsOf('Total: GBP 500.00')).toMatchObject({ amount: 500, currency: 'GBP' });
    expect(factsOf('Charge usd 1,234.56')).toMatchObject({ amount: 1234.56, currency: 'usd' });
    expect(factsOf('Charge eur 500').amount).toBe(500);
    expect(factsOf('Charge CHF 1’234.50').amount).toBe(1234.5);
  });
  it('the most telling label wins, not the last', () => {
    expect(factsOf('INVOICE\nGrand total: $1,234.56\nThank you.\nTotal: $50.00\n').amount).toBe(1234.56);
    expect(factsOf('Total: $50.00 then Grand total: $1,234.56').amount).toBe(1234.56);
    expect(factsOf('Subtotal $1,100.00 Total Due $1,240.00').amount).toBe(1240);
  });
  it('a count is not a total', () => {
    for (const w of ['words', 'files', 'characters', 'entries', 'lines']) expect(factsOf(`Total ${w}: 1,234`).amount).toBeUndefined();
  });
  it('a date after a total label is not the amount', () => {
    for (const l of ['Total', 'Grand total', 'Invoice total', 'Total amount', 'Balance due', 'Amount due', 'Total due']) expect(factsOf(`${l}: March 4, 2026`).amount).toBeUndefined();
    expect(factsOf('Total: 4 March 2026').amount).toBeUndefined();
    expect(factsOf('Total: $500.00').amount).toBe(500);
  });
});

describe('dates written many ways (T57-1, T57-2, T58-3, T59-4, T59-5, T59-6, T60-9, T61-16, T63-19, T64-4, T64-5, T65-10, T69-10)', () => {
  const dmy = (s: string) => readDate(s, 'dmy');
  it('month names in German, Italian, Portuguese, Dutch, Polish, Swedish and Danish', () => {
    const cases: [string, string][] = [
      ['15 Oktober 2026', '10'], ['15 Dezember 2026', '12'], ['15 März 2026', '03'],
      ['15 gennaio 2026', '01'], ['15 maggio 2026', '05'], ['15 giugno 2026', '06'], ['15 luglio 2026', '07'], ['15 settembre 2026', '09'], ['15 ottobre 2026', '10'],
      ['15 fevereiro 2026', '02'], ['15 março 2026', '03'], ['15 setembro 2026', '09'], ['15 outubro 2026', '10'], ['15 dezembro 2026', '12'],
      ['15 maart 2026', '03'], ['15 mei 2026', '05'], ['15 oktober 2026', '10'],
      ['15 stycznia 2026', '01'], ['15 lutego 2026', '02'], ['15 kwietnia 2026', '04'], ['15 maja 2026', '05'], ['15 czerwca 2026', '06'], ['15 lipca 2026', '07'], ['15 sierpnia 2026', '08'], ['15 września 2026', '09'], ['15 października 2026', '10'], ['15 listopada 2026', '11'], ['15 grudnia 2026', '12'],
      ['15 maj 2026', '05'], ['maj 15, 2026', '05'],
    ];
    for (const [s, m] of cases) expect(dmy(s), s).toBe(`2026-${m}-15`);
    expect(dmy('30 novembre 2026')).toBe('2026-11-30');
  });
  it('a dot after the day, ordinal words, hyphens and the year first', () => {
    for (const s of ['15. January 2026', 'March 15. 2026', '15th of March 2026', 'the 15th of March 2026', 'March the 15th, 2026', 'March 15th of 2026', 'March 15 of 2026', '15-Mar-2026', 'Mar-15-2026', '2026 March 15', '2026 Mar 15']) {
      expect(dmy(s), s).toMatch(/^2026-0[13]-15$/);
    }
    expect(dmy('3. März 2026')).toBe('2026-03-03');
  });
  it('a time after an ISO date', () => {
    expect(dmy('Created: 2026-03-04T10:00:00')).toBe('2026-03-04');
    expect(dmy('Date: 2026-03-04T00:00:00.000Z')).toBe('2026-03-04');
  });
  it('a two-digit year', () => {
    expect(dmy('03/04/26')).toBe('2026-04-03');
    expect(readDate('3/4/26', 'mdy')).toBe('2026-03-04');
    expect(dmy("Mar 4, '26")).toBe('2026-03-04');
    expect(dmy('Mar 4, 26')).toBe('2026-03-04');
  });
  it('a month and year with no day is its first day, after any whole date', () => {
    expect(dmy('Statement — March 2026')).toBe('2026-03-01');
    expect(dmy('April 2026 statement')).toBe('2026-04-01');
    expect(dmy('Statement for March 2026, issued 4 April 2026')).toBe('2026-04-04');
    expect(dmy('carried out 2026 plans')).toBeUndefined();
  });
});

describe('due, end and expiry dates (T58-6, T58-7, T58-8, T62-18, T63-12, T68-27, T72-15, T73-6, T74-7, T75-7, T76-15)', () => {
  const due = (s: string) => factsOf(s).due;
  it('every label', () => {
    for (const l of ['Due on', 'Terminates on', 'Due:', 'Due', 'Payable by', 'Pay by', 'Deadline:', 'Date due:', 'Payment deadline:', 'Expiry:', 'Valid:', 'Expiration:', 'Renewal:', 'Maturity date:', 'Settlement date:', 'Termination date:', 'Balance due:', 'Amount due:', 'Total due:', 'Term end:', 'Maturity:', 'Settlement:', 'Termination:', 'Closing date:', 'Completion date:', 'Redemption date:', 'Expiration date:', 'Vence:', 'Renewal date:', 'Valid through']) {
      expect(due(`${l} March 4, 2026`), l).toBe('2026-03-04');
    }
  });
  it('the French échéance', () => {
    expect(due('Échéance : 4 mars 2026')).toBe('2026-03-04');
    expect(due("l'échéance est le 4 mars 2026")).toBe('2026-03-04');
    expect(due('Date d’échéance : 4 mars 2026')).toBe('2026-03-04');
  });
  it('a bare label needs the date right after it', () => { expect(due('Delayed due to the storm of March 4, 2026')).toBeUndefined(); });
});

describe('who a document is from (T60-4, T63-9, T63-10, T65-9, T74-24, T75-9, T75-10, T72-15, T73-6, T74-7, T76-15)', () => {
  const party = (s: string) => factsOf(s).party;
  it('a capitalised label', () => {
    expect(party('INVOICE\nFrom: Acme Ltd\nTotal: $100.00')).toBe('Acme Ltd');
    expect(party('INVOICE\nVendor: Acme Ltd')).toBe('Acme Ltd');
    expect(party('INVOICE\nFROM: ACME LTD')).toBe('ACME LTD');
  });
  it('a company name with a title word, "&", "and" or a lowercase word in it', () => {
    expect(party('from: Acme Contract Services Ltd')).toBe('Acme Contract Services Ltd');
    expect(party('from: Acme Lease Corporation')).toBe('Acme Lease Corporation');
    expect(party('Acme Report Group Ltd\nAnnual figures')).toBe('Acme Report Group Ltd');
    expect(party('from: Smith & Jones Ltd')).toBe('Smith & Jones Ltd');
    expect(party('from: Smith and Jones Ltd')).toBe('Smith and Jones Ltd');
    expect(party('from: Acme supplies Ltd')).toBe('Acme supplies Ltd');
    expect(party('Acme supplies Ltd\nInvoice 4')).toBe('Acme supplies Ltd');
    expect(party('Residential Lease Agreement between the Landlord')).toBeUndefined();
  });
  it('a document word or a label is not the sender', () => {
    for (const s of ['Order No. O-111. Total $80.', 'Quote No. Q-456.', 'Claim No. C-789.', 'Delivery No. D-1.', 'Ticket No. T-1.', 'Booking No. B-1.', 'Memo No. M-1.',
      'Client: John Smith. Total $500.', 'Ship to: John Smith.', 'Sold to: John Smith.', 'Billed to: John Smith.',
      'Due date: March 4, 2026', 'Payment due: March 4, 2026', 'Valid until March 4, 2026', 'Expiry date: March 4, 2026', 'Expiry: March 4, 2026', 'Valid: March 4, 2026', 'Renewal: March 4, 2026', 'Term end: March 4, 2026', 'Grand total: March 4, 2026']) {
      expect(party(s), s).toBeUndefined();
    }
    expect(party('ACME Supplies Inc. Invoice 0412 Date: 2026-11-30 Total Due $1,240.00')).toBe('ACME Supplies Inc.');
  });
});

describe('kinds of file (T65-12, T65-22)', () => {
  it('older and other slides and spreadsheets', () => {
    for (const n of ['deck.ppt', 'deck.odp', 'deck.key']) expect(classify(f(n, 'Quarterly review deck')).cat).toBe('slides');
    for (const n of ['data.xls', 'data.ods', 'data.numbers']) expect(classify(f(n, 'Quarterly review')).cat).toBe('sheet');
  });
  it('Italian, Portuguese and Dutch words', () => {
    for (const w of ['Fattura 123', 'Fatura 123', 'Factuur 123']) expect(classify(f('x.pdf', w)).cat).toBe('invoice');
    expect(classify(f('x.pdf', 'Ricevuta 123')).cat).toBe('receipt');
    expect(classify(f('x.pdf', 'Contratto 123')).cat).toBe('contract');
  });
});
