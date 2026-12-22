// @vitest-environment happy-dom
// Notes going out as Markdown keep every word (a quote made with the Quote button, code, lists, loose lines), links to
// files hold, and notes coming in keep their letters; a note in Google Keep's bin stays there.
import { describe, it, expect } from 'vitest';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { exportMarkdown, importNotes, toMarkdown } from '../src/notes/interop';
import { newNotebook } from '../src/notes/store';

const md = (html: string) => toMarkdown(html, s => s);
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('notes as Markdown keep every word', () => {
  it('a quote made with the button, whose words stand in it with no paragraph', () => {
    expect(md('<blockquote>quoted <b>words</b> more</blockquote><blockquote>line two</blockquote>')).toBe('> quoted **words** more\n\n> line two\n');
    expect(md('<blockquote><p>a</p>b<p>c</p></blockquote>')).toBe('> a\n> \n> b\n> \n> c\n');
  });
  it('words beside parts of the page', () => {
    expect(md('first typed line<div>second</div>')).toBe('first typed line\n\nsecond\n');
    expect(md('<div>one<div>two</div>three</div>')).toBe('one\n\ntwo\n\nthree\n');
  });
  it('code keeps its lines', () => {
    expect(md('<pre>a<br>  b</pre>')).toBe('```\na\n  b\n```\n');
    expect(md('<pre><div>a</div><div>b</div></pre>')).toBe('```\na\nb\n```\n');
  });
  it('paragraphs in a list item or a cell stay apart, and a list starts at its own number', () => {
    expect(md('<ul><li><p>one</p><p>two</p></li><li>x</li></ul>')).toBe('- one  \n  two\n- x\n');
    expect(md('<table><tr><td>h</td></tr><tr><td><ul><li>x</li><li>y</li></ul></td></tr></table>')).toContain('| x y |');
    expect(md('<ul><li><table><tr><td>a</td><td>1</td></tr><tr><td>b</td><td>2</td></tr></table></li></ul>')).toBe('- a 1  \n  b 2\n');
    expect(md('<ol start="5"><li>five</li><li>six</li></ol>')).toBe('5. five\n6. six\n');
  });
  it('links to pictures and files whose names hold #, ( and ) lead to them, and come back in', async () => {
    const nb = newNotebook('N', 'S'), p = nb.sections[0].pages[0]; p.title = 'C# notes (1)'; p.html = `<p>x</p><p><img src="data:image/png;base64,${PNG}"></p>`;
    p.files = [{ id: 'f', name: 'Invoice #12 (final).pdf', size: 3 }];
    const zip = await exportMarkdown(nb, async () => strToU8('PDF')), z = unzipSync(zip), name = Object.keys(z).find(n => n.endsWith('.md'))!, text = strFromU8(z[name]);
    for (const [, ref] of text.matchAll(/\]\(([^)]*)\)/g)) { expect(ref).not.toMatch(/[#(]/); expect(Object.keys(z)).toContain(`${name.slice(0, name.lastIndexOf('/'))}/${decodeURIComponent(ref)}`); }
    const back = await importNotes([{ name: 'n.zip', bytes: zip }], 'B'); if (typeof back === 'string') throw new Error(back);
    const pages = back.notebook.sections.flatMap(s => s.pages);
    expect(pages).toHaveLength(1); expect(pages[0].html).toContain('<img'); expect(pages[0].files?.[0].name).toBe('Invoice #12 (final).pdf');
  });
});

describe('notes coming in', () => {
  const win = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0)), u16 = (s: string) => Uint8Array.from([0xff, 0xfe, ...[...s].flatMap(c => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
  const html = async (name: string, bytes: Uint8Array) => { const r = await importNotes([{ name, bytes }], 'B'); if (typeof r === 'string') throw new Error(r); return r.notebook.sections[0].pages[0].html; };
  it('files written by Windows keep their letters', async () => {
    expect(await html('a.txt', win('Café été'))).toContain('Café été'); expect(await html('a.md', win('Café **été**'))).toContain('Café');
    expect(await html('a.txt', u16('Привет Zoé'))).toContain('Привет Zoé');
    expect(await html('a.html', win('<meta charset="iso-8859-1"><p>Zoé</p>'))).toContain('Zoé');
  });
  it('a note in Keep\'s bin stays out, with its page and its picture', async () => {
    const png = Uint8Array.from(atob(PNG), c => c.charCodeAt(0)), k = (o: object) => strToU8(JSON.stringify(o));
    const zip = zipSync({ 'Takeout/Keep/a.json': k({ title: 'A', textContent: 'kept words', isTrashed: false }), 'Takeout/Keep/a.html': strToU8('<p>kept words</p>'), 'Takeout/Keep/b.json': k({ title: 'B', textContent: 'secret words', isTrashed: true, attachments: [{ filePath: 'b.png' }] }), 'Takeout/Keep/b.html': strToU8('<title>B</title><p>secret words</p>'), 'Takeout/Keep/b.png': png });
    const r = await importNotes([{ name: 'k.zip', bytes: zip }], 'B'); if (typeof r === 'string') throw new Error(r);
    const pages = r.notebook.sections.flatMap(s => s.pages); expect(pages.map(p => p.title)).toEqual(['A']); expect(JSON.stringify(r.notebook)).not.toContain('secret');
  });
});
