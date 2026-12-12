// @vitest-environment happy-dom
// In the browser, Learn PDFBrick leaves out the lesson about files in a shared folder: who else has a file open and
// crossed saves are seen by the desktop app only (web test, 12 December).
import { it, expect, afterEach } from 'vitest';
(globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} };

const tries = () => [...document.querySelectorAll<HTMLElement>('[data-try]')].map(b => b.dataset.try);
afterEach(() => { document.body.innerHTML = ''; delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__; });

it('the browser build lists no shared-folder lesson, in the list or in search', async () => {
  const { openLessons, lessonsHere } = await import('../src/onboard/lessons');
  openLessons();
  expect(tries()).not.toContain('cloud');
  expect(tries()).toContain('open');
  expect(lessonsHere().some(l => l.id === 'cloud')).toBe(false);
});

it('the desktop app lists it', async () => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  const { openLessons } = await import('../src/onboard/lessons');
  openLessons();
  expect(tries()).toContain('cloud');
});
