// @vitest-environment happy-dom
// Settings, Privacy and data: every Clear clicked (answering yes); nothing with names, paths or content is left.
import { test, expect, vi } from 'vitest';
const H = vi.hoisted(() => ({ kept: [] as string[][] }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: { keep: string[] }) => { if (c === 'forget_opened') H.kept.push(a.keep); return null; } }));

// it loads Settings and every module a Clear button uses: on a busy PC that can pass the default 5 s
test('every store of names, paths or content can be cleared (PT-495, PT-496)', { timeout: 30_000 }, async () => {
  const seed: Record<string, string> = {
    'pdfbrick.recent.v1': JSON.stringify([{ name: 'Tax 2026.pdf', path: 'C:/Users/x/Tax 2026.pdf', at: 1 }]),
    'pdfbrick.pinned.v1': JSON.stringify([{ name: 'Medical.pdf', path: 'C:/Users/x/Medical.pdf' }]),
    'pdfbrick.lastpage': JSON.stringify({ 'Medical.pdf|3': [2, 1] }),
    'pdfbrick.logo': 'data:image/png;base64,AAAA',
    'pdfbrick.signature': 'sig', 'pdfbrick.workflows': '[]', 'pdfbrick.runlog': '[]', 'pdfbrick.terminal.history': '["cat secret"]', 'pdfbrick.terminal.home': '{}',
    'pdfbrick.terminal.mounts': JSON.stringify([{ name: 'work', path: 'C:/Users/x/Work' }]),
    'pdfbrick.files.shelf': JSON.stringify(['C:/Users/x/Tax 2026.pdf']), 'pdfbrick.files.lineage': JSON.stringify({ yes: [['C:/a.pdf', 'C:/b.pdf']], no: [] }),
    'pdfbrick.files.learned': JSON.stringify({ moved: { 'C:/a.pdf': 'invoice' }, words: {} }), 'pdfbrick.files.saved': JSON.stringify([{ name: 'Rent', q: 'rent' }]),
    'pdfbrick.recentFonts': '["Example Sans"]',
    'pdfbrick.collect.columns': JSON.stringify(['invoice number', 'vendor']),
    'pdfbrick.check.rules': JSON.stringify([{ k: 'contains', v: 'Confidential' }]),
  };
  for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
  (globalThis as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  /* no browser database here: every request ends at once (deleted, or not opened) */
  const request = (end: 'onsuccess' | 'onerror') => { const r: Record<string, unknown> = {}; setTimeout(() => (r[end] as (() => void) | undefined)?.()); return r; };
  (globalThis as Record<string, unknown>).indexedDB ??= { deleteDatabase: () => request('onsuccess'), open: () => request('onerror') };
  (globalThis as Record<string, unknown>).Worker =class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; };
  const el = document.createElement('div'); document.body.append(el);
  const S = await import('../src/workspaces/settings');
  S.mountSettings(el);
  const ids = [...el.querySelectorAll<HTMLElement>('[data-clear]')].map(b => b.dataset.clear!);
  expect(ids).toEqual(expect.arrayContaining(['recent', 'pinned', 'reader', 'bricks', 'logo', 'terminal', 'checkrules', 'collect', 'kept', 'yourfiles']));
  const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise(r => setTimeout(r, 25)); };
  const left = () => Object.keys(seed).filter(k => localStorage.getItem(k) !== null && localStorage.getItem(k) !== '[]');
  for (const id of ids) {
    el.querySelector<HTMLElement>(`[data-clear="${id}"]`)!.click();
    await until(() => !!document.querySelector('.dialog .primary'));
    [...document.querySelectorAll<HTMLButtonElement>('.dialog .primary')].pop()?.click();
    await until(() => !document.querySelector('.dialog .primary'));
  }
  await until(() => !left().length);
  expect(left()).toEqual([]);
  /* the app's own list of what it may open again goes with Recent, the pinned tabs and the library */
  await until(() => H.kept.length >= 3); expect(H.kept.length).toBeGreaterThanOrEqual(3); expect(H.kept.at(-1)).toEqual([]);
  // the Clear buttons load their modules on demand: let every load finish before the test's page is torn down
  await Promise.all([import('../src/draw/bricks'), import('../src/search/folders'), import('../src/reader/store'), import('../src/workflow/watch'), import('../src/core/recovery'), import('../src/app/native'), import('../src/search/extract')]);
  await new Promise(r => setTimeout(r, 300));
  delete (globalThis as Record<string, unknown>).__TAURI_INTERNALS__;
});
