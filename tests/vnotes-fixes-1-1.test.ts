// @vitest-environment happy-dom
// Visual notes: pages read from the right, bold words measured as bold, long blocks that go on, valid pictures.
import { describe, it, expect } from 'vitest';
import { parseNotes } from '../src/vnotes/parse';
import { drawNotes, inOrder, readsFromRight, DEFAULT_STYLE, type Measure } from '../src/vnotes/render';

const W = { remember: 'Remember', tip: 'Tip', takeaway: 'Key takeaway', warning: 'Watch out', definition: 'Definition', page: 'Page {n} / {all}' };
const m: Measure = (s, size, o) => [...s].length * size * (o?.bold ? 0.8 : 0.5);
const draw = (t: string) => drawNotes(parseNotes(t), DEFAULT_STYLE, W, m);
const texts = (svg: string) => [...svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)].map(x => ({ at: x[1], t: x[2] }));
const order = (s: string, rtl: boolean) => inOrder(s.split(' ').map(t => ({ t })), rtl).map(x => x.w.t).join(' ');

describe('visual notes', () => {
  it('keeps words of the other direction in their own order', () => {
    expect(order('The word كتاب جديد means book', false)).toBe('The word جديد كتاب means book');
    expect(order('افتح Open Any File الآن', true)).toBe('افتح File Any Open الآن');
    expect(order('خطوة 1 2 الآن', true)).toBe('خطوة 1 2 الآن');
    expect([readsFromRight('ما هو PDF'), readsFromRight('What is كتاب'), readsFromRight('সালোক')]).toEqual([true, false, false]);
  });
  it('mirrors a page in Arabic, its words turned back', () => {
    const [p] = draw('# عنوان\n\n## قسم\n- نقطة أولى\n\n```\nlet a = 1;\n```');
    expect(p.svg).toContain('<g transform="matrix(-1 0 0 1 1080 0)">');
    expect(texts(p.svg).every(x => /matrix\(-1 0 0 1/.test(x.at))).toBe(true);
    expect(draw('# Title\n\n## One\n- a')[0].svg).not.toContain('matrix(-1');
  });
  it('leaves room for a bold word', () => {
    const ws = texts(draw('## S\nuse **sunlight** today')[0].svg), x = (t: string) => Number(/x="([\d.]+)"/.exec(ws.find(w => w.t === t)!.at)![1]), size = Number(/font-size="([\d.]+)"/.exec(ws.find(w => w.t === 'sunlight')!.at)![1]);
    expect(x('today') - x('sunlight')).toBeGreaterThan(8 * size * 0.8);
  });
  it('goes on over more pages with a list, a table, code or a paragraph taller than one', () => {
    const list = draw(`# T\n\n## S\n${Array.from({ length: 150 }, (_, i) => `1. step${i}`).join('\n')}`);
    const seen = list.flatMap(p => texts(p.svg).map(x => x.t));
    expect(list.length).toBeGreaterThan(1);
    for (let i = 0; i < 150; i++) expect(seen.filter(t => t === `step${i}`)).toHaveLength(1);
    expect(seen).toContain('150.');
    const all = (t: string) => draw(t).flatMap(p => texts(p.svg).map(x => x.t)).join(' ');
    const table = all(`## S\n| a | b |\n|---|---|\n${Array.from({ length: 120 }, (_, i) => `| row${i} | x |`).join('\n')}`);
    const code = all(`## S\n\`\`\`\n${Array.from({ length: 160 }, (_, i) => `line${i}`).join('\n')}\n\`\`\``);
    const para = all(`## S\n${Array.from({ length: 1500 }, (_, i) => `w${i}`).join(' ')}`);
    expect([table.includes('row119'), code.includes('line159'), para.includes('w1499')]).toEqual([true, true, true]);
    for (const p of list) for (const y of p.svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)) expect(Number(y[1])).toBeLessThan(p.h);
  });
  it('makes a picture file that can be read, whatever is written', () => {
    const svg = draw(`# A & B\n\n## S\n| **bold** head | b |\n|---|---|\n| x | ${String.fromCharCode(11)}y |`)[0].svg;
    for (const x of texts(svg)) { const names = [...x.at.matchAll(/([\w:-]+)="/g)].map(a => a[1]); expect(new Set(names).size).toBe(names.length); }
    expect(svg.includes(String.fromCharCode(11))).toBe(false);
  });
});
