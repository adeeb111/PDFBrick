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
