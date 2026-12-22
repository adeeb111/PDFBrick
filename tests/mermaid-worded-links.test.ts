// @vitest-environment happy-dom
// Mermaid flowcharts: words in a link need no spaces round them, and quoted words are only words, whatever is in them.
import { describe, it, expect } from 'vitest';
import { parseMermaid } from '../src/draw/mermaid';

const read = (...l: string[]) => { const g = parseMermaid(`flowchart LR\n${l.join('\n')}`); return { boxes: g.nodes.map(n => n.label), links: g.edges.map(e => [e.a, e.b, e.label, e.arrow, e.dash, e.thick]) }; };
describe('Mermaid: words in links and labels', () => {
  const link = (label: string | undefined, arrow = 'to', dash = '', thick = false) => [['A', 'B', label, arrow, dash, thick]];
  for (const [line, want] of [
    ['A--No-->B', link('No')], ['A--text---B', link('text', '')], ['A -- some words --> B', link('some words')], ['A -- x > 5 --> B', link('x > 5')],
    ['A ==text==> B', link('text', 'to', '', true)], ['A == big one === B', link('big one', '', '', true)], ['A -.text.-> B', link('text', 'to', 'dot')], ['A -. maybe .- B', link('maybe', '', 'dot')],
    ['A <-- both --> B', link('both', 'both')], ['A e1@--> B', link(undefined)], ['A -- "a --> b" --> B', link('a --> b')], ['A -->|yes, "no"| B', link('yes, "no"')], ['A -- re-try it --> B', link('re-try it')],
  ] as const) it(line, () => { expect(read(line).links).toEqual(want); });
  it('quoted labels keep dashes, brackets and dots', () => {
    expect(read('A["Step 1 -- check"] --> B["list[0]"]', 'B --> C("round (x)")', 'C --> D{"ok? {y}"} --> E["x == y ==> z"]', 'E --> F["say -. hi .-> x"]').boxes).toEqual(['Step 1 -- check', 'list[0]', 'round (x)', 'ok? {y}', 'x == y ==> z', 'say -. hi .-> x']);
  });
  it('several links on a line, and what a named link looks like', () => {
    expect(read('A--1-->B--2-->C & D', 'A e1@--> D', 'e1@{ animate: true }')).toEqual({ boxes: ['A', 'B', 'C', 'D'], links: [['A', 'B', '1', 'to', '', false], ['B', 'C', '2', 'to', '', false], ['B', 'D', '2', 'to', '', false], ['A', 'D', undefined, 'to', '', false]] });
  });
  it('a line that is none is still said', () => { expect(() => read('A --> B extra words')).toThrow(); expect(() => read('A -- words B')).toThrow(); });
});
