// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { hrefTo, idIn, linkedHtml, linksTo, pagesLike, renamed } from '../src/notes/links';
import { newNotebook, newPage } from '../src/notes/store';
import { toMarkdown } from '../src/notes/interop';
import { sanitizeHtml } from '../src/text/sanitize';
const book = () => { const nb = newNotebook('B', 'S'), a = newPage('Plan'), b = newPage('Budget <1>'), c = newPage('Weekly plan'); b.html = `<p>See <a href="${hrefTo(a.id)}">Plan</a> and <a href="${hrefTo(a.id)}">the plan</a></p>`; nb.sections[0].pages = [a, b, c]; return { nb, a, b, c }; };
describe('links between pages', () => {
  it('stay when the page is kept, and are told from other links', () => { const { a, b } = book(); expect(sanitizeHtml(b.html, true)).toContain(`href="${hrefTo(a.id)}"`); expect(idIn(hrefTo(a.id))).toBe(a.id); expect(idIn('https://x.org/#note-1')).toBeUndefined(); });
  it('what links here, as text', () => { const { nb, a, b, c } = book(); expect(linksTo(nb, a.id)).toEqual([b]); expect(linkedHtml(nb, c.id)).toBe(''); expect(linkedHtml(nb, a.id)).toContain('Budget &lt;1&gt;'); });
  it('a renamed page renames its links, not those with words of their own', () => { const { nb, a, b } = book(); expect(renamed(nb, a.id, 'Plan', 'Plan 2027')).toBe(1); expect(b.html).toContain('>Plan 2027</a>'); expect(b.html).toContain('>the plan</a>'); });
  it('the page meant comes first, never the page itself', () => { const { nb, a, b, c } = book(); expect(pagesLike(nb, 'plan', b.id)).toEqual([a, c]); expect(pagesLike(nb, 'plan', a.id)).toEqual([c]); });
  it('go out to Markdown as [[Page]]', () => { const { b } = book(); expect(toMarkdown(b.html, () => '')).toContain('[[Plan]]'); });
});
