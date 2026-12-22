// The functions Sheets showed as #NAME? until 1.3: their answers against Excel's (tests/fixtures/excel/bonds.json),
// Microsoft's documented examples and, where it says so, LibreOffice's on the same workbook.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { Calc, overBlocks, toFileFormula } from '../src/office/formula';
import { FN_ARGS, fnMatches, whyNot } from '../src/office/fn-catalog';
import { bookCalc } from '../src/office/book-calc';
import { key, newSheet, readXlsx, shiftRefs, writeXlsx } from '../src/office/sheet-io';
import { mergeXlsx } from '../src/office/package';
import { safeUnzip } from '../src/formats/zip';

const cells: Record<string, string> = { B2: '3', B3: '5', B4: '9', B5: '-2', C2: 'TRUE', C3: 'FALSE', C4: 'TRUE', C5: 'words', A2: 'words', A10: '3-Jan-2024', F1: '=B2*2', H2: '1', I3: 'x' };
const book = () => { const d = newSheet('Data'), o = newSheet('My Sheet'); for (const [k, v] of Object.entries(cells)) d.cells.set(key(Number(/\d+/.exec(k)![0]) - 1, k.charCodeAt(0) - 65), v); o.cells.set(key(1, 1), '7'); return [d, o]; };
const answer = (f: string, b = book()) => { b[0].cells.set(key(50, 0), f); const v = bookCalc(() => b).value('Data', 50, 0) as unknown; return v !== null && typeof v === 'object' && 'code' in v ? (v as { code: string }).code : v; };
const check = (list: [string, unknown][]) => it.each(list)('%s', (f, want) => { const v = answer(f); if (typeof want === 'number') expect(Math.abs(Number(v) - want), `${String(v)}, not ${want}`).toBeLessThan(5e-7 * Math.max(1, Math.abs(want))); else expect(v).toBe(want); });

describe('bonds, odd periods and depreciation, as Excel 2010 answered', () => {
  const { answers } = JSON.parse(readFileSync('tests/fixtures/excel/bonds.json', 'utf8')) as { answers: Record<string, number[][]> };
  const c = new Calc({ raw: () => '', sheets: () => ['S'] });
  it.each(Object.entries(answers))('%s', (name, rows) => {
    const bad = rows.filter(r => { const want = r[r.length - 1], v = c.evaluate('S', `=${name}(${r.slice(0, -1).join(',')})`, 0, 0); return !(typeof v === 'number' && Math.abs(v - want) <= Math.max(1e-6, Math.abs(want) * 1e-9)); });
    expect(bad).toEqual([]);
  });
});

describe("Microsoft's documented examples", () => check([
  ['=PRICE("2/15/2008","11/15/2017",0.0575,0.065,100,2,0)', 94.63436162], ['=YIELD(DATE(2008,2,15),DATE(2016,11,15),0.0575,95.04287,100,2,0)', 0.065], ['=DURATION(DATE(2018,7,1),DATE(2048,1,1),0.08,0.09,2,1)', 10.9191452816],
  ['=MDURATION(DATE(2008,1,1),DATE(2016,1,1),0.08,0.09,2,1)', 5.73566981], ['=COUPDAYBS(DATE(2011,1,25),DATE(2011,11,15),2,1)', 71], ['=COUPDAYSNC(DATE(2011,1,25),DATE(2011,11,15),2,1)', 110], ['=COUPNUM(DATE(2007,1,25),DATE(2008,11,15),2,1)', 4],
  ['=RECEIVED(DATE(2008,2,15),DATE(2008,5,15),1000000,0.0575,2)', 1014584.654], ['=YIELDDISC(DATE(2008,2,16),DATE(2008,3,1),99.795,100,2)', 0.052822572], ['=PRICEMAT(DATE(2008,2,15),DATE(2008,4,13),DATE(2007,11,11),0.061,0.061,0)', 99.98449888], ['=YIELDMAT(DATE(2008,3,15),DATE(2008,11,3),DATE(2007,11,8),0.0625,100.0123,0)', 0.060954333],
  ['=ODDFPRICE(DATE(2008,11,11),DATE(2021,3,1),DATE(2008,10,15),DATE(2009,3,1),0.0785,0.0625,100,2,1)', 113.5977175], ['=ODDFYIELD(DATE(2008,11,11),DATE(2021,3,1),DATE(2008,10,15),DATE(2009,3,1),0.0575,84.5,100,2,0)', 0.0772455416], ['=ODDLPRICE(DATE(2008,2,7),DATE(2008,6,15),DATE(2007,10,15),0.0375,0.0405,100,2,0)', 99.87828601], ['=ODDLYIELD(DATE(2008,4,20),DATE(2008,6,15),DATE(2007,12,24),0.0375,99.875,100,2,0)', 0.045192229],
  ['=ACCRINTM(DATE(2008,4,1),DATE(2008,6,15),0.1,1000,3)', 20.5479452], ['=VDB(2400,300,120,6,18)', 396.3060533], ['=VDB(2400,300,120,6,18,1.5)', 311.8089367], ['=VDB(2400,300,10,0,0.875,1.5)', 315], ['=AMORLINC(2400,DATE(2008,8,19),DATE(2008,12,31),300,1,0.15,1)', 360], ['=AMORDEGRC(2400,DATE(2008,8,19),DATE(2008,12,31),300,1,0.15,1)', 776],
  ['=MDETERM({1,3,8,5;1,3,6,1;1,1,1,0;7,3,10,2})', 88], ['=MDETERM({3,6;1,1})', -3], ['=INDEX(MINVERSE({4,-1;2,0}),1,2)', 0.5], ['=INDEX(MINVERSE({1,2,1;3,4,-1;0,2,0}),3,1)', 0.75], ['=MINVERSE({1,2;2,4})', '#NUM!'], ['=MDETERM({1,2,3;4,5,6})', '#VALUE!'],
  ['=ROMAN(499,0)', 'CDXCIX'], ['=ROMAN(499,1)', 'LDVLIV'], ['=ROMAN(499,2)', 'XDIX'], ['=ROMAN(499,3)', 'VDIV'], ['=ROMAN(499,4)', 'ID'], ['=ARABIC("ID")', 499], ['=ARABIC("mcmxii")', 1912], ['=COMPLEX(3,4,"j")', '3+4j'], ['=COMPLEX(0,1)', 'i'], ['=COMPLEX(1,0)', '1'],
  ['=ENCODEURL("http://contoso.sharepoint.com/teams/Finance/Documents/April report.xlsx")', 'http%3A%2F%2Fcontoso.sharepoint.com%2Fteams%2FFinance%2FDocuments%2FApril%20report.xlsx'],
  ['=ARRAYTOTEXT({TRUE,#VALUE!;1234.01234,"Seattle"},1)', '{TRUE,#VALUE!;1234.01234,"Seattle"}'], ['=ARRAYTOTEXT({TRUE,"Seattle"})', 'TRUE, Seattle'], ['=VALUETOTEXT("Hello",1)', '"Hello"'], ['=VALUETOTEXT("Hello")', 'Hello'], ['=LENB("Phoenix, AZ")', 11],
]));

describe('references: unions, AREAS, CELL, SHEET, ISFORMULA (as LibreOffice)', () => check([
  ['=SUM((B2:B3,B5))', 6], ['=SUM((B2:B3,B5),1)', 7], ['=AVERAGE((B2:B3,B4))', 17 / 3], ['=LARGE((B2:B3,B4:B5),2)', 5], ['=RANK(9,(B2:B3,B4:B5))', 1], ['=AREAS((B2:D4,E5,F6:I9))', 3], ['=AREAS(B2:D4 B2)', 1], ['=SUM((1,2))', '#VALUE!'],
  ['=SHEET()', 1], ['=SHEET(\'My Sheet\'!A1)', 2], ['=SHEET("My Sheet")', 2], ['=SHEET("none")', '#N/A'], ['=SHEETS()', 2], ['=SHEETS(Data:\'My Sheet\'!A1)', 2], ['=ISFORMULA(F1)', true], ['=ISFORMULA(B2)', false], ['=FORMULATEXT(F1)', '=B2*2'], ['=FORMULATEXT(B2)', '#N/A'],
  ['=CELL("address",B3)', '$B$3'], ['=CELL("address",\'My Sheet\'!B2)', "'My Sheet'!$B$2"], ['=CELL("row",A20)', 20], ['=CELL("contents",B3)', 5], ['=CELL("type",A2)', 'l'], ['=CELL("type",Z99)', 'b'], ['=CELL("filename",A1)', '#NAME?'],
  ['=PERCENTOF(B2:B3,B2:B4)', 8 / 17], ['=ROWS(TRIMRANGE(G1:K9))', 2], ['=COLUMNS(TRIMRANGE(G1:K9,3,2))', 3],
]));

describe('AND, OR, XOR, NOT and IF with words', () => check([
  ['=AND(1,"FALSE")', false], ['=AND("TRUE",1)', true], ['=AND("a",TRUE)', '#VALUE!'], ['=OR("x",TRUE)', '#VALUE!'], ['=OR("TRUE",FALSE)', true], ['=XOR("TRUE",TRUE)', false], ['=AND(1,1,)', false], ['=AND(C2:C5)', false], ['=AND(C2,C4,C5)', true], ['=OR(A2)', '#VALUE!'], ['=AND(Z1)', '#VALUE!'], ['=OR(A2:A5)', '#VALUE!'], ['=OR(TRUE,1/0)', '#DIV/0!'], ['=OR(B2:B5>8)', true],
  ['=NOT("FALSE")', true], ['=NOT("x")', '#VALUE!'], ['=IF("TRUE",1,2)', 1], ['=IF("x",1,2)', '#VALUE!'],
]));

describe('dates in words, complex numbers and powers in threes', () => {
  check([
    ['="3-Jan-2024"+1', 45295], ['="3 January 2024"+0', 45294], ['="Jan 5, 2024"+1', 45297], ['="3-Jan-24"+0', 45294], ['="3-Jan-35"+0', 12787], ['="Jan 2024"+0', 45292], ['="3-Jan-2024 14:30"+0', 45294 + 14.5 / 24], ['=A10+1', 45295], ['=VALUE("3-Jan-2024")', 45294], ['=DATEVALUE("22-MAY-2011")', 40685], ['=DATEVALUE("2011/02/23")', 40597],
    ['="30-Feb-2024"+0', '#VALUE!'], ['="Room 12"+0', '#VALUE!'], ['="3 Foo 2024"+0', '#VALUE!'], ['="May"+0', '#VALUE!'], ['=SUM(A10)', 0],
    ['=COMPLEX(0,-1)', '-i'], ['=COMPLEX(3,-1)', '3-i'], ['=IMSUM("i","-2i")', '-i'], ['=IMSUB("13+4i","5+3i")', '8+i'], ['=IMPRODUCT("1+2i",30)', '30+60i'], ['=IMDIV("-238+240i","10+24i")', '5+12i'],
    ['=TEXT(12345,"##0.0E+0")', '12.3E+3'], ['=TEXT(1234567,"##0.0E+0")', '1.2E+6'], ['=TEXT(999960,"##0.0E+0")', '1.0E+6'], ['=TEXT(0.5,"##0.0E+0")', '500.0E-3'], ['=TEXT(-45000.75,"##0.0E+0")', '-45.0E+3'], ['=TEXT(12345,"0.00E+00")', '1.23E+04'],
  ]);
  it('and in the chosen language too', async () => {
    const { setLang } = await import('../src/i18n/i18n');
    try { await setLang('fr'); expect([answer('="3 janvier 2024"+1'), answer('="1 août 2024"+0'), answer('="3-Jan-2024"+1')]).toEqual([45295, 45505, 45295]); await setLang('es'); expect(answer('="3 de enero de 2024"+1')).toBe(45295); } finally { await setLang('en'); }
  });
  describe('LINEST with several columns of x (as LibreOffice)', () => check([['=INDEX(LINEST({2;4;7;9},{1,3;2,1;3,5;4,2}),1,1)', 0.149425287], ['=INDEX(LINEST({2;4;7;9},{1,3;2,1;3,5;4,2}),1,2)', 2.385057471], ['=INDEX(LINEST({2;4;7;9},{1,3;2,1;3,5;4,2}),1,3)', -0.873563218]]));
});

it("a table's name alone is its data rows", () => {
  const b = book(); b[0].tables = [{ name: 'Orders', ref: 'A1:B5', cols: ['K', 'V'] } as never];
  expect([answer('=ROWS(Orders)', b), answer('=COLUMNS(Orders)', b), answer('=SUM(Orders)', b)]).toEqual([4, 2, 15]);
});

describe('in the file and while typing', () => {
  it('newer functions have their prefix, older ones none', () => {
    expect(['SHEETS()', 'MUNIT(2)', 'ENCODEURL("a")', 'ISFORMULA(A1)', 'PRICE(1,2,3,4,5,6)', 'NETWORKDAYS.INTL(1,2)', 'WORKDAY.INTL(1,2)', 'ISO.CEILING(1)', 'AREAS((A1,B2))'].map(toFileFormula))
      .toEqual(['_xlfn.SHEETS()', '_xlfn.MUNIT(2)', '_xlfn.ENCODEURL("a")', '_xlfn.ISFORMULA(A1)', 'PRICE(1,2,3,4,5,6)', 'NETWORKDAYS.INTL(1,2)', 'WORKDAY.INTL(1,2)', 'ISO.CEILING(1)', 'AREAS((A1,B2))']);
  });
  it('a block and a union survive a row put in and the file', () => {
    const s = newSheet('S'); for (const [k, v] of [['0,0', '4'], ['0,1', '7'], ['1,0', '2'], ['1,1', '6']]) s.cells.set(k, v);
    s.cells.set('5,0', shiftRefs('=MINVERSE(A1:B2)', { target: 'S', home: 'S', row: true, at: 4, d: 1 })); s.cells.set('9,0', shiftRefs('=SUM((A1:A2,B4))', { target: 'S', home: 'S', row: true, at: 2, d: 1 }));
    const c = bookCalc(() => [s]), sp = (n: { name: string }, r: number, q: number) => { const x = c.spillAt(n.name, r, q); return x ? { rows: x.rows, cols: x.cols } : undefined; };
    const file = writeXlsx([s], 't', (n, r, q) => c.value(n.name, r, q), sp), xml = strFromU8(safeUnzip(file)['xl/worksheets/sheet1.xml']);
    expect(xml).toContain('ref="A6:B7"'); expect(xml).toContain('SUM((A1:A2,B5))');
    const back = readXlsx(file), again = bookCalc(() => back); expect(again.value('S', 5, 0)).toBeCloseTo(0.6, 12); expect(again.value('S', 6, 1)).toBeCloseTo(0.4, 12); expect(again.value('S', 9, 0)).toBe(6);
  });
  it('the help knows every one, and says why the others have no answer', () => {
    expect(fnMatches('COUPN')).toEqual(['COUPNCD', 'COUPNUM']); expect(FN_ARGS.VDB).toContain('[no_switch]');
    expect(whyNot('webservice')).toContain('internet'); expect(whyNot('CUBEVALUE')).toContain('another program'); expect(whyNot('FORECAST.ETS')).toContain('yet'); expect(whyNot('SUM')).toBeUndefined();
    for (const n of Object.keys(FN_ARGS)) expect(whyNot(n), n).toBeUndefined();
  });
});

describe('a formula that works over a block cell by cell is an array formula in the file', () => {
  it.each(['=SUM((A1:A9>5)*1)', '=OR(B2:B5>8)', '=AND(B2:B5>8)', '=MAX(IF(A1:A9>5,A1:A9))', '=SUM(LEN(A1:A9))', '=SUM(T[Qty]*2)', '=SUMPRODUCT(IF(A1:A9>1,1,0))', '=INDEX(A1:A9,MATCH(1,(B1:B9=1)*(C1:C9=2),0))', '=LET(x,A1:A3,SUM((x>1)*1))'])('%s is', f => expect(overBlocks(f)).toBe(true));
  it.each(['=SUM(A1:A9)', '=A1*2', '=SUMPRODUCT((A1:A9>1)*B1:B9)', '=SUMIF(A1:A9,">2",B1:B9)', '=VLOOKUP(A1,B1:C9,2,FALSE)', '=INDEX(A1:A9,MATCH(1,B1:B9,0))', '=T[@Qty]*2', '=SUM(T[Qty])', '=IF(A1="","",SUM(B1:B3))', '=AND(A1:A9)'])('%s is not', f => expect(overBlocks(f)).toBe(false));

  /* a workbook as Excel 365 leaves it: spilled and single answers, one of a function Sheets does not work out */
  const sheetOf = (b: Uint8Array) => strFromU8(safeUnzip(b)['xl/worksheets/sheet1.xml']);
  const original = () => {
    const s = newSheet('S'); ['5', '6', '7'].forEach((v, r) => s.cells.set(key(r, 0), v)); s.cells.set('0,4', '=SUM((A1:A3>5)*1)'); s.cells.set('0,2', '=A1'); s.cells.set('1,2', 'two'); s.cells.set('2,2', 'three'); s.cells.set('1,4', '=A1');
    const c = bookCalc(() => [s]), z = safeUnzip(writeXlsx([s], 't', (n, r, q) => c.value(n.name, r, q))), at = 'xl/worksheets/sheet1.xml';
    z[at] = strToU8(strFromU8(z[at]).replace(/<c r="C1"[^>]*>.*?<\/c>/, '<c r="C1" cm="1" t="str"><f t="array" ref="C1:C3">_xlfn.REGEXEXTRACT(A1:A3,"x")</f><v>one</v></c>').replace(/<c r="E2"[^>]*>.*?<\/c>/, '<c r="E2"><f>_xlfn.FORECAST.ETS(A3,A1:A3,A1:A3)</f><v>42.5</v></c>'));
    return zipSync(z);
  };
  it('and stays one, with the answers Excel saved for what Sheets cannot work out, when another cell changes', () => {
    const o = original(), b = readXlsx(o); b[0].from = 0; b[0].cells.set('0,0', '9'); const c = bookCalc(() => b), x = sheetOf(mergeXlsx(o, writeXlsx(b, 't', (n, r, q) => c.value(n.name, r, q)), b));
    expect(x).toMatch(/<c r="E1"[^>]* cm="1"[^>]*><f t="array" ref="E1">SUM\(\(A1:A3&gt;5\)\*1\)<\/f><v>3<\/v>/);
    expect(x).toMatch(/ref="C1:C3">_xlfn\.REGEXEXTRACT\(A1:A3,(?:"|&quot;)x(?:"|&quot;)\)<\/f><v>one<\/v>/); expect(x).toContain('two'); expect(x).toContain('three'); expect(x).toContain('<v>42.5</v>');
  });
  it('and when a row is put in above, its block moved with it', () => {
    const o = original(), b = readXlsx(o), s = b[0]; s.from = 0; s.moves = [{ row: true, at: 0, d: 1 }] as never;
    s.cells = new Map([...s.cells].map(([k, v]) => { const [r, q] = k.split(',').map(Number); return [key(r + 1, q), shiftRefs(v, { target: 'S', home: 'S', row: true, at: 0, d: 1 })]; }));
    const c = bookCalc(() => b), x = sheetOf(mergeXlsx(o, writeXlsx(b, 't', (n, r, q) => c.value(n.name, r, q)), b));
    expect(x).toMatch(/<c r="C2"[^>]*><f t="array" ref="C2:C4">_xlfn\.REGEXEXTRACT\(A2:A4,.*?<\/f><v>one<\/v>/); expect(x).toMatch(/_xlfn\.FORECAST\.ETS\(A4,A2:A4,A2:A4\)<\/f><v>42.5<\/v>/); expect(x).toContain('three');
  });
});
