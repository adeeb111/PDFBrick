import { describe, expect, test } from 'vitest';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { Calc } from '../src/office/formula';
import { newSheet, key, readXlsx, writeXlsx, formulaCells, type Sheet } from '../src/office/sheet-io';
import { mergeXlsx, dynamicMark } from '../src/office/package';

const calcOf = (book: Sheet[]) => new Calc({ raw: (sn, r, c) => book.find(b => b.name === sn)?.cells.get(key(r, c)) ?? '', sheets: () => book.map(b => b.name), names: sn => book.find(b => b.name === sn)?.names, formulas: sn => formulaCells(book.find(b => b.name === sn)) });
const save = (book: Sheet[]) => { const calc = calcOf(book); return writeXlsx(book, 't', (s, r, c) => calc.value(s.name, r, c), (s, r, c) => { const sp = calc.spillAt(s.name, r, c); return sp && !sp.blocked ? sp : undefined; }); };
const part = (bytes: Uint8Array, name: string) => strFromU8(unzipSync(bytes)[name]);

function sample(): Sheet[] {
  const s = newSheet('Sheet1');
  ['3', '1', '2'].forEach((v, i) => s.cells.set(key(i, 0), v));
  s.cells.set(key(0, 2), '=SORT(A1:A3)');
  s.cells.set(key(0, 3), '=SUM(C1#)');
  return [s];
}

describe('spilled answers in an Excel file', () => {
  test('are written as dynamic arrays, with the spilled values', () => {
    const bytes = save(sample()), sheet = part(bytes, 'xl/worksheets/sheet1.xml');
    expect(sheet).toMatch(/<c r="C1" cm="1"><f t="array" ref="C1:C3">_xlfn\._xlws\.SORT\(A1:A3\)<\/f><v>1<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="C2"><v>2<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="C3"><v>3<\/v><\/c>/);
    expect(sheet).toContain('<f>SUM(_xlfn.ANCHORARRAY(C1))</f><v>6</v>');
    expect(part(bytes, 'xl/metadata.xml')).toContain('fDynamic="1"');
    expect(part(bytes, 'xl/_rels/workbook.xml.rels')).toContain('sheetMetadata');
    expect(part(bytes, '[Content_Types].xml')).toContain('/xl/metadata.xml');
  });
  test('cells within a row stay in column order', () => {
    const s = newSheet('Sheet1');
    s.cells.set(key(0, 0), '=SEQUENCE(1,3)'); s.cells.set(key(0, 4), 'x');
    const row = /<row r="1">([\s\S]*?)<\/row>/.exec(part(save([s]), 'xl/worksheets/sheet1.xml'))![1];
    expect([...row.matchAll(/r="([A-Z]+)1"/g)].map(m => m[1])).toEqual(['A', 'B', 'C', 'E']);
  });
  test('read back: the formula spills again and the saved values are not cells of their own', () => {
    const book = readXlsx(save(sample()));
    expect(book[0].cells.get(key(0, 2))).toBe('=SORT(A1:A3)');
    expect(book[0].cells.has(key(1, 2))).toBe(false);
    expect(book[0].cells.get(key(0, 3))).toBe('=SUM(C1#)');
    const calc = calcOf(book);
    expect(calc.value('Sheet1', 2, 2)).toBe(3);
    expect(calc.value('Sheet1', 0, 3)).toBe(6);
  });
  test('a blocked spill is saved as a plain formula', () => {
    const b = sample(); b[0].cells.set(key(1, 2), 'x');
    const sheet = part(save(b), 'xl/worksheets/sheet1.xml');
    expect(sheet).not.toContain('t="array"');
    expect(sheet).not.toContain('xl/metadata.xml');
  });
  test('a formula from before spilling shows one value, marked with @, and is saved as it was', () => {
    const base = save(sample()), files = unzipSync(base);
    let xml = strFromU8(files['xl/worksheets/sheet1.xml']);
    xml = xml.replace(/<c r="C1"[\s\S]*?<\/c>/, '<c r="C1"><f>A1:A3*2</f><v>2</v></c>').replace(/<c r="C[23]">[\s\S]*?<\/c>/g, '').replace(/<c r="D1"[\s\S]*?<\/c>/, '<c r="D2"><f>A1:A3</f><v>1</v></c>');
    files['xl/worksheets/sheet1.xml'] = strToU8(xml);
    const book = readXlsx(zipSync(files));
    expect(book[0].cells.get(key(0, 2))).toBe('=@(A1:A3*2)');
    expect(book[0].cells.get(key(1, 3))).toBe('=@A1:A3');
    const calc = calcOf(book);
    expect(calc.value('Sheet1', 0, 2)).toBe(6);
    expect(calc.value('Sheet1', 1, 3)).toBe(1);
    expect(calc.spilled('Sheet1', 1, 2)).toBe(false);
    const again = part(save(book), 'xl/worksheets/sheet1.xml');
    expect(again).toContain('<f>A1:A3*2</f>');
    expect(again).not.toContain('cm="1"');
  });
  test('a name for one cell is not marked; a name for a block is', () => {
    const base = save(sample()), files = unzipSync(base);
    let wb = strFromU8(files['xl/workbook.xml']), xml = strFromU8(files['xl/worksheets/sheet1.xml']);
    wb = wb.replace('</sheets>', '</sheets><definedNames><definedName name="Rate">Sheet1!$A$1</definedName><definedName name="List">Sheet1!$A$1:$A$3</definedName></definedNames>');
    xml = xml.replace(/<c r="D1"[\s\S]*?<\/c>/, '<c r="D1"><f>Rate*2</f></c><c r="E1"><f>List</f></c>');
    files['xl/workbook.xml'] = strToU8(wb); files['xl/worksheets/sheet1.xml'] = strToU8(xml);
    const book = readXlsx(zipSync(files));
    expect(book[0].cells.get(key(0, 3))).toBe('=Rate*2');
    expect(book[0].cells.get(key(0, 4))).toBe('=@List');
  });
  test('saved into the original file: its metadata is kept and the new formula points at its mark', () => {
    const orig = unzipSync(save(sample()));
    /* an original whose own metadata has another type first, so the dynamic-array mark is not number 1 */
    orig['xl/metadata.xml'] = strToU8('<?xml version="1.0"?><metadata xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><metadataTypes count="1"><metadataType name="XLRICHVALUE" minSupportedVersion="120000"/></metadataTypes><futureMetadata name="XLRICHVALUE" count="1"><bk><extLst/></bk></futureMetadata><cellMetadata count="1"><bk><rc t="1" v="0"/></bk></cellMetadata></metadata>');
    const original = zipSync(orig), book = readXlsx(original);
    book[0].cells.set(key(5, 0), '=UNIQUE(A1:A3)');
    const merged = mergeXlsx(original, save(book), book);
    const meta = part(merged, 'xl/metadata.xml');
    expect(meta).toContain('XLRICHVALUE');
    expect(meta).toContain('name="XLDAPR"');
    expect(part(merged, 'xl/worksheets/sheet1.xml')).toMatch(/<c r="A6"[^>]*cm="2"/);
  });
  test('saved into an original without metadata: the part is added', () => {
    const orig = unzipSync(writeXlsx([newSheet('Sheet1')], 't'));
    const original = zipSync(orig), book = readXlsx(original);
    book[0].cells.set(key(0, 0), '=SEQUENCE(2)');
    const merged = mergeXlsx(original, save(book), book), files = unzipSync(merged);
    const metaName = Object.keys(files).find(n => /^xl\/metadata/.test(n))!;
    expect(metaName).toBeTruthy();
    expect(strFromU8(files['xl/_rels/workbook.xml.rels'])).toContain('sheetMetadata');
    expect(strFromU8(files['[Content_Types].xml'])).toContain(`/${metaName}`);
    expect(strFromU8(files['xl/worksheets/sheet1.xml'])).toMatch(/<c r="A1"[^>]*cm="1"><f t="array" ref="A1:A2">/);
  });
});

describe('the metadata mark', () => {
  test('found where it is', () => {
    const xml = '<metadata><metadataTypes count="2"><metadataType name="A"/><metadataType name="XLDAPR"/></metadataTypes><futureMetadata name="XLDAPR" count="1"><bk><extLst><ext><xda:dynamicArrayProperties fDynamic="1" fCollapsed="0"/></ext></extLst></bk></futureMetadata><cellMetadata count="2"><bk><rc t="1" v="0"/></bk><bk><rc t="2" v="0"/></bk></cellMetadata></metadata>';
    const d = dynamicMark(xml);
    expect(d.index).toBe(2);
    expect(d.xml).toBe(xml);
  });
  test('added to an empty metadata part', () => {
    const d = dynamicMark('<metadata xmlns="x"></metadata>');
    expect(d.index).toBe(1);
    expect(d.xml).toMatch(/<metadataTypes count="1"><metadataType name="XLDAPR"[^>]*\/><\/metadataTypes><futureMetadata name="XLDAPR" count="1"><bk>[\s\S]*fDynamic="1"[\s\S]*<\/futureMetadata><cellMetadata count="1"><bk><rc t="1" v="0"\/><\/bk><\/cellMetadata><\/metadata>$/);
  });
});
