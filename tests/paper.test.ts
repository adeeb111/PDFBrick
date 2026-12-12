import { describe, it, expect } from 'vitest';
import { readNumber, readPaper, paperBook, type OcrWord } from '../src/paper/table';

// synthetic words laid out like a scanned receipt: label on the left, amount on the right, 14 pt lines
const line = (y: number, cells: [number, string, number?][]): OcrWord[] =>
  cells.flatMap(([x, text, c]) => text.split(' ').map((s, i, all) => ({ s, x: x + all.slice(0, i).join(' ').length * 6 + (i ? 6 : 0), y, w: s.length * 6, h: 12, c: c ?? 95 })));

describe('Paper to Data', () => {
  it('reads printed numbers the way people write them', () => {
    expect(readNumber('$1,234.50')).toMatchObject({ v: 1234.5, money: true, fixed: false });
    expect(readNumber('(4.00)')?.v).toBe(-4);
    expect(readNumber('4.00-')?.v).toBe(-4);
    expect(readNumber('1.234,56')?.v).toBe(1234.56);
    expect(readNumber('৳ 250')).toMatchObject({ v: 250, money: true });
    expect(readNumber('1O.5O')).toMatchObject({ v: 10.5, fixed: true });
    expect(readNumber('Coffee')).toBeNull();
    expect(readNumber('SOS')).toBeNull();
  });
  it('turns a receipt into rows, adds the items up and flags what does not match', () => {
    const words = [
      ...line(10, [[10, 'Coffee'], [200, '3.50']]),
      ...line(30, [[10, 'Bagel'], [200, '2.25']]),
      ...line(50, [[10, 'Juice'], [200, '4.1O']]),
      ...line(70, [[10, 'Subtotal'], [200, '9.85']]),
      ...line(90, [[10, 'HST'], [200, '1.28']]),
      ...line(110, [[10, 'Total'], [200, '11.13', 60]]),
    ];
    const t = readPaper(words);
    expect(t.rows).toHaveLength(6);
    expect(t.rows[0]).toEqual(['Coffee', '3.50']);
    expect(t.kind).toBe('receipt');
    expect(t.receipt).toMatchObject({ items: [0, 1, 2], sum: 9.85, printed: 9.85, against: 3 });
    expect(t.flags.map(f => f.why)).toEqual([expect.stringMatching(/letters looked like digits/), expect.stringMatching(/60% sure/)]);
    const book = paperBook([{ page: 0, t }]);
    expect(book.map(s => s.name)).toEqual(['Page 1', 'Check these']);
    expect(book[0].cells.get('7,1')).toBe('=B1+B2+B3');
    expect(book[0].cells.get('8,1')).toBe('=B4-B8');
    expect(book[0].styles.get('2,1')?.fill).toBeTruthy();
    expect(book[1].cells.get('1,1')).toBe('B3');
  });
  it('catches a receipt whose items do not add up to the printed total', () => {
    const t = readPaper([...line(10, [[10, 'Tea'], [200, '2.00']]), ...line(30, [[10, 'Cake'], [200, '3.00']]), ...line(50, [[10, 'Total'], [200, '6.00']])]);
    expect(t.flags.at(-1)?.why).toMatch(/add up to 5.00, not 6.00/);
  });
  it('keeps columns of a printed table apart', () => {
    const t = readPaper([
      ...line(10, [[10, 'Site'], [120, 'Uptime'], [220, 'Loss']]),
      ...line(30, [[10, 'Ottawa North'], [120, '99.95'], [220, '0.2']]),
      ...line(50, [[10, 'Nepean'], [120, '98.10'], [220, '1.4']]),
    ]);
    expect(t.rows).toEqual([['Site', 'Uptime', 'Loss'], ['Ottawa North', '99.95', '0.2'], ['Nepean', '98.10', '1.4']]);
    expect(t.kind).toBe('table');
    expect(t.nums[1]).toEqual([null, 99.95, 0.2]);
  });
});

describe('Paper to Data edge cases', () => {
  it('keeps leading-zero numbers as text and counts discounts as items', () => {
    expect(readNumber('000123')).toBeNull();
    expect(readNumber('0.50')?.v).toBe(0.5);
    const t = readPaper([...line(10, [[10, 'Tea'], [200, '4.00']]), ...line(30, [[10, 'Discount'], [200, '(1.00)']]), ...line(50, [[10, 'Subtotal'], [200, '3.00']]), ...line(70, [[10, 'Total'], [200, '3.00']])]);
    expect(t.flags).toEqual([]);
    expect(t.receipt?.items).toEqual([0, 1]);
  });
});

describe('Paper to Data currency', () => {
  it('keeps the currency the paper is in', () => {
    expect(readNumber('€ 12,50')).toMatchObject({ v: 12.5, cur: 'EUR' });
    expect(readNumber('Tk 250')).toMatchObject({ v: 250, cur: 'BDT' });
    expect(readNumber('$4.00')?.cur).toBeUndefined();
    const t = readPaper([...line(10, [[10, 'Cha'], [200, '৳ 20']]), ...line(30, [[10, 'Total'], [200, '৳ 20']])]);
    expect(t.cur).toBe('BDT');
    expect(paperBook([{ page: 0, t }])[0].styles.get('0,1')).toMatchObject({ fmt: 'currency', cur: 'BDT' });
  });
});

describe('Checking a value', () => {
  it('takes the corrected value, clears its flags and adds the receipt up again', async () => {
    const { settle } = await import('../src/paper/table');
    const t = readPaper([...line(10, [[10, 'Tea'], [200, '2.00']]), ...line(30, [[10, 'Cake'], [200, '3.00', 50]]), ...line(50, [[10, 'Total'], [200, '6.00']])]);
    expect(t.flags.map(f => f.why).join(' ')).toMatch(/50% sure.*add up to 5.00/);
    expect(t.boxes[1][1]).toMatchObject({ x: 200, y: 30 });
    settle(t, 1, 1, '4.00');
    expect(t.flags).toEqual([]);
    expect(t.nums[1][1]).toBe(4);
  });
});

describe('Paper to Data receipts (review fixes)', () => {
  it('counts a "tax-free" item as an item and skips payment lines after the subtotal', () => {
    const words = [
      ...line(10, [[10, 'Tax-free tea'], [200, '3.00']]),
      ...line(30, [[10, 'Bagel'], [200, '2.00']]),
      ...line(50, [[10, 'Subtotal'], [200, '5.00']]),
      ...line(70, [[10, 'HST'], [200, '0.65']]),
      ...line(90, [[10, 'Cash'], [200, '10.00']]),
      ...line(110, [[10, 'Total'], [200, '5.65']]),
    ];
    const t = readPaper(words);
    expect(t.receipt).toMatchObject({ items: [0, 1], sum: 5 });
    expect(t.flags).toEqual([]);
  });
});

describe('Paper to Data: a gift card bought after the subtotal', () => {
  it('is added to the subtotal like a fee, not left out as a payment', () => {
    const words = [
      ...line(10, [[10, 'Bagel'], [200, '2.00']]),
      ...line(30, [[10, 'Subtotal'], [200, '2.00']]),
      ...line(50, [[10, 'Gift card'], [200, '25.00']]),
      ...line(70, [[10, 'Total'], [200, '27.00']]),
      ...line(90, [[10, 'Gift card'], [200, '27.00']]),
    ];
    const t = readPaper(words);
    expect(t.receipt).toMatchObject({ totalRow: 3, sum: 2 });
    expect(t.flags).toEqual([]);
  });
  it('an amount read with a colon among amounts with decimal points is read as the decimal and flagged', () => {
    const t = readPaper([
      ...line(10, [[10, 'Coffee beans'], [150, '2'], [200, '24.50']]),
      ...line(30, [[10, 'Milk'], [150, '1'], [200, '3:25']]),
      ...line(50, [[10, 'Bread loaf'], [150, '3'], [200, '12.00']]),
      ...line(70, [[10, 'Total'], [200, '39.75']]),
    ]);
    expect(t.rows[1]).toEqual(['Milk', '1', '3.25']);
    expect(t.nums[1][2]).toBe(3.25);
    expect(t.flags.filter(f => f.r === 1 && f.c === 2).map(f => f.why)).toEqual(['read "3:25" as 3.25: the other amounts have a decimal point']);
    expect(t.flags.some(f => f.sum)).toBe(false);
    /* (a column of times stays as it is) */
    const times = readPaper([...line(10, [[10, 'Start'], [200, '9:30']]), ...line(30, [[10, 'Lunch'], [200, '12:15']]), ...line(50, [[10, 'End'], [200, '17:45']])]);
    expect(times.rows.map(r => r[1])).toEqual(['9:30', '12:15', '17:45']);
    expect(times.flags).toEqual([]);
  });
});

describe('rows and cells from tight or uneven writing', () => {

  const W = (s: string, x: number, y: number, h = 12, w = s.length * 7) => ({ s, x, y, w, h });
  it('a tall word does not pull the next row in', () => {
    const t = readPaper([W('Router', 10, 100), W('(PE1)', 80, 96, 22), W('12', 200, 100), W('Switch', 10, 115), W('4', 200, 115)]);
    expect(t.rows.length).toBe(2);
    expect(t.rows[1].join('|')).toMatch(/Switch/);
  });
  it('widely spaced words stay one cell; narrow columns still come apart', () => {
    // words with big spaces in one description, then two narrow number columns 9 px apart
    const line = (y: number, words: [string, number][], a: string, b: string) => [...words.map(([s, x]) => W(s, x, y)), W(a, 220, y, 12, 14), W(b, 243, y, 12, 14)];
    const t = readPaper([
      ...line(100, [['Fibre', 10], ['patch', 70], ['cord', 130]], '12', '34'),
      ...line(116, [['SFP', 10], ['optic', 52], ['10G', 118]], '56', '78'),
      ...line(132, [['Rack', 10], ['shelf', 64]], '90', '11'),
    ]);
    expect(t.rows[0].filter(Boolean)).toEqual(['Fibre patch cord', '12', '34']);
    expect(t.rows[2].filter(Boolean)).toEqual(['Rack shelf', '90', '11']);
  });
});
