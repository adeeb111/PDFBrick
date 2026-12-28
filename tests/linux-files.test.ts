// @vitest-environment happy-dom
// Files in the Linux app: one made here is saved where the person picks, and a file picker opens after a wait
// (src/app/dom.ts). Elsewhere both stay as they were.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const asked: string[] = []; let answer: string | null = '/home/me/a.svg';
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: unknown, o?: { headers: Record<string, string> }) => { asked.push(c === 'save_as' ? decodeURIComponent(o!.headers['x-name']) : `${c} ${(a as { path: string }).path}`); return c === 'save_as' ? answer : null; } }));
import '../src/app/native';
const g = globalThis as { __PDFBRICK_LINUX__?: boolean };
let clicks: string[] = [];
beforeEach(() => { asked.length = 0; clicks = []; HTMLAnchorElement.prototype.click = function () { clicks.push(this.download); }; });
afterEach(() => { delete g.__PDFBRICK_LINUX__; document.body.innerHTML = ''; });

it('a made file goes where the person picks on Linux, with its place said', async () => {
  const { download } = await import('../src/app/dom'), b = new Uint8Array([1]);
  g.__PDFBRICK_LINUX__ = true; (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  expect(await download('a.svg', b, 'image/svg+xml')).toBe(true);
  expect([asked, clicks]).toEqual([['a.svg'], []]);
  expect(document.querySelector('.toast')!.textContent).toContain('Saved to /home/me/a.svg.');
  document.querySelector<HTMLElement>('.toast-act')!.click(); await vi.waitFor(() => expect(asked.length).toBe(2)); expect(asked[1]).toBe('show_in_folder /home/me/a.svg');
  document.body.innerHTML = ''; answer = null;
  expect(await download('b.svg', b)).toBe(false);
  expect(document.querySelector('.toast')).toBeNull();
  delete g.__PDFBRICK_LINUX__;
  expect(await download('c.svg', b)).toBe(true);
  expect(clicks).toEqual(['c.svg']);
});

it('a file picker is opened the way that outlives a wait, on Linux only', async () => {
  const { openPicker } = await import('../src/app/dom'), i = document.createElement('input'), how: string[] = [];
  i.type = 'file'; i.click = () => { how.push('click'); }; i.showPicker = () => { how.push('picker'); };
  openPicker(i); g.__PDFBRICK_LINUX__ = true; openPicker(i);
  i.showPicker = () => { throw new DOMException('no', 'NotAllowedError'); }; openPicker(i);
  expect(how).toEqual(['click', 'picker', 'click']);
});

it('no other code clicks a file input itself, or saves by a link in the desktop app', async () => {
  const src = import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const own = Object.entries(src).filter(([p]) => !p.endsWith('/app/dom.ts'));
  expect(own.filter(([, s]) => /type = 'file'/.test(s) && /\b(i|input|inp)\.click\(\)/.test(s)).map(([p]) => p)).toEqual([]);
  /* (these two save a link's file only in a browser) */
  expect(own.filter(([, s]) => /\.download = /.test(s)).map(([p]) => p.replace('../src/', '')).sort()).toEqual(['pair/keep.ts', 'web/brickweb/place.ts']);
});
