// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { toggleMenu } from '../src/app/menu';

it('a menu goes by the arrows and closes with Esc, a click elsewhere, a choice and its own button', () => {
  document.body.innerHTML = '<button id="b" aria-expanded="false"></button><div id="m" hidden><button role="menuitem">1</button><button role="menuitem">2</button></div><p id="p"></p>';
  const b = document.getElementById('b')!, m = document.getElementById('m')!, key = (k: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  toggleMenu(b, m);
  expect([m.hidden, b.getAttribute('aria-expanded'), document.activeElement!.textContent]).toEqual([false, 'true', '1']);
  key('ArrowDown'); expect(document.activeElement!.textContent).toBe('2');
  key('ArrowDown'); expect(document.activeElement!.textContent).toBe('1');
  key('End'); expect(document.activeElement!.textContent).toBe('2');
  key('Escape'); expect([m.hidden, document.activeElement]).toEqual([true, b]);
  toggleMenu(b, m); document.getElementById('p')!.dispatchEvent(new Event('pointerdown', { bubbles: true })); expect(m.hidden).toBe(true);
  toggleMenu(b, m); (m.firstElementChild as HTMLElement).click(); expect(m.hidden).toBe(true);
  toggleMenu(b, m); toggleMenu(b, m); expect([m.hidden, b.getAttribute('aria-expanded')]).toEqual([true, 'false']);
});
