// Functions that went to formula.js as they were and came back with an error or another number than Excel's. The
// orchard and most of the numbers are the examples of Microsoft's own pages on these functions.
import { it, expect } from 'vitest';
import { newSheet, key } from '../src/office/sheet-io';
import { bookCalc } from '../src/office/book-calc';
import { Err } from '../src/office/formula';

const ORCHARD = [
  ['Tree', 'Height', 'Age', 'Yield', 'Profit', 'Height'], ['=Apple', '>10', '', '', '', '<16'], ['=Pear'], [],
  ['Tree', 'Height', 'Age', 'Yield', 'Profit'], ['Apple', '18', '20', '14', '105'], ['Pear', '12', '12', '10', '96'], ['Cherry', '13', '14', '9', '105'],
  ['Apple', '14', '15', '10', '75'], ['Pear', '9', '8', '8', '76.8'], ['Apple', '8', '9', '6', '45'], [], ['Tree'], ['app'], [], ['Nut'], ['1'],
];
const answer = (f: string, at: [number, number] = [0, 0]): unknown => {
  const s = newSheet('S');
  ORCHARD.forEach((row, r) => row.forEach((v, c) => { if (v) { s.cells.set(key(r, c), v); if (v.startsWith('=')) s.styles.set(key(r, c), { fmt: 'text' }); } }));
  s.cells.set('0,10', f);
  const v = bookCalc(() => [s]).value('S', at[0], 10 + at[1]); return v instanceof Err ? v.code : v;
};
const near = (list: [string, unknown][]) => {
  const bad = list.map(([f, want]) => [f, want, answer(f)]).filter(([, want, got]) => (typeof want === 'number' && typeof got === 'number' ? Math.abs(want - got) > 1e-6 * Math.max(1, Math.abs(want)) : want !== got));
  expect(bad).toEqual([]);
};

it('works out the database functions over criteria', () => near([
  ['=DCOUNT(A5:E11,"Age",A1:F2)', 1], ['=DCOUNTA(A5:E11,"Profit",A1:F2)', 1], ['=DCOUNT(A5:E11,,A1:A2)', 3], ['=DMAX(A5:E11,"Profit",A1:F3)', 96], ['=DMIN(A5:E11,"Profit",A1:B2)', 75],
  ['=DSUM(A5:E11,"Profit",A1:A2)', 225], ['=DSUM(A5:E11,5,A1:A2)', 225], ['=DSUM(A5:E11,"Profit",A1:F2)', 75], ['=DPRODUCT(A5:E11,"Yield",A1:B2)', 140],
  ['=DAVERAGE(A5:E11,"Yield",A1:B2)', 12], ['=DAVERAGE(A5:E11,3,A5:E11)', 13], ['=DSTDEV(A5:E11,"Yield",A1:A3)', 2.96647939], ['=DSTDEVP(A5:E11,"Yield",A1:A3)', 2.65329983],
  ['=DVAR(A5:E11,"Yield",A1:A3)', 8.8], ['=DVARP(A5:E11,"Yield",A1:A3)', 7.04], ['=DGET(A5:E11,"Yield",A1:A3)', '#NUM!'], ['=DGET(A5:E11,"Yield",A1:F2)', 10],
  /* text finds what begins with it; a column that is not there, or a condition under no field, is no answer */
  ['=DSUM(A5:E11,"Profit",A13:A14)', 225], ['=DSUM(A5:E11,"Weight",A1:A2)', '#VALUE!'], ['=DSUM(A5:E11,9,A1:A2)', '#VALUE!'], ['=DSUM(A5:E11,"Profit",A16:A17)', '#VALUE!'],
]));
it('works out interest, bills and depreciation', () => near([
  ['=ACCRINT(DATE(2008,3,1),DATE(2008,8,31),DATE(2008,5,1),0.1,1000,2,0)', 16.666667], ['=ACCRINT(DATE(2008,3,5),DATE(2008,8,31),DATE(2008,5,1),0.1,1000,2,0,FALSE)', 15.555556],
  ['=ACCRINT(DATE(2024,1,1),DATE(2024,7,1),DATE(2024,4,1),0.1,1000,2,1)', 25], ['=ACCRINT(DATE(2023,7,1),DATE(2024,1,1),DATE(2024,7,1),0.1,1000,2,1)', 100],
  ['=TBILLPRICE(DATE(2008,3,31),DATE(2008,6,1),0.09)', 98.45], ['=TBILLYIELD(DATE(2008,3,31),DATE(2008,6,1),98.45)', 0.09141696], ['=TBILLEQ(DATE(2008,3,31),DATE(2008,6,1),0.0914)', 0.09415149],
  ['=PRICEDISC(DATE(2008,2,16),DATE(2008,3,1),0.0525,100,2)', 99.79583333], ['=DB(1000000,100000,6,1,7)', 186083.3333], ['=DB(1000000,100000,6,7,7)', 15845.098474], ['=DB(1000000,100000,6,7)', '#NUM!'],
]));
it('fits lines through 0, with their statistics, and curves', () => {
  near([
    ['=INDEX(LINEST({2,4,7},{1,2,3},FALSE),1,1)', 31 / 14], ['=INDEX(LINEST({2,4,7},{1,2,3},FALSE),1,2)', 0], ['=INDEX(LINEST({2,4,7},{1,2,3},TRUE,TRUE),3,1)', 0.9868421053],
    ['=INDEX(LINEST({2,4,7},{1,2,3},TRUE,TRUE),4,2)', 1], ['=INDEX(LOGEST({2,4,8},{1,2,3}),1,1)', 2], ['=SUM(GROWTH({2,4,8},{1,2,3},{4,5}))', 48], ['=GROWTH({2,0,8},{1,2,3},4)', '#NUM!'],
  ]);
  /* along the row, as the numbers they are for */
  expect([answer('=TREND({2,4,6},{1,2,3},{4,5})', [0, 1]), answer('=TREND({2,4,6},{1,2,3},{4,5})', [1, 0])]).toEqual([10, null]);
});
it('counts words as 0, converts temperatures and writes hexadecimal as Excel does', () => near([
  ['=VARA(A5:E6)', 1053.344444], ['=GCD(24.9,36.2)', 12], ['=CONVERT(68,"F","C")', 20], ['=CONVERT(100,"C","F")', 212], ['=CONVERT(0,"C","K")', 273.15], ['=CONVERT(1,"atm","Pa")', 101325],
  ['=CONVERT(1,"m2","ft2")', 10.76391042], ['=CONVERT(1,"T","ga")', 10000], ['=CONVERT(1,"mi","km")', 1.609344], ['=CONVERT(1,"C","ft")', '#N/A'],
  ['=DEC2HEX(255)', 'FF'], ['=BASE(255,16,4)', '00FF'], ['=POISSON(2,5,TRUE)', 0.12465202], ['=WEIBULL(105,20,100,TRUE)', 0.92958139], ['=CONFIDENCE(0.05,2.5,50)', 0.69295191],
]));
