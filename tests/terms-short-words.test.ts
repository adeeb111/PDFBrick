// PDFBrick reads words as MindBot does (mindbot/terms): a short word's plural or verb form is its word, so a question
// finds the form the file uses.
import { describe, expect, it } from 'vitest';
import { stem, terms } from '../src/search/terms';

describe('short words find their other forms', () => {
  it.each([['end', 'ends'], ['fee', 'fees'], ['day', 'days'], ['lease', 'leases'], ['lease', 'leased'], ['agree', 'agreed']])('%s and %s are one word', (a, b) => {
    expect(stem(b)).toBe(stem(a));
  });
  it('a question meets the words of the file', () => {
    const file = new Set(terms('The lease ends on the last day. Late fees apply after 5 days.'));
    for (const w of terms('When does the lease end? What is the fee per day?')) expect(file.has(w)).toBe(true);
  });
  it('a word ending in s that is not a plural stays whole', () => {
    for (const w of ['this', 'plus', 'news', 'bias', 'gas']) expect(stem(w)).toBe(w);
  });
});
