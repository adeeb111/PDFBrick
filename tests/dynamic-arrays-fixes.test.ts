import { describe, expect, test } from 'vitest';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { Calc, Err, mayArray, toFileFormula, parseRef, addr, type Val } from '../src/office/formula';
import { newSheet, key, readXlsx, writeXlsx, formulaCells, type Sheet } from '../src/office/sheet-io';
import { mergeXlsx } from '../src/office/package';

/** A one-sheet book; reads go through `order` first, to show the answers do not depend on it. */
function book(cells: Record<string, string>, merges?: string[], names?: Record<string, string>) {
  const at = new Map<string, string>();
  for (const [k, v] of Object.entries(cells)) { const p = parseRef(k)!; at.set(`${p.r},${p.c}`, v); }
  const calc = new Calc({
    raw: (_s, r, c) => at.get(`${r},${c}`) ?? '', sheets: () => ['S'], names: () => names,
    formulas: () => [...at].filter(([, v]) => v.startsWith('=')).map(([k, v]) => { const [r, c] = k.split(',').map(Number); return [r, c, v] as [number, number, string]; }),
    taken: (_s, r, c) => !!merges?.some(m => { const [a, b] = m.split(':').map(x => parseRef(x)!); return r >= a.r && r <= b.r && c >= a.c && c <= b.c; }),
  });
  const show = (x: Val) => (x instanceof Err ? x.code : x);
  const v = (a: string) => { const p = parseRef(a)!; return show(calc.value('S', p.r, p.c)); };
  const down = (a: string, n: number) => { const p = parseRef(a)!; return Array.from({ length: n }, (_, i) => v(addr(p.r + i, p.c))); };
  return { calc, v, down };
}

describe('answers do not depend on which cell is read first', () => {
  test('a spill read by another spill', () => {
    const cells = { A1: '3', A2: '1', A3: '2', C1: '=SORT(A1:A5)', E1: '=C1#*2' };
    const a = book(cells); expect(a.v('C1')).toBe(1); expect(a.down('E1', 5)).toEqual([2, 4, 6, 0, 0]);
    const b = book(cells); expect(b.down('E1', 5)).toEqual([2, 4, 6, 0, 0]); expect(b.v('C1')).toBe(1);
  });
  test('a spill read through its cells while another formula is worked out', () => {
    const cells = { A1: '=SEQUENCE(3)+Z9', D1: '=A2:A3*10' };
    const a = book(cells); expect(a.v('A1')).toBe(1); expect(a.down('D1', 2)).toEqual([20, 30]);
    const b = book(cells); expect(b.down('D1', 2)).toEqual([20, 30]);
  });
  test('a spill that reads its own cells is circular', () => {
    expect(book({ A1: '=SEQUENCE(3)+A2' }).v('A1')).toBe('#CIRC!');
    const b = book({ A1: '=SEQUENCE(3)+A2' }); expect(b.v('A2')).toBe(null); expect(b.v('A1')).toBe('#CIRC!');
  });
});

describe('the engine fixes', () => {
  test('an answer of one value can be read with #', () => {
    expect(book({ A1: '=SEQUENCE(1)', B1: '=A1#' }).v('B1')).toBe(1);
    expect(book({ A1: '1', A2: '5', C1: '=FILTER(A1:A2,A1:A2>2)', D1: '=ROWS(C1#)' }).v('D1')).toBe(1);
  });
  test('VSTACK, HSTACK and EXPAND keep an error as one cell', () => {
    expect(book({ A1: '=VSTACK(1,NA())' }).down('A1', 2)).toEqual([1, '#N/A']);
    expect(book({ A1: '=EXPAND(NA(),2,1,0)' }).down('A1', 2)).toEqual(['#N/A', 0]);
  });
  test('INDEX with 0 or nothing gives a whole column or row', () => {
    const cells = { A1: '1', B1: '10', A2: '2', B2: '20', A3: '3', B3: '30' };
    expect(book({ ...cells, D1: '=INDEX(A1:B3,0,2)' }).down('D1', 3)).toEqual([10, 20, 30]);
    expect(book({ ...cells, D1: '=INDEX(A1:B3,,1)' }).down('D1', 3)).toEqual([1, 2, 3]);
    expect(book({ ...cells, D1: '=INDEX(A1:B3,2,2)' }).v('D1')).toBe(20);
    expect(book({ ...cells, D1: '=INDEX(A1:A3,3)' }).v('D1')).toBe(3);
    expect(book({ ...cells, D1: '=INDEX(A1:B1,2)' }).v('D1')).toBe(10);
    expect(book({ ...cells, D1: '=INDEX(A1:B3,4,1)' }).v('D1')).toBe('#REF!');
    expect(book({ ...cells, D1: '=SUM(INDEX(A1:B3,0,2))' }).v('D1')).toBe(60);
  });
  test('ROW and COLUMN of a range, and in their own cell', () => {
    expect(book({ A1: '=ROW(A1:A3)' }).down('A1', 3)).toEqual([1, 2, 3]);
    expect(book({ C5: '=COLUMN()', D5: '=ROW()' }).v('C5')).toBe(3);
    expect(book({ D5: '=ROW()' }).v('D5')).toBe(5);
    expect(book({ A1: '=SUM(COLUMN(A1:C1))' }).v('A1')).toBe(6);
  });
  test('a calculator without formula cells still shows one value for a block worked out cell by cell', () => {
    const at: Record<string, string> = { B1: '1', B2: '2', B3: '3', C2: '=IF(B1:B3>1,1,0)', D2: '=N(B1:B3)' };
    const c = new Calc({ raw: (_s, r, cc) => at[addr(r, cc)] ?? '', sheets: () => ['S'] });
    expect(c.value('S', 1, 2)).toBe(1);
    expect(c.value('S', 1, 3)).toBe(2);
  });
  test('LAMBDA wants all its arguments', () => {
    expect(book({ A1: '=LAMBDA(a,b,a+b)(1)' }).v('A1')).toBe('#VALUE!');
    expect(book({ A1: '=LAMBDA(a,b,IF(ISOMITTED(b),a,a+b))(1,)' }).v('A1')).toBe(1);
  });
  test('lookups and counts given a block of values', () => {
    const cells = { A1: '1', A2: '1', A3: '3', A4: '2' };
    expect(book({ ...cells, C1: '=COUNTIF(A1:A4,{1;3})' }).down('C1', 2)).toEqual([2, 1]);
    expect(book({ ...cells, C1: '=SUM(COUNTIF(A1:A4,{1,3}))' }).v('C1')).toBe(3);
    expect(book({ ...cells, C1: '=MATCH({3;2},A1:A4,0)' }).down('C1', 2)).toEqual([3, 4]);
    expect(book({ C1: '=CHOOSE({1,2},"a","b")' }).v('D1')).toBe('b');
    expect(book({ A1: '=SEQUENCE(3)', B2: '=@A1#' }).v('B2')).toBe(2);
  });
  test('a merged cell in the way gives #SPILL!', () => {
    expect(book({ A1: '=SEQUENCE(3)' }, ['A2:B2']).v('A1')).toBe('#SPILL!');
  });
});

describe('which formulas may spill', () => {
  test('lookups of one value do not; lookups of a block or returning a row do', () => {
    expect(mayArray('=XLOOKUP(A1,A1:A9,B1:B9)')).toBe(false);
    expect(mayArray('=XLOOKUP(A1,A1:A9,B1:D9)')).toBe(true);
    expect(mayArray('=XLOOKUP(D1:D3,A1:A9,B1:B9)')).toBe(true);
    expect(mayArray('=VLOOKUP(A1,A:C,2,0)')).toBe(false);
    expect(mayArray('=COUNTIF(A:A,{"a","b"})')).toBe(true);
    expect(mayArray('=OFFSET(A1,1,0,1,1)')).toBe(false);
    expect(mayArray('=OFFSET(A1,1,0,3,1)')).toBe(true);
    expect(mayArray('=[@Qty]*2')).toBe(false);
    expect(mayArray('=Sales[[#This Row],[Qty]]*2')).toBe(false);
    expect(mayArray('=SUM(Sales[Qty])*0+Sales[Qty]')).toBe(true);
    expect(mayArray('=TEXTBEFORE(A1:A2,"@")')).toBe(true);
    expect(mayArray('=MYSEQ(3)', { MYSEQ: '=LAMBDA(n,SEQUENCE(n))' })).toBe(true);
    expect(mayArray('=ROW()')).toBe(false);
  });
  test('4,000 lookups are not worked out just to see what spills', () => {
    const cells: Record<string, string> = {};
    for (let r = 1; r <= 4000; r++) { cells[`A${r}`] = String(r); cells[`B${r}`] = String(r * 2); cells[`C${r}`] = `=XLOOKUP(${r},A1:A4000,B1:B4000)`; }
    const b = book(cells), t0 = Date.now();
    for (let r = 0; r < 40; r++) b.calc.spilled('S', r, 5);
    expect(Date.now() - t0).toBeLessThan(2500);
  });
});

describe('saving', () => {
  test('@ before a function call and before rows; LET names beside functions and sheets', () => {
    expect(toFileFormula('SUM(@INDEX(A1:C3,0,1))')).toBe('SUM(_xlfn.SINGLE(INDEX(A1:C3,0,1)))');
    expect(toFileFormula('1+@1:1')).toBe('1+_xlfn.SINGLE(1:1)');
    expect(toFileFormula('LET(sum,5,SUM(A1:A3)+sum)')).toBe('_xlfn.LET(_xlpm.sum,5,SUM(A1:A3)+_xlpm.sum)');
    expect(toFileFormula('LET(data,1,data+Data!A1)')).toBe('_xlfn.LET(_xlpm.data,1,_xlpm.data+Data!A1)');
  });
  const calcOf = (b: Sheet[]) => new Calc({ raw: (sn, r, c) => b.find(x => x.name === sn)?.cells.get(key(r, c)) ?? '', sheets: () => b.map(x => x.name), formulas: sn => formulaCells(b.find(x => x.name === sn)) });
  const save = (b: Sheet[]) => { const c = calcOf(b); return writeXlsx(b, 't', (s, r, cc) => c.value(s.name, r, cc), (s, r, cc) => { const sp = c.spillAt(s.name, r, cc); return sp && !sp.blocked ? sp : undefined; }); };
  const sample = () => { const s = newSheet('Sheet1'); ['3', '1', '2'].forEach((v, i) => s.cells.set(key(i, 0), v)); s.cells.set(key(0, 2), '=SORT(A1:A3)'); return [s]; };
  const sheetXml = (b: Uint8Array) => strFromU8(unzipSync(b)['xl/worksheets/sheet1.xml']);
  test('saved into the original: a removed spill leaves nothing behind, a changed one is written new', () => {
    const original = save(sample());
    let book2 = readXlsx(original); book2[0].cells.delete(key(0, 2));
    let x = sheetXml(mergeXlsx(original, save(book2), book2));
    expect(x).not.toMatch(/r="C[123]"/);
    book2 = readXlsx(original); book2[0].cells.set(key(0, 0), '9');
    x = sheetXml(mergeXlsx(original, save(book2), book2));
    expect(x).toMatch(/<c r="C1"[^>]*><f t="array" ref="C1:C3">[^<]*<\/f><v>1<\/v>/);
    expect(x).toMatch(/<c r="C3"><v>9<\/v><\/c>/);
    book2 = readXlsx(original); book2[0].cells.set(key(0, 2), '=SORT(A1:A2)');
    x = sheetXml(mergeXlsx(original, save(book2), book2));
    expect(x).toContain('ref="C1:C2"');
    expect(x).not.toMatch(/r="C3"/);
  });
  test('a styled empty cell a spill fills is saved with its value, once', () => {
    const b = sample(); b[0].styles.set(key(1, 2), { b: true });
    const x = sheetXml(save(b));
    expect(x.match(/r="C2"/g)).toHaveLength(1);
    expect(x).toMatch(/<c r="C2" s="\d+"><v>2<\/v><\/c>/);
  });
  test('a cell shown by its saved value is not marked as a formula', () => {
    const files = unzipSync(save(sample()));
    files['xl/worksheets/sheet1.xml'] = strToU8(strFromU8(files['xl/worksheets/sheet1.xml']).replace('</sheetData>', '<row r="9"><c r="A9" t="str"><f>[1]Rates!B2</f><v>Plan [B]</v></c></row></sheetData>'));
    expect(readXlsx(zipSync(files))[0].cells.get(key(8, 0))).toBe('Plan [B]');
  });
  test('an old Ctrl+Shift+Enter formula of one value keeps that value in its block', () => {
    const files = unzipSync(save(sample()));
    files['xl/worksheets/sheet1.xml'] = strToU8(strFromU8(files['xl/worksheets/sheet1.xml']).replace(/<c r="C1"[\s\S]*?<\/c>/, '<c r="E1"><f t="array" ref="E1:E3">SUM(A1:A3)</f><v>6</v></c>').replace(/<c r="C[23]">[\s\S]*?<\/c>/g, '').replace('<row r="2">', '<row r="2"><c r="E2"><v>6</v></c>'));
    const b = readXlsx(zipSync(files));
    expect(b[0].cells.get(key(0, 4))).toBe('=SUM(A1:A3)');
    expect(b[0].cells.get(key(1, 4))).toBe('6');
  });
});
