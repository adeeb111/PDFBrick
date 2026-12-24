// @vitest-environment happy-dom
/* Right-click on a file tab in the desktop app: Show in folder picks the saved file out in Explorer or Finder; a file
   not saved on this PC yet has the entry turned off, and the web app has none. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const invoke = vi.fn(async (..._: unknown[]) => undefined);
let docs: { id: string }[] = [{ id: 'd1' }];
const shut = vi.fn(async (id: string) => { if (id !== 'keeps') docs = docs.filter(d => d.id !== id); });
let path: string | undefined = 'C:\\Users\\a\\Documents\\report.pdf';
vi.mock('../src/app/state', () => ({ state: {}, refresh: () => {}, controller: { get: () => ({ name: 'report.pdf' }), list: () => docs } }));
vi.mock('../src/app/actions', () => ({ pathOf: () => path, closeDoc: (id: string) => shut(id) }));
vi.mock('../src/app/native', () => ({ showInFolder: (p: string) => invoke('show_in_folder', { path: p }) }));
const { tabMenu } = await import('../src/app/pins');

const tick = () => new Promise(r => setTimeout(r, 0));
const entry = () => [...document.querySelectorAll<HTMLButtonElement>('.tabmenu button')].find(b => /Show in folder/.test(b.textContent ?? ''));

describe('Show in folder', () => {
  beforeEach(() => { document.body.innerHTML = ''; invoke.mockClear(); (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}; });
  it('shows a saved file in its folder', async () => {
    path = 'C:\\Users\\a\\Documents\\report.pdf';
    await tabMenu('d1', 10, 10);
    const b = entry()!; expect(b.disabled).toBe(false);
    b.click(); await tick(); await tick();
    expect(invoke).toHaveBeenCalledWith('show_in_folder', { path });
  });
  it('is off for a file not saved on this PC', async () => {
    path = undefined;
    await tabMenu('d1', 10, 10);
    expect(entry()!.disabled).toBe(true);
  });
  it('is not offered in the web app', async () => {
    path = '/home/a/report.pdf'; delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    await tabMenu('d1', 10, 10);
    expect(entry()).toBeUndefined();
  });
});
describe('Close the other tabs, close all', () => {
  const say = (re: RegExp) => [...document.querySelectorAll<HTMLButtonElement>('.tabmenu button')].find(b => re.test(b.textContent ?? ''));
  beforeEach(() => { document.body.innerHTML = ''; shut.mockClear(); });
  it('are not offered with one tab open', async () => { docs = [{ id: 'd1' }]; await tabMenu('d1', 10, 10); expect(say(/Close all/)).toBeUndefined(); });
  it('the others go, this one stays', async () => {
    docs = [{ id: 'a' }, { id: 'd1' }, { id: 'b' }]; await tabMenu('d1', 10, 10);
    say(/Close the other/)!.click(); await tick(); await tick(); await tick();
    expect(docs.map(d => d.id)).toEqual(['d1']);
  });
  it('one kept open (Cancel) ends it', async () => {
    docs = [{ id: 'a' }, { id: 'keeps' }, { id: 'd1' }]; await tabMenu('d1', 10, 10);
    say(/Close all/)!.click(); await tick(); await tick(); await tick();
    expect(docs.map(d => d.id)).toEqual(['keeps', 'd1']);
  });
});
