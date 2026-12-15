// @vitest-environment happy-dom
// 1.1 Part 10: notebooks from and to other note apps.
import { describe, it, expect } from 'vitest';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { md5, importNotes, toMarkdown, exportMarkdown, exportEnex } from '../src/notes/interop';
import type { Notebook } from '../src/notes/store';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const pagesOf = (nb: Notebook) => nb.sections.flatMap(s => s.pages.map(p => ({ section: s.name, title: p.title, html: p.html, files: (p.files ?? []).map(f => f.name) })));

describe('MD5', () => {
  it('matches the known values', () => {
    expect(md5(strToU8(''))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5(strToU8('The quick brown fox jumps over the lazy dog'))).toBe('9e107d9d372bb6826bd81d3542a419d6');
    expect(md5(new Uint8Array(1000).fill(97))).toBe('cabe45dcc9ae5b66ba86600cca6b8ba8');
  });
});

describe('from Evernote', () => {
  it('a note with its picture in place, its to-dos as a checklist, and other attachments kept', async () => {
    const pdf = strToU8('%PDF-1.4 x');
    const enml = `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd"><en-note><div>Hello <b>there</b></div><div><en-todo checked="true"/>Milk</div><div><en-todo/>Bread</div><en-media hash="${md5(PNG)}" type="image/png"/><en-media hash="${md5(pdf)}" type="application/pdf"/></en-note>`;
    const enex = `<?xml version="1.0" encoding="UTF-8"?><en-export><note><title>Shopping</title><content><![CDATA[${enml}]]></content><updated>20240102T030405Z</updated>
      <resource><data encoding="base64">${b64(PNG)}</data><mime>image/png</mime><resource-attributes><file-name>dot.png</file-name></resource-attributes></resource>
      <resource><data encoding="base64">${b64(pdf)}</data><mime>application/pdf</mime><resource-attributes><file-name>list.pdf</file-name></resource-attributes></resource></note></en-export>`;
    const got = await importNotes([{ name: 'Home.enex', bytes: strToU8(enex) }], 'Home');
    if (typeof got === 'string') throw new Error(got);
    const [p] = pagesOf(got.notebook);
    expect(p.section).toBe('Home');
    expect(p.title).toBe('Shopping');
    expect(p.html).toContain('<b>there</b>');
    expect(p.html).toMatch(/<ul data-check="1"><li data-check="1">Milk<\/li><li data-check="0">Bread<\/li><\/ul>/);
    expect(p.html).toContain('src="data:image/png;base64,');
    expect(p.files).toEqual(['list.pdf']);
    expect(got.notebook.sections[0].pages[0].at).toBe(Date.UTC(2024, 0, 2, 3, 4, 5));
  });
  it('says what it is when it is not an Evernote export', async () => {
    const got = await importNotes([{ name: 'x.enex', bytes: strToU8('<html/>') }], 'x');
    expect(typeof got).toBe('string');
  });
});

describe('from Markdown and HTML exports (Obsidian, Notion, Joplin) and Google Keep', () => {
  it('folders become sections, pictures come in, task lists become checklists, other files are kept', async () => {
    const zip = zipSync({
      'Vault/Work/Plan.md': strToU8('---\ntags: x\n---\n# Plan\n\n- [ ] call Sam\n- [x] send deck\n\n![chart](img/dot.png)\n'),
      'Vault/Work/img/dot.png': PNG,
      'Vault/Home/Recipe.html': strToU8('<html><head><title>Soup</title></head><body><h1 class="page-title">Soup</h1><p>Hot <img src="../Work/img/dot.png"></p></body></html>'),
      'Vault/Home/budget.xlsx': strToU8('PK fake'),
      'Vault/.obsidian/app.json': strToU8('{}'),
    });
    const got = await importNotes([{ name: 'Vault.zip', bytes: zip }], 'Vault');
    if (typeof got === 'string') throw new Error(got);
    const ps = pagesOf(got.notebook);
    const plan = ps.find(p => p.title === 'Plan')!, soup = ps.find(p => p.title === 'Soup')!;
    expect(plan.section).toBe('Work');
    expect(plan.html).toMatch(/<ul[^>]*data-check="1"[^>]*>\s*<li[^>]*data-check="0"[^>]*>call Sam<\/li>\s*<li[^>]*data-check="1"[^>]*>send deck<\/li>/);
    expect(plan.html).toContain('data:image/png;base64,');
    expect(plan.html).not.toContain('tags:');
    expect(soup.section).toBe('Home');
    expect(soup.html).toContain('data:image/png');
    expect(soup.html).not.toContain('page-title');
    expect(ps.find(p => p.files.includes('budget.xlsx'))?.section).toBe('Home');
  });
  it('a Keep note from Takeout, its list ticked as it was, its HTML twin left out', async () => {
    const zip = zipSync({
      'Takeout/Keep/Groceries.json': strToU8(JSON.stringify({ title: 'Groceries', listContent: [{ text: 'Eggs', isChecked: true }, { text: 'Rice', isChecked: false }], userEditedTimestampUsec: 1700000000000000 })),
      'Takeout/Keep/Groceries.html': strToU8('<html><body>dup</body></html>'),
      'Takeout/Keep/Old.json': strToU8(JSON.stringify({ title: 'Old', textContent: 'gone', isTrashed: true })),
    });
    const got = await importNotes([{ name: 'takeout.zip', bytes: zip }], 'Keep');
    if (typeof got === 'string') throw new Error(got);
    const ps = pagesOf(got.notebook);
    expect(ps.map(p => p.title)).toEqual(['Groceries']);
    expect(ps[0].html).toBe('<ul data-check="1"><li data-check="1">Eggs</li><li data-check="0">Rice</li></ul>');
  });
  it('says how to bring OneNote\'s own files in', async () => {
    const got = await importNotes([{ name: 'Work.one', bytes: new Uint8Array(10) }], 'Work');
    expect(got).toMatch(/Export ▸ Word document/);
  });
});

describe('going out', () => {
  const nb: Notebook = { id: 'nb', name: 'Work', at: 1, sections: [{ id: 's', name: 'Meetings', pages: [
    { id: 'p', title: 'Weekly', at: Date.UTC(2024, 0, 2), html: `<h2>Actions</h2><ul data-check="1"><li data-check="1">Review</li><li data-check="0">Send</li></ul><p>A <b>bold</b> <i>idea</i> [1]</p><table><tbody><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></tbody></table><p><img src="data:image/png;base64,${b64(PNG)}" alt="dot"></p>`, files: [{ id: 'f', name: 'deck.pdf', size: 3 }] },
  ] }] };
  const file = async () => strToU8('%PD');
  it('as Markdown, with checklists, tables, pictures and files beside the page', async () => {
    const z = unzipSync(await exportMarkdown(nb, file));
    const md = strFromU8(z['Work/Meetings/Weekly.md']);
    expect(md).toContain('# Weekly\n\n## Actions\n\n- [x] Review\n- [ ] Send\n');
    expect(md).toContain('A **bold** *idea* \\[1\\]');
    expect(md).toContain('| a | b |\n| --- | --- |\n| 1 | 2 |');
    expect(md).toContain('![dot](_resources/Weekly-1.png)');
    expect(md).toContain('[deck.pdf](_resources/deck.pdf)');
    expect([...z['Work/Meetings/_resources/Weekly-1.png']]).toEqual([...PNG]);
  });
  it('as Evernote, which reads back as the same page', async () => {
    const enex = await exportEnex(nb, file);
    const text = strFromU8(enex);
    expect(text).toContain('<en-media type="image/png" hash="' + md5(PNG) + '"');
    expect(text).toContain('--en-todo:true');
    const back = await importNotes([{ name: 'Work.enex', bytes: enex }], 'Work');
    if (typeof back === 'string') throw new Error(back);
    const [p] = pagesOf(back.notebook);
    expect(p.title).toBe('Weekly');
    expect(p.html).toMatch(/<ul[^>]*data-check="1"[^>]*><li[^>]*data-check="1"[^>]*>Review<\/li><li[^>]*data-check="0"[^>]*>Send<\/li><\/ul>/);
    expect(p.html).toContain('data:image/png;base64,');
    expect(p.files).toEqual(['deck.pdf']);
  });
  it('Markdown of nested lists', () => {
    expect(toMarkdown('<ul><li>a<ul><li>b</li></ul></li></ul><ol><li>x</li><li>y</li></ol>', () => '')).toBe('- a\n  - b\n\n1. x\n2. y\n');
  });
});

describe('tester findings (Part 10)', () => {
  it('a % in a picture name, CRLF front matter, linked files kept on the page, the title from the first heading', async () => {
    const zip = zipSync({
      'Vault/Work/Plan.md': strToU8('---\r\ntitle: x\r\n---\r\n# Big plan\r\n\r\nSee [the deck](deck.pdf) and ![](50% off.png)\r\n'),
      'Vault/Work/deck.pdf': strToU8('%PDF-1.4'),
      'Vault/Work/Other.md': strToU8('Second page'),
    });
    const got = await importNotes([{ name: 'export.zip', bytes: zip }], 'export');
    if (typeof got === 'string') throw new Error(got);
    expect(got.notebook.name).toBe('Vault');
    const ps = pagesOf(got.notebook);
    const plan = ps.find(p => p.title === 'Big plan')!;
    expect(plan.html).not.toContain('title: x');
    expect(plan.html).toContain('See the deck');
    expect(plan.files).toEqual(['deck.pdf']);
    expect(ps.map(p => p.title).sort()).toEqual(['Big plan', 'Other']);
    /* Markdown's print look is left out */
    expect(plan.html).not.toMatch(/style=|data-style/);
  });
  it('two Evernote exports of the same name are both kept, events in them never run', async () => {
    const enex = (title: string) => strToU8(`<en-export><note><title>${title}</title><content><![CDATA[<en-note><div>x<img src="x" onerror="window.__p=1"/></div></en-note>]]></content></note></en-export>`);
    const got = await importNotes([{ name: 'a.zip', bytes: zipSync({ 'export.enex': enex('One') }) }, { name: 'b.zip', bytes: zipSync({ 'export.enex': enex('Two') }) }], 'x');
    if (typeof got === 'string') throw new Error(got);
    expect(pagesOf(got.notebook).map(p => p.title)).toEqual(['One', 'Two']);
    expect((window as unknown as { __p?: number }).__p).toBeUndefined();
  });
  it('Notion to-dos keep their ticks; a JSON that is not a Keep note keeps its HTML twin', async () => {
    const zip = zipSync({
      'N/Tasks.html': strToU8('<html><body><ul class="to-do-list"><li><div class="checkbox checkbox-on"></div><span>Done</span></li><li><div class="checkbox checkbox-off"></div><span>Open</span></li></ul></body></html>'),
      'N/data.json': strToU8('{"a":1}'), 'N/data.html': strToU8('<html><body><p>Data page</p></body></html>'),
    });
    const got = await importNotes([{ name: 'n.zip', bytes: zip }], 'n');
    if (typeof got === 'string') throw new Error(got);
    const ps = pagesOf(got.notebook);
    expect(ps.find(p => p.title === 'Tasks')!.html).toMatch(/<ul data-check="1"><li data-check="1"><span>Done<\/span><\/li><li data-check="0"><span>Open<\/span><\/li><\/ul>/);
    expect(ps.some(p => p.html.includes('Data page'))).toBe(true);
  });
  it('Evernote export keeps only what ENML allows, and Markdown keeps text that looks like markup as text', async () => {
    const nb: Notebook = { id: 'n', name: 'W', at: 1, sections: [{ id: 's', name: 'A, B', pages: [{ id: 'p', title: 'T', at: 1, html: '<p data-style="normal" data-pstyle="x" style="color:red">Hi</p><p># not a heading &lt;tag&gt;</p>', files: [{ id: 'f', name: 'r.pdf', size: 1 }] }] }] };
    const text = strFromU8(await exportEnex(nb, async () => strToU8('%PD')));
    expect(text).not.toMatch(/data-(style|pstyle)/);
    expect(text).toContain('<tag>A  B</tag>');
    expect(text).toContain('type="application/pdf"');
    expect(toMarkdown(nb.sections[0].pages[0].html, () => '')).toContain('\\# not a heading &lt;tag&gt;');
  });
});
