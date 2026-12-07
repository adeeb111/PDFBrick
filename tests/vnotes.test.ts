import { describe, it, expect } from 'vitest';
import { parseNotes, runs } from '../src/vnotes/parse';
import { drawNotes, DEFAULT_STYLE } from '../src/vnotes/render';

const m = (s: string, z: number, o?: { bold?: boolean; code?: boolean }) => s.length * z * (o?.code ? 0.6 : o?.bold ? 0.52 : 0.47);
const words = { remember: 'Remember', tip: 'Tip', takeaway: 'Key takeaway', warning: 'Watch out', definition: 'Definition', page: 'Page {n} / {all}' };

describe('Visual notes: the writing', () => {
  it('reads titles, sections, lists, tables, code, flows and callouts', () => {
    const [p] = parseNotes('# CSS\n> Styles pages.\n## What\n- one\n  - inner\n- two\n## Table\n| A | B |\n|---|---|\n| 1 | 2 |\n## Code\n```\nx\n```\n```flow\nA --> B\n```\n!tip right under, so inside\n\n!remember on its own\n  - and its line');
    expect(p.title).toBe('CSS'); expect(p.sub).toBe('Styles pages.');
    expect(p.sections.map(s => s.title)).toEqual(['What', 'Table', 'Code', '']);
    expect(p.sections[0].blocks[0]).toEqual({ k: 'list', ordered: false, items: [{ text: 'one', depth: 0 }, { text: 'inner', depth: 1 }, { text: 'two', depth: 0 }] });
    expect(p.sections[1].blocks[0]).toEqual({ k: 'table', head: ['A', 'B'], rows: [['1', '2']] });
    expect(p.sections[2].blocks.map(b => b.k)).toEqual(['code', 'flow', 'callout']);
    expect(p.sections[3]).toMatchObject({ wide: true, blocks: [{ k: 'callout', kind: 'remember', text: ['on its own', '• and its line'] }] });
  });
  it('splits pages at --- and keeps the title going', () => {
    const ps = parseNotes('# A\n## x\nhi\n---\n## y\nthere');
    expect(ps.map(p => [p.title, p.sections.length])).toEqual([['A', 1], ['A', 1]]);
  });
  it('reads marks in words', () => {
    expect(runs('a **b** ==c== `d`')).toEqual([{ t: 'a ' }, { t: 'b', b: true }, { t: ' ' }, { t: 'c', hl: true }, { t: ' ' }, { t: 'd', code: true }]);
  });
});
describe('Visual notes: the pages', () => {
  it('flows on to more pages, never past the bottom', () => {
    const long = `# Long\n${Array.from({ length: 30 }, (_, i) => `## Part ${i}\n- ${'word '.repeat(30)}\n- more`).join('\n')}`;
    const d = drawNotes(parseNotes(long), DEFAULT_STYLE, words, m);
    expect(d.length).toBeGreaterThan(1);
    for (const pg of d) {
      const ys = [...pg.svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map(x => Number(x[1]));
      expect(Math.max(...ys)).toBeLessThanOrEqual(pg.h);
    }
    expect(d[1].svg).toContain('Page 2 / ');
  });
  it('escapes what is written, and draws the same every time', () => {
    const src = '# <b>&\n## <script>\n- "x"';
    const a = drawNotes(parseNotes(src), DEFAULT_STYLE, words, m)[0].svg, b = drawNotes(parseNotes(src), DEFAULT_STYLE, words, m)[0].svg;
    expect(a).toBe(b);
    expect(a).not.toContain('<script>'); expect(a).toContain('&lt;script&gt;');
  });
  it('draws every look and size', () => {
    for (const theme of ['notebook', 'pencil', 'marker', 'whiteboard', 'chalkboard', 'blueprint']) for (const size of ['post', 'square', 'a4', 'letter', 'slide']) {
      const d = drawNotes(parseNotes('# T\n## S\n- a\n| a | b |\n| 1 | 2 |\n!takeaway yes'), { ...DEFAULT_STYLE, theme, size, paper: 'dotted' }, words, m);
      expect(d[0].svg).not.toContain('NaN');
    }
  });
});
