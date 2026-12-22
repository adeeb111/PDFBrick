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
  it('does not make one row of many when rules stand only under the heading and over the total', () => {
    const w = [['Ref', 'Item', 'Amount'], ['a', 'Bolt', '1.00'], ['b', 'Nut', '2.00'], ['c', 'Screw', '3.00'], ['Total', '', '6.00']].flatMap((r, i) => r.map((s, k) => run(s, xs[k] + 4, 95 + i * 14))).filter(q => q.text);
    const { tables } = findTables(toLines(w as never), xs.map(x => ({ x, top: 90, bottom: 170 })), [90, 107, 149, 170].map(y => ({ y, left: 10, right: 260 })));
    expect(tables[0].rows.map(r => r[2])).toEqual(['Amount', '1.00', '2.00', '3.00', '6.00']);
  });
});
