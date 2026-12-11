// Round-3 backlog: questions about a workbook (src/agent/book-ask.ts).
import { describe, expect, it } from 'vitest';
import { askBooks, readBook, type AskBook } from '../src/agent/book-ask';

const now = new Date(2026, 11, 8);
const csv = (text: string, name = 'sales.csv'): AskBook => ({ name, sheets: readBook(name, new TextEncoder().encode(text)) });
const S = csv(`Date,Region,Grade,Product,Price,Sales
2026-01-05,North,A,Bolts,2,1000
2026-01-20,South,B,Nuts,1,2000
2026-04-02,North,A,Nuts,1,3000
2026-04-15,East,B,Screws,5,4000
2026-07-01,South,A,Bolts,2,5000
`);
const ask = async (q: string, b = S) => (await askBooks(q, [b], { now }));
const value = async (q: string, b = S) => (await ask(q, b))?.value;

describe('thresholds as people write them (T60-14, T61-18, T62-16, T65-19, T68-26)', () => {
  it.each([['total sales over A$3000', '9,000'], ['total sales over CA$3000', '9,000'], ['total sales over -$500', '15,000'], ['total sales over 3000 dollars', '9,000'], ['total sales over $0.003M', '9,000'], ['total sales over $3k.', '9,000'], ['total sales over 3 thousand', '9,000']])('%s', async (q, want) => expect(await value(q)).toBe(want));
});

describe('words for the highest and lowest (T63-20)', () => {
  it('cheapest and priciest', async () => {
    expect((await ask('which product is the cheapest'))?.value).toBe('Nuts');
    expect((await ask('which product is the priciest'))?.value).toBe('Screws');
  });
});

describe('groupings', () => {
  it('by quarter, week and date (T63-21, T65-17)', async () => {
    expect((await ask('total sales by quarter'))?.rows?.map(r => r[0])).toEqual(['2026 Q1', '2026 Q2', '2026 Q3']);
    expect((await ask('total sales by date'))?.rows?.length).toBe(5);
    expect((await ask('total sales by week'))?.rows?.[0][0]).toBe('Week of 2026-01-05');
  });
  it('"across" groups (T66-14)', async () => expect((await ask('total sales across regions'))?.rows?.map(r => r[0])).toEqual(['South', 'East', 'North']));
  it('two groupings get no answer rather than one dropped (T64-9, T65-18)', async () => {
    expect(await ask('total sales by month and region')).toBeNull();
    expect(await ask('total sales by region per month')).toBeNull();
  });
});

describe('values', () => {
  it('a one-letter value after its column\'s name is a filter (T65-16)', async () => {
    expect(await value('total sales for grade A')).toBe('9,000');
    expect(await value('total sales for grade B')).toBe('6,000');
    expect(await ask('total sales for grade')).toBeNull();
  });
  it('"no 5" is a number, not a "not" (T63-22)', async () => {
    const b = csv('Invoice no,Amount\n5,100\n6,250\n17,30\n');
    expect(await value('total amount for invoice no 5', b)).toBe('100');
  });
  it('average and highest of two values (T64-8)', async () => {
    expect(await value('average sales for North and South')).toBe('2,750');
    expect(await value('highest sales for North and South')).toBe('5,000');
  });
  it('more than twelve values (T70-15)', async () => {
    const rows = Array.from({ length: 14 }, (_, i) => `R${String.fromCharCode(65 + i)}x,${i + 1}`).join('\n');
    const b = csv(`Region,Amount\n${rows}\n`);
    expect(await value(`total amount for ${Array.from({ length: 13 }, (_, i) => `R${String.fromCharCode(65 + i)}x`).join(', ')}`, b)).toBe('91');
  });
  it('a value past the 5,000th in its column (T67-9)', async () => {
    const b = csv(`Customer,Amount\n${Array.from({ length: 5100 }, (_, i) => `Cust${i},1`).join('\n')}\nZed Corp,7\n`);
    expect(await value('total amount for Zed Corp', b)).toBe('7');
  });
  it('grouping by a column of over 2,000 values says so (T66-10)', async () => {
    const b = csv(`Customer,Amount\n${Array.from({ length: 2100 }, (_, i) => `Cust${i},1`).join('\n')}\n`);
    expect((await ask('total amount by customer', b))?.title).toBe('Too many groups in Customer');
  });
});

describe('sheets of other shapes', () => {
  it('years as headings (T60-13)', async () => expect(await value('total for 2025', csv('Region,2024,2025\nNorth,10,20\nSouth,30,40\n'))).toBe('60'));
  it('one column (T65-15)', async () => expect(await value('total amount', csv('Amount\n10\n20\n30\n'))).toBe('60'));
  it('a category called "Total Sales" is a record, a real total row is not (T69-1)', async () => {
    expect(await value('total amount', csv('Category,Amount\nTotal Sales,100\nService,500\n'))).toBe('600');
    expect(await value('total amount', csv('Category,Amount\nGoods,100\nService,500\nTotal,600\n'))).toBe('600');
  });
  it('a cell in lower case (T63-23)', async () => expect(await value('what is in b2', csv('Region,Amount\nNorth,10\n'))).toBe('10'));
});
