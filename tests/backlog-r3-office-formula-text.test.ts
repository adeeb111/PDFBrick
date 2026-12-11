import { describe, it, expect } from 'vitest';
import { isLive, tableSheet, renameSheet, newSheet, key } from '../src/office/sheet-io';
import { sortRows } from '../src/office/sheet-data';
import { splitColumn, joinColumns, followRow } from '../src/office/sheet-clean';

/* T41-3 T42-1 T42-3 T44-2 T44-3 T44-4 T44-5 T45-1: text that starts with = stays text */
describe('text that starts with =', () => {
  it('isLive is false for a text-formatted cell', () => {
    const s = newSheet('A');
    s.cells.set(key(0, 0), '=1+1'); expect(isLive(s, key(0, 0))).toBe(true);
    s.styles.set(key(0, 0), { fmt: 'text' }); expect(isLive(s, key(0, 0))).toBe(false);
  });
  it('a table from a file marks =values as text', () => {
    const s = tableSheet({ rows: [['a'], ['=HYPERLINK("x")']], text: [] }, 'S');
    expect(s.cells.get(key(1, 0))).toBe('=HYPERLINK("x")');
    expect(s.styles.get(key(1, 0))?.fmt).toBe('text');
  });
  it('split and joined pieces that start with = are text', () => {
    const s = newSheet('A');
    s.cells.set(key(0, 0), 'x;=2+2');
    splitColumn(s, 0, 0, 0, ';');
    expect(s.cells.get(key(0, 1))).toBe('=2+2');
    expect(s.styles.get(key(0, 1))?.fmt).toBe('text');
    const t = newSheet('B');
    t.cells.set(key(0, 0), '='); t.cells.set(key(0, 1), 'A1');
    joinColumns(t, { r1: 0, c1: 0, r2: 0, c2: 1 }, '', (r, c) => t.cells.get(key(r, c)) ?? '');
    expect(t.cells.get(key(0, 0))).toBe('=A1');
    expect(t.styles.get(key(0, 0))?.fmt).toBe('text');
  });
  it('sorting leaves a text =SUM(A1) as written', () => {
    const s = newSheet('A');
    s.cells.set(key(0, 0), '2'); s.cells.set(key(0, 1), '=SUM(A1)'); s.styles.set(key(0, 1), { fmt: 'text' });
    s.cells.set(key(1, 0), '1');
    sortRows(s, { r1: 0, c1: 0, r2: 1, c2: 1 }, 0, false, (r, c) => { const v = s.cells.get(key(r, c)); return c === 0 ? Number(v) : v; }, false);
    expect(s.cells.get(key(1, 1))).toBe('=SUM(A1)');
  });
  it('renaming a sheet leaves text cells alone', () => {
    const a = newSheet('Old'), b = newSheet('B');
    b.cells.set(key(0, 0), '=Old!A1'); b.styles.set(key(0, 0), { fmt: 'text' });
    b.cells.set(key(1, 0), '=Old!A1');
    renameSheet([a, b], 0, 'New');
    expect(b.cells.get(key(0, 0))).toBe('=Old!A1');
    expect(b.cells.get(key(1, 0))).toContain('New');
  });
  it('a moved row does not rewrite text that looks like a reference', () => {
    const s = newSheet('A');
    s.cells.set(key(5, 0), '=A2'); s.styles.set(key(5, 0), { fmt: 'text' });
    s.cells.set(key(6, 0), '=A2');
    followRow([s], s, 1, 3, 0, 5);
    expect(s.cells.get(key(5, 0))).toBe('=A2');
    expect(s.cells.get(key(6, 0))).not.toBe('=A2');
  });
});
