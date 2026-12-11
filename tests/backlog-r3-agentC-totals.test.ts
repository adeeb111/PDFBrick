// @vitest-environment happy-dom
// Backlog round 3 (agentC): how Ask reads a document's total and what is owed (ontology.ts totalOf): signs, zero,
// whole-dollar totals, the labels totals go by, notes after the label, currencies, and totals on a long file's last page.
import { describe, it, expect } from 'vitest';
import { factsOf, currencyOf, money } from '../src/agent/ontology';
import type { Doc } from '../src/agent/find';

let n = 0;
const doc = (text: string, name = 'f.pdf'): Doc => ({ path: `C:/t/${++n}/${name}`, name, units: [{ where: 'Page 1', page: 1, text }] });
const total = (text: string) => { const t = factsOf(doc(text)).total; return t && { value: t.value, currency: t.currency }; };
const owed = (text: string) => { const t = factsOf(doc(text)).owed; return t && { value: t.value, currency: t.currency }; };

describe('T52-1: a negative total keeps its sign', () => {
  it('reads a minus, a trailing minus and brackets as a credit', () => {
    expect(total('Credit note. Total: -1,234.56')?.value).toBe(-1234.56);
    expect(total('Credit note. Total -1,234.56')?.value).toBe(-1234.56);
    expect(total('Credit note. Total: 1,234.56-')?.value).toBe(-1234.56);
    expect(total('Credit note. Total: (1,234.56)')?.value).toBe(-1234.56);
    expect(total('Credit note. Total: -$1,234.56')).toEqual({ value: -1234.56, currency: '$' });
  });
  it('still reads ordinary totals and a dash as a separator', () => {
    expect(total('Total - $500.00')).toEqual({ value: 500, currency: '$' });
    expect(total('Total: $1,234.56 - thank you')).toEqual({ value: 1234.56, currency: '$' });
    expect(total('Subtotal: 5,000.00')).toBeUndefined();
  });
});

describe('T77-6: an apostrophe-grouped total', () => {
  it('is 1234.56, not 1', () => {
    expect(total("Total: €1'234.56")).toEqual({ value: 1234.56, currency: '€' });
    expect(total("Total: CHF 1'234.56")).toEqual({ value: 1234.56, currency: 'CHF' });
    expect(money("1'234.56")).toBe(1234.56);
  });
});

describe('T56-2: a zero total written as money is a total', () => {
  it('keeps $0.00 and leaves a bare 0 out', () => {
    expect(total('Invoice. Total: $0.00')).toEqual({ value: 0, currency: '$' });
    expect(total('Invoice. Total: $0')).toEqual({ value: 0, currency: '$' });
    expect(total('Qty Total\n0 items')).toBeUndefined();
  });
});

describe('T58-9: a whole-dollar total on its line is read; a heading and a count are not', () => {
  it('reads Total 1,234 and Grand total 5000', () => {
    expect(total('Invoice\nTotal 1,234')?.value).toBe(1234);
    expect(total('Invoice\nGrand total 5000')?.value).toBe(5000);
  });
  it('still skips "Total 2" and a heading over its column', () => {
    expect(total('Item Total 2')).toBeUndefined();
    expect(total('Description Qty Total\n250 widgets')).toBeUndefined();
    expect(total('Total 300 items shipped')).toBeUndefined();
  });
});

describe('T61-8 and T59-8: a note after the label', () => {
  it('reads a total with a long note, and a currency given in the note', () => {
    expect(total('Total (including taxes): $1,234.56')).toEqual({ value: 1234.56, currency: '$' });
    expect(total('Total (after discount): $500.00')).toEqual({ value: 500, currency: '$' });
    expect(total('Total (EUR) 1,234.56\nShipping $5')).toEqual({ value: 1234.56, currency: '€' });
  });
});

describe('total labels Ask did not read (T62-6, T76-12, T77-5, T79-16, T80-10, T81-12, T82-12, T83-12, T84-13)', () => {
  const owedLabels = ['Payment due', 'Total payable', 'Amount owing', 'Balance owing', 'Sum due', 'Total to pay', 'Amount owed', 'Balance outstanding', 'Sum payable', 'Total remaining', 'Amount outstanding', 'Sum outstanding', 'Outstanding balance', 'Amount remaining', 'Remaining balance', 'Amount to be paid', 'Balance payable', 'Outstanding amount', 'Due amount', 'Payable amount', 'Total balance', 'Amount owing', 'Total payable amount', 'Total due now', 'Amount due now', 'Total to be paid', 'Net balance', 'Balance', 'Outstanding', 'Owed', 'To pay'];
  const billedLabels = ['Total cost', 'Total price', 'Total fees', 'Total charged', 'Total billed', 'Amount charged', 'Amount billed', 'Total charge', 'Final amount', 'Total sum', 'Total charges', 'Total invoiced', 'Amount invoiced', 'Total value', 'Invoice amount', 'Total bill', 'Gesamtbetrag', 'Gross amount', 'Total gross', 'Total incl. VAT', 'Total including VAT', 'Total with tax', 'Total after tax', 'Total inc. VAT', 'Total after discount', 'Net amount', 'Total net', 'Total excl. VAT', 'Total before tax', 'Total without tax', 'Total ex VAT', 'Total before discount'];
  it('reads what is owed under each owed label', () => {
    for (const l of owedLabels) expect(owed(`Invoice. ${l}: $500.00`), l).toEqual({ value: 500, currency: '$' });
    expect(owed('Facture. Total à payer: €500.00')).toEqual({ value: 500, currency: '€' });
  });
  it('reads the total under each billed label', () => {
    for (const l of billedLabels) expect(total(`Invoice. ${l}: $500.00`), l).toEqual({ value: 500, currency: '$' });
  });
  it('prefers the total over one before tax or net', () => {
    expect(total('Total before tax: $100.00\nTotal: $113.00')?.value).toBe(113);
    expect(total('Total: $113.00\nTotal excl. VAT: $100.00')?.value).toBe(113);
  });
  it('leaves an account\'s opening or previous balance out', () => {
    expect(owed('Statement. Opening balance: $900.00')).toBeUndefined();
    expect(owed('Statement. Previous balance: $900.00\nBalance due: $40.00')).toEqual({ value: 40, currency: '$' });
  });
  it('leaves a line item\'s "Price:" or "Amount:" alone', () => {
    expect(total('Widget. Price: $10.00')).toBeUndefined();
  });
});

describe('currencies (T60-5, T70-1, T70-2, T76-13, T77-7, T78-1, T78-2, T79-1)', () => {
  it('reads CA$, A$, ¥ and other symbols before the figure', () => {
    expect(total('Total CA$1,234.56')).toEqual({ value: 1234.56, currency: 'CA$' });
    expect(total('Total A$1,234.56')).toEqual({ value: 1234.56, currency: 'AU$' });
    expect(total('Total ¥1,234')).toEqual({ value: 1234, currency: '¥' });
    expect(total('Total: ₩500,000')).toEqual({ value: 500000, currency: '₩' });
    expect(total('Total: ฿500.00')).toEqual({ value: 500, currency: '฿' });
    for (const [w, c] of [['kr', 'kr'], ['zł', 'zł'], ['Kč', 'Kč'], ['Ft', 'Ft'], ['kn', 'kn'], ['Fr.', 'CHF'], ['lei', 'lei']]) expect(total(`Total: ${w} 500.00`), w).toEqual({ value: 500, currency: c });
  });
  it('never labels a coded total "$" because the file has a $ elsewhere', () => {
    for (const code of ['JPY', 'CHF', 'CNY', 'KRW', 'NZD', 'HKD', 'SGD', 'ZAR', 'AED', 'SEK', 'BRL', 'PLN', 'MXN', 'ARS', 'RSD']) {
      const t = total(`Total: ${code} 1,234.56\nShipping $5`);
      expect(t?.value, code).toBe(1234.56);
      expect(t?.currency, code).not.toBe('$');
      expect(t?.currency, code).not.toBe('₹');
    }
    expect(total('Total: JPY 1,234')?.currency).toBe('¥');
  });
  it('reads a currency after the figure', () => {
    expect(total('Total: 500 €')).toEqual({ value: 500, currency: '€' });
    expect(total('Total: 500 £')).toEqual({ value: 500, currency: '£' });
    expect(total('Total: 500 kr')).toEqual({ value: 500, currency: 'kr' });
    expect(total('Total: 1,234.56 USD')).toEqual({ value: 1234.56, currency: 'US$' });
  });
  it('does not take a word for a currency', () => {
    expect(total('Total amount for 2026 projects is listed below')).toBeUndefined();
    expect(currencyOf('for')).toBeNull();
    expect(currencyOf('CHF')).toBe('CHF');
  });
});

describe('T61-9: a long file\'s total on its last page', () => {
  it('reads a total on page 9', () => {
    const units = Array.from({ length: 9 }, (_, i) => ({ where: `Page ${i + 1}`, page: i + 1, text: i === 8 ? 'Total: $1,234.56' : `Line items page ${i + 1}` }));
    expect(factsOf({ path: 'C:/t/long.pdf', name: 'long.pdf', units }).total).toMatchObject({ value: 1234.56, page: 9 });
  });
});
