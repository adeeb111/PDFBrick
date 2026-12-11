// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { openScreenshotStudio } from '../src/capture/studio';

const ctx = new Proxy({}, { get: () => () => undefined });
let blobFails = false;
class FakeOffscreen { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return ctx; } async convertToBlob() { if (blobFails) throw new Error('out of memory'); return new Blob([new Uint8Array(4)]); } }
const bitmap = () => ({ width: 100, height: 80, close: vi.fn() });
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));

async function paste() {
  const e = new Event('paste', { bubbles: true, cancelable: true });
  const file = new File([new Uint8Array(4)], 'a.png', { type: 'image/png' });
  Object.defineProperty(e, 'clipboardData', { value: { items: [{ type: 'image/png', getAsFile: () => file }] } });
  document.body.dispatchEvent(e);
  await tick();
}
const esc = (target: Element) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
const studio = () => document.querySelector('.capdlg');

beforeEach(() => {
  blobFails = false;
  document.body.innerHTML = '';
  vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap()));
  vi.stubGlobal('OffscreenCanvas', FakeOffscreen);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx as never);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Screenshot Studio', () => {
  it('Esc in the caption leaves the caption, and Esc with screenshots asks before throwing them away (H5-4)', async () => {
    await openScreenshotStudio();
    await paste();
    const cap = document.querySelector<HTMLInputElement>('[data-caption]')!;
    cap.focus(); esc(cap); await tick();
    expect(studio()).not.toBeNull();
    esc(document.body); await tick();
    expect(studio()).not.toBeNull();
    expect(document.querySelectorAll('.dialog-wrap').length).toBe(2);
  });
  it('Esc while a screenshot is being taken does nothing (H5-4)', async () => {
    await openScreenshotStudio();
    (studio()!.parentElement as HTMLElement).hidden = true;
    esc(document.body); await tick();
    expect(studio()).not.toBeNull();
  });
  it('Remove can be undone (H5-20)', async () => {
    await openScreenshotStudio();
    await paste();
    document.querySelector<HTMLElement>('[data-del]')!.click(); await tick();
    expect(document.querySelectorAll('.captray [data-i]').length).toBe(0);
    const undo = [...document.querySelectorAll<HTMLButtonElement>('.toast-act')].find(b => b.textContent === 'Undo')!;
    undo.click();
    expect(document.querySelectorAll('.captray [data-i]').length).toBe(1);
  });
  it('a failed save says why (H5-21)', async () => {
    await openScreenshotStudio();
    await paste();
    blobFails = true;
    document.querySelector<HTMLElement>('[data-png]')!.click(); await tick(10);
    expect([...document.querySelectorAll('.toast.bad')].some(x => x.textContent?.includes('out of memory'))).toBe(true);
  });
  it('the tray button clicked keeps the focus (H5-25)', async () => {
    await openScreenshotStudio();
    await paste(); await paste();
    document.querySelector<HTMLElement>('.captray [data-i="0"]')!.click(); await tick();
    expect(document.activeElement?.getAttribute('data-i')).toBe('0');
  });
  it('the region picker is a dialog and keeps keys from the app behind it (H5-13)', async () => {
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getDisplayMedia: async () => ({ getTracks: () => [{ stop() { /* stopped */ } }] }) } });
    vi.spyOn(HTMLMediaElement.prototype, 'srcObject', 'set').mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => undefined);
    let reached = false;
    const behind = (e: KeyboardEvent) => { if (!e.defaultPrevented) reached = true; };
    window.addEventListener('keydown', behind);
    await openScreenshotStudio();
    document.querySelector<HTMLElement>('[data-take]')!.click();
    for (let k = 0; k < 20 && !document.querySelector('.capregion'); k++) await tick(50);
    const pick = document.querySelector<HTMLElement>('.capregion')!;
    expect(pick.getAttribute('role')).toBe('dialog');
    expect(pick.getAttribute('aria-modal')).toBe('true');
    pick.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(reached).toBe(false);
    esc(pick); await tick();
    window.removeEventListener('keydown', behind);
  });
});
