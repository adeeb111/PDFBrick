// @vitest-environment happy-dom
// Crash copies follow undo (black-box test, 2026-12-14): a highlight added and undone came back on Restore, because
// only drawings with changes were copied, so the copy taken before the undo stayed. And a restored file saved in place
// again (Ctrl+S had asked for Save as), still asking when another program changed the file since.
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const store = vi.hoisted(() => new Map<string, { key: string; name: string; at: number; bytes: Uint8Array; drawings?: string; path?: string; stamp?: string }>());
const desk = vi.hoisted(() => ({ on: false, writes: [] as { path: string; stamp?: string }[] }));
vi.mock('../src/core/recovery', () => ({
  MAX_RECOVERY_BYTES: 200 * 1024 * 1024,
  recovery: {
    put: async (e: { key: string; name: string; at: number; bytes: Uint8Array }) => { store.set(e.key, { ...e }); return true; },
    remove: async (k: string) => { store.delete(k); },
    list: async () => [...store.values()].map(e => ({ key: e.key, name: e.name, at: e.at, size: e.bytes.byteLength, ...(e.path ? { path: e.path } : {}) })),
    get: async (k: string) => store.get(k) ?? null,
    clear: async () => { store.clear(); },
  },
}));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: () => undefined, download: () => undefined }));
vi.mock('../src/app/native', async orig => ({
  ...(await orig<typeof import('../src/app/native')>()),
  isTauri: () => desk.on,
  allowAgain: async () => (desk.on ? 'stamp-now' : null),
  fileKey: async () => null,
  saveToPath: async (path: string, _b: Uint8Array, _o?: boolean, stamp?: string) => { desk.writes.push({ path, stamp }); return 'stamp-after'; },
}));
import { PDFDocument } from 'pdf-lib';
import { drawings } from '../src/draw/store';
import { rotate } from '../src/core/ops';
import { controller, state } from '../src/app/state';
import { checkRecovery, restoreRecovered, wireController, saveActive, pathOf } from '../src/app/actions';

async function pdf() { const d = await PDFDocument.create(); d.addPage([200, 200]); return d.save(); }
const text = (docId: string, t: string) => drawings.change(docId, 0, p => { p.texts.push({ id: t, text: t, x: 0, y: 0 }); });
const copyOf = (id: string) => [...store.values()].find(e => e.key.endsWith(`:${id}`));

describe('crash copies follow undo', () => {
  beforeEach(() => { store.clear(); desk.on = false; desk.writes = []; });
  wireController();

  it('a drawing added and undone leaves no copy to restore', async () => {
    vi.useFakeTimers();
    try {
      const id = await controller.open('hl.pdf', await pdf());
      text(id, 'highlight');
      await vi.advanceTimersByTimeAsync(3500);
      expect(copyOf(id)?.drawings).toContain('highlight');
      drawings.undo(id);
      expect(drawings.isDirty(id)).toBe(false);
      /* at once, not 3 s later: a reload straight after the undo must not find it */
      await vi.advanceTimersByTimeAsync(0);
      expect(copyOf(id)).toBeUndefined();
    } finally { vi.useRealTimers(); }
  });

  it('one of two drawings undone: the copy holds only the one left', async () => {
    vi.useFakeTimers();
    try {
      const id = await controller.open('hl2.pdf', await pdf());
      text(id, 'first');
      text(id, 'second');
      await vi.advanceTimersByTimeAsync(3500);
      expect(copyOf(id)?.drawings).toContain('second');
      drawings.undo(id);
      await vi.advanceTimersByTimeAsync(3500);
      expect(copyOf(id)?.drawings).toContain('first');
      expect(copyOf(id)?.drawings).not.toContain('second');
    } finally { vi.useRealTimers(); }
  });

  it('a page change undone back to the file goes from the copies at once', async () => {
    vi.useFakeTimers();
    try {
      const id = await controller.open('rot.pdf', await pdf());
      await controller.apply(id, rotate([0], 90));
      await vi.advanceTimersByTimeAsync(3500);
      expect(copyOf(id)).toBeDefined();
      controller.undo(id);
      await vi.advanceTimersByTimeAsync(0);
      expect(copyOf(id)).toBeUndefined();
    } finally { vi.useRealTimers(); }
  });
});

describe('a restored file saves back to where it was', () => {
  beforeEach(() => { store.clear(); desk.on = false; desk.writes = []; });

  it('in the desktop app, Ctrl+S writes to its file, checked against the file as it was before the crash', async () => {
    desk.on = true;
    store.set('old9:docR', { key: 'old9:docR', name: 'Beta.pdf', at: Date.now(), bytes: await pdf(), path: 'C:\\Docs\\Beta.pdf', stamp: 'stamp-then' });
    await checkRecovery();
    await restoreRecovered();
    const d = controller.list().at(-1)!;
    expect(pathOf(d.id)).toBe('C:\\Docs\\Beta.pdf');
    state.activeDoc = d.id;
    expect(await saveActive()).toBe(true);
    expect(desk.writes).toEqual([{ path: 'C:\\Docs\\Beta.pdf', stamp: 'stamp-then' }]);
  });

  it('a copy from before stamps were kept still only offers its folder', async () => {
    store.set('old9:docS', { key: 'old9:docS', name: 'Old.pdf', at: Date.now(), bytes: await pdf(), path: 'C:\\Docs\\Old.pdf' });
    desk.on = true;
    await checkRecovery();
    await restoreRecovered();
    expect(pathOf(controller.list().at(-1)!.id)).toBeUndefined();
  });
});
