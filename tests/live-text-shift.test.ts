// @vitest-environment happy-dom
// Brick Graph: a row or column inserted or deleted in a workbook moves the live values and charts in text (Write, text
// boxes) with their data, as it moves live items on pages; what they showed deleted is a broken link, never the cell
// that moved in.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
vi.mock('../src/app/form', async orig => ({ ...(await orig<typeof import('../src/app/form')>()), ask: async () => false }));
import { drawings } from '../src/draw/store';
import { controller } from '../src/app/state';
import { keepWorkbook, noteShift, closeProject, liveValueFor } from '../src/project/project';
import { liveInHtml, liveValueHtml } from '../src/project/live-text';
import { newSheet, key } from '../src/office/sheet-io';

describe('live values in text follow inserted and deleted rows', () => {
  it('moves with its cell, and breaks when its cell is deleted', async () => {
    await closeProject(false);
    const s = newSheet('Data');
    s.cells.set(key(0, 0), 'Head'); s.cells.set(key(1, 0), '10'); s.cells.set(key(2, 0), '20');
    await keepWorkbook({ id: 'W1', name: 'Budget', book: [s] });
    const docId = 'DT';
    (controller as unknown as { list: () => { id: string; name: string }[] }).list = () => [{ id: docId, name: 'Report' }];
    const ref = { book: 'W1', sheet: 'Data', sheetId: s.id, range: { r: 2, c: 0, r2: 2, c2: 0 } };
    drawings.change(docId, 0, p => {
      p.texts.push({ id: 'T1', text: '20', x: 0, y: 0, live: ref } as never);
      p.frames.push({ id: 'F1', x: 0, y: 0, w: 200, h: 100, html: `<p>Total ${liveValueHtml(`W1|${s.id}|2|0`, '20')} units</p>` } as never);
    });

    /* a row inserted above: the cell with 20 is now row 3 */
    const s2 = newSheet('Data'); s2.id = s.id;
    s2.cells.set(key(0, 0), 'Head'); s2.cells.set(key(1, 0), 'new'); s2.cells.set(key(2, 0), '10'); s2.cells.set(key(3, 0), '20');
    noteShift('W1', { sheetId: s.id, sheet: 'Data', row: true, at: 1, d: 1 });
    await keepWorkbook({ id: 'W1', name: 'Budget', book: [s2] });
    const pg = drawings.page(docId, 0);
    expect(pg.texts[0].live!.range.r).toBe(3);
    const [x] = liveInHtml(pg.frames[0].html);
    expect(x.ref.range.r).toBe(3);
    expect((await liveValueFor(x.ref))?.text).toBe('20');

    /* its row deleted: a broken link, not the next row's value */
    const s3 = newSheet('Data'); s3.id = s.id;
    s3.cells.set(key(0, 0), 'Head'); s3.cells.set(key(1, 0), 'new'); s3.cells.set(key(2, 0), '10'); s3.cells.set(key(3, 0), 'next');
    noteShift('W1', { sheetId: s.id, sheet: 'Data', row: true, at: 3, d: -1 });
    await keepWorkbook({ id: 'W1', name: 'Budget', book: [s3] });
    const html = drawings.page(docId, 0).frames[0].html;
    expect(html).toContain('>20<');
    const [y] = liveInHtml(html);
    expect(y).toBeTruthy();
    expect(await liveValueFor(y.ref)).toBeNull();
  });
});
