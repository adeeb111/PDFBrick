// @vitest-environment happy-dom
// The workspaces' window after an error: it comes back with the sentence and works again (src/together/window.ts).
import { afterEach, expect, it, vi } from 'vitest';
import type { Store } from '../src/together/store';

const NO = 'This folder does not let you read or add files. Ask the person who shares it.';
const now = { fail: '' as '' | 'add' | 'records' | 'list', records: [] as string[] };
const S: Store = {
  folders: true, make: async () => null, forget: async () => {}, read: async () => new Uint8Array([1]),
  list: async () => { if (now.fail === 'list') throw NO; return [{ id: 'w', name: 'Shared', path: '/srv/shared' }]; },
  records: async () => { if (now.fail === 'records') throw NO; return now.records.map((text, i) => ({ name: `${i}.json`, text })); },
  add: async (_s, file, bytes, record) => { if (now.fail === 'add') throw NO; if (record) now.records.push(new TextDecoder().decode(bytes)); return file; },
};
vi.mock('../src/together/store', () => ({ store: () => S }));

const at = (q: string) => document.querySelector<HTMLElement>(q);
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 2)); };
const press = async (q: string) => { at(q)!.click(); await settle(); };
afterEach(() => { document.body.innerHTML = ''; now.fail = ''; now.records = []; });

it('a version that cannot be kept leaves the window working, and Escape is heard', async () => {
  localStorage.setItem('pdfbrick.author', 'A');
  const { openWorkspaces } = await import('../src/together/window');
  now.fail = 'add';
  await openWorkspaces({ name: 'Plan.txt', bytes: new Uint8Array([1, 2]) }); await settle();
  await press('[data-t="open"]');
  expect(at('.toast.bad')!.textContent).toContain(NO);
  expect(at('.ctr-load')).toBeNull();
  expect(at('.tgt h1')!.textContent).toBe('Shared');
  /* it works again once the folder does */
  now.fail = 'records'; await press('[data-t="look"]'); expect(at('.tgt h1')!.textContent).toBe('Shared');
  now.fail = '';
  at('.tgt')!.contains(document.activeElement) || expect.fail('the focus left the window');
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle();
  expect(at('.tgt h1')!.textContent).toBe('Workspaces');
  now.fail = 'records'; await press('[data-t="open"]'); expect(at('.tgt h1')!.textContent).toBe('Workspaces');
  now.fail = 'list'; await press('[data-t="open"]'); expect(at('.tgt')).toBeNull();
});
