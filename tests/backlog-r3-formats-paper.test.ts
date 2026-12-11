// @vitest-environment happy-dom
// Paper to Data: printed formulas kept as text, a total line with a note and a currency code, a column corrected away
// from money, a review stop the fix answered (backlog round 3).
import { describe, it, expect } from 'vitest';
import { readPaper, paperBook, settle, type OcrWord, type PaperTable } from '../src/paper/table';
import { reviewFlags } from '../src/paper/review';

const line = (y: number, cells: [number, string, number?][]): OcrWord[] =>
  cells.flatMap(([x, text, c]) => text.split(' ').map((s, i, all) => ({ s, x: x + all.slice(0, i).join(' ').length * 6 + (i ? 6 : 0), y, w: s.length * 6, h: 12, c: c ?? 95 })));

describe('Paper to Data, round 3', () => {
  it('a printed =SUM(...) cell is kept as text, also on Check these (T41-4)', () => {
    const t = readPaper([...line(10, [[10, 'Sum'], [200, '=SUM(B1:B3)', 50]]), ...line(30, [[10, 'Tea'], [200, '2.00']])]);
    const book = paperBook([{ page: 0, t }]);
    expect(book[0].cells.get('0,1')).toBe('=SUM(B1:B3)');
    expect(book[0].styles.get('0,1')?.fmt).toBe('text');
    const row = [...book[1].cells.entries()].find(([, v]) => v === '=SUM(B1:B3)')![0];
    expect(book[1].styles.get(row)?.fmt).toBe('text');
  });
  it('"Total (incl. tax) EUR" is a total line (T96-1)', () => {
    for (const label of ['Total (incl. tax) EUR', 'Total (incl. VAT) USD', 'Total EUR (incl. tax)', 'Total (incl. tax)', 'Total EUR']) {
      const t = readPaper([...line(10, [[10, 'Tea'], [250, '2.00']]), ...line(30, [[10, 'Cake'], [250, '3.00']]), ...line(50, [[10, label], [250, '5.00']])]);
      expect(t.kind, label).toBe('receipt');
    }
    const t = readPaper([...line(10, [[10, 'Tea'], [250, '2.00']]), ...line(30, [[10, 'Total cereal'], [250, '3.00']])]);
    expect(t.kind).toBe('table');
  });
  it('a price corrected to text no longer keeps its column money (T121-1)', () => {
    const t = readPaper([...line(10, [[10, 'Tea'], [200, '$12']]), ...line(30, [[10, 'Cake'], [200, '7']])]);
    expect(t.moneyCols?.[1]).toBe(true);
    settle(t, 0, 1, 'abc');
    expect(t.moneyCols?.[1]).toBe(false);
    const u = readPaper([...line(10, [[10, 'Tea'], [200, '$12']]), ...line(30, [[10, 'Cake'], [200, '$7']])]);
    settle(u, 0, 1, 'abc');
    expect(u.moneyCols?.[1]).toBe(true);
  });
  it('a total stop the fix answered is not shown with an empty reason (T6-7)', async () => {
    const tb: PaperTable = {
      rows: [['Tea', '2.00'], ['Cake', '3.00'], ['Total', '6.00']], nums: [[null, 2], [null, 3], [null, 6]], money: false,
      flags: [{ r: 1, c: 1, why: 'the reader was 50% sure' }, { r: 2, c: 1, why: 'the items add up to 5.00, not 6.00', sum: true }],
      boxes: [[null, null], [null, null], [null, null]], kind: 'receipt',
    };
    const done = reviewFlags([{ page: 0, t: tb }], {} as never, new Uint8Array());
    await new Promise(r => setTimeout(r, 0));
    const input = document.querySelector<HTMLInputElement>('#p2d-v')!;
    input.value = '4.00';
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await new Promise(r => setTimeout(r, 0));
    expect(document.querySelector('.p2d-review')).toBeNull();
    expect(await done).toBe(1);
  });
});
