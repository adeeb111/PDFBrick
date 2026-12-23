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
  const made = async (fill: (s: import('../src/office/sheet-io').Sheet, key: (r: number, c: number) => string) => void) => {
    const { newSheet, key, writeXlsx } = await import('../src/office/sheet-io'), s = newSheet('Data'); fill(s, key); return now('xlsx', writeXlsx([s], 'Data'));
  };
  it('a long sheet is read in parts whichever column its rows start in, and every cell comes once', async () => {
    for (const first of [0, 1, 3]) {
      const f = await made((s, key) => { for (let r = 0; r < 3000; r++) { s.cells.set(key(r, first + (r % 2)), `row ${r}`); s.cells.set(key(r, 5), String(r)); } });
      const seen: string[] = []; let range: string | undefined, parts = 0;
      do { const r = await readOffice(f, range ? { range } : {}), text = JSON.stringify(r); expect(text.length).toBeLessThan(45_000); seen.push(...(r.content as Cells).map(x => x.cell)); range = r.next_range as string | undefined; parts++; } while (range && parts < 60);
      expect(range).toBeUndefined(); expect(parts).toBeGreaterThan(2); expect(seen.length).toBe(6000); expect(new Set(seen).size).toBe(6000);
    }
  }, 60_000);
  it('a row too long for one answer goes on in the next, and the rows after it are named', async () => {
    const f = await made((s, key) => { for (let c = 1; c < 9; c++) s.cells.set(key(0, c), 'x'.repeat(12_000)); s.cells.set(key(1, 0), 'under'); });
    const seen: string[] = [], todo: (string | undefined)[] = [undefined]; let parts = 0;
    while (todo.length && parts++ < 20) { const range = todo.shift(), r = await readOffice(f, range ? { range } : {}); expect(JSON.stringify(r).length).toBeLessThan(45_000); seen.push(...(r.content as Cells).map(x => x.cell)); if (r.then_range) todo.unshift(r.then_range as string); if (r.next_range) todo.unshift(r.next_range as string); }
    expect(seen).toEqual(['B1', 'C1', 'D1', 'E1', 'F1', 'G1', 'H1', 'I1', 'A2']);
  });
  it('a cell formatted as Text that says =1+1 is those words, not a formula', async () => {
    const f = await made((s, key) => { s.cells.set(key(0, 0), '=1+1'); s.styles.set(key(0, 0), { fmt: 'text' }); s.cells.set(key(1, 0), '=1+1'); });
    expect((await readOffice(f)).content).toEqual([{ cell: 'A1', value: '=1+1' }, { cell: 'A2', formula: '=1+1', value: '2' }]);
  });
  it('a change says the old value as the cell shows it, and a code given as text stays one', async () => {
    const f = await made((s, key) => { s.cells.set(key(0, 0), '1450'); s.styles.set(key(0, 0), { fmt: 'currency', cur: '$' }); s.cells.set(key(1, 0), '=A1*2'); });
    const r = await changeOffice(f, [{ do: 'set', cell: 'A1', value: 1500 }, { do: 'set', cell: 'A2', value: '=A1*3' }, { do: 'set', cell: 'B1', value: '00012' }, { do: 'set', cell: 'B2', value: '1234567890123456' }]);
    expect(r.done.map(d => d.before)).toEqual(['$1,450.00', '=A1*2', '', '']);
    const c = (await readOffice(now('xlsx', r.bytes!))).content as Cells; expect(c.find(x => x.cell === 'B1')!.value).toBe('00012'); expect(c.find(x => x.cell === 'B2')!.value).toBe('1234567890123456'); expect(c.find(x => x.cell === 'A2')!.value).toBe('4500');
  });
  it('set_range starts at one cell: a range there is refused, and nothing is changed', async () => {
    await expect(changeOffice(file('xlsx'), [{ do: 'set_range', cell: 'B2:B3', rows: [[1, 2], [3, 4]] }])).rejects.toThrow(/one cell/);
  });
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

describe('what is wrong', () => {
  it('a formula Excel worked out and PDFBrick cannot is nothing wrong with the file; an error Excel saved is', async () => {
    const z = unzipSync(file('xlsx').bytes), k = 'xl/worksheets/sheet1.xml', put = (v: string) => { const y = { ...z }; y[k] = strToU8(strFromU8(z[k]).replace('</sheetData>', `<row r="20"><c r="A20"${v}</c></row></sheetData>`)); return { name: 'a.xlsx', bytes: zipSync(y) }; };
    const f = put('><f>CELL("width",A1)</f><v>10</v>'); expect(await checkOffice(f)).toEqual([]); expect((await changeOffice(f, [{ do: 'set', cell: 'B2', value: 5 }])).problems).toEqual([]); expect((await changeOffice(f, [{ do: 'set', cell: 'B2', value: 5 }], { trial: true })).problems).toEqual([]);
    expect(await checkOffice(put(' t="e"><f>1/0</f><v>#DIV/0!</v>'))).toHaveLength(1);
  });
  it('the Spanish word todo is not a note to finish the text', async () => {
    const say = async (s: string) => checkOffice(now('docx', (await changeOffice(file('docx'), [{ do: 'set_text', block: 3, text: s }])).bytes!));
    expect(await say('Aquí está todo.')).toEqual([]); expect(await say('TODO: add the rent')).toEqual([{ where: 'block 3', problem: 'words left to fill in' }]);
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
  /* the fixture with a table on its second slide: a heading over two of three columns, rows and margins of its own */
  const table = () => {
    const z = unzipSync(file('pptx').bytes), k = 'ppt/slides/slide2.xml', p = (s: string) => s.split('|').map(l => `<a:r><a:rPr lang="en-US"/><a:t>${l}</a:t></a:r>`).join('<a:br><a:rPr lang="en-US"/></a:br>'), c = (s: string, a = '', pr = '') => `<a:tc${a}><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${p(s)}</a:p></a:txBody><a:tcPr${pr}/></a:tc>`;
    const t = `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="9" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="600000" y="3000000"/><a:ext cx="6000000" cy="1900000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid><a:gridCol w="3000000"/><a:gridCol w="1000000"/><a:gridCol w="2000000"/></a:tblGrid><a:tr h="900000">${c('Head|line', ' gridSpan="2"', ' marL="250000" anchor="ctr"')}<a:tc hMerge="1"><a:txBody><a:bodyPr/><a:lstStyle/><a:p/></a:txBody><a:tcPr/></a:tc>${c('C')}</a:tr><a:tr h="1000000">${c('one')}${c('two')}${c('three')}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    z[k] = strToU8(strFromU8(z[k]).replace('</p:spTree>', `${t}</p:spTree>`)); return { name: 'a.pptx', bytes: zipSync(z) };
  };
  it("a table's cell changes by row and column, or by the lines it was read in, and the rest of the table stays", async () => {
    const f = table(), it9 = async (b: Uint8Array) => ((await readOffice(now('pptx', b))).content as Slide[])[1].items.find(i => i.item === 9)!, was = await it9(f.bytes);
    expect(was.rows).toEqual([['Head\nline', 'C'], ['one', 'two', 'three']]);
    const long = 'two words that need a good many lines in a narrow column of this table', r = await changeOffice(f, [{ do: 'set_text', slide: 2, item: 9, row: 2, column: 2, text: long }]), x = part(r.bytes!, 'ppt/slides/slide2.xml');
    expect((await it9(r.bytes!)).rows).toEqual([['Head\nline', 'C'], ['one', long, 'three']]);
    expect([...x.matchAll(/<a:tr h="(\d+)"/g)].map(m => m[1])).toEqual(['900000', '1000000']); expect([...x.matchAll(/<a:gridCol w="(\d+)"/g)].map(m => m[1])).toEqual(['3000000', '1000000', '2000000']); expect(x).toContain('marL="250000"');
    /* given back as it was read, a line break in a cell does not push the words after it into other cells */
    const back = await changeOffice(f, [{ do: 'set_text', slide: 2, item: 9, text: was.text!.replace('three', 'four') }]); expect((await it9(back.bytes!)).rows).toEqual([['Head\nline', 'C'], ['one', 'two', 'four']]);
    await expect(changeOffice(f, [{ do: 'set_text', slide: 2, item: 9, text: 'x' }])).rejects.toThrow('it holds a table');
    /* moved: its rows and margins stay */
    const m = part((await changeOffice(f, [{ do: 'place', slide: 2, item: 9, x: 60 }])).bytes!, 'ppt/slides/slide2.xml'); expect(m).toContain('<a:off x="762000"'); expect(m).toContain('<a:tr h="900000"'); expect(m).toContain('marL="250000"');
  });
  it('the columns under merged headings keep their widths when the table is written new', async () => {
    const { pptxToSlides, slidesToPptx } = await import('../src/office/pptx-io'), d = pptxToSlides(table().bytes), x = part(slidesToPptx(d.slides, d.size, 'a', d.slides.map(() => null)), 'ppt/slides/slide2.xml');
    const w = [...x.matchAll(/<a:gridCol w="(\d+)"/g)].map(m => Number(m[1]) / 1e6); expect(w).toHaveLength(3); [3, 1, 2].forEach((v, i) => expect(w[i]).toBeCloseTo(v, 1));
  });
  it('a slide with a picture behind it can be changed', async () => {
    const z = unzipSync(file('pptx').bytes), k = 'ppt/slides/slide2.xml', rk = 'ppt/slides/_rels/slide2.xml.rels';
    z['ppt/media/back.png'] = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
    z[k] = strToU8(strFromU8(z[k]).replace(/(<p:cSld\b[^>]*>)/, '$1<p:bg><p:bgPr><a:blipFill><a:blip r:embed="rIdBack"/><a:tile tx="0" ty="0" sx="100000" sy="100000" flip="none" algn="tl"/></a:blipFill><a:effectLst/></p:bgPr></p:bg>')); z[rk] = strToU8(strFromU8(z[rk]).replace('</Relationships>', '<Relationship Id="rIdBack" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/back.png"/></Relationships>'));
    if (!/Extension="png"/.test(strFromU8(z['[Content_Types].xml']))) z['[Content_Types].xml'] = strToU8(strFromU8(z['[Content_Types].xml']).replace(/<Types\b[^>]*>/, m => `${m}<Default Extension="png" ContentType="image/png"/>`));
    const r = await changeOffice({ name: 'a.pptx', bytes: zipSync(z) }, [{ do: 'set_text', slide: 2, item: 2, text: 'Why not' }]); expect(part(r.bytes!, k)).toContain('r:embed="rIdBack"'); expect(part(r.bytes!, rk)).toContain('back.png');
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

describe('a Word field in a paragraph an AI app changes', () => {
  it('is said to have become plain text', async () => {
    const f = file('docx'), z = unzipSync(f.bytes), xml = strFromU8(z['word/document.xml']);
    const p = '<w:p><w:r><w:t xml:space="preserve">Printed on </w:t></w:r><w:fldSimple w:instr=" DATE "><w:r><w:t>Monday the first</w:t></w:r></w:fldSimple><w:r><w:t xml:space="preserve"> at the office</w:t></w:r></w:p>';
    z['word/document.xml'] = strToU8(xml.replace(/<w:body>/, `<w:body>${p}`)); const bytes = zipSync(z);
    const r = await changeOffice({ name: 'a.docx', bytes }, [{ do: 'replace_text', find: 'at the office', with: 'at home' }]);
    const kept = /<w:fldSimple|instrText/.test(part(r.bytes!, 'word/document.xml').split('at home')[0]);
    expect(kept || r.warnings.some(w => w.includes('fields'))).toBe(true);
  });
});
