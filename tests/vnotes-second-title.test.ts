// Visual Notes: a second title starts a page of its own; the first keeps its name.
import { describe, it, expect } from 'vitest';
import { parseNotes } from '../src/vnotes/parse';

describe('Visual Notes: titles', () => {
  it('a second title starts a new page', () => {
    const p = parseNotes('# A\n> sub\n## One\nwords\n# B\n## Two\nmore\n# C');
    expect(p.map(x => [x.title, x.sub, x.sections.map(s => s.title), x.line])).toEqual([['A', 'sub', ['One'], 0], ['B', '', ['Two'], 4], ['C', '', [], 7]]);
  });
  it('--- and words before the title are as they were', () => {
    expect(parseNotes('# A\n## One\nx\n---\n# B\n## Two\ny').map(x => x.title)).toEqual(['A', 'B']);
    expect(parseNotes('# A\n## One\nx\n---\n## Two\ny').map(x => x.title)).toEqual(['A', 'A']);
    expect(parseNotes('words first\n# A').map(x => x.title)).toEqual(['A']);
  });
});
