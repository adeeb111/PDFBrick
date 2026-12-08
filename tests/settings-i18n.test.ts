// @vitest-environment happy-dom
// Settings in another language: OCR language names, the words in the shortcut keys and each Clear question are in the
// chosen language (UI-019, UI-022); in English they read as before.
import { test, expect, afterAll } from 'vitest';
import { useTable } from '../src/i18n/i18n';

afterAll(() => useTable('en', {}));

const chips = (el: HTMLElement) => [...el.querySelectorAll('.langs .chip')].map(c => c.textContent);
const keys = (el: HTMLElement) => [...el.querySelectorAll('table.keys kbd')].map(k => k.textContent);

test('OCR names, shortcut words and Clear questions follow the language (UI-019, UI-022)', { timeout: 30_000 }, async () => {
  (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; };
  const el = document.createElement('div'); document.body.append(el);
  const S = await import('../src/workspaces/settings');
  useTable('en', {});
  S.mountSettings(el);
  expect(chips(el)).toContain('Chinese (Simplified)');
  expect(keys(el)).toEqual(expect.arrayContaining(['Ctrl+Y or Ctrl+Shift+Z', 'Hold Space', 'Arrow keys', 'Ctrl+= and Ctrl+−', 'Ctrl+O']));

  useTable('fr', { 'Hold {key}': 'Maintenir {key}', 'Arrow keys': 'Touches fléchées', '{a} or {b}': '{a} ou {b}', '{a} and {b}': '{a} et {b}', 'Clear the recent files?': 'Effacer les fichiers récents ?' });
  S.renderSettings();
  expect(chips(el)).toContain('Espagnol');
  expect(chips(el)).not.toContain('Spanish');
  expect(keys(el)).toEqual(expect.arrayContaining(['Ctrl+Y ou Ctrl+Shift+Z', 'Maintenir Space', 'Touches fléchées', 'Ctrl+= et Ctrl+−', 'Ctrl+O']));

  el.querySelector<HTMLElement>('[data-clear="recent"]')!.click();
  for (let i = 0; i < 100 && !document.querySelector('.dialog'); i++) await new Promise(r => setTimeout(r, 20));
  expect(document.querySelector('.dialog')?.textContent).toContain('Effacer les fichiers récents ?');
});
