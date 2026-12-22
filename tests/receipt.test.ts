// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { compareText, wordCounts, numberCounts, exactNumber, receiptText, needsLook, NOT_CHECKED } from '../src/inspect/receipt';

const u = (text: string, where = 'Paragraph 1', page?: number) => ({ where, text, page });

describe('conversion check', () => {
  it('words and numbers', () => {
    expect([...wordCounts('Conver-\nsion of the ﬁle, the end')]).toEqual([['conversion', 1], ['of', 1], ['the', 2], ['file', 1], ['end', 1]]);
    expect(numberCounts('Total 1,234.50 and 1234.5 on 2026-12-15').get('1234.5')).toBe(2);
    expect(numberCounts('7 apples').size).toBe(0);
  });
  it('a full PDF passes', () => {
    const c = compareText([u('Rent is $1,250.00 a month, due on day 15.')], [u('Rent is $1,250.00 a month,', 'Page 1', 1), u('due on day 15.', 'Page 2', 2)], 2);
    expect(c.every(x => x.ok)).toBe(true);
  });
  it('missing words, numbers and empty pages are said', () => {
    const c = compareText([u('Rent is $1,850.00 a month. The tenant pays heat.'), u('speaker notes only', 'Note')], [u('Rent is $1,250.00 a month.', 'Page 1', 1)], 2);
    const by = Object.fromEntries(c.map(x => [x.id, x]));
    expect(by.words.ok).toBe(false);
    expect(by.words.detail).toEqual(expect.arrayContaining(['tenant', 'pays', 'heat']));
    expect(by.words.detail).not.toContain('speaker');
    expect(by.numbers.ok).toBe(false);
    expect(by.numbers.detail).toEqual(['1850']);
    expect(by.pages.ok).toBe(false);
    expect(by.pages.detail).toEqual(['Page 2']);
  });
  it('the receipt always says what it did not check', () => {
    const r = { from: 'a.docx', to: 'a.pdf', at: 0, engine: 'pdfbrick' as const, checks: compareText([u('one two')], [u('one two', 'Page 1', 1)], 1), notChecked: NOT_CHECKED(), notes: [] };
    expect(needsLook(r)).toBe(false);
    expect(receiptText(r)).toMatch(/Not checked: how the pages look/);
    expect(needsLook({ ...r, notes: ['2 hidden slides were left out'] })).toBe(true);
  });
});

describe('numbers as written (review PB-01 to PB-04, PB-09, PB-11)', () => {
  const nums = (a: string, b: string, pages = 1) => compareText([u(a)], [u(b, 'Page 1', 1)], pages).filter(c => c.id === 'numbers' || c.id === 'added');
  it('a sign is part of the number', () => {
    expect(nums('Refund -125', 'Refund 125')[0]).toMatchObject({ ok: false, detail: ['-125'] });
    expect(nums('Refund (125.00)', 'Refund 125.00')[0].ok).toBe(false);
    expect(nums('Debit 125-', 'Debit 125')[0].ok).toBe(false);
    expect(nums('Refund -$125', 'Refund $125')[0].ok).toBe(false);
    expect(nums('Refund (125.00)', 'Refund -125')[0].ok).toBe(true);
    expect(nums('2026-12-15', '2026-12-15').every(c => c.ok)).toBe(true);
  });
  it('a plain space does not join numbers', () => {
    expect([...numberCounts('12 34')]).toEqual([['12', 1], ['34', 1]]);
    expect(nums('12 34', '1234')[0].ok).toBe(false);
    expect(nums('12 34', '12\n34').every(c => c.ok)).toBe(true);
    expect([...numberCounts('1\u00A0234,50')]).toEqual([['1234.5', 1]]);
  });
  it('every amount counts, written exactly', () => {
    expect(nums('Fee 5.00', 'Fee 9.00')[0]).toMatchObject({ ok: false, detail: ['5'] });
    expect(nums('Total 1234.5', 'Total 1,234.50').every(c => c.ok)).toBe(true);
    expect(nums('Ref 9007199254740992', 'Ref 9007199254740993')[0].ok).toBe(false);
    expect(nums('Account 00123', 'Account 123')[0].ok).toBe(false);
    expect(exactNumber('9007199254740993', false)).toBe('9007199254740993');
  });
  it('numbers the PDF adds are said too, page numbers aside', () => {
    const c = nums('Total 100', 'Total 100 and 999');
    expect(c.find(x => x.id === 'added')).toMatchObject({ ok: false, detail: ['999'] });
    expect(nums('Total 100', 'Total 100 12', 12).some(x => x.id === 'added')).toBe(false);
  });
});

describe('the original as a PDF prints it', () => {
  it('an Excel date, share and rounded amount are read as shown, a comment is not', async () => {
    const { writeXlsx, newSheet, key } = await import('../src/office/sheet-io'), { printedUnits } = await import('../src/inspect/receipt');
    const s = newSheet('Main');
    s.cells.set(key(0, 0), '46082'); s.styles.set(key(0, 0), { fmt: 'date' });
    s.cells.set(key(1, 0), '0.256'); s.styles.set(key(1, 0), { fmt: 'percent' });
    s.cells.set(key(2, 0), '00123'); s.styles.set(key(2, 0), { fmt: 'text' });
    const text = (await printedUnits('a.xlsx', writeXlsx([s], 'Main'))).map(u => u.text);
    expect(text.join(' ')).not.toMatch(/46082|0\.256/);
    expect(text[0]).toContain('2026'); expect(text[1]).toMatch(/^2[56](\.\d+)?%$/); expect(text[2]).toBe('00123');
  });
  it('a CSV\'s numbers are its cells', async () => {
    const { printedUnits } = await import('../src/inspect/receipt');
    const units = await printedUnits('c.csv', new TextEncoder().encode('name,code,price\nPen,12,1.50\nBox,34,"1,250.75"\n'));
    expect([...numberCounts(units.map(u => u.text).join('\n')).keys()]).toEqual(['12', '1.5', '34', '1250.75']);
  });
  it('a header that comes on every page is not a number added; one more than the pages is', () => {
    const pages = (n: number) => [1, 2, 3].map(p => u(`Report 2026 page text ${'2026 '.repeat(n - 1)}`, `Page ${p}`, p));
    const added = (n: number) => compareText([u('Report 2026', 'Header'), u('page text')], pages(n), 3).some(c => c.id === 'added');
    expect(added(1)).toBe(false); expect(added(2)).toBe(true);
  });
  it('a word missing from a long file passes, but is not said to be every word', () => {
    const long = Array.from({ length: 400 }, () => 'word').join(' ');
    const w = compareText([u(`${long} gone`)], [u(long, 'Page 1', 1)], 1).find(c => c.id === 'words')!;
    expect(w).toMatchObject({ ok: true, every: false });
  });
});
