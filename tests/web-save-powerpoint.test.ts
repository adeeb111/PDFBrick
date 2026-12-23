// @vitest-environment happy-dom
// In a browser, Save on a deck gives the PowerPoint file it was opened from (or a new one), never a PDF, and the tab is
// saved after it. What was changed is in the file. A PDF that holds a deck's slides is still saved as a PDF.
import { expect, it, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({ got: [] as { name: string; bytes: Uint8Array }[], said: [] as string[], laid: [] as boolean[] }));
vi.mock('../src/core/recovery', () => ({ MAX_RECOVERY_BYTES: 1e8, recovery: { put: async () => true, remove: async () => {}, list: async () => [], get: async () => null, clear: async () => {}, erase: async () => {} } }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: (s: string) => { H.said.push(s); }, download: (name: string, bytes: Uint8Array) => { H.got.push({ name, bytes }); } }));
vi.mock('../src/draw/commit', () => ({ flattenOnSave: new Map(), wasFlattened: () => false, commitDrawings: async (id: string) => { H.laid.push((await import('../src/draw/store')).drawings.isDirty(id)); return true; } }));
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { controller, state, renderer } from '../src/app/state';
import { drawings } from '../src/draw/store';
import { openFiles, saveActive } from '../src/app/actions';
import { newPresentation, openOffice } from '../src/office/newfile';

/* (every page is white here: the slides have no PDF content behind them) */
renderer.withDoc = (async (_b: Uint8Array, fn: (e: unknown, d: unknown) => unknown) => fn({}, { pages: [{ size: { width: 960, height: 540 } }] })) as never;
renderer.pixels = (async () => ({ width: 1, height: 1, data: new Uint8ClampedArray([255, 255, 255, 255]) })) as never;
const words = (b: Uint8Array) => Object.entries(unzipSync(b)).filter(([n]) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).map(([, x]) => strFromU8(x)).join('');
const write = (id: string, s: string) => drawings.change(id, 0, p => { p.frames[0].html = `<p>${s}</p>`; });

it('a new deck, then the same one opened again from its file', async () => {
  await newPresentation(undefined, undefined, 'Plan.pdf');
  const id = state.activeDoc!;
  write(id, 'First words');
  expect(await saveActive()).toBe(true);
  expect(H.got.map(g => g.name)).toEqual(['Plan.pptx']);
  expect(words(H.got[0].bytes)).toContain('First words');
  /* the slides are put into the pages before the save marks them saved: Read, Print and Save as PDF showed the old deck */
  expect(H.laid).toEqual([true]);
  expect(H.said.at(-1)).toBe('PowerPoint file saved to your downloads.');
  expect(drawings.isDirty(id) || controller.isDirty(id)).toBe(false);

  expect(await openOffice({ name: 'Plan.pptx', bytes: H.got[0].bytes })).toBe(true);
  const again = state.activeDoc!;
  expect(again).not.toBe(id);
  write(again, 'Second words');
  expect(await saveActive()).toBe(true);
  expect(H.got[1].name).toBe('Plan.pptx');
  expect(words(H.got[1].bytes)).toContain('Second words');
  expect(drawings.isDirty(again) || controller.isDirty(again)).toBe(false);
}, 60_000);
it('slides inside a PDF that was opened are saved as that PDF', async () => {
  const d = await PDFDocument.create(); d.addPage([960, 540]); H.got.length = 0;
  await openFiles([{ name: 'Talk.pdf', bytes: await d.save() }]);
  drawings.change(state.activeDoc!, 0, p => { p.slide = 's1'; });
  expect(await saveActive()).toBe(true);
  expect(H.got.map(g => g.name)).toEqual(['Talk.pdf']);
}, 60_000);
