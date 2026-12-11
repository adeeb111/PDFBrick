import { describe, it, expect, vi, beforeEach } from 'vitest';

const answer: { v: Record<string, string> } = { v: {} };
const toasts: string[] = [];
vi.mock('../src/app/form', () => ({ askForm: async () => answer.v }));
vi.mock('../src/app/dom', () => ({ toast: (m: string) => { toasts.push(m); } }));
vi.mock('../src/project/project', () => ({
  currentProject: () => ({ books: [{ id: 'B1', name: 'Book', book: [{ id: 'S1', name: 'Data' }] }] }),
  liveWhere: () => 'Book › Data',
}));
vi.mock('../src/project/live-text', () => ({ liveAttr: () => 'attr' }));
vi.mock('../src/office/chart', () => ({ chartName: (k: string) => k }));
const { pickCells } = await import('../src/project/pick-cells');

describe('the value (one cell) with a range typed (H9-28)', () => {
  beforeEach(() => { toasts.length = 0; });
  it('is refused with a word, not cut down to its first cell', async () => {
    answer.v = { sheet: '0', cells: 'A1:C6', as: 'value' };
    expect(await pickCells('Link', true)).toBeNull();
    expect(toasts.length).toBe(1);
  });
  it('one cell still links as the value, and a range still makes a chart', async () => {
    answer.v = { sheet: '0', cells: 'B4', as: 'value' };
    expect((await pickCells('Link', true))?.ref.range).toEqual({ r: 3, c: 1, r2: 3, c2: 1 });
    answer.v = { sheet: '0', cells: 'A1:C6', as: 'bar' };
    const p = await pickCells('Link', true);
    expect(p?.chart).toBe(true);
    expect(p?.ref.range).toEqual({ r: 0, c: 0, r2: 5, c2: 2 });
  });
  it('a range is kept whole when no chart is offered (research data)', async () => {
    answer.v = { sheet: '0', cells: 'A1:C6' };
    expect((await pickCells('Link', false))?.ref.range).toEqual({ r: 0, c: 0, r2: 5, c2: 2 });
  });
});
