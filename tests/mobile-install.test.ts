// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';
vi.mock('../src/app/state', () => ({ state: {}, renderer: {}, refresh: () => {}, controller: { on: () => {} }, onRefresh: () => {} }));
const { showInstall, saveOffer, putAwayOffer } = await import('../src/mobile/install');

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

describe('Save as an app: the steps by hand for each browser', () => {
  const ua = (agent: string, touch = 0) => { vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent); vi.spyOn(navigator, 'maxTouchPoints', 'get').mockReturnValue(touch); };
  const shown = () => { document.body.innerHTML = ''; (window as unknown as W).__install = undefined; showInstall(); return document.querySelector('.mb-steps')?.textContent ?? ''; };
  const SAFARI = 'Version/17.0 Mobile/15E148 Safari/604.1';
  it('iPhone Safari: Share at the bottom', () => { ua(`Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${SAFARI}`, 5); expect(shown()).toMatch(/Share at the bottom of Safari/); });
  it('iPhone Safari 26 and later: Share is behind the three dots, each step with its picture', () => {
    ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1', 5); shown();
    const li = [...document.querySelectorAll('.mb-pics li')].map(x => x.textContent ?? '');
    expect(li).toHaveLength(4); expect(li[0]).toMatch(/three dots/); expect(li[2]).toMatch(/Add to Home Screen/);
    expect(document.body.textContent).toMatch(/starts empty/);
  });
  it('Home offers it on a phone only, until it is put away', () => {
    localStorage.clear(); ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Version/26.2 Mobile/15E148 Safari/604.1', 5); expect(saveOffer()).toBe('Save to my iPhone');
    ua('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140', 0); expect(saveOffer()).toBe('');
    ua('Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile', 5); expect(saveOffer()).toBe('Save to my phone'); putAwayOffer(); expect(saveOffer()).toBe(''); localStorage.clear();
  });
  it('iPad Safari (it says Macintosh, with touch): Share at the top', () => { ua(`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ${SAFARI}`, 5); expect(shown()).toMatch(/Share at the top of Safari/); });
  it('another browser on an iPhone (Chrome, Firefox, Edge): the browser’s own Share', () => {
    for (const b of ['CriOS/120.0 Mobile/15E148 Safari/604.1', 'FxiOS/120.0 Mobile/15E148 Safari/605.1.15', 'EdgiOS/120.0 Mobile/15E148 Safari/605.1.15']) {
      ua(`Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${b}`, 5);
      expect(shown()).toMatch(/browser's Share button/);
    }
  });
  it('every iPhone and iPad way ends with Add to Home Screen; a Mac with Safari uses Add to Dock', () => {
    ua(`Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${SAFARI}`, 5); expect(shown()).toMatch(/Add to Home Screen/);
    ua('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', 0); expect(shown()).toMatch(/Add to Dock/);
  });
});
