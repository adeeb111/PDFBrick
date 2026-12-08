// Dashboards: a total is of every row, and when it cannot be, it says so.
import { describe, it, expect, vi, beforeEach } from 'vitest';
const io = vi.hoisted(() => ({ room: Infinity, kept: '', said: [] as string[] }));
vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'pdfbrick.dashboard' ? io.kept || null : null), setItem: (k: string, v: string) => { if (v.length > io.room) throw new Error('full'); if (k === 'pdfbrick.dashboard') io.kept = v; }, removeItem: () => {} });
vi.mock('../src/app/dom', () => ({ esc: (s: string) => s, toast: (s: string) => { io.said.push(s); } }));
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: {} }));
const { addTile, numberTile } = await import('../src/viz/dashboard');
const { firstRows, partNote } = await import('../src/viz/studio');
const grid = [['Amount'], ...Array.from({ length: 6000 }, () => ['1'])];
const tiles = () => JSON.parse(io.kept).tiles;
beforeEach(() => { io.kept = ''; io.room = Infinity; });

describe('a dashboard over a long table', () => {
  it('keeps and adds up every row', async () => {
    await addTile({ kind: 'bar', fields: { value: 0 }, title: 'T', src: { id: 'p:a:b', name: 'Book', grid } });
    expect(tiles()[0].grid.length).toBe(6001);
    expect(numberTile({ ...tiles()[0], kind: 'number', agg: 'sum' }, 430, 150)).toContain('6,000');
  });
  it('with no room, cuts only data it can read again, and says so', async () => {
    io.room = 30_000;
    await addTile({ kind: 'bar', fields: {}, title: 'T', src: { id: 'p:a:b', name: 'Book', grid } });
    expect([tiles()[0].grid.length, tiles()[0].all]).toEqual([2000, 6000]);
    expect(partNote(tiles()[0])[0]).toContain('1,999'); expect(partNote({ grid })).toEqual([]);
    io.kept = '';
    await addTile({ kind: 'bar', fields: {}, title: 'T', src: { id: 'f:a.csv', name: 'a.csv', grid } });
    expect(io.kept).toBe(''); expect(io.said[0]).toContain('too big');
  });
  it('says how many rows there are when only the first are read', () => { expect(firstRows(grid, 101)).toMatchObject({ all: 6000 }); expect(firstRows(grid).all).toBeUndefined(); });
});
