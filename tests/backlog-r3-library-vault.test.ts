// Round-3 backlog: the Vault (vault.ts): reading a search, amounts in files, dates, related files.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { parseQuery, matches, amountsIn, idsOf, related, comingUp, today, type Doc } from '../src/library/vault';

const d = (o: Partial<Doc>): Doc => ({ path: o.name ?? 'x', name: 'x.pdf', text: '', cat: 'other', ...o });
afterEach(() => { vi.useRealTimers(); });

describe('amount bounds (H9-3, T54-3, T61-13, T53-5)', () => {
  const five = d({ name: 'a.pdf', amount: 500, text: 'Charge $500 for the work.' });
  it('over and under leave the amount itself out; >= and <= keep it', () => {
    expect(matches(five, parseQuery('over $500'))).toBe(false);
    expect(matches(five, parseQuery('under $500'))).toBe(false);
    expect(matches(five, parseQuery('amount>500'))).toBe(false);
    expect(matches(five, parseQuery('amount<500'))).toBe(false);
    expect(matches(five, parseQuery('amount>=500'))).toBe(true);
    expect(matches(five, parseQuery('amount<=500'))).toBe(true);
    /* "charges above $500" and "amount>500" agree on the $500 file */
    expect(matches(five, parseQuery('charges above $500'))).toBe(matches(five, parseQuery('amount>500')));
    expect(matches(d({ amount: 501 }), parseQuery('over $500'))).toBe(true);
  });
  it('a negative, bracketed, apostrophe or Indian-grouped bound is kept', () => {
    expect(parseQuery('invoices over -$500')).toMatchObject({ min: -500 });
    expect(parseQuery('amount>(500)')).toMatchObject({ min: -500 });
    expect(parseQuery("amount>1'234.56")).toMatchObject({ min: 1234.56 });
    expect(parseQuery('amount>1,23,456.78')).toMatchObject({ min: 123456.78 });
  });
});

describe('amounts in a search (T60-6, T63-15, T64-1, T75-5, T79-4, T83-1)', () => {
  it('currencies before and after, codes, k and M', () => {
    for (const s of ['amount>Rs.500', 'amount>৳500', 'amount>A$500', 'amount>USD500', 'amount>EUR500', 'amount>500USD', 'amount>500CHF', 'amount>500€', 'amount>500£']) expect(parseQuery(s), s).toMatchObject({ min: 500 });
    expect(parseQuery('amount>INR 500')).toMatchObject({ min: 500, words: [] });
    expect(parseQuery('invoices over USD 500')).toMatchObject({ min: 500, words: [] });
    expect(parseQuery('invoices over 500 USD')).toMatchObject({ min: 500, words: [] });
    expect(parseQuery('invoices over 500€')).toMatchObject({ min: 500, words: [] });
    expect(parseQuery('amount>5M')).toMatchObject({ min: 5_000_000 });
    expect(parseQuery('invoices over $5M')).toMatchObject({ min: 5_000_000 });
    expect(parseQuery('any>5M')).toMatchObject({ anyMin: 5_000_000 });
  });
  it('a currency word after the amount is not a word to find', () => {
    expect(parseQuery('invoices over 500 dollars')).toMatchObject({ min: 500, words: [] });
    expect(parseQuery('invoices over $500 dollars')).toMatchObject({ min: 500, words: [] });
    expect(parseQuery('amount>500 dollars')).toMatchObject({ min: 500, words: [] });
  });
});

describe('every amount in a file (T59-9, T60-6, T61-11, T63-16, T75-4, T76-6, T79-3, T80-23, T81-24, T82-24, T83-23, T85-5)', () => {
  it('codes and signs', () => {
    for (const c of ['Rs.', 'Tk.', 'INR', 'BDT', 'JPY', 'AUD', 'CHF', 'CNY', 'KRW', 'NZD', 'HKD', 'SGD', 'ZAR', 'AED', 'BRL', 'MXN', 'PLN', 'SEK', 'TRY', 'PKR', 'ISK', 'TWD', 'XOF', 'ARS', 'CLP', 'PEN', 'ZWL']) expect(amountsIn(`Charge ${c} 500`), c).toEqual([500]);
    for (const c of ['₩', '₽', '₺', '₴', '₱', '₫', '₪', '₸', '₾', '₼', '₡', '₲', '₵', '₦', '₨', '៛', '₮', '₭', '฿', '₿', '₤', '₣', '₧', 'ƒ']) expect(amountsIn(`Charge ${c}500`), c).toEqual([500]);
    for (const c of ['kr', 'zł', 'Kč', 'Ft', 'lei', 'kn']) expect(amountsIn(`Charge 500 ${c}`), c).toEqual([500]);
  });
  it('a currency after the number', () => {
    expect(amountsIn('Charge 500 EUR')).toEqual([500]);
    expect(amountsIn('Line 1,234.56 USD')).toEqual([1234.56]);
    for (const s of ['€', '£', '$', '¥', '₹', '৳']) expect(amountsIn(`Charge 500${s}`), s).toEqual([500]);
  });
  it('currency words after the number, worth what they say', () => {
    for (const w of ['dollars', 'euros', 'pounds', 'rupees', 'yen', 'taka', 'francs', 'kronor', 'dinar', 'dirham', 'riyal', 'peso', 'rand', 'lira', 'zloty', 'koruna', 'forint', 'shekel', 'baht', 'ringgit', 'rupiah', 'dong', 'won', 'yuan', 'ruble', 'hryvnia', 'bucks', 'quid', 'kroner', 'krone', 'shillings', 'naira', 'cedi', 'kwacha', 'tenge', 'lari', 'manat', 'leva', 'quetzals', 'cordobas']) expect(amountsIn(`Charge 500 ${w}`), w).toEqual([500]);
    expect(amountsIn('Charge 500 cents')).toEqual([5]);
    expect(amountsIn('Charge 500 pence')).toEqual([5]);
    expect(amountsIn('Charge 40 quarters')).toEqual([10]);
  });
  it('k and the whole number', () => {
    expect(amountsIn('Charge $5k')).toEqual([5000]);
    expect(amountsIn('Charge $5K')).toEqual([5000]);
    expect(amountsIn('Charge $1234.56')).toEqual([1234.56]);
    expect(amountsIn("charge €1'234.56 overdue")).toEqual([1234.56]);
    expect(amountsIn('a $1,200.50 b €40 c 99 d CAD 7')).toEqual([1200.5, 40, 7]);
    const big = d({ amount: 5000, text: 'Charge $5k' });
    expect(matches(big, parseQuery('charges above $500'))).toBe(true);
    expect(matches(big, parseQuery('charges above $6000'))).toBe(false);
  });
});

describe('quoted values, phrases and punctuation (T55-2, T56-5, T56-7)', () => {
  it('a long phrase is a phrase', () => {
    const p = 'quarterly maintenance and support services agreement for the riverside office building and grounds';
    const q = parseQuery(`"${p}"`);
    expect(q.phrases).toEqual([p]);
    expect(matches(d({ text: `This ${p} is signed.` }), q)).toBe(true);
  });
  it('a quoted tag value', () => {
    expect(parseQuery('from:"ACME" invoices')).toMatchObject({ from: 'ACME', cats: ['invoice'], phrases: [] });
    expect(parseQuery('invoices from:"ACME Corp" over $500')).toMatchObject({ from: 'ACME Corp', min: 500, words: [] });
    expect(parseQuery('amount>"500"')).toMatchObject({ min: 500, phrases: [] });
  });
  it('a comma after a tag', () => {
    expect(parseQuery('cat:invoice, amount>500')).toMatchObject({ cats: ['invoice'], min: 500 });
    expect(parseQuery('from:ACME, invoices')).toMatchObject({ from: 'ACME' });
    expect(parseQuery('amount>500,')).toMatchObject({ min: 500 });
    expect(parseQuery('year:2026,')).toMatchObject({ after: '2026-01-01', before: '2026-12-31' });
  });
});

describe('dates said in a search (T56-6, T57-7, T62-15, T63-14, T63-18, T64-2, T76-8)', () => {
  it('a month and a year', () => {
    expect(parseQuery('invoices before March 2026')).toMatchObject({ before: '2026-02-28', words: [] });
    expect(parseQuery('invoices after March 2026')).toMatchObject({ after: '2026-03-01', words: [] });
    expect(parseQuery('invoices in March 2026')).toMatchObject({ after: '2026-03-01', before: '2026-03-31', words: [] });
    expect(parseQuery('invoices during March 2026')).toMatchObject({ after: '2026-03-01', before: '2026-03-31', words: [] });
  });
  it('a month and day, or a month, with no year: the last one that has begun', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 11, 12));
    expect(parseQuery('invoices before March 5')).toMatchObject({ before: '2026-03-05', words: [] });
    expect(parseQuery('invoices after March 5')).toMatchObject({ after: '2026-03-05', words: [] });
    expect(parseQuery('invoices in March')).toMatchObject({ after: '2026-03-01', before: '2026-03-31', words: [] });
    expect(parseQuery('invoices before:March 5')).toMatchObject({ before: '2026-03-05' });
    expect(parseQuery('invoices after December 25')).toMatchObject({ after: '2025-12-25' });
  });
  it('a tag date with spaces', () => {
    expect(parseQuery('invoices after:March 4, 2026')).toMatchObject({ after: '2026-03-04', words: [] });
    expect(parseQuery('invoices after:4 March 2026')).toMatchObject({ after: '2026-03-04', words: [] });
    expect(parseQuery('invoices after:2026-03-04 widgets')).toMatchObject({ after: '2026-03-04', words: ['widgets'] });
  });
  it('"from" a year or a month is a time, not a sender', () => {
    expect(parseQuery('invoices from 2026')).toMatchObject({ after: '2026-01-01', before: '2026-12-31', words: [] });
    expect(parseQuery('invoices from March 2026')).toMatchObject({ after: '2026-03-01', before: '2026-03-31', words: [] });
    expect(parseQuery('invoices from March 2026').from).toBeUndefined();
    expect(parseQuery('invoices from Acme').from).toBe('Acme');
  });
  it('a sender ends before since, during, until and between', () => {
    expect(parseQuery('invoices from Acme since 2026')).toMatchObject({ from: 'Acme', after: '2026-01-01', words: [] });
    expect(parseQuery('invoices from Acme during 2026')).toMatchObject({ from: 'Acme', after: '2026-01-01', before: '2026-12-31' });
    expect(parseQuery('invoices from Acme until 2026').from).toBe('Acme');
    expect(parseQuery('invoices from Acme between 2025 and 2026').from).toBe('Acme');
  });
});

describe('due dates in a search (T63-17, T65-21, T76-9, T9-3)', () => {
  it('today, tomorrow, this week, next month, in N days', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 9, 12));
    expect(parseQuery('invoices due today')).toMatchObject({ dueAfter: '2026-12-09', dueBefore: '2026-12-09', words: [] });
    expect(parseQuery('invoices due tomorrow')).toMatchObject({ dueAfter: '2026-12-10', words: [] });
    expect(parseQuery('invoices due this week')).toMatchObject({ dueAfter: '2026-12-09', dueBefore: '2026-12-13', words: [] });
    expect(parseQuery('invoices due next week')).toMatchObject({ dueAfter: '2026-12-14', dueBefore: '2026-12-20', words: [] });
    expect(parseQuery('invoices due next month')).toMatchObject({ dueAfter: '2027-01-01', dueBefore: '2027-01-31', words: [] });
    expect(parseQuery('invoices due next year')).toMatchObject({ dueAfter: '2027-01-01', dueBefore: '2027-12-31', words: [] });
    expect(parseQuery('invoices due in 30 days')).toMatchObject({ dueAfter: '2026-12-09', dueBefore: '2027-01-08', words: [] });
    expect(parseQuery('invoices due within 7 days')).toMatchObject({ dueBefore: '2026-12-16', words: [] });
    expect(matches(d({ due: '2026-12-09' }), parseQuery('due today'))).toBe(true);
    expect(matches(d({ due: '2026-12-10' }), parseQuery('due today'))).toBe(false);
  });
  it('"today" is the day here, not in London', () => {
    vi.useFakeTimers();
    const evening = new Date(2026, 11, 9, 23, 30);
    vi.setSystemTime(evening);
    const local = `${evening.getFullYear()}-12-09`;
    expect(today()).toBe(local);
    const dueToday = d({ due: local });
    expect(matches(dueToday, parseQuery('due:soon'))).toBe(true);
    expect(matches(dueToday, parseQuery('due:past'))).toBe(false);
    expect(comingUp([dueToday])).toEqual([dueToday]);
  });
});

describe('words that only ask (T64-3, T65-20, T76-7, T78-22, T80-22)', () => {
  it('commands and determiners are not words to find', () => {
    for (const s of ['please show me the invoices', 'list the invoices', 'get me the invoices', 'search for invoices', 'give me the invoices', 'open the invoices']) expect(parseQuery(s).words, s).toEqual([]);
    for (const w of ['some', 'each', 'both', 'only', 'just', 'several', 'many', 'few', 'most', 'other', 'another', 'various', 'certain', 'this', 'these', 'those', 'such', 'same', 'whole', 'entire', 'specific', 'particular', 'separate', 'individual']) expect(parseQuery(`${w} invoices`).words, w).toEqual([]);
    expect(parseQuery('any amount above 500')).toMatchObject({ anyMin: 500, words: [] });
    expect(parseQuery('any charge above 500')).toMatchObject({ anyMin: 500, words: [] });
  });
  it('more categories by name (T65-22, T76-10)', () => {
    for (const w of ['fatture', 'fatura', 'factuur']) expect(parseQuery(w).cats).toEqual(['invoice']);
    expect(parseQuery('ricevute').cats).toEqual(['receipt']);
    expect(parseQuery('contratto').cats).toEqual(['contract']);
    expect(parseQuery('notes').cats).toEqual(['notes']);
    expect(parseQuery('code').cats).toEqual(['code']);
    expect(parseQuery('web').cats).toEqual(['web']);
  });
});

describe('related files (T62-12, T76-11, T82-8, T83-8, T84-12)', () => {
  it('one sender however it is written', () => {
    const me = d({ path: 'a', cat: 'invoice', party: 'Acme Ltd' });
    const others = [d({ path: 'b', cat: 'invoice', party: 'Acme Ltd.' }), d({ path: 'c', cat: 'invoice', party: 'ACME LTD' }), d({ path: 'e', cat: 'invoice', party: 'Apex Ltd' })];
    expect(related(me, [me, ...others]).sameFrom.map(x => x.path)).toEqual(['b', 'c']);
  });
  it('document numbers after many more labels', () => {
    for (const l of ['Receipt', 'Quote', 'Claim', 'Delivery', 'Shipment', 'Ticket', 'Case', 'Booking', 'Memo', 'Voucher', 'Certificate', 'Warranty', 'Lease', 'Loan', 'Payment', 'Customer', 'Member', 'Bill of Lading', 'Credit Note', 'Debit Note',
      'Notice', 'Project', 'Task', 'Docket', 'Remittance', 'Payslip', 'Packing List', 'Boarding Pass', 'Power of Attorney', 'Deed', 'Patent', 'Flight', 'Parcel', 'Tenant', 'Driving Licence', 'Tax Code', 'Manifest', 'Batch', 'Lot', 'AWB', 'RMA', 'GRN', 'BL']) {
      expect(idsOf({ name: 'x.pdf', text: `${l} No. K-1234. Total: $500.00.` }), l).toEqual(['K-1234']);
    }
    expect(idsOf({ name: 'x.pdf', text: 'Deed No. X-123' })).toEqual(['X-123']);
    /* a plain word and a number, or a year, are not a document number */
    expect(idsOf({ name: 'x.pdf', text: 'file 2026 task 12345' })).toEqual([]);
    const a = d({ path: 'a', text: 'Delivery No. D-1234' }), b = d({ path: 'b', text: 'For delivery D-1234 thanks' });
    expect(related(a, [a, b]).mentions).toEqual([b]);
  });
});
