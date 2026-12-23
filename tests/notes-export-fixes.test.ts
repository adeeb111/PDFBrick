// @vitest-environment happy-dom
// Notes going out: one damaged picture does not stop a Markdown or Evernote export.
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { exportMarkdown, exportEnex, toMarkdown } from '../src/notes/interop';
import { newNotebook } from '../src/notes/store';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('Markdown out, read back', () => {
  const back = async (html: string) => (await import('../src/office/markdown')).markdownToHtml(toMarkdown(html, s => s));
  it('code holding ``` stays one code block', async () => {
    const md = toMarkdown('<pre>```js\ncode\n```</pre><p>after</p>', s => s);
    expect(md.startsWith('````\n')).toBe(true);
    const h = await back('<pre>```js\ncode\n```</pre><p>after</p>');
    const d = document.createElement('div'); d.innerHTML = h;
    expect(d.querySelectorAll('[data-code]')).toHaveLength(1);
    expect(d.querySelector('[data-code]')!.textContent).toBe('```js\ncode\n```');
    expect(d.querySelector('p')?.textContent).toBe('after');
  });
  it('a list inside a numbered item stays inside it', async () => {
    const h = await back('<ol><li>one<ol><li>sub</li></ol></li><li>two</li></ol>');
    expect(h.replace(/\s+/g, '')).toContain('<li>one<ol><li>sub</li></ol></li><li>two</li>');
    const ten = toMarkdown(`<ol>${'<li>x</li>'.repeat(9)}<li>ten<ul><li>in</li></ul></li></ol>`, s => s);
    expect(ten).toContain('10. ten\n    - in');
  });
  it('a link with spaces or brackets stays one link', async () => {
    const h = await back('<p><a href="http://x.com/a b(c)">link</a> after</p>');
    expect(h).toContain('href="http://x.com/a%20b(c)"');
    expect(h).toContain('>link</a> after');
  });
});

describe('notebook export with a damaged picture', () => {
  const nb = newNotebook('Book', 'Sec');
  nb.sections[0].pages[0].title = 'Page';
  nb.sections[0].pages[0].html = `<p>before <img src="data:image/png;base64,@@@not-base64" alt="broken"> <img src="data:image/png;base64,${PNG}" alt="good"> after</p>`;
  it('Markdown: the page is written, with the good picture and without the damaged one', async () => {
    const files = unzipSync(await exportMarkdown(nb, async () => null));
    const md = strFromU8(files['Book/Sec/Page.md']);
    expect(md).toContain('before');
    expect(md).toContain('after');
    expect(Object.keys(files).filter(k => k.includes('_resources/'))).toHaveLength(1);
  });
  it('Evernote: the note is written, the damaged picture said in its place', async () => {
    const enex = strFromU8(await exportEnex(nb, async () => null));
    expect(enex).toContain('before');
    expect(enex.match(/<resource>/g)).toHaveLength(1);
    expect(enex).toContain('broken');
  });
});

describe('names in a Markdown export', () => {
  it('two titles that differ only in capitals get a file each on Windows, and a title keeps its signs', async () => {
    const nb = newNotebook('Work', 'Notes'), s = nb.sections[0], p = s.pages[0];
    s.pages = [{ ...p, id: 'a', title: 'Todo', html: '<p>one</p>' }, { ...p, id: 'b', title: 'TODO', html: '<p>two</p>' }, { ...p, id: 'c', title: 'New "Q" & <b>', html: '<p>three</p>' }];
    const z = unzipSync(await exportMarkdown(nb, async () => null)), names = Object.keys(z);
    expect(names).toHaveLength(3); expect(new Set(names.map(n => n.toLowerCase())).size).toBe(3);
    const md = Object.values(z).map(b => strFromU8(b)).find(x => x.includes('three'))!, h = await (await import('../src/office/markdown')).markdownToHtml(md), d = document.createElement('div'); d.innerHTML = h;
    expect(d.querySelector('h1')!.textContent).toBe('New "Q" & <b>');
  });
});
