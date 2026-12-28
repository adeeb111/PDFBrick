// @vitest-environment happy-dom
// The language changed while a sheet is open (src/i18n/relabel.ts): its ribbon says it in the new one, its cells stand
// under their own column letters, and what is in it stays.
import { afterEach, expect, it } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import { speaking } from '../src/i18n/relabel';
import { t } from '../src/i18n/say';

const change = async (l: 'en' | 'ar' | 'fr') => { await setLang(l); document.dispatchEvent(new Event('pdfbrick-lang')); };
afterEach(async () => { await change('en'); document.body.innerHTML = ''; });

it('words follow the language; a word the window changed itself, and what is typed, stay', async () => {
  const el = document.createElement('div'); let drawn = 0; document.body.append(el);
  speaking(el, () => `<button title="${t('Close')}">${t('Save')}</button><b>${t('Copy')}</b><input placeholder="${t('Find')}">`, () => { drawn++; });
  const [button, b, input] = [el.querySelector('button')!, el.querySelector('b')!, el.querySelector('input')!];
  input.value = 'typed'; b.textContent = '3 files';
  await change('fr');
  expect([button.textContent, button.title, b.textContent, input.value, drawn]).toEqual(['Enregistrer', 'Fermer', '3 files', 'typed', 1]);
  expect(el.querySelector('button')).toBe(button);
  await change('ar'); expect(button.textContent).toBe(t('Save')); expect(button.textContent).not.toBe('Enregistrer');
  el.remove(); await change('en'); expect(drawn).toBe(2);
});

it('an open sheet turns round with the language', async () => {
  const { openSheet } = await import('../src/office/sheet');
  openSheet({ name: 'a.csv', bytes: new TextEncoder().encode('Name,Qty\nA,1') }); await new Promise(r => setTimeout(r, 50));
  const el = document.querySelector<HTMLElement>('.sheetapp')!, tab = el.querySelector<HTMLElement>('[data-stab-go="home"]')!;
  const cell = () => el.querySelector<HTMLElement>('.cell')!.style;
  expect([tab.textContent, cell().left !== '', cell().right]).toEqual(['Home', true, '']);
  await change('ar');
  expect([tab.textContent, cell().right !== '', cell().left]).toEqual([t('Home'), true, '']);
  await change('en');
  expect([tab.textContent, cell().left !== '', cell().right]).toEqual(['Home', true, '']);
});
