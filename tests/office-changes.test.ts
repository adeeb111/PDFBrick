// @vitest-environment happy-dom
/* Changing Office files with no window (pdfbrick office, AI apps): all or nothing, only what was named is touched, Word's
   changes can be marked, and the file read again says what it should. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { changeOffice, checkOffice, readOffice, type Block, type Slide } from '../src/office/changes';

const file = (n: string) => ({ name: `a.${n}`, bytes: new Uint8Array(readFileSync(`tests/fixtures/changes/a.${n}`)) });
const part = (b: Uint8Array, n: string) => strFromU8(unzipSync(b)[n]);
const now = (n: string, bytes: Uint8Array) => ({ name: `a.${n}`, bytes });
type Cells = { cell: string; value: string; formula?: string }[];

describe('Word', () => {
  it('is read in blocks', async () => {
    const r = await readOffice(file('docx')), c = r.content as Block[];
    expect(c.map(b => b.kind)).toEqual(['title', 'heading 1', 'paragraph', 'bullets', 'table', 'paragraph']);
    expect(c[2].text).toBe('The rent is 1,500 a month in 2025.');
    expect(c[3].items).toEqual(['Pay on day one', 'Keep it clean']);
    expect(c[4].rows).toEqual([['Item', 'Price'], ['Desk', '200']]);
  });
  it('only what was named changes, and its look stays', async () => {
    const f = file('docx'), r = await changeOffice(f, [{ do: 'replace_text', find: '1,500', with: '1,650' }, { do: 'set_text', block: 5, row: 2, column: 2, text: '225' }, { do: 'set_text', block: 4, item: 2, text: 'Keep it very clean' }]);
    const c = (await readOffice(now('docx', r.bytes!))).content as Block[], x = part(r.bytes!, 'word/document.xml');
    expect(c[2].text).toBe('The rent is 1,650 a month in 2025.');
    expect(x).toMatch(/<w:b\/>(?:(?!<\/w:r>)[\s\S])*1,650/);
    expect(c[4].rows![1]).toEqual(['Desk', '225']);
    expect(c[3].items![1]).toBe('Keep it very clean');
    /* a paragraph not named is as Word wrote it, and so are the other parts */
    const last = (s: string) => /<w:p\b(?:(?!<\/w:p>)[\s\S])*Signed in 2025\.(?:(?!<\/w:p>)[\s\S])*<\/w:p>/.exec(s)![0];
    expect(last(x)).toBe(last(part(f.bytes, 'word/document.xml')));
    /* (styles of PDFBrick's own are added after the file's, as Save in the window does) */
    const styles = part(f.bytes, 'word/styles.xml'); expect(part(r.bytes!, 'word/styles.xml').startsWith(styles.slice(0, styles.lastIndexOf('</w:styles>')))).toBe(true);
    expect(part(r.bytes!, 'word/footer1.xml')).toBe(part(f.bytes, 'word/footer1.xml'));
  });
  it('changes can be marked for a person to accept', async () => {
    const r = await changeOffice(file('docx'), [{ do: 'replace_text', find: '2025', with: '2026' }, { do: 'insert', after: 3, kind: 'paragraph', text: 'New words.' }, { do: 'delete', block: 2 }], { track: true });
    const x = part(r.bytes!, 'word/document.xml');
    expect(r.done[0].where).toBe('2 places');
    expect(x.match(/<w:ins\b[^>]*w:author="AI \(PDFBrick\)"/g)!.length).toBeGreaterThanOrEqual(3);
    expect(x).toMatch(/<w:delText[^>]*>2025<\/w:delText>/); expect(x).toMatch(/<w:delText[^>]*>Terms<\/w:delText>/);
  });
  it('numbers are those of the file as read, whatever came before in the list', async () => {
    const r = await changeOffice(file('docx'), [{ do: 'delete', block: 2 }, { do: 'insert', after: 0, kind: 'heading 2', text: 'First' }, { do: 'insert', after: 2, kind: 'numbers', items: ['a', 'b'] }, { do: 'insert', after: 2, kind: 'table', rows: [['x', 'y'], ['1', '2']] }, { do: 'set_text', block: 6, text: 'The end.' }]);
    const c = (await readOffice(now('docx', r.bytes!))).content as Block[];
    expect(c.map(b => b.kind)).toEqual(['heading 2', 'title', 'numbers', 'table', 'paragraph', 'bullets', 'table', 'paragraph']);
    expect(c[7].text).toBe('The end.');
  });
});

describe('Excel', () => {
  it('is read with formulas and what they give', async () => {
    const r = await readOffice(file('xlsx')), c = r.content as Cells;
    expect((r.sheets as { name: string }[]).map(s => s.name)).toEqual(['Sales', 'Notes']);
    expect(c.find(x => x.cell === 'B4')).toEqual({ cell: 'B4', formula: '=SUM(B2:B3)', value: '350.5' });
  });
  it('values, formulas, formats and a new sheet; the chart and other cells stay', async () => {
    const f = file('xlsx'), r = await changeOffice(f, [{ do: 'set', cell: 'B2', value: 200 }, { do: 'add_sheet', name: 'Sum' }, { do: 'set_range', sheet: 'Sum', cell: 'A1', rows: [['Total', '=Sales!B4'], ['Code', "'007"], ['When', '2026-01-31', true, '12%']] }, { do: 'format', range: 'A4:C4', bold: true, fill: '#ffee99' }]);
    const a = (await readOffice(now('xlsx', r.bytes!))).content as Cells, b = (await readOffice(now('xlsx', r.bytes!), { sheet: 'Sum' })).content as Cells;
    expect(a.find(x => x.cell === 'B4')!.value).toBe('450.5');
    expect(b.find(x => x.cell === 'B1')!.value).toBe('450.5'); expect(b.find(x => x.cell === 'B2')!.value).toBe('007');
    expect(b.find(x => x.cell === 'B3')!.value).toMatch(/2026/); expect(b.find(x => x.cell === 'D3')!.value).toMatch(/^12(\.00)?%$/);
    /* (a date in a column of the usual width would show as ###) */
    expect(part(r.bytes!, 'xl/worksheets/sheetPB1.xml')).toMatch(/<col min="2" max="2" width="(9|1\d)\./);
    expect(part(r.bytes!, 'xl/charts/chart1.xml')).toBe(part(f.bytes, 'xl/charts/chart1.xml'));
    expect(r.problems).toEqual([]);
  });
  it('a formula that gives an error is said', async () => {
    const r = await changeOffice(file('xlsx'), [{ do: 'set', cell: 'D2', value: '=B2/0' }], { trial: true });
    expect(r.bytes).toBeUndefined(); expect(r.problems).toEqual([{ where: 'Sales!D2', problem: '=B2/0 gives #DIV/0!' }]);
  });
});

describe('PowerPoint', () => {
  it('is read with what stands where', async () => {
    const c = (await readOffice(file('pptx'))).content as Slide[];
    expect(c.map(s => s.title)).toEqual(['Plan 2025', 'Why']); expect(c[1].notes).toBe('Say hello');
    expect(c[1].items.map(i => i.item)).toEqual([2, 3, 4]); expect(c[1].items[1].text).toBe('One\nTwo');
  });
  it('words, places, notes and slides; a slide not named is as PowerPoint wrote it', async () => {
    const f = file('pptx'), r = await changeOffice(f, [{ do: 'set_text', slide: 2, item: 3, text: 'One\nTwo\nThree' }, { do: 'place', slide: 2, item: 4, x: 100 }, { do: 'set_notes', slide: 2, text: 'Say bye' }, { do: 'add_slide', after: 2, title: 'Next', lines: ['A', 'B'] }]);
    const c = (await readOffice(now('pptx', r.bytes!))).content as Slide[];
    expect(c.map(s => s.title)).toEqual(['Plan 2025', 'Why', 'Next']);
    expect(c[1].items.map(i => i.text)).toEqual(['Why', 'One\nTwo\nThree', 'Runs off']); expect(c[1].items[2].x).toBe(100); expect(c[1].notes).toBe('Say bye');
    expect(c[2].items[1].text).toBe('A\nB');
    expect(part(r.bytes!, 'ppt/slides/slide1.xml')).toBe(part(f.bytes, 'ppt/slides/slide1.xml'));
  });
  it("notes LibreOffice keeps in a plain text box are read, and changed ones are saved", async () => {
    const f = { name: 'a.pptx', bytes: new Uint8Array(readFileSync('tests/fixtures/office-corpus/libreoffice-deck.pptx')) }, n = async (b: Uint8Array) => ((await readOffice(now('pptx', b))).content as Slide[])[0].notes;
    expect(await n(f.bytes)).toContain('Speaker note one');
    expect(await n((await changeOffice(f, [{ do: 'set_notes', slide: 1, text: 'Say bye' }])).bytes!)).toBe('Say bye');
  });
  it('a notes page with nowhere for the words gets a place for them', async () => {
    const f = file('pptx'), z = unzipSync(f.bytes), k = 'ppt/notesSlides/notesSlide1.xml', x = strFromU8(z[k]); z[k] = strToU8(x.replace(/<p:sp>(?:(?!<\/p:sp>)[\s\S])*type="body"(?:(?!<\/p:sp>)[\s\S])*<\/p:sp>/, ''));
    expect(strFromU8(z[k]).length).toBeLessThan(x.length);
    const r = await changeOffice({ name: 'a.pptx', bytes: zipSync(z) }, [{ do: 'set_notes', slide: 2, text: 'Say bye' }]);
    expect(((await readOffice(now('pptx', r.bytes!))).content as Slide[])[1].notes).toBe('Say bye');
  });
  it('text off the slide is found', async () => { expect(await checkOffice(file('pptx'))).toContainEqual({ where: 'slide 2, item 4', problem: 'runs off the slide' }); });
});

describe('all or nothing', () => {
  const bad = (n: string, list: unknown, o = {}) => changeOffice(file(n), list, o).then(() => 'went on', (e: Error) => e.message);
  it('one change that cannot be made stops them all, with its number and why', async () => {
    expect(await bad('docx', [{ do: 'replace_text', find: '2025', with: '2026' }, { do: 'set_text', block: 99, text: 'x' }])).toBe('change 2 (set_text): the document has 6 blocks. Nothing was changed.');
    expect(await bad('docx', [{ do: 'replace_text', find: 'zebra', with: 'x' }])).toContain('"zebra" is not in the document');
    expect(await bad('xlsx', [{ do: 'set', sheet: 'No', cell: 'A1', value: 1 }])).toContain('there is Sales, Notes');
    expect(await bad('pptx', [{ do: 'set_text', slide: 2, item: 9, text: 'x' }])).toContain('it has 2, 3, 4');
  });
  it('a name a change does not take is refused, never passed over', async () => {
    expect(await bad('xlsx', [{ do: 'set', cell: 'A1', value: 1, colour: 'red' }])).toBe('change 1: set does not take colour; it takes sheet, cell, value');
    expect(await bad('docx', [{ do: 'burn' }])).toContain('it has replace_text, set_text, insert, delete');
    expect(await bad('docx', [{ do: 'constructor' }])).toContain('no change called');
    expect(await bad('pptx', [{ do: 'delete_slide', slide: 1 }], { track: true })).toContain('track works on Word files');
  });
  it('words with marks in them stay words', async () => {
    const r = await changeOffice(file('docx'), [{ do: 'set_text', block: 6, text: '<b>x</b> & "y"' }]);
    expect(((await readOffice(now('docx', r.bytes!))).content as Block[])[5].text).toBe('<b>x</b> & "y"');
  });
});
