// @vitest-environment happy-dom
// The page of Your files (library/files.ts): what stays as it is when the index changes under it, and where the keyboard goes.
import { describe, it, expect, vi, beforeEach } from 'vitest';
const H = vi.hoisted(() => ({ list: [] as Record<string, unknown>[], changed: null as null | (() => void), asked: 0, words: ((_p: string) => '') as (p: string) => string, slow: 0 }));
vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
vi.mock('../src/app/native', () => ({ isTauri: () => true }));
vi.mock('../src/app/actions', () => ({ pathOf: () => undefined }));
vi.mock('../src/search/folders', () => ({
  onIndexChange: (f: () => void) => { H.changed = f; return () => undefined; }, indexFolders: async () => ({ folders: ['C:\\d'], when: 1 }),
  summarizeWith: () => undefined, fillSums: async () => 0, indexed: async () => { H.asked++; return H.list; }, refreshIfDue: async () => undefined, fillMarks: async () => 0,
  ocrOn: () => false, cloudOn: () => false, recheckEvery: () => '3days', filesWords: async (ps: string[]) => { const w = H.words; if (H.slow) await new Promise(r => setTimeout(r, H.slow)); return new Map(ps.map(p => [p, { units: [{ text: w(p) }] }])); },
  wordsFrom: async (w: string) => [w], filesWith: async () => H.list.map(l => ({ l })), wordsOfFile: async () => [],
}));
import { showFiles } from '../src/library/files';

const file = (name: string, modified: number) => ({ path: `C:\\d\\${name}`, name, folder: 'C:\\d', size: modified, modified, fp: name });
const wait = (ms = 120) => new Promise(r => setTimeout(r, ms));
const key = (k: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
let el: HTMLElement;
beforeEach(async () => {
  document.body.innerHTML = '<div id="app"></div>'; el = document.querySelector('#app')!;
  H.list = [file('b.txt', 2), file('a.txt', 1)];
  await showFiles(el, () => undefined); await wait();
});

describe('Your files when the index changes', () => {
  it('draws once for many changes in a row, and leaves a search being typed alone', async () => {
    const q = el.querySelector<HTMLInputElement>('[data-yfq]')!; q.focus();
    H.asked = 0;
    for (let i = 0; i < 50; i++) H.changed!();
    await wait();
    expect(H.asked).toBe(1);
    expect(document.activeElement).toBe(q);
  });
  it('keeps the focus on the same button of the same file, wherever it is now', async () => {
    el.querySelector<HTMLElement>('[data-yftile="1"] [data-yfmore]')!.focus();
    H.list = [file('c.txt', 3), ...H.list];
    H.changed!(); await wait();
    const now = document.activeElement as HTMLElement;
    expect(now.dataset.yfmore).toBe('2');
    expect(now.closest('.yftile')!.querySelector('b')!.textContent).toBe('a.txt');
  });
  it('Escape closes the ⋯ menu first, back to its button, and leaves the files picked', async () => {
    el.querySelector<HTMLElement>('[data-yfsel="0"]')!.click(); await wait(20);
    const more = el.querySelector<HTMLElement>('[data-yfmore="1"]')!; more.click(); await wait(20);
    expect(el.querySelector('.yfmenu')!.contains(document.activeElement)).toBe(true);
    key('Escape'); await wait(20);
    expect(el.querySelector('.yfmenu')).toBeNull();
    expect(document.activeElement).toBe(more);
    expect(el.querySelector<HTMLElement>('.yfselbar')!.hidden).toBe(false);
    key('Escape'); await wait(60);
  });
});

describe('a search that finds more than it shows', () => {
  it('says so, and offers to pick only the ones shown', async () => {
    H.list = Array.from({ length: 700 }, (_, i) => file(`f${i}.txt`, 1000 - i));
    H.words = () => 'the harbour plan';
    const q = el.querySelector<HTMLInputElement>('[data-yfq]')!; q.value = 'harbour'; q.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => expect(el.querySelector('.yfcover')!.textContent).toContain('Only the first 300 matches'), { timeout: 3000 });
    el.querySelector<HTMLElement>('[data-yfsel="0"]')!.click(); await wait(20);
    expect(el.querySelector('[data-yfsa="all"]')!.textContent).toBe('Pick the 300 shown');
    q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => expect(el.querySelector('[data-yfsa="all"]')!.textContent).toBe('Pick all 700'), { timeout: 3000 });
  });
  it('drops one that ends after a newer one began', async () => {
    H.list = [file('one.txt', 1), file('two.txt', 2)];
    H.words = p => (/one/.test(p) ? 'harbour' : 'budget');
    const q = el.querySelector<HTMLInputElement>('[data-yfq]')!, type = (v: string) => { q.value = v; q.dispatchEvent(new Event('input', { bubbles: true })); };
    H.slow = 500; type('harbour'); await wait(250);
    H.slow = 0; type('budget'); await wait(700);
    expect([...el.querySelectorAll('.yftile b')].map(x => x.textContent)).toEqual(['two.txt']);
    type(''); await wait(250);
  });
});

describe('Rename', () => {
  it('typing a new name ticks its row; the old name back unticks it', async () => {
    el.querySelector<HTMLElement>('[data-yfsel="0"]')!.click(); await wait(20);
    el.querySelector<HTMLElement>('[data-yfsa="rename"]')!.click(); await vi.waitFor(() => expect(document.querySelector('.yfren')).not.toBeNull(), 15_000);
    const input = document.querySelector<HTMLInputElement>('.yfren [data-n="0"]')!, box = document.querySelector<HTMLInputElement>('.yfren [data-k="0"]')!, go = document.querySelector<HTMLButtonElement>('.yfren [data-go]')!;
    const type = (v: string) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); };
    expect([box.checked, go.disabled]).toEqual([false, true]);
    type('plan.txt'); expect([box.checked, go.disabled, go.textContent]).toEqual([true, false, 'Rename 1 file']);
    type('b.txt'); expect([box.checked, go.disabled]).toEqual([false, true]);
    /* (a row unticked by hand after typing stays so until something is typed again) */
    type('plan.txt'); box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true })); expect(go.disabled).toBe(true);
  });
});
