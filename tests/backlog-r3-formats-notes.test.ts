// @vitest-environment happy-dom
// Notes: caps on import noted, ink capped as the editor caps it, code spans with backticks, a leading rule is not front
// matter (backlog round 3).
import { describe, it, expect } from 'vitest';
import { strToU8 } from 'fflate';
import { cleanNotebook, LIMITS } from '../src/notes/store';
import { importNotes, toMarkdown } from '../src/notes/interop';

describe('notebook import', () => {
  it('notes the pages and sections left out past the caps (T1-12)', () => {
    const cut = { sections: false, pages: false };
    const pages = Array.from({ length: LIMITS.pages + 3 }, (_, i) => ({ title: `p${i}`, html: '<p>x</p>' }));
    const nb = cleanNotebook({ sections: [{ name: 'A', pages }] }, cut)!;
    expect(nb.sections[0].pages.length).toBe(LIMITS.pages);
    expect(cut).toEqual({ sections: false, pages: true });
    const cut2 = { sections: false, pages: false };
    cleanNotebook({ sections: Array.from({ length: LIMITS.sections + 1 }, () => ({ name: 'S', pages: [] })) }, cut2);
    expect(cut2).toEqual({ sections: true, pages: false });
  });
  it('a page keeps no more ink than the editor allows (T98-2)', () => {
    const d = `M0 0${' L1 1'.repeat(3999)}`;
    const ink = Array.from({ length: 1300 }, () => ({ d, c: '#000000', w: 2 }));
    const nb = cleanNotebook({ sections: [{ pages: [{ ink }] }] })!;
    const kept = nb.sections[0].pages[0].ink ?? [];
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(ink.length);
    expect(kept.slice(0, -1).reduce((n, k) => n + k.d.length, 0)).toBeLessThanOrEqual(LIMITS.inkChars);
  });
});

describe('Markdown in and out', () => {
  it('a code span holding a backtick is fenced with two (T121-2)', () => {
    expect(toMarkdown('<p><code>a`b</code></p>', s => s).trim()).toBe('``a`b``');
    expect(toMarkdown('<p><code>`x</code></p>', s => s).trim()).toBe('`` `x ``');
    expect(toMarkdown('<p><code>plain</code></p>', s => s).trim()).toBe('`plain`');
  });
  it('a document that starts with a rule keeps its text (T88-4)', async () => {
    const got = await importNotes([{ name: 'Rule.md', bytes: strToU8('---\nHello world\n---\nMore text') }], 'N');
    if (typeof got === 'string') throw new Error(got);
    expect(got.notebook.sections[0].pages[0].html).toContain('Hello world');
    const fm = await importNotes([{ name: 'Fm.md', bytes: strToU8('---\ntitle: x\n---\nReal text') }], 'N');
    if (typeof fm === 'string') throw new Error(fm);
    expect(fm.notebook.sections[0].pages[0].html).not.toContain('title:');
  });
});
