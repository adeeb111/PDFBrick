import { describe, it, expect } from 'vitest';
import { parseMermaid as parse } from '../src/draw/mermaid';

describe('mermaid', () => {
  it('ids with - and ., a ; inside a label, and a loop', () => {
    const g = parse('flowchart LR\n web-1 --> db.main["A; B"]\n db.main --> db.main');
    expect(g.nodes.map(n => n.id)).toEqual(['web-1', 'db.main']);
    expect(g.nodes[1].label).toBe('A; B');
    expect(g.edges).toHaveLength(2);
  });
});
