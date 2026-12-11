// @vitest-environment happy-dom
// Parquet row count, picture-only mail, EPUB package and chapter paths, CBZ other files (backlog round 3).
import { describe, it, expect, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';

const H = vi.hoisted(() => ({ asked: [] as unknown[] }));
vi.mock('hyparquet', () => ({
  parquetMetadata: () => ({ row_groups: [{ num_rows: 2n, columns: [{ meta_data: { path_in_schema: ['a'] } }] }, { num_rows: 1n, columns: [{ meta_data: { path_in_schema: ['a'] } }] }] }),
  parquetSchema: () => ({ children: [{ element: { name: 'a' }, children: [] }] }),
  parquetReadObjects: async (o: { rowEnd: number }) => { H.asked.push(o.rowEnd); return [{ a: 1 }, { a: 2 }, { a: 3 }]; },
  snappyUncompress: () => {},
}));
import { readParquet } from '../src/formats/parquet';
import { mailHtml, type Mail } from '../src/formats/mail';
import { epubToHtml } from '../src/formats/epub';
import { readCbz } from '../src/formats/cbz';

describe('Parquet (T118-1)', () => {
  it('a footer without num_rows reads the rows its row groups hold', async () => {
    const b = new Uint8Array(64); b.set([80, 65, 82, 49]); b.set([80, 65, 82, 49], 60);
    const r = await readParquet(b);
    expect(H.asked.at(-1)).toBe(3);
    expect(r.total).toBe(3);
    expect(r.rows.length).toBe(4);
  });
});

describe('mail (T126-1)', () => {
  it('an HTML body that is only a picture is shown', async () => {
    const pic = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';
    const m: Mail = { subject: 'S', from: 'a', to: 'b', cc: '', date: '', when: null, html: `<img src="${pic}">`, text: '', attachments: [] } as unknown as Mail;
    expect(await mailHtml([m])).toContain('<img');
  });
});

describe('EPUB', () => {
  const book = (container: string, href: string, at: string) => zipSync({ 'META-INF/container.xml': strToU8(container),
    'OEBPS/b.opf': strToU8(`<package><metadata><title>B</title></metadata><manifest><item id="a" href="${href}"/></manifest><spine><itemref idref="a"/></spine></package>`),
    [at]: strToU8('<html><body><p>Chapter text</p></body></html>') });
  it('a single-quoted or spaced full-path is read (T44-6)', () => {
    for (const c of [`<container><rootfiles><rootfile full-path='OEBPS/b.opf'/></rootfiles></container>`, '<container><rootfiles><rootfile full-path = "OEBPS/b.opf"/></rootfiles></container>'])
      expect(epubToHtml(book(c, 'ch.xhtml', 'OEBPS/ch.xhtml')).html).toContain('Chapter text');
  });
  it('a chapter href from the root is found (T42-6)', () => {
    const c = '<container><rootfiles><rootfile full-path="OEBPS/b.opf"/></rootfiles></container>';
    for (const at of ['Text/ch.xhtml', 'OEBPS/Text/ch.xhtml']) {
      const b = epubToHtml(book(c, '/Text/ch.xhtml', at));
      expect(b.missing, at).toBe(0);
      expect(b.html).toContain('Chapter text');
    }
  });
});

describe('CBZ (T40-6)', () => {
  it('lists other files by name', () => {
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC'), c => c.charCodeAt(0));
    const c = readCbz(zipSync({ '01.png': png, 'notes/readme.txt': strToU8('x'), 'info.nfo': strToU8('y') }));
    expect(c.skipped.sort()).toEqual(['info.nfo', 'readme.txt']);
  });
});
