import { describe, it, expect } from 'vitest';
import { toLines } from '../src/rebuild/extract';
import type { PdfTextRun } from '@embedpdf/models';

const run = (x: number, y: number, w: number, text: string) => ({ text, rect: { origin: { x, y }, size: { width: w, height: 10 } }, fontSize: 10, font: { name: 'Arial', familyName: 'Arial', weight: 400, italic: false }, color: { red: 0, green: 0, blue: 0 } }) as unknown as PdfTextRun;

describe('Rebuild reading order', () => {
  it('reads two columns down the left, then the right, under a full-width title', () => {
    const runs = [run(50, 20, 500, 'Title across both columns')];
    for (let i = 0; i < 10; i++) { runs.push(run(50, 60 + i * 14, 230, `left ${i}`)); runs.push(run(320, 60 + i * 14, 230, `right ${i}`)); }
    const text = toLines(runs).map(l => l.runs.map(r => r.text).join(' '));
    expect(text[0]).toBe('Title across both columns');
    expect(text.slice(1, 11)).toEqual(Array.from({ length: 10 }, (_, i) => `left ${i}`));
    expect(text.slice(11)).toEqual(Array.from({ length: 10 }, (_, i) => `right ${i}`));
  });
  it('keeps a table (short cells) as rows', () => {
    const runs = [];
    for (let i = 0; i < 10; i++) { runs.push(run(50, 60 + i * 14, 40, `a${i}`)); runs.push(run(400, 60 + i * 14, 40, `b${i}`)); }
    expect(toLines(runs).map(l => l.runs.length)).toEqual(Array(10).fill(2));
  });
});

describe('sparse table columns and lettered lists', () => {
  const run = (text: string, x: number, y: number) => ({ text, rect: { origin: { x, y }, size: { width: text.length * 6, height: 10 } }, fontSize: 10, font: { name: 'Helvetica', weight: 400, italic: false }, color: { red: 0, green: 0, blue: 0 } });
  it('keeps a column filled in one row of ten, between its neighbours', async () => {
    const { toLines, findTables } = await import('../src/rebuild/extract');
    const runs = [];
    for (let r = 0; r < 10; r++) runs.push(run(`Item${r}`, 10, 10 + r * 20), run(`${r}`, 300, 10 + r * 20));
    runs.push(run('late', 150, 70));
    const { tables } = findTables(toLines(runs as never));
    const rows = (tables[0] as { rows: string[][] }).rows;
    expect(rows[3]).toEqual(['Item3', 'late', '3']);
    expect(rows[0]).toEqual(['Item0', '', '0']);
  });
  it('leaves no empty column where right-aligned amounts of two lengths start in two places', async () => {
    const { toLines, findTables } = await import('../src/rebuild/extract');
    const runs = [], money = ['714.66', '1,714.66'];
    for (let r = 0; r < 12; r++) { const v = money[r % 2]; runs.push(run(`Item${r}`, 10, 10 + r * 20), run(v, 200 - v.length * 6, 10 + r * 20), run(money[(r >> 1) % 2], 300 - money[(r >> 1) % 2].length * 6, 10 + r * 20)); }
    const t = findTables(toLines(runs as never)).tables[0] as { rows: string[][]; cols: number[] };
    expect(t.rows[1]).toEqual(['Item1', '1,714.66', '714.66']); expect(t.cols.length).toBe(3); expect(t.rows.every(r => r.length === 3 && r.every(Boolean))).toBe(true);
  });
  it('does not make a column of a right-aligned number that starts a little to the left', async () => {
    const { toLines, findTables } = await import('../src/rebuild/extract');
    const runs = [];
    for (let r = 0; r < 10; r++) runs.push(run(`Item${r}`, 10, 10 + r * 20), run(r === 4 ? '1,200' : '120', r === 4 ? 288 : 300, 10 + r * 20));
    const { tables } = findTables(toLines(runs as never));
    const rows = (tables[0] as { rows: string[][] }).rows;
    expect(rows[4]).toEqual(['Item4', '1,200']);
  });
  it('takes "a. " as a list letter only next to "b. "', async () => {
    const { toLines, toParas } = await import('../src/rebuild/extract');
    const lists = (texts: string[]) => toParas(toLines(texts.map((t, i) => run(t, 10, 10 + i * 40)) as never), 600, 10).map(p => p.list);
    expect(lists(['a. new approach to the problem was tried', 'It worked.'])).toEqual([false, false]);
    expect(lists(['a. First option', 'b. Second option', 'Then more text.'])).toEqual([true, true, false]);
    expect(lists(['e. g. this is an example', 'f. is not next'])).toEqual([false, false]);
    expect(lists(['a) First option'])).toEqual([true]);
  });
});

describe('table columns in order', () => {

  it('a column that only later rows fill in still sits between its neighbours', async () => {
    const { toLines, findTables } = await import('../src/rebuild/extract');
    const run = (text: string, x: number, y: number) => ({ text, rect: { origin: { x, y }, size: { width: text.length * 6, height: 10 } }, fontSize: 10, font: { name: 'Helvetica', weight: 400, italic: false }, color: { red: 0, green: 0, blue: 0 } });
    // rows 1-2 have Name and Amount; rows 3-6 also have a Note column between them
    const runs = [run('Name', 10, 10), run('Amount', 300, 10), run('Router', 10, 30), run('120', 300, 30)];
    for (let r = 0; r < 4; r++) runs.push(run(`Item${r}`, 10, 50 + r * 20), run(`note${r}`, 150, 50 + r * 20), run(`${r}`, 300, 50 + r * 20));
    const { tables } = findTables(toLines(runs as never));
    const rows = (tables[0] as { rows: string[][] }).rows;
    expect(rows[2]).toEqual(['Item0', 'note0', '0']);
    expect(rows[0]).toEqual(['Name', '', 'Amount']);
  });
});
