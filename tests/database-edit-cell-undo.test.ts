// @vitest-environment happy-dom
// Database: a new choice picked in a choice cell ("New choice…") and the cell set to it are one change, so one Undo
// takes back both. Driven through the database screen itself: the cell clicked, the choice made, Ctrl+Z pressed.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Base } from '../src/database/model';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ bases: [] as Base[], saved: 0 }));
vi.mock('../src/database/store', async o => ({ ...(await o<typeof import('../src/database/store')>()),
  readBases: async () => H.bases, bases: async () => H.bases, readBase: async (id: string) => H.bases.find(b => b.id === id) ?? null,
  saveBase: async () => { H.saved++; return 'ok'; }, onSaved: () => {}, mirror: async () => {} }));
vi.mock('../src/app/form', async o => ({ ...(await o<typeof import('../src/app/form')>()), askText: async () => 'Urgent' }));
import { mountDatabase } from '../src/workspaces/database';

const tick = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

describe('a new choice in a database cell', () => {
  it('is one change: one Undo takes back both the choice and the cell', async () => {
    const now = Date.now();
    H.bases = [{ id: 'b1', name: 'Tasks', created: now, updated: now, tables: [{ id: 't1', name: 'Tasks', views: [{ id: 'v1', name: 'Grid', kind: 'grid' }],
      fields: [{ id: 'fN', name: 'Name', type: 'text' }, { id: 'fS', name: 'Status', type: 'select', options: ['Open', 'Done'] }],
      rows: [{ id: 'r1', v: { fN: 'Write notes', fS: 'Open' } }] }] } as Base];
    const root = document.createElement('div'); document.body.appendChild(root);
    await mountDatabase(root); await tick();
    const cell = () => root.querySelector<HTMLElement>('[data-row="r1"] [data-cell="fS"]')!;
    expect(cell().textContent).toContain('Open');

    cell().click(); await tick();
    const sel = cell().querySelector('select')!;
    const neu = [...sel.options].find(o => o.value === '\u0000new')!;
    expect(neu).toBeTruthy();
    sel.value = neu.value; sel.dispatchEvent(new Event('change', { bubbles: true })); await tick(12);
    expect(cell().textContent).toContain('Urgent');

    (document.activeElement as HTMLElement | null)?.blur?.();
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })); await tick();
    /* one Undo: the cell is back to Open, and Urgent is no longer a choice */
    expect(cell().textContent).toContain('Open');
    cell().click(); await tick();
    expect([...cell().querySelector('select')!.options].map(o => o.textContent)).not.toContain('Urgent');
    root.remove();
  });

  it('the CSV/Excel import loads the database reader once', () => {
    const src = readFileSync('src/workspaces/database.ts', 'utf8');
    /* (the CSV/Excel branch, from where it loads the sheet reader; the SQLite branch has its own) */
    const at = src.indexOf("import('../office/sheet-io')", src.indexOf('export async function importFile'));
    const body = src.slice(at, at + src.slice(at).search(/\r?\n}\r?\n/));
    expect(body.match(/import\('\.\.\/database\/sqlite'\)/g)?.length).toBe(1);
  });
});
