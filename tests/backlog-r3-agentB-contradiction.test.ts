// Round-3 backlog, group agentB: the contradiction check's own readers (evidence.ts), when the lines do not label their
// values: amounts in every currency and spelling, counts of every kind, the questions that ask for each, and questions
// asked in parts.
import { describe, expect, it } from 'vitest';
import { asksFor, counts, disagree, money, parts } from '../src/agent/evidence';

const two = (a: string, b: string) => [{ text: a, path: 'a.pdf' }, { text: b, path: 'b.pdf' }];
const paid = (a: string, b: string) => disagree('how much did we pay?', two(`We paid ${a} last time.`, `We paid ${b} last time.`));

describe('amounts (T59-7, T61-12, T62-13, T72-12, T74-2, T75-3, T76-3, T76-5, T77-18, T78-13, T78-14, T79-2, T79-15, T80-24, T80-25)', () => {
  it('reads one amount however it is spelled, so the same amount is not a disagreement', () => {
    expect(disagree('how much is the rent', two('Rent $1,234.5', 'Rent $1,234.50'))).toBe(false);
    expect(disagree('how much is the charge', two('Charge €1.234,56', 'Charge €1234.56'))).toBe(false);
    expect(money('Total ₹1,23,456.78')).toEqual([{ n: 123456.78, cur: 'INR' }]);
    expect(money('Amount 1234.50 USD')).toEqual([{ n: 1234.5, cur: 'USD' }]);
    expect(money('Paid €1.500,00')[0].n).toBe(1500);
    expect(money('Paid €1 500')[0].n).toBe(1500);
    expect(money('Paid €1,50')[0].n).toBe(1.5);
  });
  it('sees a sign, a currency after the figure, and a currency word', () => {
    expect(disagree('how much did we pay?', two('Total -$500', 'Total $500'))).toBe(true);
    expect(disagree('how much did we pay?', two('Total ($500)', 'Total $500'))).toBe(true);
    expect(paid('500 USD', '600 USD')).toBe(true);
    expect(paid('500€', '600€')).toBe(true);
    expect(paid('500 dollars', '600 dollars')).toBe(true);
    expect(paid('500 dollars', '$500')).toBe(false);
    expect(paid('€1.500,00', '€1.50')).toBe(true);
    expect(paid('€1 500', '€1')).toBe(true);
    expect(paid('€1,50', '€1')).toBe(true);
  });
  it('knows every ISO code, the other currency signs and the short words, and that $500 is not €500', () => {
    for (const c of ['AUD', 'CHF', 'CNY', 'KRW', 'NZD', 'HKD', 'SGD', 'ZAR', 'AED', 'PLN', 'THB', 'NGN', 'ISK', 'TWD', 'XOF', 'ARS', 'PEN', 'CHE', 'USN']) expect(paid(`${c} 500`, `${c} 600`), c).toBe(true);
    for (const c of ['¥', '₹', '₩', '₽', '₺', '₴', '₱', '₫', '₪', '₸', '₦', '฿', '₿', 'ƒ']) expect(paid(`${c}50,000`, `${c}60,000`), c).toBe(true);
    for (const c of ['kr', 'zł', 'Kč', 'Ft', 'lei', 'Tk']) expect(paid(`500 ${c}`, `600 ${c}`), c).toBe(true);
    expect(paid('$500', '€500')).toBe(true);
    expect(paid('$500', 'USD 500')).toBe(false);
  });
  it('does not read a word as a currency: "all 500 pages", "10 ft"', () => {
    expect(money('We printed all 500 pages')).toEqual([]);
    expect(money('The room is 10 ft wide')).toEqual([]);
    expect(money('ALL 500')).toEqual([{ n: 500, cur: 'ALL' }]);
  });
});

describe('counts (T60-7, T62-14, T64-7, T68-18, T76-2, T78-11, T78-12, T79-6, T80-2, T80-3, T81-4, T81-5, T82-1, T82-4, T83-4, T84-4)', () => {
  it('reads percentages, minutes, seconds, weights and "times", with or without a space', () => {
    expect(disagree('how many percent of staff are remote', two('50% of staff are remote', '60% of staff are remote'))).toBe(true);
    expect(disagree('how long is the meeting', two('The meeting lasts 30 minutes.', 'The meeting lasts 45 minutes.'))).toBe(true);
    expect(disagree('how many kg were shipped', two('We shipped 10kg.', 'We shipped 12kg.'))).toBe(true);
    expect(disagree('how many times did it fail', two('It failed 3 times.', 'It failed 4 times.'))).toBe(true);
    expect(counts('It takes 45 seconds')).toEqual([{ n: 45, of: 'second' }]);
    expect(counts('50 percent')).toEqual(counts('50%'));
  });
  it('reads the things people count', () => {
    for (const w of ['invoices', 'copies', 'units', 'files', 'orders', 'boxes', 'letters', 'entries', 'children', 'emails', 'books', 'chapters', 'rooms', 'appointments', 'calls', 'meetings', 'clients', 'patients', 'flights', 'errors', 'teams', 'families', 'videos', 'contracts', 'receipts', 'deliveries', 'classes', 'reports', 'shipments', 'vehicles', 'women', 'babies', 'policies', 'accounts', 'directories', 'editions'])
      expect(disagree(`how many ${w}`, two(`There are 5 ${w}.`, `There are 6 ${w}.`)), w).toBe(true);
  });
  it('reads one count however it is written, so the same count is not a disagreement', () => {
    expect(disagree('how many pages', two('The book has 1,000 pages.', 'The book has 1000 pages.'))).toBe(false);
    expect(counts('It took 1,5 hours')).toEqual([{ n: 1.5, of: 'hour' }]);
    expect(disagree('how many pages', two('It has 1.5k pages.', 'It has 1500 pages.'))).toBe(false);
    expect(disagree('how many pages', two('It has 2 dozen pages.', 'It has 24 pages.'))).toBe(false);
    expect(disagree('how many people', two('2 million people', '2,000,000 people'))).toBe(false);
    expect(disagree('how many pages', two('It has 1.5bn pages.', 'It has 1.5 billion pages.'))).toBe(false);
  });
  it('reads numbers written as words', () => {
    expect(disagree('how many pages', two('It has three pages.', 'It has five pages.'))).toBe(true);
    expect(counts('fourteen pages and twenty-five people')).toEqual([{ n: 14, of: 'page' }, { n: 25, of: 'person' }]);
  });
  it('compares the count the question names, not the line\'s other counts', () => {
    expect(disagree('how many pages', two('It has 5 pages and 2 copies.', 'It has 5 pages.'))).toBe(false);
  });
});

describe('what a question asks for (T66-3, T68-19, T71-1, T73-4, T74-1, T75-2, T76-1, T78-10, T79-5, T80-1, T81-2, T81-3, T82-2, T82-3, T83-2, T83-3, T84-15)', () => {
  it('reads "<anything> date" as a date question, but not "up to date"', () => {
    for (const q of ['what is the due date?', 'what is the payment date?', 'what is the delivery date', 'what is the signing date', 'what is the closing date', 'what is the effective date', 'what is the hearing date', 'what is the move-in date', 'what is the enrolment date', 'what is the date', 'when is his birthday', 'what is the anniversary', 'what year was it founded'])
      expect(asksFor(q), q).toBe('date');
    expect(asksFor('is the price list up to date')).toBe('money');
    expect(asksFor('is the manual up to date')).toBeNull();
    expect(disagree('what is the due date?', two('Payment due March 4, 2026.', 'Payment due March 5, 2026.'))).toBe(true);
  });
  it('reads an amount word, with its plural, when the question asks for the amount', () => {
    for (const q of ['what is the balance?', 'what did Acme bill us', 'what did we spend on Acme', 'what do we owe Acme', 'what is the revenue', 'what was the profit in 2025', 'what is the deposit', 'what is the tax', 'what is the loan for the car', 'what is the commission', 'what is the tuition', 'what is the penalty', 'what is the royalty', 'what is the payroll this month', 'what is the severance', 'what is the postage', 'what is the down payment', 'what is the compensation', 'what are the winnings', 'what was the overcharge'])
      expect(asksFor(q), q).toBe('money');
    for (const q of ['what are the fees', 'what are the costs', 'what are the charges', 'what are the prices', 'what are the salaries', 'what are the wages', 'what are the penalties', 'what are the taxes'])
      expect(asksFor(q), q).toBe('money');
    expect(disagree('what is the balance?', two('Balance $500 as of today.', 'Balance $700 as of today.'))).toBe(true);
  });
  it('does not take a question about a thing for one about its amount ("how do I claim an expense")', () => {
    for (const q of ['how do I claim an expense', 'what is the refund policy', 'who approves the budget', 'what is the interest of the parties', 'what time is the meeting']) expect(asksFor(q), q).toBeNull();
  });
});

describe('questions in parts (T68-16, T69-3, T70-7, T76-4, T77-19)', () => {
  it('splits at ";", ",", "!" and before "tell me" or any question word', () => {
    expect(parts('what is the rent; when does the lease end?')).toEqual(['what is the rent?', 'when does the lease end?']);
    expect(parts('what is the rent, when does the lease end?')).toEqual(['what is the rent?', 'when does the lease end?']);
    expect(parts('What is the rent! When does the lease end?')).toEqual(['What is the rent!', 'When does the lease end?']);
    expect(parts('what is the rent and tell me the due date?')).toEqual(['what is the rent?', 'tell me the due date?']);
    for (const w of ['why did it rise', 'will it rise', 'would it rise', 'should I pay now', 'could it rise', 'whose fault is it']) expect(parts(`what is the rent and ${w}?`), w).toEqual(['what is the rent?', `${w}?`]);
  });
  it('does not split a clause from its question', () => {
    expect(parts('if the rent is late, what happens?')).toEqual(['if the rent is late, what happens?']);
    expect(parts('when the rent is late, what happens?')).toEqual(['when the rent is late, what happens?']);
    expect(parts('what is the rent, in dollars?')).toEqual(['what is the rent, in dollars?']);
    expect(parts('Wow! What is the rent?')).toEqual(['Wow! What is the rent?']);
  });
});
