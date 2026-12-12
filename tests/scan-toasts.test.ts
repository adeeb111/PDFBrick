// @vitest-environment happy-dom
// Scan on a phone: its toolbar wraps onto several rows, and messages sat on it for a few seconds (web test, 12
// December). While Scan is open, messages sit just above its toolbar, however tall it is.
import { it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
(globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} };

vi.mock('../src/scan/detect', () => ({ findPage: () => null }));
vi.mock('../src/app/form', () => ({ ask: async () => true }));

it('sets the toolbar height for the messages while open, and clears it on close', async () => {
  (globalThis as Record<string, unknown>).createImageBitmap = async () => ({ width: 100, height: 140, close() {} });
  const noop = new Proxy({}, { get: () => () => undefined });
  HTMLCanvasElement.prototype.getContext = (() => noop) as never;
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return (this as HTMLElement).classList.contains('sc-bar') ? 132 : 0; } });
  const { openScanner } = await import('../src/phone/scan');
  await openScanner([new Blob([new Uint8Array(4)], { type: 'image/jpeg' })]);
  expect(document.querySelector('.scanapp')).not.toBeNull();
  expect(document.body.style.getPropertyValue('--scan-bar')).toBe('132px');
  document.querySelector<HTMLElement>('[data-a="close"]')!.click();
  await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
  expect(document.querySelector('.scanapp')).toBeNull();
  expect(document.body.style.getPropertyValue('--scan-bar')).toBe('');
});

it('the messages are placed by that height, on a phone and on a PC', () => {
  const mobile = readFileSync('src/mobile/mobile.css', 'utf8'), ws = readFileSync('src/ui/workspaces.css', 'utf8');
  expect(mobile).toMatch(/body\.mobile:has\(> \.scanapp\) \.toasts \{ bottom: calc\(var\(--scan-bar/);
  expect(ws).toMatch(/body:has\(> \.scanapp\) \.toasts \{ bottom: calc\(var\(--scan-bar/);
});
