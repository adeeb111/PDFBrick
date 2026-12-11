import { describe, it, expect } from 'vitest';
import { diagramsOf, MAX_BOXES } from '../src/draw/fromdoc';
import { parseMermaid } from '../src/draw/mermaid';

const labels = (src: string) => parseMermaid(src).nodes.map(n => n.label);
const kinds = (s: string) => diagramsOf(s).map(d => d.kind);

describe('a document drawn as a diagram, with no AI', () => {
  it('numbered steps become a flowchart, in order, word for word', () => {
    const [d] = diagramsOf('# Reset the router\n1. Unplug the router\n2. Wait 30 seconds\n3. Plug it back in');
    expect(d.kind).toBe('steps');
    const g = parseMermaid(d.mermaid);
    expect(g.nodes.map(n => n.label)).toEqual(['Unplug the router', 'Wait 30 seconds', 'Plug it back in']);
    expect(g.edges.map(e => `${e.a}>${e.b}`)).toEqual(['n1>n2', 'n2>n3']);
  });

  it('an if / otherwise step becomes a yes / no diamond, and both ends go on to the next step', () => {
    const [d] = diagramsOf('1. Open the file\n2. If it asks for a password, type it; otherwise go on\n3. Save it');
    expect(d.kind).toBe('decision');
    const g = parseMermaid(d.mermaid);
    const q = g.nodes.find(n => n.shape === 'diamond')!;
    expect(q.label).toBe('it asks for a password');
    expect(g.edges.filter(e => e.a === q.id).map(e => e.label).sort()).toEqual(['no', 'yes']);
    const save = g.nodes.find(n => n.label === 'Save it')!;
    expect(g.edges.filter(e => e.b === save.id)).toHaveLength(2);
  });

  it('an if with no otherwise: no goes straight on', () => {
    const g = parseMermaid(diagramsOf('1. Start\n2. If the light is red, wait\n3. Go')[0].mermaid);
    const q = g.nodes.find(n => n.shape === 'diamond')!, go = g.nodes.find(n => n.label === 'Go')!;
    expect(g.edges.some(e => e.a === q.id && e.b === go.id && e.label === 'no')).toBe(true);
  });

  it('First / Then / Finally lines are steps too', () => {
    expect(kinds('First, mix the flour.\nThen add the eggs.\nFinally, bake it.')).toContain('steps');
  });

  it('dated lines become a timeline in date order', () => {
    const d = diagramsOf('- 2021: Moved to Ottawa\n- 2019: Finished school\n- March 2020: First job')[0];
    expect(d.kind).toBe('timeline');
    expect(labels(d.mermaid)).toEqual(['2019: Finished school', 'March 2020: First job', '2021: Moved to Ottawa']);
  });

  it('"A sends to B" lines and arrows become boxes and links, one box per name', () => {
    const d = diagramsOf('The web app sends to the API.\nThe API depends on Postgres.\nAPI -> Redis')[0];
    expect(d.kind).toBe('links');
    const g = parseMermaid(d.mermaid);
    expect(g.nodes.map(n => n.label).sort()).toEqual(['API', 'Postgres', 'Redis', 'web app']);
    expect(g.edges.find(e => e.label === 'depends on')).toBeTruthy();
  });

  it('headings and their points become an outline', () => {
    const d = diagramsOf('# Trip\n## Before\n- Book the bus\n- Pack\n## There\n- Museum\n### Food\n- Pizza')!.find(x => x.kind === 'outline')!;
    expect(labels(d.mermaid)).toEqual(['Trip', 'Before', 'Book the bus', 'Pack', 'There', 'Museum', 'Food', 'Pizza']);
  });

  it('plain prose gives nothing, rather than made-up boxes', () => {
    expect(diagramsOf('Dear Sam, thanks for the lovely dinner last week. It was great to catch up and hear about the new job.')).toEqual([]);
    expect(diagramsOf('')).toEqual([]);
  });

  it('it is safe on awkward text: quotes, brackets and bars stay inside their box, word for word', () => {
    const d = diagramsOf('1. Click "Save [all]" {now}\n2. Pick A | B\n3. Done; really')[0];
    expect(labels(d.mermaid)).toEqual(['Click "Save [all]" {now}', 'Pick A | B', 'Done; really']);
  });

  it('a long document is capped, and a long line is cut, not dropped', () => {
    const many = Array.from({ length: 120 }, (_, i) => `${i + 1}. Step number ${i + 1}`).join('\n');
    const d = diagramsOf(many)[0];
    expect(d.boxes).toBe(MAX_BOXES);
    expect(parseMermaid(d.mermaid).nodes).toHaveLength(MAX_BOXES);
    const long = diagramsOf(`1. ${'word '.repeat(40)}\n2. End`)[0];
    expect(labels(long.mermaid)[0].endsWith('…')).toBe(true);
  });

  it('code in a fence is not read as steps', () => {
    expect(diagramsOf('```\n1. a\n2. b\n```')).toEqual([]);
  });

  it('a big document is quick', () => {
    const big = Array.from({ length: 5000 }, (_, i) => (i % 50 ? `- point ${i}` : `## Part ${i}`)).join('\n');
    const t0 = performance.now(); diagramsOf(big); expect(performance.now() - t0).toBeLessThan(500);
  });
});
