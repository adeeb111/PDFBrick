// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { Calc, Err, parseRef, formulaSteps, type Val } from '../src/office/formula';
import { newSheet, key, readXlsx, writeXlsx, bookToJson, bookFromJson, filterXml, type Sheet } from '../src/office/sheet-io';
import { applyFilter } from '../src/office/sheet-data';
import { chartSvg } from '../src/office/chart';
import { replaceSparks } from '../src/office/sheet-spark';
import { formulaContext } from '../src/office/fn-catalog';

/** A book of sheets S (and T): cells by sheet, read through Calc. */
function book(cells: Record<string, string>) {
  const at = new Map<string, string>();
  for (const [k, v] of Object.entries(cells)) { const [sh, a] = k.includes('!') ? k.split('!') : ['S', k]; const p = parseRef(a)!; at.set(`${sh}|${p.r},${p.c}`, v); }
  const calc = new Calc({
    raw: (s, r, c) => at.get(`${s}|${r},${c}`) ?? '', sheets: () => ['S', 'T'],
    formulas: s => [...at].filter(([k, v]) => k.startsWith(`${s}|`) && v.startsWith('=')).map(([k, v]) => { const [r, c] = k.split('|')[1].split(',').map(Number); return [r, c, v] as [number, number, string]; }),
  });
  const show = (x: Val) => (x instanceof Err ? x.code : x);
  const v = (a: string) => { const [sh, b] = a.includes('!') ? a.split('!') : ['S', a]; const p = parseRef(b)!; return show(calc.value(sh, p.r, p.c)); };
  return { calc, v };
}
const one = (f: string, cells: Record<string, string> = {}) => book({ ...cells, Z1: f }).v('Z1');

describe('the chart axes', () => {
  test('a scatter chart of large close x values draws', () => {
    const svg = chartSvg('scatter', { labels: ['a', 'b'], series: [{ name: 'x', values: [1e16, 1e16 + 2] }, { name: 'y', values: [1, 2] }] }, '', 300, 200);
    expect(svg.length).toBeLessThan(50_000);
  });
  test('tiny values draw without NaN', () => {
    for (const k of ['bar', 'line'] as const) expect(chartSvg(k, { labels: ['a'], series: [{ name: 'x', values: [5e-324] }] }, '', 300, 200)).not.toContain('NaN');
  });
});

describe('spills read in any order', () => {
  test('a spill read while another formula reads past it is not circular', () => {
    const cells = { A1: '=UNIQUE(E1:E3)', E1: '=SUM(B10:B12)', B10: '=SEQUENCE(3)', E2: 'x', E3: 'y' };
    const a = book(cells); expect(a.v('E1')).toBe(6); expect(a.v('A1')).toBe(6); expect(a.v('A2')).toBe('x');
    const b = book(cells); expect(b.v('A1')).toBe(6); expect(b.v('E1')).toBe(6);
  });
  test('across sheets too', () => {
    const cells = { 'S!A3': '=SEQUENCE(3)*0+SUM(T!A3:C6)', 'T!B3': '=SUM(S!A6:B9)+2' };
    const a = book(cells); expect(a.v('T!B3')).toBe(2); expect(a.v('S!A3')).toBe(2);
    const b = book(cells); expect(b.v('S!A3')).toBe(2);
  });
  test('a formula reading inside its own spill is circular however it is read', () => {
    expect(book({ A3: '=SEQUENCE(2,2)*0+SUM(B4:B9)+1' }).v('A3')).toBe('#CIRC!');
    expect(book({ A3: '=SEQUENCE(2,2)*0+SUM(B4:B9)+1', A9: '=SEQUENCE(1,2)*0+SUM(D5:G5)' }).v('A3')).toBe('#CIRC!');
  });
  test('INDEX with a cell holding 0 spills the whole column', () => {
    const b = book({ B1: '10', B2: '20', B3: '30', D1: '0', E1: '=INDEX(B1:B3,D1)', G1: '=E2*1' });
    expect(b.v('G1')).toBe(20);
  });
});

describe('the functions', () => {
  const fruit = { A1: 'apple', A2: 'banana', A3: 'avocado', B1: '1', B2: '2', B3: '4' };
  test('wildcards in COUNTIF, SUMIF, VLOOKUP and MATCH', () => {
    expect(one('=COUNTIF(A1:A3,"a*")', fruit)).toBe(2);
    expect(one('=COUNTIF(A1:A3,"*an*")', fruit)).toBe(1);
    expect(one('=COUNTIF(A1:A3,"?pple")', fruit)).toBe(1);
    expect(one('=SUMIF(A1:A3,"a*",B1:B3)', fruit)).toBe(5);
    expect(one('=COUNTIFS(A1:A3,"a*",B1:B3,">1")', fruit)).toBe(1);
    expect(one('=SUMIFS(B1:B3,A1:A3,"<>banana")', fruit)).toBe(5);
    expect(one('=VLOOKUP("av*",A1:B3,2,FALSE)', fruit)).toBe(4);
    expect(one('=MATCH("a~?ple",C1:C2,0)', { C1: 'x', C2: 'a?ple' })).toBe(2);
    expect(one('=COUNTIF(A1:A3,C1&"*")', { ...fruit, C1: 'b' })).toBe(1);
  });
  test('blanks and errors in criteria', () => {
    expect(one('=COUNTIF(A1:A4,"")', { A1: 'x', A3: 'y' })).toBe(2);
    expect(one('=VLOOKUP(C9,A1:B2,2,0)', { A1: 'x', B1: '1', B2: '4' })).toBe('#N/A');
    expect(one('=SUMIF(A1:A3,"x*",B1:B3)', { A1: 'xa', A2: '=1/0', A3: 'xb', B1: '1', B2: '2', B3: '3' })).toBe(4);
    expect(one('=AVERAGEIF(B1:B3,">100")', fruit)).toBe('#DIV/0!');
  });
  test('OFFSET, INDIRECT, ADDRESS and XMATCH', () => {
    const c = { A1: '1', A2: '2', A3: '3', B1: '10', B2: '20', B3: '30' };
    expect(one('=OFFSET(A1,1,0)', c)).toBe(2);
    expect(one('=SUM(OFFSET(A1,0,1,3,1))', c)).toBe(60);
    expect(one('=INDIRECT("B2")', c)).toBe(20);
    expect(one('=SUM(INDIRECT("A1:A3"))', c)).toBe(6);
    expect(one('=INDIRECT("R3C2",FALSE)', c)).toBe(30);
    expect(one('=ADDRESS(2,3)')).toBe('$C$2');
    expect(one('=ADDRESS(2,3,4)')).toBe('C2');
    expect(one('=ADDRESS(2,3,1,FALSE,"My sheet")')).toBe("'My sheet'!R2C3");
    expect(one('=XMATCH(30,B1:B3)', c)).toBe(3);
    expect(one('=XMATCH(25,B1:B3,1)', c)).toBe(3);
  });
  test('INDEX as a reference', () => {
    const c = { B1: '10', B2: '20', B3: '30' };
    expect(one('=SUM(B1:INDEX(B1:B3,2))', c)).toBe(30);
    expect(one('=SUM(INDEX(B1:B3,2):B3)', c)).toBe(50);
    expect(one('=ROW(INDEX(B1:B3,2))', c)).toBe(2);
    expect(one('=INDEX(B1:B3,2,1,0)', c)).toBe('#VALUE!');
  });
  test('CHOOSE cuts its number', () => { expect(one('=CHOOSE(2.7,"x","y","z")')).toBe('y'); });
});

describe('Evaluate formula', () => {
  test('brackets after a minus stay', () => {
    expect(formulaSteps('=-(A1+B1)').at(-1)).toBe('-(A1+B1)');
    expect(formulaSteps('=(A1+B1)*-(B1-A1)').at(-1)).toBe('(A1+B1)*-(B1-A1)');
    expect(formulaSteps('=A1%').at(-1)).toBe('A1%');
  });
});

describe('formula help', () => {
  test('table brackets and quoted sheet names', () => {
    expect(formulaContext('=SUM(Table1[Col', 15).word).toBe('');
    expect(formulaContext('=SUMIFS(T[[#This Row],[A]],', 27).arg).toBe(1);
    expect(formulaContext("='a(b'!A1+", 10).fn).toBeUndefined();
  });
});

describe('filters in files', () => {
  const withFilter = (inner: string) => {
    const s = newSheet('S'); s.cells.set(key(0, 0), 'Name'); ['apple', 'banana', 'mango'].forEach((v, i) => s.cells.set(key(i + 1, 0), v));
    s.filter = { ref: 'A1:A4' };
    const xml = strFromU8(unzipSync(writeXlsx([s], 't'))['xl/worksheets/sheet1.xml']);
    return xml.replace(/<autoFilter ref="A1:A4"\/>/, `<autoFilter ref="A1:A4"><filterColumn colId="0">${inner}</filterColumn></autoFilter>`);
  };
  const read = (inner: string) => {
    const s = newSheet('S'); s.cells.set(key(0, 0), 'Name'); s.filter = { ref: 'A1:A4' };
    const files = unzipSync(writeXlsx([s], 't'));
    const sheetXml = withFilter(inner);
    files['xl/worksheets/sheet1.xml'] = new TextEncoder().encode(sheetXml);
    return import('fflate').then(F => readXlsx(F.zipSync(files)));
  };
  test('does not contain is kept, not read as does not equal', async () => {
    const [s] = await read('<customFilters><customFilter operator="notEqual" val="*an*"/></customFilters>');
    const col = s.filter!.cols![0];
    expect(col.cond).toBeUndefined();
    expect(filterXml(s.filter!)).toContain('operator="notEqual" val="*an*"');
  });
  test('top 10 percent', async () => {
    const [s] = await read('<top10 percent="1" val="10"/>');
    expect(s.filter!.cols![0].cond).toEqual({ op: 'top', a: '10%' });
    expect(filterXml(s.filter!)).toContain('percent="1"');
  });
  test('two wildcard conditions are kept when another column changes', async () => {
    const [s] = await read('<customFilters><customFilter val="a*"/><customFilter val="p*"/></customFilters>');
    s.filter!.cols!.push({ c: 1, vals: [], cond: { op: 'gt', a: '1' } });
    expect(filterXml(s.filter!)).toContain('<customFilter val="a*"/><customFilter val="p*"/>');
    const back = bookFromJson(bookToJson([s]));
    expect(filterXml(back[0].filter!)).toContain('<customFilter val="p*"/>');
  });
  test('equals text with * is escaped, between ends in order', () => {
    expect(filterXml({ ref: 'A1:A4', cols: [{ c: 0, vals: [], cond: { op: 'eq', a: 'a*' } }] })).toContain('val="a~*"');
    const x = filterXml({ ref: 'A1:A4', cols: [{ c: 0, vals: [], cond: { op: 'between', a: '20', b: '10' } }] });
    expect(x).toContain('greaterThanOrEqual" val="10"');
  });
  test('top counts are whole, or a percent', () => {
    const s: Sheet = newSheet('S'); s.cells.set(key(0, 0), 'N');
    for (let i = 1; i <= 10; i++) s.cells.set(key(i, 0), String(i));
    s.filter = { ref: 'A1:A11', cols: [{ c: 0, vals: [], cond: { op: 'top', a: '2.5' } }] };
    const text = (r: number, c: number) => s.cells.get(key(r, c)) ?? '';
    expect(applyFilter(s, text)).toBe(7);
    s.filter.cols![0].cond = { op: 'top', a: '20%' };
    expect(applyFilter(s, text)).toBe(8);
  });
});

describe('saving', () => {
  test('a blocked spill is saved as a dynamic array', () => {
    const s = newSheet('S'); s.cells.set(key(0, 0), '=SEQUENCE(3)'); s.cells.set(key(1, 0), 'x');
    const xml = strFromU8(unzipSync(writeXlsx([s], 't', undefined, () => ({ rows: 3, cols: 1, blocked: true })))['xl/worksheets/sheet1.xml']);
    expect(xml).toMatch(/cm="1" t="e"><f t="array" ref="A1">/);
    const [back] = readXlsx(writeXlsx([s], 't', undefined, () => ({ rows: 3, cols: 1, blocked: true })));
    expect(back.cells.get(key(0, 0))).toBe('=SEQUENCE(3)');
  });
  test('sparklines go into an empty extension list, with $ signs kept', () => {
    const out = replaceSparks('<worksheet><sheetData/><extLst/></worksheet>', '<ext uri="x">Sheet1!$A$1:$E$1</ext>');
    expect(out).toBe('<worksheet><sheetData/><extLst><ext uri="x">Sheet1!$A$1:$E$1</ext></extLst></worksheet>');
  });
});

describe('LET names in the file', () => {
  test('a name LET gives is prefixed inside its brackets only', async () => {
    const { toFileFormula } = await import('../src/office/formula');
    expect(toFileFormula('LET(x,1,x)+x')).toBe('_xlfn.LET(_xlpm.x,1,_xlpm.x)+x');
    expect(toFileFormula('LAMBDA(a,b,a+b)(1,2)')).toBe('_xlfn.LAMBDA(_xlpm.a,_xlpm.b,_xlpm.a+_xlpm.b)(1,2)');
  });
});
