/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
const calls: [string, unknown][] = [], was = new Uint8Array(readFileSync('tests/fixtures/changes/a.xlsx'));
let review: unknown = null, disk: Uint8Array = was, first: Uint8Array = was;
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: unknown) => { calls.push([c, a]); if (c === 'review_get') return review; if (c === 'review_original') return first.slice().buffer; if (c === 'review_done') { if ((a as Uint8Array).length) disk = a as Uint8Array; } return null; } }));
vi.mock('../src/app/native', () => ({ isTauri: () => true, readPaths: async (l: string[]) => l.map(path => ({ name: 'b.xlsx', path, bytes: disk, stamp: 'new' })) }));
const { reviewFirst } = await import('../src/office/ai-review'), { changeOffice, readOffice } = await import('../src/office/changes');
const tick = async () => { for (let i = 0; i < 50 && !document.querySelector('.aireview'); i++) await new Promise(r => setTimeout(r, 10)); };

describe('changes by AI, as the file is opened', () => {
  it('only what stays ticked is in the file; the original comes back whole', async () => {
    const list = [{ do: 'set', cell: 'A1', value: 'X1' }, { do: 'set', cell: 'A3', value: 'Y' }], made = await changeOffice({ name: 'a.xlsx', bytes: was }, list), f = { name: 'b.xlsx', bytes: made.bytes!, path: 'C:\\b.xlsx', stamp: 'old' };
    review = { from: 'C:\\a.xlsx', at: 1, changes: list, done: made.done, can: true };
    let p = reviewFirst(f); await tick(); const box = document.querySelector<HTMLInputElement>('[data-n="0"]')!; box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); let g = await p;
    const said = JSON.stringify(await readOffice({ name: 'b.xlsx', bytes: g.bytes })); expect(said).toContain('"Month"'); expect(said).toContain('"Y"'); expect(said).not.toContain('X1'); expect(g.stamp).toBe('new');
    p = reviewFirst(f); await tick(); document.querySelector<HTMLElement>('[data-none]')!.click(); g = await p; expect(g.bytes).toEqual(was);
    calls.length = 0; p = reviewFirst(f); await tick(); document.querySelector<HTMLElement>('[data-later]')!.click(); expect(await p).toBe(f); expect(calls.map(c => c[0])).toEqual(['review_get']);
  });
  it('a change made to an older .xls is taken back too', async () => {
    first = new Uint8Array(readFileSync('tests/fixtures/old-office/a.xls')); const { fromOld } = await import('../src/office/old-office'), now = await fromOld('a.xls', first);
    const list = [{ do: 'set', cell: 'A1', value: 'X1' }, { do: 'set', cell: 'A3', value: 'Y' }], made = await changeOffice({ name: 'b.xlsx', bytes: now.bytes }, list), f = { name: 'b.xlsx', bytes: made.bytes!, path: 'C:\\b.xlsx', stamp: 'old' };
    review = { from: 'C:\\a.xls', at: 1, changes: list, done: made.done, can: true };
    let p = reviewFirst(f); await tick(); document.querySelector<HTMLInputElement>('[data-n="0"]')!.checked = false; document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const said = JSON.stringify(await readOffice({ name: 'b.xlsx', bytes: (await p).bytes })); expect(said).toContain('"Y"'); expect(said).not.toContain('X1');
    p = reviewFirst(f); await tick(); document.querySelector<HTMLElement>('[data-none]')!.click(); const g = await p; expect([...g.bytes.subarray(0, 2)]).toEqual([0x50, 0x4b]); expect(JSON.stringify(await readOffice({ name: 'b.xlsx', bytes: g.bytes }))).toContain('"Month"');
    first = was;
  });
  it('a file no AI app changed opens as before', async () => { review = null; const f = { name: 'b.xlsx', bytes: was, path: 'C:\\b.xlsx' }; expect(await reviewFirst(f)).toBe(f); expect(document.querySelector('.aireview')).toBeNull(); });
});
