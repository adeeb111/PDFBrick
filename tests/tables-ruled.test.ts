/* Rebuild's tables set tight (columns a few points apart), read letter by letter. */
import { describe, it, expect } from 'vitest';
import { toLines, findTables } from '../src/rebuild/extract';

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
});
