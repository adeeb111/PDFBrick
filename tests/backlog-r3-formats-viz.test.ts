// @vitest-environment happy-dom
// Visualization Studio: province and division aliases kept to their own maps, loss days not shaded as gains, a
// database table cut to the first rows as a sheet is (backlog round 3).
import { describe, it, expect, vi } from 'vitest';
import { atlas } from '../src/viz/geo';
import { vizSvg, shade } from '../src/viz/render';

vi.mock('../src/project/project', () => ({ currentProject: () => null, MAX_LIVE_CELLS: 1e9, liveCells: async () => null }));
vi.mock('../src/database/store', async orig => ({ ...(await orig<object>()), bases: async () => [{ id: 'b', name: 'Base', tables: [{ id: 't', name: 'Big', rows: [1] }] }], liveBookId: () => 'db_b' }));
vi.mock('../src/database/model', async orig => ({ ...(await orig<object>()), gridOf: () => [['n'], ...Array.from({ length: 60_000 }, (_, i) => [String(i)])], liveGrid: () => [] }));

describe('maps', () => {
  it('a province or division name never finds a country with the same code (T86-2)', async () => {
    const world = await atlas('world'), canada = await atlas('canada'), bd = await atlas('bangladesh'), cn = await atlas('china');
    for (const n of ['Peking', 'Pondicherry', 'Chattogram', 'Barishal', 'Jessore', 'সিলেট', 'PEI', 'Newfoundland', 'Labrador']) expect(world.find(n), n).toBeNull();
    expect(world.find('Holland')?.k).toBe('NL');
    expect(canada.find('PEI')?.k).toBe('PE');
    expect(canada.find('Newfoundland')?.k).toBe('NL');
    expect(bd.find('Chattogram')?.k).toBe('CG');
    expect(cn.find('Peking')?.k).toBe('BJ');
  });
  it('a day below zero is not shaded like a small gain (T121-3)', async () => {
    const d = await vizSvg('calendar', [['Date', 'P&L'], ['2026-03-02', '-5'], ['2026-03-03', '10']], { date: 0, value: 1 } as never, '', 600, 300);
    const loss = /<rect[^>]*fill="([^"]+)"><title>2026-03-02/.exec(d.svg)?.[1];
    expect(loss).toBeDefined();
    expect(loss).not.toBe(shade(0));
    expect(loss).not.toBe(shade(0.15));
  });
});

describe('sources', () => {
  it('a database table is cut to the first rows, as a workbook sheet is (T121-4)', async () => {
    const { sources, MAX_ROWS, partNote } = await import('../src/viz/studio');
    const [s] = await sources();
    expect(s.grid.length).toBe(MAX_ROWS);
    expect(s.all).toBe(60_000);
    expect(s.live).toBeUndefined();
    expect(partNote(s).length).toBe(1);
  });
});
