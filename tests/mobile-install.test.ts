// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: { on: () => {} }, onRefresh: () => {} }));
const { showInstall } = await import('../src/mobile/install');

const tick = () => new Promise(r => setTimeout(r, 0));
type W = { __install?: unknown };

describe('Save as an app on a phone', () => {
  beforeEach(() => { document.body.innerHTML = ''; (window as unknown as W).__install = undefined; });

  it('a prompt the browser refuses does not throw: the sheet comes back with the steps by hand', async () => {
    let asked = 0;
    (window as unknown as W).__install = Object.assign(new Event('beforeinstallprompt'), {
      prompt: () => { asked++; return Promise.reject(new Error('InvalidStateError')); },
      userChoice: new Promise(() => {}),
    });
    showInstall();
    const go = document.querySelector<HTMLButtonElement>('[data-k="go"]')!;
    go.click(); go.click();
    await tick(); await tick();
    expect(asked).toBe(1);
    expect(document.querySelectorAll('.mb-sheetwrap').length).toBe(1);
    expect(document.querySelector('[data-k="go"]')).toBeNull();
    expect(document.querySelector('.mb-steps')).not.toBeNull();
  });

  it('Escape closes the sheet, and focus starts inside it', () => {
    showInstall();
    const s = document.querySelector<HTMLElement>('.mb-sheet')!;
    expect(document.activeElement).toBe(s);
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.mb-sheetwrap')).toBeNull();
  });
});
