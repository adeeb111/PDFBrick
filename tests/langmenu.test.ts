// @vitest-environment happy-dom
// The language menu at the top of the window: the chip names the language shown, the menu lists Automatic and every
// language in its own name with the chosen one ticked, keys move through it, and a pick changes the app's language and
// the saved setting (the same one Settings ▸ Language uses).
import { test, expect, afterAll } from 'vitest';
import { setLang, currentLang } from '../src/i18n/i18n';

afterAll(() => setLang('en'));

test('top language menu: chip, items, keys and a pick', { timeout: 30_000 }, async () => {
  (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; };
  const { state } = await import('../src/app/state');
  const M = await import('../src/app/langmenu');
  await setLang('en');
  state.prefs = { ...state.prefs, lang: 'auto' };
  const app = document.createElement('div');
  app.innerHTML = '<div class="menuwrap langwrap"><button class="langchip" aria-haspopup="menu" aria-expanded="false"></button><div class="menu langmenu" role="menu" hidden></div></div><p class="outside">x</p>';
  document.body.append(app);
  const chip = app.querySelector<HTMLElement>('.langchip')!, menu = app.querySelector<HTMLElement>('.langmenu')!;

  M.langChip(app);
  expect(chip.querySelector('b')!.textContent).toBe('English');
  expect(chip.getAttribute('aria-label')).toBe('Language: English');

  M.toggleLangMenu(app);
  expect(menu.hidden).toBe(false);
  expect(chip.getAttribute('aria-expanded')).toBe('true');
  const items = [...menu.querySelectorAll<HTMLElement>('[data-lang-pick]')];
  expect(items.map(b => b.dataset.langPick)).toEqual(['auto', 'en', 'fr', 'es', 'ar', 'bn', 'zh']);
  expect(items.map(b => b.querySelector('b')!.textContent)).toEqual(['Automatic', 'English', 'Français', 'Español', 'العربية', 'বাংলা', '简体中文']);
  expect(menu.querySelectorAll('[aria-checked="true"]').length).toBe(1);
  expect(menu.querySelector('[aria-checked="true"]')!.getAttribute('data-lang-pick')).toBe('auto');
  expect(document.activeElement).toBe(items[0]);

  menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(document.activeElement).toBe(items[1]);
  menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  expect(document.activeElement).toBe(items[6]);
  menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(menu.hidden).toBe(true);
  expect(document.activeElement).toBe(chip);

  /* a click outside closes it */
  M.toggleLangMenu(app);
  app.querySelector('.outside')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(menu.hidden).toBe(true);

  let told = 0; const on = () => { told++; };
  document.addEventListener('pdfbrick-lang', on);
  await M.chooseLangFromMenu(app, 'fr');
  document.removeEventListener('pdfbrick-lang', on);
  expect(state.prefs.lang).toBe('fr');
  expect(currentLang()).toBe('fr');
  expect(told).toBe(1);
  expect(chip.querySelector('b')!.textContent).toBe('Français');

  /* picking what is already chosen changes nothing */
  await M.chooseLangFromMenu(app, 'fr');
  expect(told).toBe(1);
});
