// @vitest-environment happy-dom
// In a browser, Save on a Write document gives the Word file it was opened from (or a new one), never a PDF, and the
// tab is saved after it; a PDF the person opened is still saved as a PDF.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const got = vi.hoisted(() => [] as { name: string; start: string }[]);
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: () => undefined, download: (name: string, b: Uint8Array) => { got.push({ name, start: String.fromCharCode(...b.subarray(0, 2)) }); } }));
/* (no page to lay text out on here: the layout itself is checked in a browser) */
vi.mock('../src/draw/commit', () => ({ flattenOnSave: new Map(), wasFlattened: () => false, commitDrawings: async () => true }));
import { PDFDocument } from 'pdf-lib';
import { controller, state } from '../src/app/state';
import { drawings } from '../src/draw/store';
import { flowFrame } from '../src/office/flow';
import { openFiles, saveActive } from '../src/app/actions';

describe('Save in the browser', () => {
  it('a Word document is saved as Word and then counts as saved', async () => {
    const { newDocument } = await import('../src/office/newfile');
    await newDocument(undefined, '<p>Hello</p>', 'Letter.pdf');
    const id = state.activeDoc!;
    drawings.change(id, 0, p => { flowFrame(p)!.html = '<p>Hello again</p>'; });
    expect(drawings.isDirty(id)).toBe(true);
    expect(await saveActive()).toBe(true);
    expect(got).toEqual([{ name: 'Letter.docx', start: 'PK' }]);
    expect(drawings.isDirty(id) || controller.isDirty(id)).toBe(false);
  }, 60_000);
  it('a PDF is saved as a PDF', async () => {
    got.length = 0;
    const d = await PDFDocument.create(); d.addPage([200, 200]);
    await openFiles([{ name: 'a.pdf', bytes: await d.save() }]);
    expect(await saveActive()).toBe(true);
    expect(got).toEqual([{ name: 'a.pdf', start: '%P' }]);
  }, 60_000);
});
