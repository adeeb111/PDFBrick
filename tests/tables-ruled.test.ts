/* Rebuild's tables set tight (columns a few points apart), read letter by letter. */
import { describe, it, expect } from 'vitest';
import { toLines, findTables } from '../src/rebuild/extract';
import { strFromU8, unzipSync } from 'fflate';
import { buildXlsx, numberOf } from '../src/rebuild/xlsx';

const run = (text: string, x: number, y: number) => ({ text, rect: { origin: { x, y }, size: { width: text.length * 6, height: 10 } }, fontSize: 10, font: { name: 'Helvetica', weight: 400, italic: false }, color: { red: 0, green: 0, blue: 0 }, exact: true, base: y + 8 });

describe('tight tables', () => {
  it('parts columns set a few points apart where every row is clear', () => {
    const rows: [string, number][][] = [
      [['Name', 10], ['Qty', 80], ['Unit price', 104], ['Total', 170]],
      [['Red apple', 10], ['12', 80], ['1.50', 140], ['18.00', 170]],
      [['Green pear', 10], ['3', 80], ['2.25', 140], ['6.75', 176]],
    ];
    const { tables } = findTables(toLines(rows.flatMap((r, i) => r.map(([t, x]) => run(t, x, 100 + i * 14))) as never));
    expect(tables).toHaveLength(1);
    expect(tables[0].rows).toEqual([['Name', 'Qty', 'Unit price', 'Total'], ['Red apple', '12', '1.50', '18.00'], ['Green pear', '3', '2.25', '6.75']]);
  });
  it('leaves running text alone', () => {
    const { tables } = findTables(toLines([run('A plain line of text here', 10, 100), run('and another line of it', 10, 114), run('and a third one too', 10, 128)] as never));
    expect(tables).toHaveLength(0);
  });
  /* a statement: amounts of 4 to 9 characters set to the right, many cells empty */
  const amounts = (rows: string[][], y = 100) => rows.flatMap((r, i) => r.flatMap((t, c) => (t ? [run(t, c ? 200 + c * 75 - t.length * 6 : 20, y + i * 14)] : [])));
  const statement = [
    ['Item', 'Debit', 'Credit', 'Total'], ['Card', '2286.20', '', '1086.20'], ['Fee', '1920.11', '', '3006.31'], ['Pay', '', '181394.20', '119.37'], ['Fee', '4.21', '', '1609.58'],
    ['Card', '', '15600.33', '7.25'], ['Fee', '189803.44', '', '3507.61'], ['Pay', '', '3.90', '586714.20'], ['Card', '588.74', '', '175.45'], ['Fee', '', '12320.95', '380894.82'],
  ];
  it('keeps right-aligned amounts of any length in their own column, with no empty one between', () => {
    expect(findTables(toLines(amounts(statement) as never)).tables.map(t => t.rows)).toEqual([statement]);
  });
  it('adds no empty column under a heading over two columns', () => {
    const { tables } = findTables(toLines([run('Name', 20, 86), run('Amounts in the year', 235, 86), ...amounts(statement, 100)] as never));
    expect(tables[0].rows.slice(1)).toEqual(statement);
  });
  it('takes a currency sign at the left of its cell with the amount after it, and its minus (Excel\'s accounting format)', () => {
    const row = (y: number, qty: string, a: string, sa: string, b: string, sb: string) => [run('Bolt', 20, y), run(qty, 130 - qty.length * 6, y), run(sa, 136, y), run(a, 220 - a.length * 6, y), run(sb, 232 - sb.length * 6, y), run(b, 320 - b.length * 6, y)];
    const { tables } = findTables(toLines([run('Item', 20, 100), run('Qty', 80, 100), run('Price', 136, 100), run('Amount', 226, 100),
      ...row(114, '1', '214.93', '$', '214.93', '$'), ...row(128, '5', '1,059.91', '$', '1,250.50', '-$'), ...row(142, '12', '7.10', '$', '(85.20)', '$')] as never));
    expect(tables.map(t => t.rows)).toEqual([[['Item', 'Qty', 'Price', 'Amount'], ['Bolt', '1', '$ 214.93', '$ 214.93'], ['Bolt', '5', '$ 1,059.91', '-$ 1,250.50'], ['Bolt', '12', '$ 7.10', '$ (85.20)']]]);
    expect(['-$ 1,250.50', '$ (85.20)', '$ -', '($ 3.00)', '12,50 €'].map(s => numberOf(s)?.n)).toEqual([-1250.5, -85.2, 0, -3, 12.5]);
  });
  it('leaves a currency sign with the number before it when it is written after', () => {
    const { tables } = findTables(toLines([100, 114, 128].flatMap((y, i) => [run('Vis', 20, y), run(`${i + 1}2,50`, 100, y), run('€', 133, y), run(`${i + 3}5,00`, 200, y), run('€', 233, y)]) as never));
    expect(tables[0].rows).toEqual([['Vis', '12,50€', '35,00€'], ['Vis', '22,50€', '45,00€'], ['Vis', '32,50€', '55,00€']]);
  });
  it('keeps the headings over a first part and the names of the parts as rows of the table', () => {
    const rows = [['', '2023', '2024'], ['Revenue'], [' Sales', '930.88', '1,064.57'], [' Services of all kinds', '321.07', '(291.16)'], ['Total', '1,251.95', '773.41'], ['Costs'], [' Rent', '382.44', '722.40'], ['Net', '869.51', '51.01']];
    const { tables } = findTables(toLines(amounts(rows) as never));
    expect(tables.map(t => t.rows)).toEqual([rows.map(r => ['', '', ''].map((_, k) => (r[k] ?? '').trim()))]);
  });
  it('still joins a cell that ran on to its next line', () => {
    const { tables } = findTables(toLines(amounts([['Item', 'Price'], ['Bolt M8', '1.00'], ['Plate of steel', '3.50'], ['with holes'], ['Nut', '0.20']]) as never));
    expect(tables[0].rows).toEqual([['Item', 'Price'], ['Bolt M8', '1.00'], ['Plate of steel with holes', '3.50'], ['Nut', '0.20']]);
  });
  it('writes the amounts of a first row that is no heading as numbers', () => {
    const cellsOf = (rows: string[][]) => strFromU8(unzipSync(buildXlsx([{ name: 'P', rows }], 'x'))['xl/worksheets/sheet1.xml']);
    expect(cellsOf([['Card', '1,250.50'], ['Fee', '3.00']])).toContain('<v>1250.5</v>');
    expect(cellsOf([['Item', '2024'], ['Fee', '3.00']])).toMatch(/<t[^>]*>2024</);
  });
  it('reads 1.234 as a thousand and more in a document with decimal commas, and nowhere else', () => {
    const numbers = (rows: string[][]) => [...strFromU8(unzipSync(buildXlsx([{ name: 'P', rows: [['A', 'B'], ...rows] }], 'x'))['xl/worksheets/sheet1.xml']).matchAll(/<v>([^<]*)</g)].map(m => Number(m[1]));
    expect(numbers([['1.234', '5.678.901'], ['1.234,50 €', '-2.000'], ['12,5 %', '0,125']])).toEqual([1234, 5678901, 1234.5, -2000, 0.125, 0.125]);
    expect(numbers([['1.234', '7,5'], ['999', '1,234']])).toEqual([1234, 7.5, 999, 1.234]);
    expect(numbers([['1.234', '1,234.50'], ['0.125', '1,234']])).toEqual([1.234, 1234.5, 0.125, 1234]);
    expect(numbers([['1.234', '8'], ['2.500', '9']])).toEqual([1.234, 8, 2.5, 9]);
  });
});

describe('a ruled table with cells of several lines', () => {
  const xs = [10, 60, 200, 260], ys = [90, 110, 140, 160];
  const rules = xs.map(x => ({ x, top: 90, bottom: 160 })), across = ys.map(y => ({ y, left: 10, right: 260 }));
  const words = [run('Ref', 14, 95), run('Description', 64, 95), run('Amount', 210, 95),
    run('A long description', 64, 112), run('00037', 14, 126), run('that wraps', 64, 126), run('613.50', 210, 126),
    run('00074', 14, 145), run('Bolt', 64, 145), run('9.00', 210, 145)];
  it('keeps the lines of a cell in their own row when the others stand at its bottom', () => {
    const { tables } = findTables(toLines(words as never), rules, across);
    expect(tables[0].rows).toEqual([['Ref', 'Description', 'Amount'], ['00037', 'A long description that wraps', '613.50'], ['00074', 'Bolt', '9.00']]);
  });
  it('and when they stand at its middle, with a line of it above and one below', () => {
    const w = [run('Ref', 14, 95), run('Description', 64, 95), run('Amount', 210, 95), run('A long description', 64, 112), run('00037', 14, 119), run('613.50', 210, 119), run('that wraps', 64, 127), run('00074', 14, 145), run('Bolt', 64, 145), run('9.00', 210, 145)];
    expect(findTables(toLines(w as never), rules, across).tables.map(t => t.rows)).toEqual([[['Ref', 'Description', 'Amount'], ['00037', 'A long description that wraps', '613.50'], ['00074', 'Bolt', '9.00']]]);
  });
  it('does not make one row of many when rules stand only under the heading and over the total', () => {
    const w = [['Ref', 'Item', 'Amount'], ['a', 'Bolt', '1.00'], ['b', 'Nut', '2.00'], ['c', 'Screw', '3.00'], ['Total', '', '6.00']].flatMap((r, i) => r.map((s, k) => run(s, xs[k] + 4, 95 + i * 14))).filter(q => q.text);
    const { tables } = findTables(toLines(w as never), xs.map(x => ({ x, top: 90, bottom: 170 })), [90, 107, 149, 170].map(y => ({ y, left: 10, right: 260 })));
    expect(tables[0].rows.map(r => r[2])).toEqual(['Amount', '1.00', '2.00', '3.00', '6.00']);
  });
});
