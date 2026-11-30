import { describe, it, expect } from 'vitest';
import { parseMermaid, mermaidClip, looksLikeMermaid } from '../src/draw/mermaid';

describe('Mermaid flowcharts', () => {
  const src = `flowchart TD
    %% a comment
    A[Customer router] -->|BGP| B{Policy ok?}
    B -- yes --> C((Accept))
    B -.-> D[(Log server)]
    C & D ==> E["Done<br>report"]
    E --- A`;
  it('reads boxes, shapes, labels and link kinds', () => {
    const g = parseMermaid(src);
    expect(g.dir).toBe('TD');
    expect(g.nodes.map(n => [n.id, n.label, n.shape])).toEqual([['A', 'Customer router', 'box'], ['B', 'Policy ok?', 'diamond'], ['C', 'Accept', 'circle'], ['D', 'Log server', 'server'], ['E', 'Done\nreport', 'box']]);
    expect(g.edges).toHaveLength(6);
    expect(g.edges[0]).toMatchObject({ a: 'A', b: 'B', label: 'BGP', arrow: 'to' });
    expect(g.edges[1]).toMatchObject({ a: 'B', b: 'C', label: 'yes' });
    expect(g.edges[2]).toMatchObject({ dash: 'dot', arrow: 'to' });
    expect(g.edges[3]).toMatchObject({ a: 'C', b: 'E', thick: true });
    expect(g.edges[5]).toMatchObject({ a: 'E', b: 'A', arrow: '' });
  });
  it('lays out top to bottom, and the loop back does not stretch it', () => {
    const c = mermaidClip(parseMermaid(src), 300, 400);
    const y = (t: string) => c.page.boxes.find(b => b.text === t)!.y;
    expect(y('Customer router')).toBeLessThan(y('Policy ok?'));
    expect(y('Policy ok?')).toBeLessThan(y('Accept'));
    expect(y('Accept')).toBe(y('Log server'));
    expect(c.page.links).toHaveLength(6);
  });
  it('left to right puts layers side by side', () => {
    const c = mermaidClip(parseMermaid('graph LR\n A --> B --> C'), 0, 0);
    const [a, b, cc] = c.page.boxes;
    expect(a.x).toBeLessThan(b.x); expect(b.x).toBeLessThan(cc.x); expect(a.y).toBe(cc.y);
  });
  it('says so for other diagram kinds and unreadable lines', () => {
    expect(() => parseMermaid('sequenceDiagram\n A->>B: hi')).toThrow(/sequenceDiagram/);
    expect(() => parseMermaid('graph TD\n A --> ')).toThrow(/nothing at its end/);
    expect(looksLikeMermaid('graph TD\nA-->B')).toBe(true);
    expect(looksLikeMermaid('hello')).toBe(false);
  });
});
