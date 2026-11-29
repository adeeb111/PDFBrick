// @vitest-environment happy-dom
// Live items wait for a yes: keeping a changed workbook counts what would change and leaves the documents alone.
import { describe, it, expect, vi } from 'vitest';
// the PDF engine starts a worker when the app state loads; a stand-in is enough here
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { drawings } from '../src/draw/store';
import { controller } from '../src/app/state';
import { keepWorkbook, liveState, liveWhere, pendingLive, refreshLive, closeProject } from '../src/project/project';
import { newSheet, key } from '../src/office/sheet-io';

describe('Live items', () => {
  it('asks before updating, reports state, and updates on yes', async () => {
    closeProject();
    const s = newSheet('Data'); s.cells.set(key(0, 0), '42');
    await keepWorkbook({ id: 'W1', name: 'Budget', book: [s] });
    const docId = 'D1';
    (controller as unknown as { list: () => { id: string }[] }).list = () => [{ id: docId }];
    const ref = { book: 'W1', sheet: 'Data', sheetId: s.id, range: { r: 0, c: 0, r2: 0, c2: 0 } };
    drawings.change(docId, 0, p => { p.texts.push({ id: 'T1', text: '42', x: 0, y: 0, live: ref }); });
    expect(liveWhere(ref)).toBe('Budget › Data › A1');
    expect(await liveState(drawings.page(docId, 0).texts[0])).toBe('fresh');
    const s2 = newSheet('Renamed'); s2.id = s.id; s2.cells.set(key(0, 0), '400');
    expect(await keepWorkbook({ id: 'W1', name: 'Budget', book: [s2] })).toBe(1);
    expect(pendingLive()).toEqual({ book: 'Budget', n: 1 });
    expect(drawings.page(docId, 0).texts[0].text).toBe('42');
    expect(await liveState(drawings.page(docId, 0).texts[0])).toBe('changed');
    expect(await refreshLive()).toBe(1);
    expect(drawings.page(docId, 0).texts[0].text).toBe('400');
    expect(pendingLive()).toBeNull();
    // the sheet gone: broken, and the last value kept
    await keepWorkbook({ id: 'W1', name: 'Budget', book: [newSheet('Other')] });
    expect(await liveState(drawings.page(docId, 0).texts[0])).toBe('broken');
    expect(drawings.page(docId, 0).texts[0].text).toBe('400');
  });
});
