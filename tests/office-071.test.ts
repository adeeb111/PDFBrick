// @vitest-environment happy-dom
// 0.7.1 fixes in Sheets, Write, Slides, dashboards and charts (Muse's formats and data audits, issue #5).
import { describe, it, expect } from 'vitest';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { Calc, show, type Book } from '../src/office/formula';
import { newSheet, key, readXlsx, writeXlsx, bookToJson, bookFromJson, readNotes } from '../src/office/sheet-io';
import { chartSvg } from '../src/office/chart';
import { analyse, compact } from '../src/office/dashboard-data';
import { htmlToDocx, docxToHtml } from '../src/office/docx-io';
import { slidesToPptx } from '../src/office/pptx-io';
import { jsonRows } from '../src/office/json-table';
import { markdownToHtml } from '../src/office/markdown';
import { emptyPage } from '../src/draw/model';

/** A one-sheet book for Calc: cells by address, with optional formats. */
const book = (cells: Record<string, string>, fmts: Record<string, string> = {}, names: Record<string, string> = {}): Book => {
  const at = (r: number, c: number) => `${String.fromCharCode(65 + c)}${r + 1}`;
  return { raw: (_s, r, c) => cells[at(r, c)] ?? '', sheets: () => ['S'], names: () => names,
    text: (_s, r, c) => fmts[at(r, c)] === 'text', fmt: (_s, r, c) => fmts[at(r, c)] as never };
};

describe('formulas', () => {
  it('M-01 a date-formatted number too big to be a date shows #####, never throws', () => {
    expect(show(1e15, 'date')).toBe('#####');
    expect(show(-5, 'date')).toBe('#####');
    expect(show(45658, 'date')).toBe('2025-01-01');
  });
  it('M-02 a formula working on a date shows a date', () => {
    const c = new Calc(book({ A1: '2024-01-31', B1: '=A1+1', C1: '=B1-A1', D1: '=DATE(2024,3,1)', E1: '=A1*2' }));
    expect(c.fmtAt('S', 0, 1)).toBe('date');
    expect(show(c.value('S', 0, 1), c.fmtAt('S', 0, 1))).toBe('2024-02-01');
    expect(c.fmtAt('S', 0, 2)).not.toBe('date');
    expect(c.fmtAt('S', 0, 3)).toBe('date');
    expect(c.fmtAt('S', 0, 4)).not.toBe('date');
  });
  it('ML-47 a formula giving a range takes the cell in its own row, or is #VALUE!', () => {
    const c = new Calc(book({ A1: '1', A2: '2', A3: '3', B2: '=A1:A3', B5: '=A1:A3', C1: '=A1:B2' }));
    expect(c.value('S', 1, 1)).toBe(2);
    expect(String(c.value('S', 4, 1))).toBe('#VALUE!');
    expect(String(c.value('S', 0, 2))).toBe('#VALUE!');
  });
  it('ML-46 a chain of 30 defined names works out', () => {
    const names: Record<string, string> = { NM_0: '7' };
    for (let i = 1; i < 30; i++) names[`NM_${i}`] = `NM_${i - 1}+1`;
    expect(new Calc(book({ A1: '=NM_29' }, {}, names)).value('S', 0, 0)).toBe(36);
    expect(String(new Calc(book({ A1: '=LOOP' }, {}, { LOOP: 'LOOP' })).value('S', 0, 0))).toBe('#NAME?');
  });
  it('M-04 text marked Text that starts with = is shown, never run', () => {
    const c = new Calc(book({ A1: '=1+1', B1: '=1+1' }, { A1: 'text' }));
    expect(c.value('S', 0, 0)).toBe('=1+1');
    expect(c.value('S', 0, 1)).toBe(2);
  });
});

describe('Excel files', () => {
  const xlsx = (sheet: string, extra: Record<string, string> = {}) => zipSync({
    'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Type="x/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`),
    ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, strToU8(v)])),
  });
  it('M-04 text that starts with = is written and read back as text', () => {
    const s = newSheet('S'); s.cells.set(key(0, 0), '=Acme Ltd'); s.styles.set(key(0, 0), { fmt: 'text' }); s.cells.set(key(0, 1), '=1+1');
    const out = writeXlsx([s], 'T'), x = strFromU8(unzipSync(out)['xl/worksheets/sheet1.xml']);
    expect(x).toContain('=Acme Ltd</t>'); expect(x).not.toContain('<f>Acme'); expect(x).toContain('<f>1+1</f>');
    const back = readXlsx(out)[0];
    expect(back.cells.get(key(0, 0))).toBe('=Acme Ltd'); expect(back.styles.get(key(0, 0))?.fmt).toBe('text');
  });
  it('ML-07 a shared formula whose master comes after the cells that use it keeps its formula', () => {
    const s = readXlsx(xlsx('<row r="1"><c r="B1"><f t="shared" si="0"/><v>2</v></c></row><row r="2"><c r="B2"><f t="shared" si="0" ref="B1:B2">A2*2</f><v>4</v></c></row>'))[0];
    expect(s.cells.get(key(0, 1))).toBe('=A1*2');
    expect(readNotes.join(' ')).not.toMatch(/shared a formula/);
  });
  it('ML-05 a font colour given by the theme is kept', () => {
    const styles = '<styleSheet><fonts><font/><font><color theme="4"/></font></fonts><fills><fill/></fills><cellXfs><xf fontId="0"/><xf fontId="1"/></cellXfs></styleSheet>';
    const theme = '<a:theme><a:themeElements><a:clrScheme><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1></a:clrScheme></a:themeElements></a:theme>';
    const s = readXlsx(xlsx('<row r="1"><c r="A1" s="1" t="inlineStr"><is><t>Blue</t></is></c></row>', { 'xl/styles.xml': styles, 'xl/theme/theme1.xml': theme }))[0];
    expect(s.styles.get(key(0, 0))?.color).toBe('#4472C4');
  });
  it('ML-06 a column width over the whole sheet reaches every column', () => {
    const d = readXlsx(zipSync({ 'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="S" r:id="rId1"/></sheets></workbook>'), 'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'), 'xl/worksheets/sheet1.xml': strToU8('<worksheet><cols><col min="1" max="16384" width="20"/></cols><sheetData/></worksheet>') }))[0];
    expect(d.colW.get(5000)).toBe(d.colW.get(0));
  });
  it('ML-10 a workbook with every sheet hidden keeps all but the first hidden', () => {
    const a = newSheet('A'), b = newSheet('B'); a.hidden = true; b.hidden = true;
    const wb = strFromU8(unzipSync(writeXlsx([a, b], 'T'))['xl/workbook.xml']);
    expect(wb).toMatch(/name="A" sheetId="1" r:id/); expect(wb).toMatch(/name="B" sheetId="2" state="hidden"/);
  });
  it('M-03 a chart past row 1000 and column 52, and the losses, survive a project', () => {
    const s = newSheet('S'); s.lost = ['macros'];
    s.charts = [{ id: 'C1', type: 'bar', title: '', range: { r: 1500, c: 60, r2: 1600, c2: 61 }, x: 0, y: 0, w: 440, h: 260 }];
    const back = bookFromJson(JSON.parse(JSON.stringify(bookToJson([s]))))[0];
    expect(back.charts?.[0].range).toEqual({ r: 1500, c: 60, r2: 1600, c2: 61 });
    expect(back.lost).toEqual(['macros']);
  });
});

describe('charts and dashboards', () => {
  it('#5 a series whose values are all the same still draws', () => {
    for (const v of [5, 0, 0.2, -3, 100]) for (const t of ['bar', 'line'] as const) {
      const svg = chartSvg(t, { labels: ['a', 'b', 'c'], series: [{ name: 'x', values: [v, v, v] }] }, '', 400, 240);
      expect(svg, `${t} ${v}`).not.toMatch(/NaN|Infinity/);
      expect(svg).toMatch(t === 'bar' && v !== 0 ? /<rect x=/ : /<(polyline|rect|circle)/);
    }
  });
  it('ML2 percentages carry % on the axis', () => {
    expect(chartSvg('bar', { labels: ['a'], series: [{ name: 'x', values: [12] }], unit: '%' }, '', 400, 240)).toContain('10%');
  });
  it('M-06 day-first dates are read day first for the whole column', () => {
    const d = analyse([['Date', 'Amount'], ['03/04/2026', '10'], ['05/04/2026', '20'], ['14/05/2026', '5']]);
    if ('error' in d) throw new Error(d.error);
    expect(d.byMonth?.labels).toEqual(['Apr 26', 'May 26']);
  });
  it('M-07 money keeps its own currency sign', () => {
    const d = analyse([['Item', 'Amount'], ['a', '€10'], ['b', '€20'], ['c', '€5']]);
    if ('error' in d) throw new Error(d.error);
    expect(d.cur).toBe('€'); expect(compact(d.kpis[0].value, d.kpis[0].money)).toBe('€35');
    expect(compact(5550, true)).toBe('$5,550');
  });
  it('ML-28 every month is charted, not only the last 24', () => {
    const rows = [['Date', 'Amount'], ...Array.from({ length: 30 }, (_, i) => [`${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`, '1'])];
    const d = analyse(rows);
    if ('error' in d) throw new Error(d.error);
    expect(d.byMonth?.labels.length).toBe(30);
  });
});

describe('Word, PowerPoint, Markdown and JSON', () => {
  it('ML-11 a first-line and a hanging indent go to Word', () => {
    const x = strFromU8(unzipSync(htmlToDocx('<p style="text-indent:18pt">One</p><p style="margin-left:36pt;text-indent:-18pt">Two</p>', { w: 595, h: 842, margin: 72 }, 'T'))['word/document.xml']);
    expect(x).toContain('w:firstLine="360"'); expect(x).toMatch(/w:left="720" w:hanging="360"/);
  });
  it('ML-12 a link to a place in the document stays a link', () => {
    const z = unzipSync(htmlToDocx('<p><a href="#part2">See part 2</a> and <a href="notes.pdf">notes</a></p>', { w: 595, h: 842, margin: 72 }, 'T'));
    expect(strFromU8(z['word/document.xml'])).toContain('w:anchor="part2"');
    expect(strFromU8(z['word/_rels/document.xml.rels'])).toContain('Target="notes.pdf"');
  });
  it('ML-13 wide margins are kept', () => {
    const doc = htmlToDocx('<p>x</p>', { w: 612, h: 792, margin: 180 }, 'T');
    expect(docxToHtml(doc).page.margin).toBe(180);
  });
  it('ML-20 and ML-19 links in a slide frame are kept, and a table goes below the text before it', () => {
    const p = emptyPage();
    p.frames.push({ id: 'TF:1', x: 10, y: 10, w: 300, h: 200, html: '<p style="font-size:40px">Big <a href="https://example.com">link</a></p><table><tbody><tr><td>a</td></tr></tbody></table>' });
    const z = unzipSync(slidesToPptx([p], { w: 960, h: 540 }, 'T'));
    expect(strFromU8(z['ppt/slides/slide1.xml'])).toContain('<a:hlinkClick r:id="rIdH');
    expect(strFromU8(z['ppt/slides/_rels/slide1.xml.rels'])).toContain('Target="https://example.com" TargetMode="External"');
    /* 10 + 40 × 1.2 = 58 pt, in EMU */
    expect(strFromU8(z['ppt/slides/slide1.xml'])).toContain(`y="${58 * 12700}"`);
  });
  it('ML-27 a list inside an object with several other fields is opened as the table', () => {
    const rows = jsonRows(JSON.stringify({ version: 1, a: 2, b: 3, c: 4, items: [{ n: 'x' }, { n: 'y' }] }));
    expect(rows[0]).toContain('n'); expect(rows.length).toBe(3);
  });
  it('ML-24 and L-01 a quoted list stays a list, and a rule stays a line', async () => {
    const h = await markdownToHtml('> a quote\n>\n> - one\n> - two\n\n---\n\nafter');
    const d = document.createElement('div'); d.innerHTML = h;
    expect(d.querySelectorAll('li').length).toBe(2);
    expect(d.querySelector('[data-style="quote"]')?.textContent).toBe('a quote');
    expect(h).toContain('border-bottom');
  });
});
