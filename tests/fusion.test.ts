import { describe, it, expect } from 'vitest';
import { fuseBook, fusedValues, parseLive, liveSpan, FUSED_SHEET } from '../src/inspect/fusion';
import type { Row } from '../src/inspect/collect';
import { key } from '../src/office/sheet-io';

const row = (name: string, v: Record<string, string>): Row => ({ file: name, name, values: new Map(Object.entries(v)), where: new Map(Object.keys(v).map(k => [k, 'page 1'])), doubts: new Map() });
const names = { sheet: 'Fused values', where: 'Where found', file: 'File' };

describe('fusing', () => {
  it('makes a row a file and a column a value', () => {
    const b = fuseBook([row('a.pdf', { total: '10' }), row('b.pdf', { total: '20', date: '2026-01-02' })], [{ key: 'total', label: 'Total' }, { key: 'date', label: 'Date' }], names);
    const s = b.find(x => x.id === FUSED_SHEET)!;
    expect(s.cells.get(key(0, 1))).toBe('Total');
    expect(s.cells.get(key(2, 2))).toBe('2026-01-02');
    expect(b[1].cells.get(key(1, 1))).toBe('page 1');
    expect(fusedValues(b)).toHaveLength(3);
  });
  it('keeps every value in its cell when fused again, new files and columns at the end', () => {
    const first = fuseBook([row('a.pdf', { total: '10' }), row('b.pdf', { total: '20' })], [{ key: 'total', label: 'Total' }], names);
    const again = fuseBook([row('c.pdf', { total: '5', vat: '1' }), row('b.pdf', { total: '25' })], [{ key: 'vat', label: 'VAT' }, { key: 'total', label: 'Total' }], names, first);
    const s = again.find(x => x.id === FUSED_SHEET)!;
    expect([1, 2, 3].map(r => s.cells.get(key(r, 0)))).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
    expect(s.cells.get(key(2, 1))).toBe('25');
    expect(s.cells.get(key(1, 1))).toBeUndefined();
    expect(s.cells.get(key(0, 2))).toBe('VAT');
    expect(s.cells.get(key(3, 2))).toBe('1');
  });
  it('keeps a value that looks like a formula as words', () => {
    const b = fuseBook([row('a.pdf', { x: '=HYPERLINK("http://x")' })], [{ key: 'x', label: 'X' }], names);
    expect(b[0].styles.get(key(1, 1))?.fmt).toBe('text');
  });
  it('writes and reads a live value in text', () => {
    expect(liveSpan('fusion', FUSED_SHEET, 2, 3, 'A & B')).toBe('<span data-live="fusion|fused-values|2|3">A &amp; B</span>');
    expect(parseLive('fusion|fused-values|2|3')).toEqual({ book: 'fusion', sheetId: 'fused-values', r: 2, c: 3 });
    expect(parseLive('fusion|x|a|3')).toBeNull();
  });
});
