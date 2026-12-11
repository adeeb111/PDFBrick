// Round-3 decisions: the limits on reading a workbook stay, and each one that cuts is said (H1-17, T62-20, T66-11).
import { describe, expect, it } from 'vitest';
import { askBooks, readBook, type AskBook } from '../src/agent/book-ask';

const now = new Date(2026, 11, 8);
const sheet = (name: string, text: string) => readBook(`${name}.csv`, new TextEncoder().encode(text))[0];
const rows = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('\n');

describe('the limits on one sheet (H1-17)', () => {
  it('a column judged from its first 300 filled rows says so', async () => {
    const b: AskBook = { name: 'big.csv', sheets: [sheet('big', `Region,Sales\n${rows(320, i => `R${i % 4},${i}`)}\n`)] };
    const r = await askBooks('total sales', [b], { now });
    expect(r?.value).toBeTruthy();
    expect(r?.notes.join(' ')).toContain('first 300 filled rows');
  });
  it('a small sheet gets no such note', async () => {
    const b: AskBook = { name: 'small.csv', sheets: [sheet('small', `Region,Sales\n${rows(20, i => `R${i % 4},${i}`)}\n`)] };
    expect((await askBooks('total sales', [b], { now }))?.notes.join(' ')).not.toContain('300');
  });
  it('a sheet wider than 200 columns says only the first 200 were read', async () => {
    const head = ['Region', 'Sales', ...Array.from({ length: 205 }, (_, i) => `Extra ${i}`)].join(',');
    const line = (i: number) => [`R${i}`, String(i), ...Array.from({ length: 205 }, () => 'x')].join(',');
    const b: AskBook = { name: 'wide.csv', sheets: [sheet('wide', `${head}\n${rows(5, line)}\n`)] };
    expect((await askBooks('total sales', [b], { now }))?.notes.join(' ')).toContain('first 200 columns');
  });
  it('no heading row in the first 30 rows is said in the steps', async () => {
    const said: string[] = [];
    const b: AskBook = { name: 'nums.csv', sheets: [sheet('nums', `${rows(40, i => `${i},${i * 2}`)}\n`)] };
    expect(await askBooks('total sales', [b], { now, note: s => said.push(s) })).toBeNull();
    expect(said.join(' ')).toContain('No heading row in the first 30 rows');
  });
});

describe('the limit on sheets (T62-20)', () => {
  const many = (n: number, last: string): AskBook => ({ name: 'year.xlsx', sheets: Array.from({ length: n }, (_, i) => sheet(`S${i + 1}`, i === n - 1 ? `${last},Region\n10,North\n20,South\n` : `Week${i},Region\n1,North\n`)) });
  it('a question about a sheet past the first 20 says only 20 were looked at', async () => {
    const said: string[] = [];
    expect(await askBooks('total bonus', [many(21, 'Bonus')], { now, note: s => said.push(s) })).toBeNull();
    expect(said.join(' ')).toContain('Only the first 20 of 21 sheets were looked at');
  });
  it('the same sheet named in the question is still answered', async () => {
    expect((await askBooks('total bonus in S21', [many(21, 'Bonus')], { now }))?.value).toBe('30');
  });
});

describe('what the model is shown (T62-20, T66-11)', () => {
  it('more than 8 sheets and more than 30 columns are said when the model finds nothing', async () => {
    const said: string[] = [];
    const head = Array.from({ length: 32 }, (_, i) => `Col ${i}`).join(','), line = Array.from({ length: 32 }, (_, i) => String(i)).join(',');
    const b: AskBook = { name: 'wide.xlsx', sheets: Array.from({ length: 9 }, (_, i) => sheet(`S${i + 1}`, `${head}\n${line}\n${line}\n`)) };
    await askBooks('total frobnication', [b], { now, ask: async () => '{"found":false,"formula":"","title":""}', note: s => said.push(s) });
    expect(said.join(' ')).toContain('only the first 8 sheets');
    expect(said.join(' ')).toContain('only the first 30 columns');
  });
  it('and in the reply when the model answers', async () => {
    const head = Array.from({ length: 32 }, (_, i) => `Col ${i}`).join(','), line = Array.from({ length: 32 }, (_, i) => String(i)).join(',');
    const b: AskBook = { name: 'wide.xlsx', sheets: [sheet('S1', `${head}\n${line}\n${line}\n`)] };
    const r = await askBooks('total frobnication', [b], { now, ask: async () => '{"found":true,"formula":"=SUM(S1!A2:A3)","title":"Total"}' });
    expect(r?.from).toBe('model');
    expect(r?.notes.join(' ')).toContain('only the first 30 columns');
  });
});
