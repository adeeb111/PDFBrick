// Round-3 decisions: how a question that asks several things is split (T64-10, T68-17, T77-20).
import { describe, expect, it } from 'vitest';
import { parts, MOST_PARTS } from '../src/agent/evidence';

describe('"X and the Y" takes the first part\'s lead (T64-10)', () => {
  it.each([
    ['what is the rent and the due date?', ['what is the rent?', 'what is the due date?']],
    ['what is the rent and the lease end?', ['what is the rent?', 'what is the lease end?']],
    ['who is the landlord and the tenant?', ['who is the landlord?', 'who is the tenant?']],
  ])('%s', (q, want) => expect(parts(q)).toEqual(want));
  it.each([
    'what is the difference between the rent and the deposit?',
    'what is the total of the rent and the deposit?',
    'what are both the rent and the deposit?',
    'compare the rent and the deposit',
  ])('a question that puts them together is not split: %s', q => expect(parts(q)).toEqual([q]));
});

describe('up to eight parts (T68-17, T77-20)', () => {
  it('five questions are five parts', () => {
    expect(parts('What is the rent? When does the lease end? Who signed it? What is the total? How many pages are there?')).toHaveLength(5);
  });
  it('eight is the most; nine is answered as one question', () => {
    expect(MOST_PARTS).toBe(8);
    const ask = (n: number) => Array.from({ length: n }, (_, i) => `what is item ${i + 1}?`).join(' ');
    expect(parts(ask(8))).toHaveLength(8);
    expect(parts(ask(9))).toHaveLength(1);
  });
});
