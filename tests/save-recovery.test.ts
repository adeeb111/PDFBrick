// @vitest-environment happy-dom
// Saving and crash recovery (issue #1): "saved" means the version that was written, crash copies belong to one open
// document (not a name), work done only in Draw is copied too, and a copy stays until its document is saved.
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
// the browser's storage, in memory
const store = vi.hoisted(() => new Map<string, { key: string; name: string; at: number; bytes: Uint8Array; drawings?: string }>());
vi.mock('../src/core/recovery', () => ({
  MAX_RECOVERY_BYTES: 200 * 1024 * 1024,
  recovery: {
    put: async (e: { key: string; name: string; at: number; bytes: Uint8Array; drawings?: string }) => { store.set(e.key, { ...e }); return true; },
    remove: async (k: string) => { store.delete(k); },
    list: async () => [...store.values()].map(e => ({ key: e.key, name: e.name, at: e.at, size: e.bytes.byteLength })),
    get: async (k: string) => store.get(k) ?? null,
    clear: async () => { store.clear(); },
  },
}));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: () => undefined, download: () => undefined }));
import { PDFDocument } from 'pdf-lib';
import { drawings } from '../src/draw/store';
import { rotate } from '../src/core/ops';
import { controller, state } from '../src/app/state';
import { checkRecovery, restoreRecovered, wireController, saveActive, openFiles, flushCopies } from '../src/app/actions';

async function pdf(pages = 1) { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage([200, 200]); return d.save(); }
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const text = (docId: string, t: string) => drawings.change(docId, 0, p => { p.texts.push({ id: t, text: t, x: 0, y: 0 }); });

describe('drawings: saved means the version written', () => {
  it('a change made after the version was taken stays unsaved', () => {
    const id = 'dv1';
    text(id, 'A');
    const v = drawings.version(id);
    text(id, 'B');
    drawings.markSaved(id, v);
    expect(drawings.isDirty(id)).toBe(true);
    drawings.markSaved(id, drawings.version(id));
    expect(drawings.isDirty(id)).toBe(false);
  });
});

describe('crash copies', () => {
  beforeEach(() => { store.clear(); });
  wireController();

  it('offers every copy, even two files with the same name', async () => {
    const b = await pdf();
    store.set('old1:docA', { key: 'old1:docA', name: 'report.pdf', at: Date.now() - 2000, bytes: b });
    store.set('old1:docB', { key: 'old1:docB', name: 'report.pdf', at: Date.now() - 1000, bytes: b });
    await checkRecovery();
    expect(state.recoveryOffer.map(r => r.key)).toEqual(['old1:docA', 'old1:docB']);
    expect(store.size).toBe(2);
  });

  it('keeps a restored copy until the document is saved, with its drawings', async () => {
    const page = { boxes: [], links: [], texts: [{ id: 'T', text: 'drawn', x: 1, y: 1 }] };
    store.set('old2:docC', { key: 'old2:docC', name: 'notes.pdf', at: Date.now(), bytes: await pdf(), drawings: JSON.stringify([[0, page]]) });
    const before = controller.list().length;
    // only what the start offers is restored
    await checkRecovery();
    await restoreRecovered();
    expect(controller.list().length).toBe(before + 1);
    const d = controller.list().at(-1)!;
    // a second crash now would still have the copy: it moved to the restored document
    expect([...store.keys()].some(k => k.endsWith(`:${d.id}`))).toBe(true);
    expect(store.has('old2:docC')).toBe(false);
    expect(drawings.page(d.id, 0).texts.map(t => t.text)).toEqual(['drawn']);
    expect(drawings.isDirty(d.id)).toBe(true);
  });

  it('copies a document whose only change is in Draw', async () => {
    vi.useFakeTimers();
    try {
      const id = await controller.open('draw.pdf', await pdf());
      text(id, 'only drawn');
      await vi.advanceTimersByTimeAsync(3500);
      const copy = [...store.values()].find(e => e.key.endsWith(`:${id}`));
      expect(copy?.drawings).toContain('only drawn');
    } finally { vi.useRealTimers(); }
  });

  it('a big file: its first change is copied as soon as a small file is, later ones wait longer', async () => {
    vi.useFakeTimers();
    const real = controller.current.bind(controller);
    const spy = vi.spyOn(controller, 'current').mockImplementation(d => { const r = real(d); return { ...r, bytes: Object.defineProperty(r.bytes.slice(), 'byteLength', { value: 30 * 1024 * 1024 }) } as ReturnType<typeof real>; });
    try {
      const id = await controller.open('big.pdf', await pdf());
      await controller.apply(id, rotate([0], 90));
      await vi.advanceTimersByTimeAsync(3500);
      const at = store.get([...store.keys()].find(k => k.endsWith(`:${id}`))!)?.at;
      expect(at).toBeDefined();
      await controller.apply(id, rotate([0], 90));
      await vi.advanceTimersByTimeAsync(3500);
      expect(store.get([...store.keys()].find(k => k.endsWith(`:${id}`))!)?.at).toBe(at);
      await vi.advanceTimersByTimeAsync(7000);
      expect(store.get([...store.keys()].find(k => k.endsWith(`:${id}`))!)?.at).not.toBe(at);
    } finally { spy.mockRestore(); vi.useRealTimers(); }
  });

  it('a copy still waiting is written when the window goes', async () => {
    vi.useFakeTimers();
    try {
      const id = await controller.open('leaving.pdf', await pdf());
      await controller.apply(id, rotate([0], 90));
      expect([...store.keys()].some(k => k.endsWith(`:${id}`))).toBe(false);
      flushCopies();
      await vi.advanceTimersByTimeAsync(0);
      expect([...store.keys()].some(k => k.endsWith(`:${id}`))).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it('a save does not clear the copy of a change made while it was saving', async () => {
    const id = await controller.open('race.pdf', await pdf());
    state.activeDoc = id;
    const real = controller.save.bind(controller);
    // revision A is being written when revision B is made
    const spy = vi.spyOn(controller, 'save').mockImplementation(async (docId, writer, name) => {
      const p = real(docId, writer, name);
      await controller.apply(docId, rotate([0], 90));
      return p;
    });
    try {
      await saveActive();
      expect(controller.isDirty(id)).toBe(true);
      await wait(3500);
      expect([...store.keys()].some(k => k.endsWith(`:${id}`))).toBe(true);
    } finally { spy.mockRestore(); }
  }, 15000);
});

describe('one tab per file', () => {
  it('opening a file that is already open shows its tab', async () => {
    const bytes = await pdf();
    const n = controller.list().length;
    await openFiles([{ name: 'same.pdf', bytes, path: 'C:\\Docs\\same.pdf' }]);
    const first = state.activeDoc;
    expect(controller.list().length).toBe(n + 1);
    state.activeDoc = null;
    await openFiles([{ name: 'same.pdf', bytes, path: 'c:/docs/SAME.pdf' }]);
    expect(controller.list().length).toBe(n + 1);
    expect(state.activeDoc).toBe(first);
  });
});
