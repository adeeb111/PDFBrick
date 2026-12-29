// @vitest-environment happy-dom
// The workspaces' window after an error: it comes back with the sentence and works again (src/together/window.ts).
import { afterEach, expect, it, vi } from 'vitest';
import type { Store } from '../src/together/store';

const NO = 'This folder does not let you read or add files. Ask the person who shares it.';
const now = { fail: '' as '' | 'add' | 'records' | 'list', records: [] as string[], files: [] as { name: string; size: number; modified: number }[] };
const S: Store = {
  folders: true, make: async () => null, forget: async () => {}, read: async () => new Uint8Array([1]),
  list: async () => { if (now.fail === 'list') throw NO; return [{ id: 'w', name: 'Shared', path: '/srv/shared' }]; },
  records: async () => { if (now.fail === 'records') throw NO; return now.records.map((text, i) => ({ name: `${i}.json`, text })); },
  files: async () => now.files,
  add: async (_s, file, bytes, record) => { if (now.fail === 'add') throw NO; if (record) now.records.push(new TextDecoder().decode(bytes)); return file; },
};
vi.mock('../src/together/store', () => ({ store: () => S }));
const picked = { files: [] as File[] };
vi.mock('../src/app/dom', async old => ({ ...await old<typeof import('../src/app/dom')>(), chooseFiles: async () => picked.files }));

const at = (q: string) => document.querySelector<HTMLElement>(q);
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 2)); };
const press = async (q: string) => { at(q)!.click(); await settle(); };
afterEach(() => { vi.resetModules(); document.body.innerHTML = ''; now.fail = ''; now.records = []; now.files = []; });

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

it('shows what lies in the folder, keeps versions of a file there, and says when it changed since', async () => {
  localStorage.setItem('pdfbrick.author', 'A'); now.files = [{ name: 'Plan.txt', size: 1, modified: 1000 }, { name: '<b>.txt', size: 5, modified: 500 }];
  const { openWorkspaces } = await import('../src/together/window');
  await openWorkspaces(); await settle(); expect(at('.tgt-space small')!.textContent).toContain('2 files in the folder');
  await press('[data-t="open"]');
  const names = () => [...document.querySelectorAll('.tgt-in [data-name] b')].map(b => b.textContent);
  expect(names()).toEqual(['Plan.txt', '<b>.txt']); expect(at('.tgt-where')!.textContent).toContain('/srv/shared');
  await press('[data-name="Plan.txt"]');
  expect(at('.tgt-docs')!.textContent).toContain('Plan'); expect(names()).toEqual(['<b>.txt']);
  now.files[0].modified = Date.now() + 1000; await press('[data-t="look"]');
  expect(names()).toEqual(['Plan.txt', '<b>.txt']); expect(at('[data-name="Plan.txt"]')!.textContent).toContain('Keep this version');
});

it('a changed copy sent back becomes the next version of that document, with no question', async () => {
  localStorage.setItem('pdfbrick.author', 'A'); now.files = [{ name: 'Plan.txt', size: 1, modified: 1000 }];
  const { openWorkspaces } = await import('../src/together/window');
  await openWorkspaces(); await settle(); await press('[data-t="open"]'); await press('[data-name="Plan.txt"]');
  const rows = () => [...document.querySelectorAll('.tgt-tree li b')].map(b => b.textContent);
  expect(rows()).toEqual(['Version 2', 'Version 1']);
  picked.files = [new File([new Uint8Array([7, 8])], 'Plan (1).txt')]; await press('[data-t="sendback"]');
  expect(rows()).toEqual(['Version 3', 'Version 2', 'Version 1']); expect(document.querySelectorAll('.tgt-docs li').length).toBe(1);
});
