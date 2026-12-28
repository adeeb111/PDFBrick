// @vitest-environment happy-dom
// History of a file in Your files: a kept copy opened from it (library/history.ts).
import { describe, it, expect, vi } from 'vitest';
const H = vi.hoisted(() => ({ opened: [] as string[], back: [] as string[], copies: [] as { id: string; path: string; at: number; size: number }[], damaged: '' }));
vi.mock('../src/search/folders', () => ({ filesWords: async () => new Map() }));
vi.mock('../src/app/actions', () => ({ openFiles: async (l: { name: string }[]) => { H.opened.push(...l.map(f => f.name)); }, wasPutBack: async (p: string) => { H.back.push(p); } }));
vi.mock('../src/app/form', () => ({ ask: async () => true }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string) => { if (cmd === 'kept_list' && H.damaged) throw H.damaged; return cmd === 'kept_list' ? H.copies : new ArrayBuffer(4); } }));
import { showHistory, keptName } from '../src/library/history';
import { nameProblem } from '../src/library/shelf';
import type { Filed } from '../src/library/files';

const at = new Date(2026, 11, 5, 9).getTime();
const filed = (name: string) => ({ e: { path: `C:\\d\\${name}`, name, size: 1, modified: at }, s: { cat: 'other', facts: {} }, when: at, doc: {} }) as unknown as Filed;

describe('a kept copy opened from History', () => {
  it('has a name a file can have, in every language of dates', () => {
    expect(keptName('Lease.v2.pdf', at)).toBe('Lease.v2 (2026-12-05).pdf');
    expect(keptName('Lease', at)).toBe('Lease (2026-12-05)');
    expect(nameProblem(keptName('Lease.pdf', at), '.pdf')).toBeNull();
  });
  it('opens once when clicked twice, and not at all when History was closed meanwhile', async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    H.copies = [{ id: '1-1.pdf', path: 'C:\\d\\a.pdf', at, size: 4 }];
    const f = filed('a.pdf');
    await showHistory(f, [f], () => undefined);
    expect(document.querySelector('.lg')!.textContent).not.toContain('from the list below');
    const open = () => document.querySelector<HTMLElement>('[data-lg="kopen"]')!;
    const b = open(); b.click(); b.click();
    await vi.waitFor(() => expect(H.opened).toEqual(['a (2026-12-05).pdf']));
    await showHistory(f, [f], () => undefined);
    open().click(); document.querySelector<HTMLElement>('[data-lg="x"]')!.click();
    await new Promise(r => setTimeout(r, 30));
    expect(H.opened).toHaveLength(1);
  });
  it('tells two kept in one minute apart by their seconds, and says to an open tab what was put back', async () => {
    H.copies = [at + 30_000, at + 5000, at - 600_000].map((a, i) => ({ id: `1-${i}.pdf`, path: 'C:\\d\\a.pdf', at: a, size: 4 }));
    const f = filed('a.pdf');
    await showHistory(f, [f], () => undefined);
    const rows = [...document.querySelectorAll('.lg:last-child [data-lg="kopen"]')].map(b => b.closest('li')!.querySelector('.lg-when')!.textContent!);
    expect(new Set(rows).size).toBe(3);
    expect(rows[0]).toMatch(/:30/); expect(rows[1]).toMatch(/:05/); expect(rows[2]).not.toMatch(/:\d\d:/);
    document.querySelector<HTMLElement>('[data-lg="kback"]')!.click();
    await vi.waitFor(() => expect(H.back).toEqual(['C:\\d\\a.pdf']));
  });
  it('a file saved over two thousand times opens its History at once', async () => {
    H.copies = Array.from({ length: 2000 }, (_, i) => ({ id: `2-${i}.pdf`, path: 'C:\\d\\a.pdf', at: at - i * 45_000, size: 4 }));
    const f = filed('a.pdf'), t0 = performance.now(); await showHistory(f, [f], () => undefined);
    expect(document.querySelectorAll('.lg:last-child [data-lg="kopen"]').length).toBeGreaterThanOrEqual(2000); expect(performance.now() - t0).toBeLessThan(5000);
  }, 60_000);
  it('says so when the list of copies cannot be read, never that there are none', async () => {
    H.damaged = 'the list of kept copies is damaged'; const f = filed('a.pdf');
    await showHistory(f, [f], () => undefined);
    const say = [...document.querySelectorAll('.lg')].pop()!.querySelector('[role="alert"]')!;
    expect(say.textContent).toContain('the list of kept copies is damaged');
    H.damaged = '';
  });
});
