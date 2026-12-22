// @vitest-environment happy-dom
// In the browser: a Word file opened, changed and saved with Ctrl+S is a Word file again, not a PDF.
import { expect, it, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ kept: [] as string[], pdfs: [] as string[] }));
vi.mock('../src/core/recovery', () => ({ MAX_RECOVERY_BYTES: 1e8, recovery: { put: async () => true, remove: async () => {}, list: async () => [], get: async () => null, clear: async () => {}, erase: async () => {} } }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: () => {}, download: (n: string) => { H.pdfs.push(n); } }));
vi.mock('../src/app/native', async orig => ({ ...(await orig<typeof import('../src/app/native')>()), isTauri: () => false, keepFile: async (n: string) => { H.kept.push(n); return 'download'; } }));
import { saveActive } from '../src/app/actions';
import { controller, state } from '../src/app/state';
import { drawings } from '../src/draw/store';
import { openOffice } from '../src/office/newfile';
import { htmlToDocx } from '../src/office/docx-io';

/* happy-dom has no font loading: laying out a Write document waits on it */
(document as unknown as { fonts?: unknown }).fonts ??= { ready: Promise.resolve(), load: async () => [], check: () => true, add() {}, addEventListener() {}, [Symbol.iterator]: function* () {} };
it('Ctrl+S gives the .docx, and the tab counts as saved', async () => {
  const bytes = htmlToDocx('<p>Dear Sam,</p>', { w: 612, h: 792, margin: 72 } as never, 'Letter');
  expect(await openOffice({ name: 'Letter.docx', bytes })).toBe(true);
  const id = state.activeDoc!;
  drawings.change(id, 0, p => { p.frames[0].html = '<p>Dear Sam, again.</p>'; });
  expect(await saveActive()).toBe(true);
  expect(H.kept).toEqual(['Letter.docx']);
  expect(H.pdfs).toEqual([]);
  expect(drawings.isDirty(id) || controller.isDirty(id)).toBe(false);
});
