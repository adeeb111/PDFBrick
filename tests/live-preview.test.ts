// @vitest-environment happy-dom
// Fusion: Sources shows what each live item would become (now → after the update), and Update selected changes only
// the ticked items, leaving the others waiting.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
vi.mock('../src/app/form', async orig => ({ ...(await orig<typeof import('../src/app/form')>()), ask: async () => false }));
import { drawings } from '../src/draw/store';
import { controller } from '../src/app/state';
import { keepWorkbook, liveNext, liveState, pendingLive, refreshLive, closeProject } from '../src/project/project';
import { newSheet, key } from '../src/office/sheet-io';
import { amount } from '../src/workspaces/sources';

describe('Fusion preview', () => {
  it('shows the new value first, and updates only the ticked items', async () => {
    await closeProject(false);
    const s = newSheet('Data'); s.cells.set(key(0, 0), '42'); s.cells.set(key(1, 0), '7');
    await keepWorkbook({ id: 'W1', name: 'Budget', book: [s] });
    const docId = 'D1';
    (controller as unknown as { list: () => { id: string; name: string }[] }).list = () => [{ id: docId, name: 'Report.pdf' }];
    const at = (r: number) => ({ book: 'W1', sheet: 'Data', sheetId: s.id, range: { r, c: 0, r2: r, c2: 0 } });
    drawings.change(docId, 0, p => { p.texts.push({ id: 'A', text: '42', x: 0, y: 0, live: at(0) }, { id: 'B', text: '7', x: 0, y: 20, live: at(1) }); });
    const s2 = newSheet('Data'); s2.id = s.id; s2.cells.set(key(0, 0), '50'); s2.cells.set(key(1, 0), '9');
    expect(await keepWorkbook({ id: 'W1', name: 'Budget', book: [s2] })).toBe(2);
    /* the preview: what each would become, the document untouched */
    expect((await liveNext(at(0)))?.text).toBe('50');
    expect(drawings.page(docId, 0).texts.map(x => x.text)).toEqual(['42', '7']);
    /* only A ticked (items are keyed by document too: ids repeat across documents) */
    expect(await refreshLive(undefined, true, new Set(['OTHER:A']))).toBe(0);
    expect(await refreshLive(undefined, true, new Set([`${docId}:A`]))).toBe(1);
    expect(drawings.page(docId, 0).texts.map(x => x.text)).toEqual(['50', '7']);
    expect(await liveState(drawings.page(docId, 0).texts[1])).toBe('changed');
    /* the banner keeps waiting while something is left */
    expect(pendingLive()?.n).toBe(1);
    expect(await refreshLive()).toBe(1);
    expect(drawings.page(docId, 0).texts.map(x => x.text)).toEqual(['50', '9']);
    expect(pendingLive()).toBeNull();
  });

  it('reads amounts the way people write them, for the change between two values', () => {
    expect(amount('$1.24 M')).toBeCloseTo(1.24e6);
    expect(amount('1,248')).toBe(1248);
    expect(amount('1.234,5 €')).toBe(1234.5);
    expect(amount('12%')).toBe(12);
    expect(amount('−3.5')).toBe(-3.5);
    expect(amount('Q3 report')).toBeNull();
    expect(amount('CAD 2,500')).toBe(2500);
    expect(amount('2.5bn')).toBe(2.5e9);
    expect(amount('none')).toBeNull();
    /* read only when there is one way to read it */
    expect(amount('1.234')).toBeNull();
    expect(amount('1.5.2')).toBeNull();
    expect(amount('v2')).toBeNull();
    expect(amount('45°')).toBeNull();
    expect(amount('FY2025')).toBeNull();
    expect(amount('0.125')).toBe(0.125);
    expect(amount('3.14159')).toBeCloseTo(3.14159);
    expect(amount('(1,234)')).toBe(-1234);
    expect(amount('-$5')).toBe(-5);
    expect(amount('1 234 567')).toBe(1234567);
    expect(amount('€1.234,56')).toBeCloseTo(1234.56);
    /* a long run of spaces is turned away at once */
    const t0 = Date.now(); expect(amount(`1${' '.repeat(100_000)}x`)).toBeNull(); expect(Date.now() - t0).toBeLessThan(1500);
  });
});
