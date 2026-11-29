import { describe, it, expect } from 'vitest';
import { pieces } from '../src/app/aloud-text';

describe('read aloud pieces', () => {
  it('joins short sentences, mends hyphenated line ends and splits very long runs', () => {
    expect(pieces('')).toEqual([]);
    expect(pieces('One. Two!  Three?')).toEqual(['One. Two! Three?']);
    expect(pieces('A net-\nwork is up.')).toEqual(['A network is up.']);
    const long = `${'word '.repeat(120)}end.`;
    const out = pieces(long);
    expect(out.length).toBeGreaterThan(1);
    expect(out.every(p => p.length <= 300)).toBe(true);
  });
});
