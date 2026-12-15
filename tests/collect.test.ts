// Collect: values from several files gathered into one table, by rules (no AI).
import { describe, it, expect } from 'vitest';
import { harvest, columns, table, pairsIn, keyOf, sideBySide, currencyOf, type CollectSource } from '../src/inspect/collect';
import { readNumber, sameUnit } from '../src/inspect/amount';

const pdf = (id: string, paras: string[], tables: string[][][] = []): CollectSource => ({ id, name: `${id}.pdf`, paras: paras.map(text => ({ text, page: 1 })), tables: tables.map(rows => ({ rows, page: 1 })) });

describe('Collect', () => {
  it('reads "Label: value" pairs, several on a line, and leaves times and addresses alone', () => {
    expect(pairsIn('Invoice no: INV-12  Date: 3 May 2026')).toEqual([{ label: 'Invoice no', value: 'INV-12' }, { label: 'Date', value: '3 May 2026' }]);
    expect(pairsIn('Vendor: Acme Ltd Due date: 1 June 2026')).toEqual([{ label: 'Vendor', value: 'Acme Ltd' }, { label: 'Due date', value: '1 June 2026' }]);
    expect(pairsIn('Meet at 10:30 at https://example.com')).toEqual([]);
    expect(keyOf('Invoice No.')).toBe(keyOf('invoice #'));
    expect(keyOf('Invoice No:')).toBe('invoice number');
  });

  it('gathers one row a file, with the columns most files have first', () => {
    const a = harvest(pdf('a', ['Invoice no: 1', 'Vendor: Acme'], [[['Subtotal', '100'], ['Tax', '13'], ['Total', '113']]]));
    const b = harvest(pdf('b', ['Invoice #: 2', 'Vendor: Brick Co'], [[['Item', 'Cost'], ['Paint', '40'], ['Total', '40']]]));
    const cols = columns([a, b]);
    expect(cols.slice(0, 3).map(c => c.key)).toEqual(['invoice number', 'total', 'vendor']);
    const rows = table([a, b], ['invoice number', 'vendor', 'total']);
    expect(rows.map(r => [r.name, r.values.get('invoice number'), r.values.get('vendor'), r.values.get('total')])).toEqual([['a.pdf', '1', 'Acme', '113'], ['b.pdf', '2', 'Brick Co', '40']]);
    expect(rows[0].where.get('vendor')).toBe('p. 1');
  });

  it('gives a row for each line of a list, with the file’s own values beside each', () => {
    const h = harvest(pdf('a', ['Invoice no: 7'], [[['Item', 'Qty', 'Amount'], ['Paint', '2', '40.00'], ['Brush', '1', '5.00'], ['Total', '', '45.00']]]));
    const rows = table([h], ['invoice number', 'item', 'amount']);
    expect(rows.map(r => [r.values.get('invoice number'), r.values.get('item'), r.values.get('amount')])).toEqual([['7', 'Paint', '40.00'], ['7', 'Brush', '5.00']]);
    expect(h.pairs.find(p => p.key === 'total')?.value).toBe('45.00');
  });

  it('reads form fields and a workbook’s list', () => {
    const f = harvest({ id: 'f', name: 'form.pdf', paras: [], tables: [], fields: [{ name: 'applicant.Full_Name', value: 'Sara K' }] });
    expect(f.pairs).toMatchObject([{ label: 'Full Name', value: 'Sara K', where: 'field' }]);
    const w = harvest({ id: 'w', name: 'list.xlsx', paras: [], tables: [{ rows: [['Name', 'City'], ['Ana', 'Ottawa'], ['Bo', 'Dhaka']], page: 0, where: 'Sheet1', list: true }] });
    expect(table([w], ['name', 'city']).map(r => r.values.get('city'))).toEqual(['Ottawa', 'Dhaka']);
  });

  it('merges the usual spellings, keeps words whole, and is quick on long labels', () => {
    expect(new Set(['Invoice No.', 'invoice #', 'Inv. number', 'Invoice Number:'].map(keyOf)).size).toBe(1);
    expect(keyOf('P.O. Number')).toBe(keyOf('PO #'));
    expect(['Grand total', 'المجموع', 'মোট', '合计', 'Total due'].map(keyOf)).toEqual(['total', 'total', 'total', 'total', 'total']);
    expect(keyOf('Subtotal')).toBe('subtotal');
    expect(keyOf('Teléfono')).toBe('teléfono');
    expect(keyOf('চালান নং')).toBe('চালান number');
    const t0 = Date.now(); keyOf(`x${' '.repeat(100_000)}y`); expect(Date.now() - t0).toBeLessThan(1500);
  });

  it('does not take sentences, notes or salutations for values', () => {
    for (const s of ['The reason is simple: we shipped late', 'Note: bring ID', 'Dear Sir: thanks', 'Step 1: Open the box', 'Open C:\\Users now', 'WARNING: Do not open', 'Mr. Smith said: fine', 'Please note the following: payment is due'])
      expect(pairsIn(s), s).toEqual([]);
    expect(pairsIn('Q1: 40  Q2: 50')).toEqual([{ label: 'Q1', value: '40' }, { label: 'Q2', value: '50' }]);
  });

  it('reads a label-value table and an invoice heading box, and not a numbered run of paragraphs', () => {
    expect(harvest(pdf('a', [], [[['Name', 'Sara'], ['Invoice no', '12'], ['Amount', '40']]])).pairs.map(p => p.key)).toEqual(['name', 'invoice number', 'amount']);
    expect(harvest(pdf('b', [], [[['Invoice no', 'INV-1', 'Date', '3 May'], ['Vendor', 'Acme', 'Total', '40']]])).pairs.map(p => `${p.key}=${p.value}`)).toEqual(['invoice number=INV-1', 'date=3 May', 'vendor=Acme', 'total=40']);
    expect(harvest(pdf('c', Array.from({ length: 20 }, (_, i) => `Paragraph ${i}: the quick fox`))).pairs).toEqual([]);
  });

  it('reads a label and an amount that stand side by side as one pair', () => {
    const b = (x: number, y: number, text: string) => ({ kind: 'para', x, y, h: 12, spans: [{ text }] });
    expect(sideBySide([b(40, 100, 'Subtotal'), b(400, 101, '1,240.00'), b(40, 120, 'Thank you for your order'), b(40, 140, 'HST'), b(400, 140, '161.20'), b(200, 140, 'x')])).toEqual(['Subtotal: 1,240.00']);
  });

  it('leaves page furniture alone and reads colons, numbering and right-to-left lines', () => {
    const b = (x: number, y: number, text: string, h = 12) => ({ kind: 'para', x, y, h, spans: [{ text }] });
    expect(sideBySide([b(40, 780, 'Page'), b(500, 780, '2')], 800)).toEqual([]);
    expect(sideBySide([b(40, 10, 'Acme Annual Report'), b(500, 10, '3.50')], 800)).toEqual([]);
    expect(sideBySide([b(40, 200, 'Introduction'), b(500, 200, '1'), b(40, 220, 'Annual Report'), b(500, 220, '2026')])).toEqual([]);
    expect(sideBySide([b(40, 200, 'Quantity'), b(500, 200, '3'), b(40, 220, 'Invoice no.'), b(500, 220, '1042')])).toEqual(['Quantity: 3', 'Invoice no.: 1042']);
    expect(sideBySide([b(40, 100, 'Total:'), b(400, 100, '1,240.00')])).toEqual(['Total: 1,240.00']);
    expect(sideBySide([b(40, 100, '1. Subtotal'), b(400, 100, '100.00')])).toEqual(['Subtotal: 100.00']);
    expect(sideBySide([b(40, 100, '1,240.00'), b(400, 100, 'المجموع')])).toEqual(['المجموع: 1,240.00']);
    expect(sideBySide([b(40, 100, 'A long paragraph that wraps', 60), b(400, 110, '5.00')])).toEqual([]);
    expect(sideBySide([b(40, 100, 'Subtotal'), b(300, 105, '100.00'), b(500, 109, '200.00')])).toEqual([]);
  });

  it('flags money it cannot be sure of instead of choosing quietly', () => {
    /* the same total written twice is one total; two different totals (two invoices in one PDF) are flagged */
    const one = harvest(pdf('a', ['Total: 1,240.00', 'Total: 1240']));
    expect(one.pairs.find(p => p.key === 'total')).toMatchObject({ value: '1,240.00' });
    expect(one.pairs.find(p => p.key === 'total')!.others).toBeUndefined();
    const two = harvest(pdf('b', ['Invoice no: 1001', 'Total: 500.00', 'Invoice no: 1002', 'Total: 750.00']));
    const rows = table([two], ['invoice number', 'total']);
    expect(rows[0].doubts.get('total')?.others).toEqual(['750.00']);
    expect(rows[0].doubts.get('invoice number')?.others).toEqual(['1002']);
    /* negatives, credit notes, European decimals and leading zeros keep what they say */
    const neg = harvest(pdf('c', ['Credit note no: 0042', 'Total: (1.234,50) €', 'Balance: -12.00']));
    expect(neg.pairs.map(p => `${p.key}=${p.value}`)).toEqual(['credit note number=0042', 'total=(1.234,50) €', 'balance=-12.00']);
    /* mixed currencies in one column: the odd one out is flagged with both currencies named */
    expect([currencyOf('CAD 1,234.50'), currencyOf('1.234,50 €'), currencyOf('$5'), currencyOf('12'), currencyOf('USD')]).toEqual(['CAD', 'EUR', '$', null, null]);
    const mixed = table(['€ 10.00', '€ 20.00', 'USD 30.00'].map((v, i) => harvest(pdf(`m${i}`, [`Total: ${v}`]))), ['total']);
    expect(mixed.map(r => r.doubts.get('total')?.currency ?? null)).toEqual([null, null, { own: 'USD', most: 'EUR' }]);
    /* a value written the same in every file is never flagged */
    expect(table(['€ 10.00', '€ 20.00'].map((v, i) => harvest(pdf(`n${i}`, [`Total: ${v}`]))), ['total']).every(r => !r.doubts.size)).toBe(true);
  });
});

describe('Collect: whose dollars', () => {
  const flags = (vals: string[]) => table(vals.map((v, i) => harvest(pdf(`f${i}`, [`Total: ${v}`]))), ['total']).map(r => r.doubts.get('total')?.currency ?? null);
  it('US$ and CA$ are two currencies, a bare $ beside USD is not', () => {
    expect([currencyOf('US$ 100'), currencyOf('CA$100'), currencyOf('C$ 5'), currencyOf('R$ 1.234,56'), currencyOf('$5')]).toEqual(['USD', 'CAD', 'CAD', 'BRL', '$']);
    /* US$ and CA$ amounts in one column used to read as one currency ("$") and pass unflagged */
    expect(flags(['US$ 100.00', 'US$ 200.00', 'CA$ 300.00'])).toEqual([null, null, { own: 'CAD', most: 'USD' }]);
    /* "$100" beside "USD 300" used to be flagged as another currency */
    expect(flags(['$100.00', '$250.00', 'USD 300.00'])).toEqual([null, null, null]);
    expect(flags(['$1.00', '$2.00', '$3.00', 'US$ 4.00', 'US$ 5.00', 'CA$ 6.00'])).toEqual([null, null, null, null, null, { own: 'CAD', most: 'USD' }]);
    expect(flags(['$1.00', '$2.00', '€3.00'])).toEqual([null, null, { own: 'EUR', most: '$' }]);
  });
});

describe('Collect: rupees, taka, the Arabic percent sign and Total TTC', () => {
  const flags = (vals: string[]) => table(vals.map((v, i) => harvest(pdf(`g${i}`, [`Total: ${v}`]))), ['total']).map(r => r.doubts.get('total')?.currency ?? null);
  it('reads Rs, Rs., Tk, ৳ and ٪ amounts as numbers', () => {
    expect(['Rs 500', 'Rs. 1,50,000', 'Tk 500', '৳500', '5٪', '500 Tk', 'Rs.500'].map(v => readNumber(v)?.value ?? null)).toEqual([500, 150000, 500, 500, 5, 500, 500]);
    expect(readNumber('5٪')?.unit).toBe('%');
    expect([currencyOf('Rs 500'), currencyOf('Rs. 1,50,000'), currencyOf('Tk 500'), currencyOf('৳500')]).toEqual(['Rs', 'Rs', 'BDT', 'BDT']);
  });
  it('a bare Rs fits any rupee; taka written Tk and ৳ is one currency', () => {
    expect(flags(['Rs 100', 'Rs. 200', '₹300'])).toEqual([null, null, null]);
    expect(flags(['Tk 100', '৳200', 'BDT 300'])).toEqual([null, null, null]);
    expect(flags(['Rs 1', 'Rs 2', 'INR 3', 'INR 4', 'PKR 5'])).toEqual([null, null, null, null, { own: 'PKR', most: 'INR' }]);
    expect(flags(['Rs 1', 'Rs 2', '€3'])).toEqual([null, null, { own: 'EUR', most: 'Rs' }]);
    expect(sameUnit('Rs', '₹') && sameUnit('Rs', 'INR') && sameUnit('Tk', '৳') && sameUnit('Tk', 'BDT')).toBe(true);
    expect(sameUnit('Rs', '€') || sameUnit('Tk', '₹')).toBe(false);
  });
  it('"Total TTC" (French, tax included) is the total', () => {
    expect(keyOf('Total TTC')).toBe('total');
    expect(keyOf('Montant TTC')).toBe('total');
    const h = harvest(pdf('fr', ['Facture n°: 12', 'Total TTC: 1 234,50 €']));
    expect(h.pairs.find(p => p.key === 'total')?.value).toBe('1 234,50 €');
  });
});
