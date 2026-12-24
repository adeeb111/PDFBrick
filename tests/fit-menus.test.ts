// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { fitMenus } from '../src/app/fit-menus';

const menu = (top: number, height: number) => {
  document.body.innerHTML = '<div class="menu" style="position:fixed"></div>';
  const m = document.querySelector<HTMLElement>('.menu')!; m.style.top = `${top}px`;
  m.getBoundingClientRect = () => { const y = parseFloat(m.style.top), h = Math.min(height, parseFloat(m.style.maxHeight) || height); return { top: y, bottom: y + h, height: h, left: 0, right: 200, width: 200, x: 0, y, toJSON() {} } as DOMRect; };
  return m;
};
describe('menus stay in the window', () => {
  it('a long one scrolls instead of running off the bottom', () => {
    const m = menu(148, 900); fitMenus();
    expect(m.getBoundingClientRect().bottom).toBeLessThanOrEqual(innerHeight); expect(m.style.overflowY).toBe('auto');
  });
  it('one that fits is left alone', () => { const m = menu(100, 200); fitMenus(); expect(m.style.maxHeight).toBe(''); });
  it('one opened at the very bottom moves up', () => {
    const m = menu(innerHeight - 40, 300); fitMenus();
    expect(m.getBoundingClientRect().bottom).toBeLessThanOrEqual(innerHeight); expect(m.getBoundingClientRect().height).toBeGreaterThan(200);
  });
});
