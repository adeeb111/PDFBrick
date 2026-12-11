// @vitest-environment happy-dom
// Round-3 decisions: a whole-book summary takes at most 20 parts, spread over the book, and says so (T66-13).
import { describe, it, expect } from 'vitest';
import { summarize, type Here } from '../src/agent/here';

const book = (n: number): Here => {
  const pages = Array.from({ length: n }, (_, i) => `The voyage of ship number ${i + 1} carried cargo ${i + 1} to harbour ${i + 1}. Ship ${i + 1} reached harbour ${i + 1} after many days at sea with its cargo.`);
  return { name: 'Ships.pdf', pages: n, outline: async () => pages.map((_, i) => ({ title: `Chapter ${i + 1}`, page: i, level: 0 })), text: async p => pages[p] ?? '', go: () => {} };
};

describe('a whole-book summary (T66-13)', () => {
  it('a book of 25 chapters: 20 lines spread through it, the last chapters included, and a note', async () => {
    const said: string[] = [];
    const lines = await summarize(book(25), 'whole', 7, s => said.push(s));
    expect(lines).toHaveLength(20);
    expect(Math.max(...lines.map(l => l.page))).toBeGreaterThanOrEqual(22);
    expect(said.join(' ')).toContain('The book has 25 parts: 20 of them');
  });
  it('a book of 12 chapters: every chapter, and no note', async () => {
    const said: string[] = [];
    expect(await summarize(book(12), 'whole', 7, s => said.push(s))).toHaveLength(12);
    expect(said).toEqual([]);
  });
});
