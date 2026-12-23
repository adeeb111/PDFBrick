// @vitest-environment happy-dom
/* Mermaid sequence diagrams as drawings: in order, joined to the right lines, nothing over anything else. */
import { describe, expect, it } from 'vitest';
import { looksLikeMermaid, mermaidDrawing } from '../src/draw/mermaid';
import { parseSequence, sequenceClip } from '../src/draw/sequence';
import { readMermaid } from '../src/formats/diagrams';

export const LOGIN = `---
title: Sign in
---
sequenceDiagram
  %% a comment
  autonumber
  actor U as User
  participant W as Web app
  box rgb(240,240,240) Back office
  participant A as Auth server
  participant D as Database
  end
  U->>+W: Name and password
  W->>+A: Check them<br/>please
  A->>D: Find the user
  D-->>A: The user; or nothing
  alt right password
    A-->>W: Yes
    W-->>U: Welcome
  else wrong
    A--xW: No
    loop three times
      W-->>U: Try again
    end
  end
  deactivate A
  Note over U,W: The session lasts 8 hours
  W->>W: Write it down
  Note right of D: Kept for a year
  W-)-U: Good bye`;

describe('a sequence diagram', () => {
  it('is told from other text, front matter and comments passed over', () => { expect(looksLikeMermaid(LOGIN)).toBe(true); expect(looksLikeMermaid('sequenceDiagrams are nice')).toBe(false); });
  it('is read whole', () => {
    const g = parseSequence(LOGIN); expect(g.title).toBe('Sign in'); expect(g.groups).toEqual(['Back office']); expect(g.who.map(w => w.name)).toEqual(['User', 'Web app', 'Auth server', 'Database']); expect(g.who.map(w => w.group)).toEqual([undefined, undefined, 1, 1]);
    const said = g.steps.filter(s => s.k === 'say'); expect(said).toHaveLength(10); expect(said[1]).toMatchObject({ a: 'W', b: 'A', text: 'Check them\nplease', dash: false, arrow: 'to' }); expect(said[3]).toMatchObject({ dash: true, text: 'The user; or nothing' }); expect(said[6]).toMatchObject({ lost: true });
  });
  it('every message is a level link between its two lines, one below the other', () => {
    const p = mermaidDrawing(LOGIN, 300, 300).page, box = new Map(p.boxes.map(b => [b.id, b])), ys: number[] = [];
    expect(p.links).toHaveLength(9);
    for (const l of p.links) { const a = box.get(l.a)!, b = box.get(l.b)!, ya = a.y + (l.ja!.v * a.h) / 2, yb = b.y + (l.jb!.v * b.h) / 2; expect(Math.abs(ya - yb)).toBeLessThan(0.01); expect(Math.abs(l.ja!.v)).toBeLessThan(1); ys.push(ya); }
    expect(ys).toEqual([...ys].sort((a, b) => a - b)); expect(p.texts.some(x => x.text === '1. Name and password')).toBe(true); expect(p.ink.some(k => k.kind === 'arrow')).toBe(true);
  });
  it('the names do not lie over each other, however long', () => {
    const g = parseSequence('sequenceDiagram\nparticipant A as The first of the very long names in here\nparticipant B as The second of the very long names in here\nA->>B: hi\nB->>C: a message that is longer than the room there is between two of them, so it wraps'), p = sequenceClip(g, 0, 0).page, heads = p.boxes.filter(b => b.text);
    for (let i = 1; i < heads.length; i++) expect(heads[i].x - heads[i].w / 2).toBeGreaterThan(heads[i - 1].x + heads[i - 1].w / 2);
  });
  it('a line it does not know is named', () => { expect(() => parseSequence('sequenceDiagram\nA->>B: x\nA wobbles B')).toThrow('A wobbles B'); expect(() => parseSequence('sequenceDiagram\nend')).toThrow('end'); expect(() => parseSequence('sequenceDiagram\n')).toThrow(); });
  it('opens from a file, all of it on the page', async () => { const [d] = await readMermaid(LOGIN); for (const b of d.page.boxes) { expect(b.x - b.w / 2).toBeGreaterThanOrEqual(0); expect(b.x + b.w / 2).toBeLessThanOrEqual(d.w + 1); } });
});
