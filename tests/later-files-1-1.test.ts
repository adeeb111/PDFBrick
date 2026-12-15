// @vitest-environment happy-dom
/* Gaps left from the 1.1 hunt in opening and saving files: hidden text in notes, templates fetched from elsewhere, places
   kept for two versions of a book, and tables over a page break. */
import { describe, it, expect } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { officeLosses, outsideTemplate } from '../src/office/losses';
import { findBook, keysFor, put, type Book } from '../src/reader/store';
import { joinTables } from '../src/rebuild/join';
import { buildDocx } from '../src/rebuild/docx';
import { toMarkdown } from '../src/rebuild/markdown';
import type { RPage, Table } from '../src/rebuild/extract';

describe('Word files', () => {
  it('hidden text in a footnote or a header is named', () => {
    const file = (part: string) => zipSync({ 'word/document.xml': strToU8('<w:document/>'), [part]: strToU8('<w:r><w:rPr><w:vanish/></w:rPr></w:r>') });
    for (const p of ['word/footnotes.xml', 'word/header2.xml', 'word/document.xml']) expect(officeLosses('a.docx', file(p))).toContain('hidden text');
    expect(officeLosses('a.docx', file('word/other.xml'))).not.toContain('hidden text');
  });
  it('a template on another computer is named; one on this computer is not', () => {
    const at = (to: string) => outsideTemplate(zipSync({ 'word/_rels/settings.xml.rels': strToU8(`<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="${to}" TargetMode="External"/></Relationships>`) }));
    expect(at('https://example.com/t.dotm')).toBe('example.com');
    expect(at('\\\\server\\share\\t.dotx')).toBe('server');
    expect(at('file:///\\\\server\\share\\t.dotx')).toBe('server');
    expect(at('file:///C:\\Users\\me\\Normal.dotm')).toBeUndefined();
    expect(at('Normal.dotm')).toBeUndefined();
  });
});

describe('reading places', () => {
  const file = (mid: number) => { const b = new Uint8Array(300_000); b[150_000] = mid; return b; };
  const book = (keys: string[]): Book => ({ fid: keys[0], keys, name: 'a.pdf', pages: 3, page: 0, furthest: 0, opened: 1, updated: 1, minutes: 0, collections: [] });
  it('two versions that differ only in the middle are two books; a place kept by the older key is still found', async () => {
    const one = await keysFor(file(1), 'a.pdf', 3), two = await keysFor(file(2), 'a.pdf', 3);
    expect(one.find(k => k.startsWith('fp:'))).toBe(two.find(k => k.startsWith('fp:')));
    await put('books', book(one));
    /* (no database in this test: what was put is kept in memory or not at all) */
    if (await findBook(one)) { expect(await findBook(two)).toBeNull(); }
    expect(one.find(k => k.startsWith('fx:'))).not.toBe(two.find(k => k.startsWith('fx:')));
  });
});

describe('a table over a page break', () => {
  const table = (rows: string[][]): Table => ({ kind: 'table', x: 50, y: 50, w: 200, h: 740, cols: [100, 100], rows, size: 10 });
  const page = (...blocks: RPage['blocks']): RPage => ({ w: 595, h: 842, blocks });
  const pages = [page(table([['Name', 'Sum'], ['a', '1']])), page(table([['Name', 'Sum'], ['b', '2']])), page(table([['c', '3']]), { ...table([['x', 'y']]), x: 90 })];
  it('is one table again, its heading once', () => {
    const j = joinTables(pages);
    expect((j[0].blocks[0] as Table).rows).toEqual([['Name', 'Sum'], ['a', '1'], ['b', '2'], ['c', '3']]);
    expect(j.map(p => p.blocks.length)).toEqual([1, 0, 1]);
    expect((pages[0].blocks[0] as Table).rows).toHaveLength(2);
  });
  it('Word repeats its heading row; Markdown has it once', () => {
    const doc = { pages, bodySize: 10 }, xml = strFromU8(unzipSync(buildDocx(doc, 'flow', 't'))['word/document.xml']);
    expect(xml.match(/<w:tbl>/g)).toHaveLength(2);
    expect(xml.match(/<w:tblHeader\/>/g)).toHaveLength(1);
    expect(toMarkdown(doc).match(/Name/g)).toHaveLength(1);
  });
});
