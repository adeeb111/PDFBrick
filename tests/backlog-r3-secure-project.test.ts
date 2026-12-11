// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { keepWorkbook, liveCells, closeProject } from '../src/project/project';
import { newSheet, key } from '../src/office/sheet-io';

describe('a live link to one cell with damaged bounds (H9-21)', () => {
  it('is broken, not a blank value', async () => {
    await closeProject(false);
    const s = newSheet('Data'); s.cells.set(key(1, 1), '7');
    await keepWorkbook({ id: 'W9', name: 'Book', book: [s] });
    const ok = { book: 'W9', sheet: 'Data', sheetId: s.id, range: { r: 1, c: 1, r2: 1, c2: 1 } };
    expect(await liveCells(ok)).toEqual([['7']]);
    expect(await liveCells({ ...ok, range: { r: 1.5, c: 1, r2: 1.5, c2: 1 } })).toBeNull();
  });
});
