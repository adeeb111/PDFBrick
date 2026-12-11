// @vitest-environment happy-dom
// Round-3 backlog: what a workbook answer may read and add up (src/agent/book-ask.ts), and the open file's page cap
// said (src/agent/chat.ts).
import { describe, expect, it } from 'vitest';
import { askBooks, readBook, type AskBook } from '../src/agent/book-ask';
import { respond } from '../src/agent/chat';

const now = new Date(2026, 11, 8);
const csv = (text: string, name = 'sales.csv'): AskBook => ({ name, sheets: readBook(name, new TextEncoder().encode(text)) });

describe('a model-written formula reads only the sheets it was shown (H1-14)', () => {
  it('INDIRECT to a hidden sheet is refused', async () => {
    const b = csv('Region,Amount\nNorth,10\nSouth,20\n'), secret = { ...readBook('Secret.csv', new TextEncoder().encode('Pay,Note\n999,x\n'))[0], name: 'Secret', hidden: true };
    b.sheets.push(secret);
    const ask = async () => JSON.stringify({ found: true, formula: '=SUM(sales!B2:B3)+INDIRECT("Secret!A2")' });
    const r = await askBooks('what is the total zorbly figure', [b], { now, ask });
    expect(r?.from === 'model' ? r.value : null).toBeNull();
    const direct = async () => JSON.stringify({ found: true, formula: '=SUM(sales!B2:B3)+Secret!A2' });
    const r2 = await askBooks('what is the total zorbly figure', [b], { now, ask: direct });
    expect(r2?.from === 'model' ? r2.value : null).toBeNull();
  });
});

describe('a currency column of its own (H1-18)', () => {
  it('amounts in two currencies are not added up; one of them is', async () => {
    const b = csv('Region,Currency,Amount\nNorth,USD,10\nSouth,EUR,20\nEast,USD,5\n');
    expect((await askBooks('total amount', [b], { now }))?.title).toBe('Amount is in more than one currency');
    expect((await askBooks('total amount for USD', [b], { now }))?.value).toBe('15');
  });
});

describe('the open file past 600 pages (H1-15)', () => {
  it('the steps say only the first 600 pages are searched', async () => {
    const why: string[] = [];
    const here = { name: 'big.pdf', rev: '1', pages: 700, current: 1, outline: async () => [], text: async () => 'Nothing much.', go: () => undefined };
    await respond('what does the warranty say about water damage?', { docs: async () => [], attached: [], model: false, now, why, here });
    expect(why.join(' ')).toContain("Only the first 600 of the open file's 700 pages are searched");
  });
});
