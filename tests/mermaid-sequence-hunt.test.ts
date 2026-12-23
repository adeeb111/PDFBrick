// @vitest-environment happy-dom
/* Sequence diagrams as Mermaid documents them: every arrow, menus, numbers, groups; and long words kept in their place. */
import { describe, expect, it } from 'vitest';
import { looksLikeMermaid } from '../src/draw/mermaid';
import { textWidth } from '../src/draw/display';
import { parseSequence, sequenceClip } from '../src/draw/sequence';
const read = (s: string) => parseSequence(`sequenceDiagram\n${s}`), says = (s: string) => read(s).steps.filter(q => q.k === 'say'), names = (s: string) => read(s).who.map(w => w.name);
const draw = (s: string) => sequenceClip(read(s), 0, 0).page;

describe('a sequence diagram as Mermaid documents it', () => {
  it('half arrows, crosses and the () of central connections make nobody new', () => {
    for (const a of ['-|\\', '-|/', '-\\\\', '-//', '--|\\', '--|/', '--\\\\', '--//']) expect(says(`A${a}B: x`)[0], a).toMatchObject({ a: 'A', b: 'B', arrow: 'to', dash: a.startsWith('--') });
    for (const a of ['/|-', '\\|-', '//-', '\\\\-', '/|--', '\\|--', '//--', '\\\\--']) expect(says(`A${a}B: x`)[0], a).toMatchObject({ a: 'A', b: 'B', arrow: 'from', dash: a.endsWith('--') });
    expect(names('A->>()B: x\nA()->>B: y\nA()/|-()B: z')).toEqual(['A', 'B']); expect(says('A-XB: x')[0]).toMatchObject({ lost: true });
  });
  it('an x inside a name is no arrow', () => expect(names('app-xml->>db-x1: hi')).toEqual(['app-xml', 'db-x1']));
  it('people called Link, Details or Title may speak; menus are passed over', () => { expect(says('participant Link\nLink->>A: one\nDetails-->>A: two\nTitle->>A: three\nlink A: Docs @ https://x.org')).toHaveLength(3); });
  it('a name given in the settings, on one line or several', () => { expect(names('participant API@{ "type": "boundary", "alias": "Public API" }\nparticipant D@{ "type": "database",\n "alias": "In" } as Out')).toEqual(['Public API', 'Out']); });
  it('groups named after a colour word keep the rest, others all of it', () => { expect(read('box Lavender Back office\nparticipant A\nend\nbox hsl(1,2%,3%) Shop\nparticipant B\nend\nbox Reddish team\nparticipant C\nend').groups).toEqual(['Back office', 'Shop', 'Reddish team']); });
  it('numbers start, stop and go on where the text says', () => {
    const said = draw('A->>B: a\nautonumber 10 5\nA->>B: b\nA->>B: c\nautonumber off\nA->>B: d\nautonumber 1.1 .1\nA->>B: e\nA->>B: f').texts.map(q => q.text); expect(said).toEqual(['a', '10. b', '15. c', 'd', '1.1. e', '1.2. f']);
  });
  it('several statements on a line, letters by number at its end, settings over lines', () => {
    expect(parseSequence('sequenceDiagram; A->>B: x; B-->>A: this; or that; end of it').steps.map(s => s.k === 'say' && s.text)).toEqual(['x', 'this; or that; end of it']); expect(says('A->>B: I #9829;')[0]).toMatchObject({ text: 'I ♥' });
    for (const k of ['sequenceDiagram\nA->>B: x', 'graph TD\nA-->B']) expect(looksLikeMermaid(`%%{init: {\n "theme": "dark"\n}}%%\n${k}`)).toBe(true);
    expect(read('par_over Both\nA->>B: x\nend').steps[0]).toMatchObject({ k: 'open', what: 'par' });
  });
  it('words without spaces stay in their note, and a part goes round all that is in it', () => {
    const p = draw(`alt ${'a long condition '.repeat(12)}\nA->>B: ${'没有空格的很长的消息'.repeat(8)}\nB->>B: to oneself, in rather many words\nNote right of B: https://example.org/${'a/'.repeat(60)}\nend`);
    const note = p.boxes.find(b => b.text.includes('example.org'))!, frame = p.boxes.find(b => b.fill === 'none')!, right = frame.x + frame.w / 2;
    for (const l of note.text.split('\n')) expect(textWidth(l, 11)).toBeLessThanOrEqual(note.w - 10); expect(note.y + note.h / 2).toBeLessThan(frame.y + frame.h / 2); expect(note.x + note.w / 2).toBeLessThan(right);
    for (const q of p.texts) for (const l of q.text.split('\n')) expect(q.x + textWidth(l, q.size!, false)).toBeLessThan(right);
  });
});
