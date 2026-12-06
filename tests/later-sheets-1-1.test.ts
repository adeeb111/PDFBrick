// @vitest-environment happy-dom
/* Gaps left from the 1.1 hunt in Sheets: fonts, very hidden sheets, pictures in projects, data bars under 0, notes on
   cells, what a formula reads, decimal commas and filling number formats. */
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument, PDFName, PDFDict } from 'pdf-lib';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { bookFromJson, bookToJson, key, newSheet, readNotes, readXlsx, writeXlsx, type Sheet } from '../src/office/sheet-io';
import { cfLooks } from '../src/office/sheet-cf';
import { allowed } from '../src/office/sheet-valid';
import { FILL, formatText, formulaSteps, typedCommas } from '../src/office/formula';
import { plainRefs, readsOf, readersOf } from '../src/office/sheet-clean';

vi.mock('../src/app/state', () => ({ unsavedElsewhere: new Set(), studioUnsaved: { of: () => false }, state: { prefs: {} }, refresh: () => undefined }));
vi.mock('../src/project/project', () => ({ currentProject: () => null, keepWorkbook: () => undefined, noteShift: () => undefined, forgetShifts: () => undefined, usesOf: () => [] }));

const make = (set: (s: Sheet) => void) => { const s = newSheet('One'); set(s); return s; };
const change = (bytes: Uint8Array, part: string, f: (x: string) => string) => { const z = unzipSync(bytes); z[part] = strToU8(f(strFromU8(z[part]))); return zipSync(z); };

describe('fonts', () => {
  it('a cell\'s font, size, underline and strike come back, and so does the workbook\'s own font', () => {
    const s = make(q => { q.cells.set(key(0, 0), 'a'); q.cells.set(key(1, 0), 'b'); q.styles.set(key(0, 0), { font: 'Georgia', size: 20, u: true, s: true }); q.base = { font: 'Arial', size: 10 }; });
    const xlsx = writeXlsx([s], 't'), [back] = readXlsx(xlsx);
    expect(back.styles.get(key(0, 0))).toEqual({ font: 'Georgia', size: 20, u: true, s: true });
    expect(back.styles.get(key(1, 0))).toBeUndefined();
    expect(back.base).toEqual({ font: 'Arial', size: 10 });
    expect(bookFromJson(JSON.parse(JSON.stringify(bookToJson([back]))))[0]).toMatchObject({ base: back.base, styles: back.styles });
  });
  it('a name that is no font name is left out', () => {
    const raw = JSON.parse(JSON.stringify(bookToJson([make(q => { q.cells.set(key(0, 0), 'a'); q.styles.set(key(0, 0), { b: true, font: 'x;}</style>' }); })])));
    expect(bookFromJson(raw)[0].styles.get(key(0, 0))).toEqual({ b: true });
  });
});

it('a very hidden sheet stays one', () => {
  const book = [make(q => q.cells.set(key(0, 0), '1')), { ...newSheet('Two'), hidden: true, deep: true }];
  const xlsx = writeXlsx(book, 't');
  expect(strFromU8(unzipSync(xlsx)['xl/workbook.xml'])).toContain('state="veryHidden"');
  expect(readXlsx(xlsx)[1]).toMatchObject({ hidden: true, deep: true });
});

it('a workbook kept in a project keeps the file\'s pictures and charts; anything else in their place is left out', () => {
  const at = { r: 1, c: 2, dx: 3, dy: 4 };
  const art = [{ ...at, w: 50, h: 40, img: 'data:image/png;base64,AAAA' }, { ...at, to: { ...at, r: 9 }, chart: '<c:chartSpace/>' }];
  const back = (a: unknown) => bookFromJson(JSON.parse(JSON.stringify(bookToJson([{ ...newSheet('One'), art: a as never }]))))[0].art;
  expect(back(art)).toEqual(art);
  expect(back([{ ...at, w: 5, h: 5, img: 'data:image/svg+xml;base64,AAAA' }, { ...at, img: 'data:image/png;base64,AA" onerror="x' }])).toBeUndefined();
});

it('rules of kinds not drawn here are said', () => {
  const xlsx = change(writeXlsx([make(q => q.cells.set(key(0, 0), '1'))], 't'), 'xl/worksheets/sheet1.xml', x => x.replace('</sheetData>', '</sheetData><conditionalFormatting sqref="A1:A9"><cfRule type="iconSet" priority="1"><iconSet/></cfRule></conditionalFormatting>'));
  readXlsx(xlsx);
  expect(readNotes.join(' ')).toMatch(/icon set/);
});

it('data bars start from 0 when there are numbers under it', () => {
  const vals = [-50, 0, 150], cells = vals.map((_, i) => key(i, 0));
  const looks = cfLooks([{ ref: 'A1:A3', type: 'dataBar', bar: '#638EC6' }], cells, r => vals[r], () => null);
  expect(looks.get(key(0, 0))).toMatchObject({ bar: 0.25, barAt: 0, barColor: '#FF0000' });
  expect(looks.get(key(1, 0))).toMatchObject({ bar: 0 });
  expect(looks.get(key(2, 0))).toMatchObject({ bar: 0.75, barAt: 0.25, barColor: '#638EC6' });
});

it('a note on a cell that allows anything is kept', () => {
  const valid = [{ ref: 'A1', type: 'none' as const, prompt: 'Your full name', check: false }];
  const [back] = readXlsx(writeXlsx([make(q => { q.cells.set(key(0, 0), 'x'); q.valid = valid; })], 't'));
  expect(back.valid).toEqual(valid);
  expect(allowed(valid[0], '', () => null, () => [])).toBe(true);
});

describe('formulas', () => {
  it('decimal commas as typed', () => {
    for (const [a, b] of [['=1,5', '=1.5'], ['=1,5*A1', '=1.5*A1'], ['=SUM(1,5;2)', '=SUM(1.5;2)'], ['=SUM(1,5)', '=SUM(1,5)'], ['=SUM(A1,5)', '=SUM(A1,5)'], ['=SUM(A1,5;2)', '=SUM(A1,5;2)'], ['="1,5"&"a;b"', '="1,5"&"a;b"'], ['=SUM({1,5;2,6})', '=SUM({1,5;2,6})'], ['1,5', '1,5']]) expect(typedCommas(a)).toBe(b);
  });
  it('steps show a lambda called at once, and array constants', () => {
    expect(formulaSteps('=LAMBDA(x,x+1)(2)')).toHaveLength(2);
    expect(formulaSteps('=SUM({1,2;3,4})')).toEqual(['{1,2;3,4}', 'SUM({1,2;3,4})']);
  });
  it('table columns and defined names count as the cells they stand for', () => {
    const s = make(q => {
      ['Item', 'Amount', 'a', '1', 'b', '2'].forEach((v, i) => q.cells.set(key(Math.floor(i / 2), i % 2), v));
      q.tables = [{ name: 'Sales', ref: 'A1:B3' }]; q.names = { TAXRATE: 'One!$D$1' };
      q.cells.set(key(5, 5), '=SUM(Sales[Amount])'); q.cells.set(key(6, 5), '=TaxRate*2&"TaxRate"');
    });
    const reads = (r: number) => readsOf(plainRefs(s.cells.get(key(r, 5))!, [s], { sheet: 'One', r, c: 5 }));
    expect(reads(5)).toMatchObject([{ r1: 1, c1: 1, r2: 2, c2: 1 }]);
    expect(reads(6)).toMatchObject([{ r1: 0, c1: 3, r2: 0, c2: 3 }]);
    expect(readersOf([s], 'One', 'One', 0, 3)).toEqual([{ sheet: 'One', r: 6, c: 5 }]);
    expect(readersOf([s], 'One', 'One', 1, 1)).toEqual([{ sheet: 'One', r: 5, c: 5 }]);
  });
  it('what a number format fills the cell with is marked only where it is drawn', () => {
    expect(formatText(5, '$* #,##0.00')).toBe('$5.00');
    expect(formatText(5, '$* #,##0.00', true)).toBe(`$${FILL} 5.00`);
    expect(formatText(5, '*-0', true)).toBe(`${FILL}-5`);
  });
});

it('a picture that runs past the page goes on at the next one', async () => {
  const { spreadsheetToPdf } = await import('../src/office/sheet');
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const bytes = writeXlsx([make(q => { for (let r = 0; r < 60; r++) q.cells.set(key(r, 0), 'x'); q.print = { paper: 'a4' }; })], 't'), z = unzipSync(bytes);
  /* rows 40 to 56: a page of A4 holds 48 rows of 15 pt */
  const at = (n: string, r: number) => `<xdr:${n}><xdr:col>${n === 'to' ? 1 : 0}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${n}>`;
  z['xl/worksheets/_rels/sheet1.xml.rels'] = strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>');
  z['xl/drawings/_rels/drawing1.xml.rels'] = strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/></Relationships>');
  z['xl/media/image1.png'] = Uint8Array.from(atob(png), ch => ch.charCodeAt(0));
  z['xl/drawings/drawing1.xml'] = strToU8(`<xdr:wsDr xmlns:xdr="x" xmlns:a="a" xmlns:r="r"><xdr:twoCellAnchor>${at('from', 40)}${at('to', 56)}<xdr:pic><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic></xdr:twoCellAnchor></xdr:wsDr>`);
  const doc = await PDFDocument.load(await spreadsheetToPdf({ name: 'a.xlsx', bytes: zipSync(z) }));
  const pics = doc.getPages().map(p => p.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict)?.keys().length ?? 0);
  expect(pics).toEqual([1, 1]);
});
