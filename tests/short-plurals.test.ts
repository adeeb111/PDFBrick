/* A short word finds its plural: fee and fees, day and days (1.3). */
import { it, expect } from 'vitest';
import { stem, terms } from '../src/search/terms';
it.each([['fees', 'fee'], ['days', 'day'], ['ends', 'end'], ['taxs', 'tax'], ['bills', 'bill']])('%s is found as %s', (a, b) => { expect(stem(a)).toBe(stem(b)); });
it.each(['news', 'lens', 'less', 'plus', 'bias', 'x86s'])('%s stays itself', w => { expect(stem(w)).toBe(w); });
it('in a text', () => { expect(terms('Late fees of 30 days')).toEqual(expect.arrayContaining(['fee', '30', 'day'])); });
