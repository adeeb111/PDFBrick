// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { hrefTo, idIn, linkedHtml, linksTo, pagesLike, pagesOf, renamed, unlinked } from '../src/notes/links';
import { newNotebook, newPage, newSection } from '../src/notes/store';
import { exportMarkdown, importNotes, toMarkdown } from '../src/notes/interop';
import { sanitizeHtml } from '../src/text/sanitize';
const book = () => { const nb = newNotebook('B', 'S'), a = newPage('Plan'), b = newPage('Budget <1>'), c = newPage('Weekly plan'); b.html = `<p>See <a href="${hrefTo(a.id)}">Plan</a> and <a href="${hrefTo(a.id)}">the plan</a></p>`; nb.sections[0].pages = [a, b, c]; return { nb, a, b, c }; };
describe('links between pages', () => {
  it('stay when the page is kept, and are told from other links', () => { const { a, b } = book(); expect(sanitizeHtml(b.html, true)).toContain(`href="${hrefTo(a.id)}"`); expect(idIn(hrefTo(a.id))).toBe(a.id); expect(idIn('https://x.org/#note-1')).toBeUndefined(); });
  it('what links here, as text', () => { const { nb, a, b, c } = book(); expect(linksTo(nb, a.id)).toEqual([b]); expect(linkedHtml(nb, c.id)).toBe(''); expect(linkedHtml(nb, a.id)).toContain('Budget &lt;1&gt;'); });
  it('a renamed page renames its links, not those with words of their own', () => { const { nb, a, b } = book(); expect(renamed(nb, a.id, 'Plan', 'Plan 2027')).toBe(1); expect(b.html).toContain('>Plan 2027</a>'); expect(b.html).toContain('>the plan</a>'); });
  it('the page meant comes first, never the page itself', () => { const { nb, a, b, c } = book(); expect(pagesLike(nb, 'plan', b.id)).toEqual([a, c]); expect(pagesLike(nb, 'plan', a.id)).toEqual([c]); });
  it('go out to Markdown as [[Page]]', () => { const { b } = book(); expect(toMarkdown(b.html, () => '')).toContain('[[Plan]]'); });
});
describe('links between pages, further', () => {
  it('a rename reaches a name with quotes, brackets and &, and one emptied on the way', () => {
    const { nb, a, b } = book(), was = 'Say "hi" & <b> it\'s'; a.title = was; const p = document.createElement('p'); p.innerHTML = `<a href="${hrefTo(a.id)}">x</a>`; p.firstChild!.textContent = was; b.html = sanitizeHtml(p.outerHTML, true);
    expect(renamed(nb, a.id, was, '')).toBe(1); expect(b.html).toContain('>Untitled page</a>'); expect(renamed(nb, a.id, '', 'A "B"')).toBe(1); expect(b.html).toContain('>A "B"</a>'); expect(renamed(nb, a.id, 'A "B"', 'A "B" ')).toBe(0);
  });
  it('are plain words where the pages are not', () => { const { b } = book(); expect(unlinked(b.html)).toBe('<p>See Plan and the plan</p>'); });
  it('go out as Markdown and come back joined to the same pages', async () => {
    const { nb, a, b, c } = book(), two = newPage('Weekly plan'), other = newSection('Other'); a.title = 'Plan/A & <1>'; other.pages = [two]; nb.sections.push(other);
    b.html = `<p>To <a href="${hrefTo(a.id)}">the plan</a>, <a href="${hrefTo(b.id)}">Budget &lt;1&gt;</a>, <a href="${hrefTo(two.id)}">weekly</a> and <a href="#note-gone">a page deleted</a></p><pre>if [[ -f x ]]</pre>`;
    const zip = await exportMarkdown(nb, async () => null), md = strFromU8(unzipSync(zip)['B/S/Budget _1_.md']);
    expect(md).toContain('[[Plan_A & _1_|the plan]]'); expect(md).toContain('[weekly](../Other/Weekly%20plan.md)'); expect(md).toContain('and a page deleted'); expect(c.title).toBe('Weekly plan');
    const got = await importNotes([{ name: 'B.zip', bytes: zip }], 'B'); if (typeof got === 'string') throw new Error(got);
    const l = pagesOf(got.notebook), plan = l.find(p => p.title.startsWith('Plan/A'))!, bud = l.find(p => p.title.startsWith('Budget'))!;
    expect(bud.html).toContain(`<a href="${hrefTo(plan.id)}">the plan</a>`); expect(bud.html).toContain(`href="${hrefTo(bud.id)}"`); expect(bud.html).toContain('[[ -f x ]]'); expect(linksTo(got.notebook, plan.id)).toEqual([bud]);
  });
});
