// @vitest-environment happy-dom
// A pop-up menu opened while another is open replaces it whole: the old menu's outside-click listener goes with it,
// so the next click does not run it (moving focus back to the old menu's button, or settling the old choice late).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });

/* the pointerdown listeners on the page now (document and window), counted as they are added and removed */
const live = new Set<unknown>();
const watched = [document, window] as EventTarget[];
const originals = watched.map(target => [target.addEventListener, target.removeEventListener] as const);
beforeEach(() => {
  live.clear();
  for (const [k, target] of watched.entries()) {
    const add = originals[k][0].bind(target), remove = originals[k][1].bind(target);
    target.addEventListener = (type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions) => { if (type === 'pointerdown') live.add(fn); add(type, fn, o); };
    target.removeEventListener = (type: string, fn: EventListenerOrEventListenerObject | null, o?: boolean | EventListenerOptions) => { if (type === 'pointerdown') live.delete(fn); remove(type, fn, o); };
  }
  document.body.innerHTML = '<div id="p"><button id="a1">1</button><button id="a2">2</button></div>';
});
afterEach(() => {
  for (const [k, target] of watched.entries()) [target.addEventListener, target.removeEventListener] = originals[k];
  document.body.innerHTML = '';
});
const el = (id: string) => document.getElementById(id) as HTMLElement;
const press = (target: Element) => target.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));

describe('a menu opened over another', () => {
  it('Fusion: one listener stays, and a press in the new menu leaves focus off the old button', async () => {
    const { valueMenu } = await import('../src/workspaces/fusion');
    valueMenu(el('a1'), 0, 0, '12');
    valueMenu(el('a2'), 0, 1, '34');
    expect(document.querySelectorAll('.fumenu').length).toBe(1);
    expect(live.size).toBe(1);
    press(document.querySelector('.fumenu button:not(:disabled)')!);
    expect(document.activeElement).not.toBe(el('a1'));
    press(document.body);
    expect(live.size).toBe(0);
  });
  it('Sketch check: the replaced choice is settled as dismissed at once, and one listener stays', async () => {
    const { pickPhone } = await import('../src/workspaces/sketch-check');
    const c = { pageCount: 3, index: 0, sheetName: (i: number) => `Page ${i + 1}` } as never;
    let first: unknown = 'pending';
    void pickPhone(c, el('a1')).then(v => { first = v; });
    const second = pickPhone(c, el('a2'));
    await Promise.resolve();
    expect(first).toBeUndefined();
    expect(document.querySelectorAll('.skphone').length).toBe(1);
    expect(live.size).toBe(1);
    (document.querySelector('.skphone [data-ph="none"]') as HTMLElement).click();
    expect(await second).toBeNull();
    expect(live.size).toBe(0);
  });
  it('New menu, Save as and the like (one .newmenu at a time): one listener stays', async () => {
    const { newMenu } = await import('../src/office/newfile');
    const { saveAsMenu } = await import('../src/workspaces/home');
    newMenu(el('a1'));
    saveAsMenu(el('a2'));
    newMenu(el('a1'));
    expect(document.querySelectorAll('.newmenu').length).toBe(1);
    expect(live.size).toBe(1);
  });
});
