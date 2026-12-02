// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { fontListHtml, showFontsWhenSeen } from '../src/workspaces/font-menu';
import type { FontFamily } from '../src/text/fonts';

const fams: FontFamily[] = [
  { family: 'Noto Sans', source: 'bundled', faces: [], note: 'Latin' },
  ...Array.from({ length: 600 }, (_, i) => ({ family: `Installed ${String(i).padStart(3, '0')}`, source: 'system' as const, faces: [] })),
];

describe('Font menu (PT-352)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('builds the list once for the same fonts, and again when the recent ones change', () => {
    const a = fontListHtml(fams, []);
    expect(fontListHtml(fams, [])).toBe(a);
    const b = fontListHtml(fams, ['Installed 007']);
    expect(b).not.toBe(a);
    expect(b).toContain('Recently used');
    /* no name is drawn in its font while the list is built */
    expect(a).not.toContain('style="font-family');
  });

  it('draws only the names in view in their own fonts', () => {
    let seen: (es: { isIntersecting: boolean; target: Element }[]) => void = () => {};
    const watched: Element[] = [];
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb: typeof seen) { seen = cb; }
      observe(el: Element) { watched.push(el); }
      unobserve() {}
      disconnect() {}
    });
    const pop = document.createElement('div');
    pop.innerHTML = fontListHtml(fams, []);
    const stop = showFontsWhenSeen(pop);
    expect(watched.length).toBe(fams.length);
    /* the first ten come into view */
    seen(watched.slice(0, 10).map(target => ({ isIntersecting: true, target })));
    const styled = [...pop.querySelectorAll<HTMLElement>('span')].filter(s => s.style.fontFamily);
    expect(styled.length).toBe(10);
    expect(styled[0].style.fontFamily).toContain('Noto Sans');
    stop();
  });

  it('without IntersectionObserver every name gets its font', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const pop = document.createElement('div');
    pop.innerHTML = fontListHtml(fams.slice(0, 5), []);
    showFontsWhenSeen(pop);
    expect([...pop.querySelectorAll<HTMLElement>('span')].every(s => s.style.fontFamily)).toBe(true);
  });
});
