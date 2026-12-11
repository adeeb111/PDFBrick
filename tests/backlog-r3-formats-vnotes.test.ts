// Visual Notes: a page holding only a sub-line kept, a flow taller than a page drawn smaller rather than cut (backlog
// round 3).
import { describe, it, expect } from 'vitest';
import { parseNotes } from '../src/vnotes/parse';
import { drawNotes, DEFAULT_STYLE } from '../src/vnotes/render';

const m = (s: string, z: number, o?: { bold?: boolean; code?: boolean }) => s.length * z * (o?.code ? 0.6 : o?.bold ? 0.52 : 0.47);
const words = { remember: 'Remember', tip: 'Tip', takeaway: 'Key takeaway', warning: 'Watch out', definition: 'Definition', page: 'Page {n} / {all}' };

describe('Visual notes, round 3', () => {
  it('a page with only a > line after --- is kept (T115-5)', () => {
    const ps = parseNotes('# Title\n> first sub\n## A\nx\n---\n> second sub\n---\n## B\ny');
    expect(ps.map(p => p.sub)).toContain('second sub');
    expect(parseNotes('# A\n## x\nhi\n---\n---\n## y\nthere').length).toBe(2);
  });
  it('a flow diagram taller than the page is drawn smaller, inside the page (T6-6)', () => {
    const chain = Array.from({ length: 40 }, (_, i) => `A --> N${i + 1}`).join('\n');
    const d = drawNotes(parseNotes(`# Flow\n## Steps\n\`\`\`flow\n${chain}\n\`\`\``), DEFAULT_STYLE, words, m);
    const svg = d.map(x => x.svg).join('');
    expect(svg).toContain('N40');
    expect(svg).toMatch(/scale\(0\.\d{4}\) translate\(/);
  });
});
