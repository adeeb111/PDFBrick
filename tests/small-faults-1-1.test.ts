// @vitest-environment happy-dom
// Small faults found in the last review of 1.1, each with what it did wrong.
import { describe, expect, it, vi } from 'vitest';
import { PDFDocument, PDFHexString, PDFName, PDFArray, PDFDict } from 'pdf-lib';
import { strFromU8, unzipSync } from 'fflate';
import { latex } from '../src/publish/exports';
import { cleanBook, newBook } from '../src/publish/book';
import { mergeSources, prepareChapter } from '../src/publish/assemble';
import { fileName } from '../src/publish/make';
import { evaluate, parse } from '../src/apps/runtime.js';
import { appFromHtml } from '../src/apps/builder';
import { cleanBase, dropTable, newBase, newTable } from '../src/database/model';
import { fromSqlite, toSqlite } from '../src/database/sqlite';
import { joinTables } from '../src/rebuild/join';
import { toMarkdown } from '../src/rebuild/markdown';
import { buildXlsx } from '../src/rebuild/xlsx';
import { bestReading } from '../src/core/damage';
import { combineToOne } from '../src/core/pages-more';
import { factsOf, readDate } from '../src/library/sort';
import { idsOf, parseQuery } from '../src/library/vault';
import { putDraft, takeDrafts } from '../src/notes/draft';
import { newNotebook } from '../src/notes/store';

vi.hoisted(() => { (globalThis as { Worker?: unknown }).Worker ??= class { postMessage() { /* nothing */ } terminate() { /* nothing */ } addEventListener() { /* nothing */ } }; });

describe('Publish', () => {
  it('LaTeX: a backslash stays one, an address keeps its &', () => {
    const b = newBook('C:\\Temp {50%}', 'paper');
    const z = unzipSync(latex(b, { parts: [{ id: 'one', title: 'A\\B', html: '<p>x ~ y ^ 2 <a href="https://example.com/?a=1&amp;b=2">here</a></p>', notes: [] }], sources: [] } as never));
    expect(strFromU8(z['main.tex'])).toContain('\\title{C:\\textbackslash{}Temp \\{50\\%\\}}');
    expect(strFromU8(z['main.tex'])).toContain('\\newcommand{\\chapter}');
    expect(strFromU8(z['one.tex'])).toContain('x \\textasciitilde{} y \\textasciicircum{} 2 \\href{https://example.com/?a=1\\&b=2}{here}');
  });
  it('a caption keeps its links and italics when it is numbered again', () => {
    const c = { id: 'c1', title: 'T', html: '<p data-caption="1"><b>Table</b> 1<i>2</i>: from <a href="https://example.com">the <i>source</i></a></p>', sources: [], updated: 0 };
    expect(prepareChapter(c, '3', undefined, document).html).toBe('<p data-caption="1"><b>Table</b> 3.1<i></i>: from <a href="https://example.com">the <i>source</i></a></p>');
  });
  it('one work written "Smith, Jo" and "Jo Smith" is one source; damaged notes are left out; a file name has no line breaks', () => {
    const ch = (id: string, tag: string, author: string) => ({ id, title: id, html: '', updated: 0, sources: [{ tag, type: 'book', title: 'Maps', author, year: '2020' }] });
    expect(mergeSources([ch('a', 'Smi20', 'Smith, Jo'), ch('b', 'JoS20', 'Jo Smith')] as never).sources).toHaveLength(1);
    const b = { ...newBook('One\nTwo\u0007', 'book'), chapters: [{ id: 'a', title: 'a', html: '', updated: 0, sources: ['x', null], notes: [null, 'n', { id: 'n1', html: '<p>ok</p>' }] }] };
    const c = cleanBook(b)!.chapters[0];
    expect([c.sources.length, c.notes?.length]).toEqual([0, 1]);
    expect(fileName(b as never, 'screen')).toBe('One Two.pdf');
  });
});

describe('App Builder', () => {
  it('words among the cells added up are passed over; a mistake still shows', () => {
    const v = (f: string) => evaluate(parse(f), { a: 2, b: 4 });
    expect([v('SUM(a, "Total", b)'), v('AVERAGE("x", a, b)'), v('MAX(a, "x")'), v('SUM(a, "3")')]).toEqual([6, 3, 2, 5]);
    expect(v('a + "x"')).toBe('#ERR');
  });
  it('an app file with odd values is read safely', () => {
    const a = appFromHtml(`<script type="application/json" id="pbapp">${JSON.stringify({ name: {}, title: 5, accent: 'red"', logo: '"><img src=x>', blocks: [] })}</script>`)!;
    expect([a.name, a.title, a.accent, a.logo, a.currency]).toEqual(['App', '', undefined, undefined, '$']);
  });
});

describe('Database', () => {
  it('words that start like stored bytes do not stop a save; an unknown filter is dropped', async () => {
    const b = newBase('B'), t = b.tables[0], said = 'data:application/x-sqlite-blob;base64,not bytes!';
    t.rows = [{ id: 'r1', v: { [t.fields[0].id]: said } }];
    const back = await fromSqlite(await toSqlite(b, f => `node_modules/sql.js/dist/${f}`), 'B', f => `node_modules/sql.js/dist/${f}`);
    expect(Object.values(back.tables[0].rows[0].v)).toContain(said);
    t.views[0].filters = [{ field: t.fields[0].id, op: 'sounds like' as never, value: 'x' }];
    expect(cleanBase(JSON.parse(JSON.stringify(b)))!.tables[0].views[0].filters).toEqual([]);
  });
  it('a table deleted: links to it keep the names they showed, and the last table stays', () => {
    const b = newBase('B'), people = b.tables[0], jobs = newTable('Jobs'), who = { id: 'who', name: 'Who', type: 'link' as const, link: people.id };
    people.rows = [{ id: 'p1', v: { [people.fields[0].id]: 'Ann' } }, { id: 'p2', v: { [people.fields[0].id]: 'Bo' } }];
    jobs.fields.push(who); jobs.rows = [{ id: 'j1', v: { who: ['p1', 'p2'] } }, { id: 'j2', v: {} }]; b.tables.push(jobs);
    dropTable(b, people.id);
    expect(b.tables.map(t => t.name)).toEqual(['Jobs']);
    expect([jobs.fields.at(-1)!.type, jobs.rows[0].v.who]).toEqual(['text', 'Ann, Bo']);
    dropTable(b, jobs.id);
    expect(b.tables).toHaveLength(1);
  });
});

describe('Rebuild', () => {
  const table = (y: number, h: number, rows: string[][]) => ({ kind: 'table' as const, x: 50, y, w: 200, h, size: 10, cols: [100, 100], rows });
  const page = (...blocks: unknown[]) => ({ w: 600, h: 800, blocks }) as never;
  it('a table that ends high on its page is whole; one that reaches down goes on', () => {
    const next = table(50, 100, [['c', 'd']]);
    expect(joinTables([page(table(50, 100, [['a', 'b']])), page(next)]).map(p => p.blocks.length)).toEqual([1, 1]);
    expect(joinTables([page(table(50, 700, [['a', 'b']])), page(next)]).map(p => p.blocks.length)).toEqual([1, 0]);
  });
  it('an empty page is not a lone line in Markdown', () => {
    const p = { kind: 'para', spans: [{ text: 'Hi' }], x: 0, y: 0, w: 1, h: 1 };
    expect(toMarkdown({ pages: [page(), page(p), page(), page(p)], bodySize: 10 } as never)).toBe('Hi\n\n---\n\nHi\n');
  });
  it('a hundred sheets of one long name keep within 31 letters', () => {
    const xml = strFromU8(unzipSync(buildXlsx(Array.from({ length: 120 }, () => ({ name: 'A very long name for one sheet here', rows: [['a']] })), 'T'))['xl/workbook.xml']);
    const names = [...xml.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]);
    expect([new Set(names).size, Math.max(...names.map(n => n.length))]).toEqual([120, 31]);
  });
});

describe('PDF', () => {
  it('a repaired copy with more to show is taken though it has as many pages', async () => {
    const make = async (drawn: number) => { const d = await PDFDocument.create(); for (let i = 0; i < 2; i++) { const p = d.addPage(); if (i < drawn) p.drawSquare({ size: 5 }); } return d.save(); };
    const good = await make(2);
    expect((await bestReading(await make(1), async () => good))?.repaired).toBe(true);
    expect((await bestReading(good, async () => good))?.repaired).toBe(false);
  });
  it('a link by name still opens its page when pages are placed on sheets', async () => {
    const d = await PDFDocument.create(), a = d.addPage([200, 200]), b = d.addPage([200, 200]);
    a.node.set(PDFName.of('Annots'), d.context.obj([d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [10, 10, 60, 30], Dest: PDFHexString.fromText('ch2') } as never))]));
    d.catalog.set(PDFName.of('Names'), d.context.obj({ Dests: { Names: [PDFHexString.fromText('ch2'), [b.ref, 'Fit']] } } as never));
    const out = await PDFDocument.load(await combineToOne(await d.save())), links = out.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray);
    expect((links.lookup(0, PDFDict).lookup(PDFName.of('Dest'), PDFArray)).get(0)).toBe(out.getPage(0).ref);
  });
});

describe('Your files', () => {
  it('"Total pages" is not the amount, and a day that does not exist is not a date', () => {
    expect(factsOf('Invoice Total: $120.50 Total pages: 12').amount).toBe(120.5);
    expect(readDate('Feb 31, 2026')).toBeUndefined();
    expect([readDate('03/04/2026', 'dmy'), readDate('03/04/2026', 'mdy')]).toEqual(['2026-04-03', '2026-03-04']);
  });
  it('the word after a date is searched for; before 2026 is not in 2026; a year is not a file number', () => {
    expect(parseQuery('after 2026-06-05 acme bolts')).toMatchObject({ after: '2026-06-05', words: ['acme', 'bolts'] });
    expect([parseQuery('before 2026').before, parseQuery('before:2026').before, parseQuery('before:2026-03').before]).toEqual(['2025-12-31', '2025-12-31', '2026-02-28']);
    expect(idsOf({ name: 'Report 2026 INV-20417.pdf', text: '' })).toEqual(['INV-20417']);
  });
});

it('a page kept as the window closes has its ink and files', () => {
  const nb = newNotebook('N', 'S'), p = nb.sections[0].pages[0], later = structuredClone(p);
  later.at = p.at + 1000; later.ink = [{ d: 'M1 1 L2 2', c: '#000000', w: 2 }]; later.html = '<p>typed</p>';
  putDraft(nb, later);
  expect(takeDrafts([nb])).toHaveLength(1);
  expect([p.ink?.length, p.html]).toEqual([1, '<p>typed</p>']);
});
