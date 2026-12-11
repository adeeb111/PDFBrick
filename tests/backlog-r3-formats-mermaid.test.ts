// @vitest-environment happy-dom
// Round-3 backlog, formats group: Mermaid flowcharts (T45-8, T58-10, T59-10, T65-29, T73-7, T74-16, T60-8, T61-17,
// T65-28, T62-17, T71-10, T72-1, T57-8).
import { describe, it, expect } from 'vitest';
import { parseMermaid, looksLikeMermaid, mermaidClip, layers } from '../src/draw/mermaid';

const label = (src: string, id = 'A') => parseMermaid(src).nodes.find(n => n.id === id)!.label;

describe('Mermaid labels', () => {
  it("Mermaid's own codes: #quot; #35; #9829; (T45-8)", () => {
    expect(label('graph TD\nA["He said #quot;ship it#quot; #35;1 #9829;"] --> B')).toBe('He said "ship it" #1 ♥');
  });
  it('HTML entities by name, decimal and hex number (T58-10, T65-29, T59-10)', () => {
    expect(label('graph TD\nA["A &lt; B &copy;"] --> B')).toBe('A < B ©');
    expect(label('graph TD\nA["A &#60; B"] --> B')).toBe('A < B');
    expect(label('graph TD\nA["A &#x3C; B"] --> B')).toBe('A < B');
  });
  it('an escaped quote is a quote, and does not end the label for ; or %% (T73-7, T74-16)', () => {
    expect(label('graph TD\n  A["say \\"hi\\"; done"] --> B')).toBe('say "hi"; done');
    const g = parseMermaid('graph TD\n  A["say \\"hi there"] --> B; C["y"] --> D %% a note');
    expect(g.nodes.find(n => n.id === 'A')!.label).toBe('say "hi there');
    expect(g.edges.map(e => `${e.a}${e.b}`)).toEqual(['AB', 'CD']);
  });
});

describe('Mermaid headers and extras', () => {
  it('front matter before the flowchart (T60-8)', () => {
    const src = '---\ntitle: Order flow\n---\ngraph TD\nA[Start] --> B[End]';
    expect(looksLikeMermaid(src)).toBe(true);
    expect(parseMermaid(src).nodes.length).toBe(2);
  });
  it('accessibility title and description, one line or a block (T61-17, T65-28)', () => {
    expect(parseMermaid('graph TD\naccTitle: My chart\naccDescr: What it shows\nA --> B').edges.length).toBe(1);
    expect(parseMermaid('graph TD\naccDescr {\n  a longer\n  description\n}\nA --> B').edges.length).toBe(1);
  });
  it('an init block over several lines (T62-17)', () => {
    expect(parseMermaid("graph TD\n%%{init: {\n 'theme': 'base'\n}}%%\nA --> B").edges.length).toBe(1);
  });
  it('x--x and o--o links (T71-10)', () => {
    expect(parseMermaid('graph TD\nA x--x B').edges[0]).toMatchObject({ a: 'A', b: 'B', arrow: 'both' });
    expect(parseMermaid('graph TD\nA o--o B').edges[0]).toMatchObject({ a: 'A', b: 'B', arrow: 'both' });
  });
});

describe('Mermaid layout', () => {
  it('a chain of 12,000 boxes is laid out without overflowing the stack (T72-1)', () => {
    const n = 12000, nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, label: `n${i}`, shape: 'box' as const }));
    const edges = nodes.slice(1).map((x, i) => ({ a: `n${i}`, b: x.id, arrow: 'to' as const }));
    const L = layers({ dir: 'TD', nodes, edges });
    expect(L.get(`n${n - 1}`)).toBe(n - 1);
  });
  it('a long Chinese label gets a box tall enough for all its lines (T57-8)', () => {
    const cjk = '流'.repeat(39), latin = 'a'.repeat(39);
    const page = mermaidClip(parseMermaid(`graph TD\nA["${cjk}"] --> B["${latin}"]`), 0, 0).page;
    const [a, b] = page.boxes;
    /* 39 wide letters need three lines of the widest box; the same count of narrow ones fits in two */
    expect(a.h).toBeGreaterThanOrEqual(3 * 15 + 18);
    expect(b.h).toBeLessThan(a.h);
  });
});
