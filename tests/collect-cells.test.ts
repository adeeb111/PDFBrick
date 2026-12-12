// @vitest-environment happy-dom
// Collect's values put into a sheet: taka written Tk is a currency, and the Arabic percent sign keeps a value as written.
import { describe, it, expect, vi } from 'vitest';

vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const { cellOf } = await import('../src/workspaces/collect');

describe('Collect into a sheet', () => {
  it('Tk is taka, and 5٪ stays as written (as 5% does)', () => {
    expect(cellOf('Tk 500', 'total')).toEqual({ cell: '500', fmt: 'currency', cur: 'BDT' });
    expect(cellOf('৳500', 'total')).toEqual({ cell: '500', fmt: 'currency', cur: 'BDT' });
    expect(cellOf('5٪', 'rate')).toEqual({ cell: '5٪' });
    expect(cellOf('5%', 'rate')).toEqual({ cell: '5%' });
  });
});
