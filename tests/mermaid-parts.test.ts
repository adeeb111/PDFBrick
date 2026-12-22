import { describe, it, expect } from 'vitest';
import { parseMermaid, mermaidClip } from '../src/draw/mermaid';
import { crosses, linkRoute, toPrims } from '../src/draw/display';
import { readMermaid } from '../src/formats/diagrams';
import type { DBox, DPage } from '../src/draw/model';

const draw = (src: string) => mermaidClip(parseMermaid(src), 300, 300).page;
const named = (p: DPage, name: string) => p.boxes.find(b => b.text === name)!;
/** The frame of a part, found by its title (titles and frames come in the same order). */
const frame = (p: DPage, title: string) => p.boxes.filter(b => b.fill === 'none')[p.texts.findIndex(x => x.text === title)];
const inside = (a: DBox, b: DBox) => Math.abs(a.x - b.x) <= (b.w - a.w) / 2 && Math.abs(a.y - b.y) <= (b.h - a.h) / 2;
const apart = (a: DBox, b: DBox) => Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2;
/** Every box and part is beside or wholly inside every other. */
const tidy = (p: DPage) => p.boxes.every((a, i) => p.boxes.slice(0, i).every(b => apart(a, b) || (b.fill === 'none' && inside(a, b)) || (a.fill === 'none' && inside(b, a))));

describe('Mermaid parts (subgraph)', () => {
  it('lays each part out in its own direction, parts in parts too', () => {
    const p = draw(`flowchart LR
  subgraph TOP
    direction TB
    subgraph B1
        direction RL
        i1 -->f1
    end
    subgraph B2
        direction BT
        i2 -->f2
    end
  end
  A --> TOP --> B
  B1 --> B2`);
    const top = frame(p, 'TOP'), b1 = frame(p, 'B1'), b2 = frame(p, 'B2');
    expect(named(p, 'A').x).toBeLessThan(top.x); expect(top.x).toBeLessThan(named(p, 'B').x);
    expect(b1.y).toBeLessThan(b2.y); expect(b1.x).toBe(b2.x);
    expect(named(p, 'f1').x).toBeLessThan(named(p, 'i1').x); expect(named(p, 'f1').y).toBe(named(p, 'i1').y);
    expect(named(p, 'f2').y).toBeLessThan(named(p, 'i2').y);
    expect(inside(b1, top) && inside(b2, top) && inside(named(p, 'i1'), b1) && inside(named(p, 'f2'), b2)).toBe(true);
    expect(tidy(p)).toBe(true);
    /* links to a part end at its frame */
    expect(p.links.filter(l => l.a === top.id || l.b === top.id)).toHaveLength(2);
    expect(p.links).toHaveLength(5);
  });
  it('a part with a box linked to the outside takes the direction round it; a link to the part itself does not count', () => {
    const p = draw(`flowchart LR
    subgraph s1
        direction TB
        top1 --> bottom1
    end
    subgraph s2
        direction TB
        top2 --> bottom2
    end
    outside --> s1
    outside --> top2`);
    expect(named(p, 'top1').y).toBeLessThan(named(p, 'bottom1').y); expect(named(p, 'top1').x).toBe(named(p, 'bottom1').x);
    expect(named(p, 'top2').x).toBeLessThan(named(p, 'bottom2').x); expect(named(p, 'top2').y).toBe(named(p, 'bottom2').y);
  });
  it('reads ids, titles, a part named before it is written, an empty part, and which part a box is in', () => {
    const g = parseMermaid(`flowchart TB
  x --> two
  subgraph one ["First (1)"]
    a --> b
  end
  subgraph two
    one
    c
  end
  subgraph The third part
    b --> d
  end
  subgraph none[Nothing here]
  end`);
    expect(g.parts).toEqual([{ id: 'one', title: 'First (1)', in: 'two' }, { id: 'two', title: 'two' }, { id: 'subgraph 3', title: 'The third part' }]);
    expect(Object.fromEntries(g.nodes.map(n => [n.label, n.in]))).toEqual({ x: undefined, a: 'one', b: 'one', c: 'two', d: 'subgraph 3', 'Nothing here': undefined });
  });
  it('odd nesting is still drawn: a part linked to itself and to its own box, a missing or extra end', () => {
    for (const src of ['graph TD\nsubgraph P\na\nend\nP --> P\nP --> a\na --> P', 'graph TD\nsubgraph P\na --> b', 'graph TD\na --> b\nend', 'graph TD\nsubgraph P\nsubgraph Q\nP --> a\nend\nQ\nend']) {
      const p = draw(src); expect(tidy(p)).toBe(true);
      for (const b of p.boxes) expect([b.x, b.y, b.w, b.h].every(Number.isFinite)).toBe(true);
      expect(toPrims(p).length).toBeGreaterThan(0);
    }
  });
});

describe('Mermaid links and labels', () => {
  const through = (p: DPage) => p.links.filter(l => { const { pts } = linkRoute(p, l)!; return p.boxes.some(b => b.id !== l.a && b.id !== l.b && pts.some((q, i) => i > 0 && crosses(pts[i - 1], q, { left: b.x - b.w / 2, right: b.x + b.w / 2, top: b.y - b.h / 2, bottom: b.y + b.h / 2 }))); }).length;
  it('a link over several rows goes round the boxes between', () => {
    for (const d of ['TD', 'LR', 'BT', 'RL']) expect(through(draw(`graph ${d}\nA --> B --> C --> D --> E --> F\nA --> F\nA --> D\nB --> E\nA --> G --> F\nF --> A`)), d).toBe(0);
  });
  it('two links between the same boxes do not lie on each other', () => {
    const p = draw('graph TD\nA -->|yes| B\nB -->|no| A'), [a, b] = p.links.map(l => linkRoute(p, l)!.pts);
    expect(Math.abs(a[0].x - b[b.length - 1].x)).toBeGreaterThan(10);
  });
  it('the words on a link are not cut, side by side or downwards', () => {
    for (const d of ['TD', 'LR']) {
      const words = toPrims(draw(`graph ${d}\nA -->|a rather long label on this link| B`)).filter(q => q.t === 'text').map(q => (q.t === 'text' ? q.s : ''));
      expect(words).toContain('a rather long label on this link');
    }
  });
  it('a file opens with every link on its page', async () => {
    const [d] = await readMermaid('graph LR\nA --> B --> C --> D\nD --> A\nA --> C\nB --> D\nA --> D\nD --> B\nsubgraph P\nB\nend');
    for (const l of d.page.links) for (const q of linkRoute(d.page, l)!.pts) expect(q.x > 0 && q.y > 0 && q.x < d.w && q.y < d.h).toBe(true);
  });
  it('(((double circle))) is read', () => expect(parseMermaid('graph TD\nA(((Stop))) --> B').nodes[0]).toMatchObject({ label: 'Stop', shape: 'circle' }));
});
