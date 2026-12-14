// What Ask reads of a file for a question (PC test 2026-12-14): its first page and the pages with the most words asked,
// at most 40,000 letters, so a few long books cannot crowd out the one bank statement the question is about.
import { describe, it, expect } from 'vitest';
import { pagesAsked } from '../src/agent/ask-docs';

const page = (k: number, text: string) => ({ where: `Page ${k + 1}`, page: k + 1, text });

describe('pagesAsked', () => {
  it('keeps the first page and the pages with the words, best first, in their order', () => {
    const units = [page(0, 'Title'), page(1, 'nothing here'), page(2, 'closing balance of the statement'), page(3, 'the balance'), page(4, 'more nothing')];
    expect(pagesAsked(units, ['balanc', 'statement', 'clos']).map(u => u.page)).toEqual([1, 3, 4]);
  });
  it('a long book gives at most 40,000 letters, its best pages first', () => {
    const units = [page(0, 'Book')].concat(Array.from({ length: 500 }, (_, k) => page(k + 1, (k === 300 ? 'closing balance statement ' : 'balance ') + 'x'.repeat(1000))));
    const got = pagesAsked(units, ['balanc', 'statement', 'clos']);
    expect(got.reduce((n, u) => n + u.text.length, 0)).toBeLessThanOrEqual(40_000);
    expect(got.map(u => u.page)).toContain(302);
  });
  it('a text of one long piece is cut to 40,000 letters', () => {
    expect(pagesAsked([page(0, 'balance '.repeat(20_000))], ['balanc'])[0].text.length).toBe(40_000);
  });
});
