import { describe, it, expect } from 'vitest';
import { joinSplitWords, joinedWithMap, crossesSplit, HYPHEN_BREAK } from '../src/search/split-words';

describe('round 3: words split at a line end (T125-1, H9-25)', () => {
  it('a lone carriage return is a line end (T125-1)', () => {
    expect(joinSplitWords('exam-\rple')).toBe('example');
    expect(joinedWithMap('ab\rcd').text).toBe('ab\ncd');
    expect(joinedWithMap('ab\r\ncd').text).toBe('ab\ncd');
    expect(joinedWithMap('exam￾\rple').text).toBe('example');
  });
  it('in-document search joins a word split by a plain hyphen, and maps it back (H9-25)', () => {
    const raw = 'an exam-\nple here';
    expect(HYPHEN_BREAK.test(raw)).toBe(true);
    const j = joinedWithMap(raw, true);
    expect(j.text).toBe('an example here');
    const i = j.text.indexOf('example');
    expect(raw.slice(j.at[i], j.at[i + 6] + 1)).toBe('exam-\nple');
    expect(crossesSplit(raw.slice(j.at[i], j.at[i + 6] + 1))).toBe(true);
    expect(joinedWithMap('exam-\r\nple', true).text).toBe('example');
    expect(joinedWithMap('exam-\rple', true).text).toBe('example');
  });
  it('keeps a hyphen before a capital, a digit or mid-line, and leaves patterns alone without the option', () => {
    expect(joinedWithMap('North-\nEast', true).text).toBe('North-\nEast');
    expect(joinedWithMap('well-known', true).text).toBe('well-known');
    expect(joinedWithMap('exam-\nple').text).toBe('exam-\nple');
    expect(crossesSplit('well-known')).toBe(false);
  });
});
