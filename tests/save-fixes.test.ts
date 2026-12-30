// @vitest-environment happy-dom
// Saving, crash copies, undo history and projects: the 0.7.1 production-grade test's findings (PT ids in each test),
// run through the app's own code with the desktop save calls, the browser storage and the questions replaced.
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const H = vi.hoisted(() => ({
  store: new Map<string, { key: string; name: string; at: number; bytes: Uint8Array; drawings?: string; states?: string; path?: string }>(),
  toasts: [] as string[],
  disk: new Map<string, Uint8Array>(),
  gate: null as null | Promise<void>,
  answer: true,
  asked: [] as string[],
  saveAsAnswer: 'C:\\Docs\\chosen.pdf' as string | null,
  saveAsCalls: [] as { name: string; dir?: string; kind?: string }[],
  listFails: 0,
  saveError: null as null | string,
  stamps: [] as (string | undefined)[],
  picks: [] as { name: string; kinds: string[] }[],
  pickAnswer: null as null | string,
}));
vi.mock('../src/core/recovery', () => ({
  MAX_RECOVERY_BYTES: 200 * 1024 * 1024,
  recovery: {
    put: async (e: { key: string; name: string; at: number; bytes: Uint8Array }) => { H.store.set(e.key, { ...e }); return true; },
    remove: async (k: string) => { H.store.delete(k); },
    list: async () => { if (H.listFails > 0) { H.listFails--; throw new Error('held'); } return [...H.store.values()].map(e => ({ key: e.key, name: e.name, at: e.at, size: e.bytes.byteLength, path: e.path })); },
    get: async (k: string) => H.store.get(k) ?? null,
    clear: async () => { H.store.clear(); },
  },
}));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: (m: string, k?: string) => { H.toasts.push(`${k === 'bad' ? 'BAD ' : ''}${m}`); }, download: () => undefined }));
vi.mock('../src/app/form', async orig => ({ ...(await orig<typeof import('../src/app/form')>()), ask: async (q: string) => { H.asked.push(q); return H.answer; }, askUnsaved: async (q: string) => { H.asked.push(q); return H.answer ? 'discard' : null; }, askForm: async () => (H.answer ? {} : null) }));
vi.mock('../src/app/native', async orig => ({
  ...(await orig<typeof import('../src/app/native')>()),
  isTauri: () => true,
  rememberRecent: () => undefined,
  fileKey: async () => null,
  saveToPath: async (path: string, bytes: Uint8Array, _over?: boolean, stamp?: string) => { H.stamps.push(stamp); if (H.gate) await H.gate; if (H.saveError) throw new Error(H.saveError); H.disk.set(path.toLowerCase(), bytes.slice()); return `written-${H.stamps.length}`; },
  saveAsPath: async (name: string, bytes: Uint8Array, dir?: string, kind?: string) => { H.saveAsCalls.push({ name, dir, kind }); if (H.gate) await H.gate; if (H.saveError) throw new Error(H.saveError); const p = H.saveAsAnswer; if (p) H.disk.set(p.toLowerCase(), bytes.slice()); return p; },
  /* the dialog that offers more than one type: the type is the chosen name's ending */
  pickSave: async (name: string, kinds: string[]) => { H.picks.push({ name, kinds }); const p = H.pickAnswer; return p ? { token: 't', path: p, kind: p.split('.').pop()!.toLowerCase() } : null; },
  writePlace: async (place: { path: string }, bytes: Uint8Array) => { H.disk.set(place.path.toLowerCase(), bytes.slice()); return place.path; },
}));
// a file whose name starts with "locked" needed a password to open
vi.mock('../src/app/unlock', async orig => {
  const real = await orig<typeof import('../src/app/unlock')>();
  return { ...real, unlockForOpen: async (f: { name: string; bytes: Uint8Array }) => { if (!/^locked/.test(f.name)) return undefined; const out = f.bytes.slice(); real.passwordOf.set(out, 'open-me-please'); return out; } };
});
import { PDFDocument } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { drawings } from '../src/draw/store';
import { rotate, reorder, deletePages } from '../src/core/ops';
import { controller, state, unsavedElsewhere } from '../src/app/state';
import { DocumentController } from '../src/core/controller';
import { checkRecovery, restoreRecovered, discardRecovered, clearCrashCopies, wireController, saveActive, openFiles, closeDoc, runTool, dropCopies } from '../src/app/actions';
import { unzipParts, cutName, readManifest, crc32 } from '../src/project/manifest';

async function pdf(pages = 1, w = 200) { const d = await PDFDocument.create(); for (let i = 0; i < pages; i++) d.addPage([w + i, 300]); return d.save(); }
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const angle = async (b?: Uint8Array) => (b ? (await PDFDocument.load(b)).getPage(0).getRotation().angle : -1);
const box = (docId: string, t: string, page = 0) => drawings.change(docId, page, p => { p.boxes.push({ id: `DB:${t}`, text: t, shape: 'rect', x: 50, y: 50, w: 40, h: 20 } as never); });
const boxes = (docId: string) => [...drawings.allPages(docId).values()].reduce((n, p) => n + p.boxes.length, 0);
async function openAt(path: string, pages = 1) {
  await openFiles([{ name: path.split('\\').pop()!, bytes: await pdf(pages), path }]);
  return state.activeDoc!;
}
const copyOf = (id: string) => [...H.store.keys()].find(k => k.endsWith(`:${id}`));
const unsaved = (id: string) => controller.isDirty(id) || drawings.isDirty(id);

state.prefs.openPdf = 'edit' as never;
/* happy-dom has no font loading: laying out a Write document waits on it */
(document as unknown as { fonts?: unknown }).fonts ??= { ready: Promise.resolve(), load: async () => [], check: () => true, add() {}, addEventListener() {}, [Symbol.iterator]: function* () {} };
wireController();
beforeEach(() => { H.toasts.length = 0; H.asked.length = 0; H.gate = null; H.answer = true; H.saveAsAnswer = 'C:\\Docs\\chosen.pdf'; H.saveAsCalls.length = 0; H.saveError = null; H.listFails = 0; H.picks.length = 0; H.pickAnswer = null; });

describe('flatten and undo (PT-015, PT-016)', () => {
  it('undoing a flatten brings the drawing back still unsaved, so Close asks', async () => {
    const id = await openAt('C:\\Docs\\move.pdf', 2);
    box(id, 'unsaved');
    await runTool('', reorder([1, 0], 'Moved page 2'));
    controller.undo(id); controller.undo(id);
    expect(boxes(id)).toBe(1);
    expect(unsaved(id)).toBe(true);
    H.answer = false;
    await closeDoc(id);
    expect(controller.list().some(d => d.id === id)).toBe(true);
  });

  const writeDoc = async (path?: string) => {
    await openFiles([{ name: path ? path.split('\\').pop()! : 'Letter.pdf', bytes: await pdf(), ...(path ? { path } : {}) }]);
    const id = state.activeDoc!;
    drawings.change(id, 0, p => { p.frames.push({ id: 'TF:letter', x: 72, y: 72, w: 468, h: 600, html: '<p>Dear Sam,</p>', flow: { margin: 72 } } as never); });
    return id;
  };
  it('a Write document from no file: Ctrl+S offers Word and PDF in one dialog, then saves back into the .docx', async () => {
    const id = await writeDoc();
    H.pickAnswer = 'C:\\Docs\\Letter.docx';
    expect(await saveActive()).toBe(true);
    expect(H.picks).toEqual([{ name: 'Letter.docx', kinds: ['docx', 'pdf'] }]);
    const first = H.disk.get('c:\\docs\\letter.docx')!;
    expect(first[0]).toBe(0x50);
    drawings.change(id, 0, p => { p.frames[0].html = '<p>Dear Sam, again.</p>'; });
    expect(await saveActive()).toBe(true);
    expect(H.picks).toHaveLength(1);
    expect(H.saveAsCalls).toHaveLength(0);
    expect(H.disk.get('c:\\docs\\letter.docx')).not.toEqual(first);
  });
  it('PDF picked in that dialog: a PDF is written there, and Ctrl+S then saves back into it', async () => {
    const id = await writeDoc();
    H.pickAnswer = 'C:\\Docs\\Letter.pdf';
    expect(await saveActive()).toBe(true);
    expect(new TextDecoder().decode(H.disk.get('c:\\docs\\letter.pdf')!.subarray(0, 5))).toBe('%PDF-');
    H.stamps.length = 0;
    drawings.change(id, 0, p => { p.frames[0].html = '<p>Dear Sam, again.</p>'; });
    expect(await saveActive()).toBe(true);
    expect(H.picks).toHaveLength(1);
    expect(H.stamps).toHaveLength(1);
  });
  it('a Write document opened from its own PDF: Ctrl+S saves back into that PDF; Save as offers PDF and Word', async () => {
    const id = await writeDoc('C:\\Docs\\Kept.pdf');
    H.stamps.length = 0;
    expect(await saveActive()).toBe(true);
    expect(H.picks).toHaveLength(0);
    expect(H.stamps).toHaveLength(1);
    H.pickAnswer = 'C:\\Docs\\Kept.docx';
    expect(await saveActive(true)).toBe(true);
    expect(H.picks).toEqual([{ name: 'Kept.pdf', kinds: ['pdf', 'docx'] }]);
    expect(H.disk.get('c:\\docs\\kept.docx')![0]).toBe(0x50);
    /* the tab now belongs to the Word file, as after Word's Save as */
    const { originOf } = await import('../src/office/origin');
    expect(originOf(id)?.path).toBe('C:\\Docs\\Kept.docx');
  });
  it('a Word file saved as a PDF in Save as: the tab is that PDF from then on', async () => {
    const id = await writeDoc('C:\\Docs\\Kept.pdf');
    H.pickAnswer = 'C:\\Docs\\Kept.docx';
    expect(await saveActive(true)).toBe(true);
    const { originOf } = await import('../src/office/origin');
    expect(originOf(id)).toBeTruthy();
    H.pickAnswer = 'C:\\Docs\\Again.pdf';
    expect(await saveActive(true)).toBe(true);
    expect(originOf(id)).toBeUndefined();
    H.stamps.length = 0; H.picks.length = 0;
    expect(await saveActive()).toBe(true);
    expect(H.picks).toHaveLength(0);
    expect(H.stamps).toHaveLength(1);
  });
  it('a plain PDF: Save as offers PDF only, through the one-type dialog', async () => {
    await openAt('C:\\Docs\\plain.pdf');
    expect(await saveActive(true)).toBe(true);
    expect(H.picks).toHaveLength(0);
    expect(H.saveAsCalls.map(c => c.kind)).toEqual(['pdf']);
  });
  it('pages removed or reordered: drawings go with their pages, and come back with Undo', async () => {
    const id = await openAt('C:\\Docs\\moved.pdf', 3);
    box(id, 'one', 0); box(id, 'three', 2);
    await runTool('', reorder([2, 0, 1], 'Moved page 3'));
    expect(drawings.page(id, 0).boxes.map(b => b.text)).toEqual(['three']);
    expect(drawings.page(id, 1).boxes.map(b => b.text)).toEqual(['one']);
    await runTool('', deletePages([0]));
    expect(controller.current(id).pageCount).toBe(2);
    expect(drawings.page(id, 0).boxes.map(b => b.text)).toEqual(['one']);
    expect(boxes(id)).toBe(1);
    controller.undo(id);
    expect(drawings.page(id, 0).boxes.map(b => b.text)).toEqual(['three']);
    controller.undo(id);
    expect(drawings.page(id, 0).boxes.map(b => b.text)).toEqual(['one']);
    expect(drawings.page(id, 2).boxes.map(b => b.text)).toEqual(['three']);
    controller.redo(id);
    expect(drawings.page(id, 0).boxes.map(b => b.text)).toEqual(['three']);
  });
  it('the revision a flatten keeps the drawing against survives a tight undo budget', async () => {
    const id = await openAt('C:\\Docs\\large.pdf', 2);
    await controller.apply(id, rotate([1], 90));
    box(id, 'drawn');
    const lim = (controller as unknown as { limits: { maxRevisionBytes: number } }).limits, was = lim.maxRevisionBytes;
    lim.maxRevisionBytes = controller.current(id).bytes.byteLength * 3.5;
    try {
      await runTool('', reorder([1, 0], 'Moved page 2'));
      while (controller.undo(id)) { /* all the way back */ }
      // a reorder now moves the drawing with its page (1.1 Part 5): nothing flattened, and undo keeps it
      expect(boxes(id)).toBe(1);
      let found = false;
      for (;;) { if (boxes(id) === 1) { found = true; break; } if (!controller.redo(id)) break; }
      expect(found).toBe(true);
    } finally { lim.maxRevisionBytes = was; }
  });
});

// before 'crash copies' below: its last test closes the window, which stops crash copies for the rest of the run
describe('R1 crash recovery retests (0.7.0 QA blockers, rerun at 0.8.0)', () => {
  it('two different report.pdf from one crash are both offered and both restored', async () => {
    H.store.clear();
    H.store.set('oldA:doc1', { key: 'oldA:doc1', name: 'report.pdf', at: Date.now() - 9000, bytes: await pdf(1), path: 'C:\\A\\report.pdf' });
    H.store.set('oldB:doc1', { key: 'oldB:doc1', name: 'report.pdf', at: Date.now() - 8000, bytes: await pdf(2), path: 'C:\\B\\report.pdf' });
    await checkRecovery();
    expect(state.recoveryOffer.map(o => o.path)).toEqual(['C:\\A\\report.pdf', 'C:\\B\\report.pdf']);
    const n = controller.list().length;
    await restoreRecovered();
    expect(controller.list().slice(n).map(d => controller.current(d.id).pageCount)).toEqual([1, 2]);
    for (const d of controller.list().slice(n)) await closeDoc(d.id);
  });

  it('a restored document keeps its copy until it is saved, so a second crash still has it', async () => {
    H.store.clear();
    const bytes = await pdf(3);
    H.store.set('oldC:doc1', { key: 'oldC:doc1', name: 'restored.pdf', at: Date.now() - 5000, bytes });
    await checkRecovery();
    await restoreRecovered();
    const d = controller.list().at(-1)!;
    expect(unsaved(d.id)).toBe(true);
    /* the crash: nothing saved, the copy is still there under the restored document, with the same pages */
    expect(H.store.has('oldC:doc1')).toBe(false);
    const kept = H.store.get(copyOf(d.id)!)!;
    expect(Buffer.from(kept.bytes).equals(Buffer.from(bytes))).toBe(true);
    await closeDoc(d.id);
  });

  it('work done only in Draw gets a crash copy', async () => {
    H.store.clear();
    const id = await openAt('C:\\Docs\\drawonly.pdf');
    box(id, 'only in Draw');
    expect(controller.isDirty(id)).toBe(false);
    await wait(3300);
    const e = H.store.get(copyOf(id)!);
    expect(e?.drawings).toContain('only in Draw');
    await closeDoc(id);
  }, 15000);

  it('saving an older revision while a newer one is copied keeps the newer copy', async () => {
    H.store.clear();
    const id = await openAt('C:\\Docs\\race.pdf');
    state.activeDoc = id;
    await controller.apply(id, rotate([0], 90));
    let release!: () => void;
    H.gate = new Promise<void>(r => { release = r; });
    const saving = saveActive();
    await wait(50);
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    release(); await saving;
    expect(unsaved(id)).toBe(true);
    const e = H.store.get(copyOf(id)!);
    expect(e && Buffer.from(e.bytes).equals(Buffer.from(controller.current(id).bytes))).toBe(true);
    await closeDoc(id);
  }, 15000);
});


describe('crash copies (PT-017, PT-019, PT-033, PT-273, PT-374, PT-378, PT-476, PT-051, PT-494)', () => {
  it('Discard removes only the offered copies; a document open now keeps its copy', async () => {
    H.store.clear();
    const id = await openAt('C:\\Docs\\keepme.pdf');
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    expect(copyOf(id)).toBeTruthy();
    H.store.set('old8:doc1', { key: 'old8:doc1', name: 'crashed.pdf', at: Date.now() - 5000, bytes: await pdf() });
    await checkRecovery();
    expect(state.recoveryOffer.map(o => o.name)).toEqual(['crashed.pdf']);
    await discardRecovered();
    expect(copyOf(id)).toBeTruthy();
    expect(H.store.has('old8:doc1')).toBe(false);
  }, 15000);

  it('Clear crash copies in Settings keeps the copy of a document open now with unsaved work', async () => {
    H.store.clear();
    const id = await openAt('C:\\Docs\\working.pdf');
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    expect(copyOf(id)).toBeTruthy();
    H.store.set('old7:doc1', { key: 'old7:doc1', name: 'crashed.pdf', at: Date.now() - 5000, bytes: await pdf() });
    await checkRecovery();
    await clearCrashCopies();
    expect(copyOf(id)).toBeTruthy();
    expect(H.store.has('old7:doc1')).toBe(false);
    expect(state.recoveryOffer).toEqual([]);
  }, 15000);

  it('a crash copy of the same work is not written again (undone and redone before the copy was due)', async () => {
    H.store.clear();
    const id = await openAt('C:\\Docs\\again.pdf');
    await controller.apply(id, rotate([0], 90));
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    const first = H.store.get(copyOf(id)!)!.at;
    controller.undo(id); controller.redo(id);
    await wait(3300);
    expect(H.store.get(copyOf(id)!)!.at).toBe(first);
    /* a real change is copied */
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    expect(H.store.get(copyOf(id)!)!.at).toBeGreaterThan(first);
  }, 20000);

  it('Restore opens only the offered copies, once even when pressed twice', async () => {
    H.store.clear();
    const id = await openAt('C:\\Docs\\live.pdf');
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    H.store.set('old9:doc1', { key: 'old9:doc1', name: 'crashed.pdf', at: Date.now() - 5000, bytes: await pdf(3) });
    await checkRecovery();
    const n = controller.list().length;
    await Promise.all([restoreRecovered(), restoreRecovered()]);
    expect(controller.list().slice(n).map(d => d.name)).toEqual(['crashed.pdf']);
    expect(copyOf(id)).toBeTruthy();
  }, 15000);

  it('the start check tries again when the copies cannot be read, and says so', async () => {
    vi.useFakeTimers();
    try {
      H.store.clear();
      H.store.set('old5:doc1', { key: 'old5:doc1', name: 'late.pdf', at: Date.now() - 5000, bytes: await pdf() });
      state.recoveryOffer = [];
      H.listFails = 1;
      await checkRecovery();
      expect(state.recoveryOffer).toEqual([]);
      expect(H.toasts.some(t => /cannot be read yet/.test(t))).toBe(true);
      await vi.advanceTimersByTimeAsync(5100);
      expect(state.recoveryOffer.map(o => o.name)).toEqual(['late.pdf']);
    } finally { vi.useRealTimers(); state.recoveryOffer = []; }
  });

  it('captured drawing states go into the copy and come back', async () => {
    H.store.clear();
    const id = await openAt('C:\\Docs\\states.pdf');
    box(id, 'a'); drawings.capture(id, 'Version one');
    box(id, 'b'); drawings.capture(id, 'Version two');
    await wait(3300);
    const e = H.store.get(copyOf(id)!)!;
    H.store.delete(e.key);
    H.store.set('old6:doc1', { ...e, key: 'old6:doc1' });
    await checkRecovery();
    await restoreRecovered(['old6:doc1']);
    const d = controller.list().at(-1)!;
    expect(drawings.states(d.id).map(s => s.label)).toEqual(['Version one', 'Version two']);
    expect(boxes(d.id)).toBe(2);
  }, 15000);

  it('a document undone back to its saved version has its copy removed', async () => {
    const id = await openAt('C:\\Docs\\later.pdf');
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    expect(copyOf(id)).toBeTruthy();
    controller.undo(id);
    await wait(3300);
    expect(copyOf(id)).toBeFalsy();
  }, 15000);

  it('a copy keeps where its file was: the offer shows it, and Save after restoring opens Save as there', async () => {
    H.store.clear();
    const id = await openAt('C:\\Work\\contract.pdf');
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    const e = H.store.get(copyOf(id)!)!;
    expect(e.path).toBe('C:\\Work\\contract.pdf');
    H.store.delete(e.key); H.store.set('old7:doc3', { ...e, key: 'old7:doc3' });
    await checkRecovery();
    expect(state.recoveryOffer[0].path).toBe('C:\\Work\\contract.pdf');
    await restoreRecovered();
    state.activeDoc = controller.list().at(-1)!.id;
    H.saveAsAnswer = null;
    await saveActive();
    expect(H.saveAsCalls.at(-1)).toMatchObject({ name: 'contract.pdf', dir: 'C:\\Work' });
  }, 15000);

  it('a file that needed a password gets no crash copy, and the person is told once', async () => {
    H.store.clear();
    const id = await openAt('C:\\Docs\\locked-tax.pdf');
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    expect(copyOf(id)).toBeFalsy();
    expect(H.toasts.filter(t => /protected by a password, so no crash copy/.test(t)).length).toBe(1);
  }, 15000);

  it('closing the window without saving removes the copies of the files let go', async () => {
    const id = await openAt('C:\\Docs\\bye.pdf');
    await controller.apply(id, rotate([0], 90));
    await wait(3300);
    expect(copyOf(id)).toBeTruthy();
    await dropCopies([id]);
    expect(copyOf(id)).toBeFalsy();
  }, 15000);
});

describe('saving (PT-018, PT-271, PT-274, PT-372, PT-450)', () => {
  it('one file opens once, however its path is spelled', async () => {
    const n = controller.list().length;
    await openAt('C:\\Docs\\same2.pdf');
    await openAt('C:\\Docs\\sub\\..\\same2.pdf');
    await openAt('C:\\Docs\\.\\same2.pdf');
    expect(controller.list().length).toBe(n + 1);
  });

  it('a tab closed while its save is written: the message says it was saved', async () => {
    const id = await openAt('C:\\Docs\\closing.pdf');
    await controller.apply(id, rotate([0], 90));
    let release!: () => void; H.gate = new Promise(r => { release = r; });
    const p = saveActive();
    await wait(20);
    await closeDoc(id);
    release(); await p;
    expect(await angle(H.disk.get('c:\\docs\\closing.pdf'))).toBe(90);
    expect(H.toasts).toContain('Saved to C:\\Docs\\closing.pdf.');
  });

  it('Save as onto the file another tab came from marks that tab unsaved', async () => {
    const a = await openAt('C:\\Docs\\a.pdf');
    const b = await openAt('C:\\Docs\\b.pdf', 2);
    state.activeDoc = b;
    await controller.apply(b, rotate([0], 90));
    H.saveAsAnswer = 'C:\\Docs\\a.pdf';
    await saveActive(true);
    expect(controller.isDirty(a)).toBe(true);
  });

  it('a failure message for a file never saved: no "original", no system code, a full stop', async () => {
    await openFiles([{ name: 'Combined.pdf', bytes: await pdf() }]);
    const id = controller.list().at(-1)!.id; state.activeDoc = id;
    controller.get(id).savedRevisionId = null;
    H.saveError = 'The folder could not be written to: Access is denied. (os error 5)';
    await saveActive();
    expect(H.toasts.at(-1)).toBe("BAD Not saved: You can't save in this folder (no permission). Use Save as to put it somewhere else.");
  });

  it('a failure saving over the opened file says the original is unchanged', async () => {
    const id = await openAt('C:\\Docs\\ro\\in-ro.pdf');
    await controller.apply(id, rotate([0], 90));
    H.saveError = 'Writing failed (is the disk full?): There is not enough space on the disk. (os error 112)';
    await saveActive();
    expect(H.toasts.at(-1)).toBe('BAD Not saved: Writing failed (is the disk full?): There is not enough space on the disk. The original file is unchanged.');
  });
});

describe('the unsaved mark (PT-375, PT-376)', () => {
  it('drawings undone back to what was saved are clean; redo makes them unsaved again', async () => {
    const id = await openAt('C:\\Docs\\undoback.pdf');
    box(id, 'saved');
    await saveActive();
    expect(unsaved(id)).toBe(false);
    box(id, 'extra');
    drawings.undo(id);
    expect(drawings.isDirty(id)).toBe(false);
    drawings.redo(id);
    expect(drawings.isDirty(id)).toBe(true);
  });

  it('a new change after undoing past the save never counts as saved', () => {
    const id = 'dsaved';
    drawings.load(id, new Map());
    box(id, 'a');
    drawings.markSaved(id);
    drawings.undo(id);
    box(id, 'b');
    drawings.undo(id);
    // the saved drawing (with box a) is gone from the history: this is the empty drawing, not what was saved
    expect(drawings.isDirty(id)).toBe(true);
  });

  it('a reorder that keeps the order is no undo step and leaves the file saved', async () => {
    const id = await openAt('C:\\Docs\\phone.pdf', 3);
    await controller.apply(id, reorder([0, 1, 2], 'Moved pages'));
    expect(controller.isDirty(id)).toBe(false);
    expect(controller.get(id).revisions.length).toBe(1);
  });
});

describe('undo history budget (PT-341)', () => {
  it('the original and saved copies go when they alone would pass the budget', async () => {
    const bytes = await pdf(1);
    const c = new DocumentController({ maxRevisions: 30, maxRevisionBytes: bytes.byteLength * 2.5, operationTimeoutMs: 60_000 });
    const id = await c.open('big.pdf', bytes);
    await c.apply(id, rotate([0], 90));
    await c.save(id, { async writeAtomic() { /* written */ } });
    for (let i = 0; i < 4; i++) await c.apply(id, rotate([0], 90));
    const d = c.get(id), size = d.revisions.reduce((n, r) => n + r.bytes.byteLength, 0);
    expect(size).toBeLessThanOrEqual(bytes.byteLength * 2.5);
    expect(d.revisions[d.cursor].label).not.toBe('Opened');
    expect(c.isDirty(id)).toBe(true);
  });
});

describe('leaving with work outside the PDFs (PT-020)', () => {
  it('a workbook kept only in the project counts as unsaved work', async () => {
    const pr = await import('../src/project/project');
    const { newSheet } = await import('../src/office/sheet-io');
    await pr.keepWorkbook({ id: 'Wleave', name: 'Budget', book: [newSheet('Sheet1')] });
    expect([...unsavedElsewhere].flatMap(f => f()).some(n => /\(project\)/.test(n))).toBe(true);
    await pr.closeProject(false);
    expect([...unsavedElsewhere].flatMap(f => f())).toEqual([]);
  });
});

describe('projects (PT-021, PT-022, PT-272, PT-276, PT-377)', () => {
  const man = (docs: number) => strToU8(JSON.stringify({ app: 'PDFBrick', kind: 'project', v: 1, name: 'P', docs: Array.from({ length: docs }, (_, i) => ({ file: `docs/${i + 1}.pdf`, name: `d${i + 1}.pdf` })), books: [], story: '' }));

  it('a part that was changed after saving is found by its check value; the others open', () => {
    const zipped = zipSync({ 'manifest.json': man(2), 'docs/1.pdf': strToU8('%PDF-1.7 one'), 'docs/2.pdf': strToU8('%PDF-1.7 two') }, { level: 0 });
    // stored (not packed): change one byte of docs/2.pdf's data
    const at = zipped.findIndex((_, i) => zipped[i] === 0x74 && zipped[i + 1] === 0x77 && zipped[i + 2] === 0x6f);
    const bad = zipped.slice(); bad[at] = 0x54;
    const { parts, damaged } = unzipParts(bad, /./);
    expect([...damaged]).toEqual(['docs/2.pdf']);
    expect(Object.keys(parts).sort()).toEqual(['docs/1.pdf', 'manifest.json']);
    expect(crc32(strToU8('123456789'))).toBe(0xcbf43926);
  });

  it('a part that does not unpack is listed, never "not a zip file"', () => {
    const text = strToU8(Array.from({ length: 4000 }, (_, i) => `line ${i} of a document that packs well`).join('\n'));
    const zipped = zipSync({ 'manifest.json': man(1), 'docs/1.pdf': text }, { level: 6 });
    // docs/1.pdf's packed data: after its local header (30 bytes, its name, its extra field)
    const name = strToU8('docs/1.pdf'), head = zipped.findIndex((_, i) => name.every((b, k) => zipped[i + k] === b)) - 30;
    const v = new DataView(zipped.buffer), start = head + 30 + 10 + v.getUint16(head + 28, true), size = v.getUint32(head + 18, true);
    for (let k = 1; k < 20; k++) {
      const bad = zipped.slice(); bad[start + Math.floor((size * k) / 20)] ^= 0x55;
      const r = unzipParts(bad, /./);
      expect(r.damaged.has('docs/1.pdf')).toBe(true);
      expect(r.parts['manifest.json']).toBeTruthy();
    }
  });

  it('long names are cut on a character boundary and keep their extension', () => {
    const name = `${'L'.repeat(199)}\u{1F4CA} report.pdf`;
    expect(cutName(name, 255)).toBe(name);
    const cut = cutName(`${'L'.repeat(299)}\u{1F4CA} report.pdf`, 255);
    expect(cut.endsWith('.pdf')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(255);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(cut)).toBe(false);
    const m = readManifest({ kind: 'project', name: 'N'.repeat(214), docs: [{ file: 'docs/1.pdf', name }] });
    expect(m).toMatchObject({ name: 'N'.repeat(214), docs: [{ name }] });
  });

  it('Save project in the desktop app counts as saved only once the file is written', async () => {
    // packed in place (no worker in the tests)
    const g = globalThis as Record<string, unknown>, W = g.Worker; delete g.Worker;
    try { await saveTwice(); } finally { g.Worker = W; }
  });
  async function saveTwice() {
    /* (a file opened with its password is not put into a project, which would hold it without its lock) */
    for (const d of controller.list()) await closeDoc(d.id, true);
    const pr = await import('../src/project/project');
    const { newSheet } = await import('../src/office/sheet-io');
    await pr.keepWorkbook({ id: 'Wsave', name: 'Plan', book: [newSheet('Sheet1')] });
    H.saveAsAnswer = null;
    await pr.saveProject();
    expect(H.saveAsCalls.at(-1)?.kind).toBe('brick');
    expect(pr.currentProject()?.dirty).toBe(true);
    H.saveAsAnswer = 'C:\\Docs\\Plan.brick';
    await pr.saveProject();
    expect(pr.currentProject()?.dirty).toBe(false);
    await pr.closeProject(false);
  }

  it('opening the project file that is open now asks first', async () => {
    const pr = await import('../src/project/project');
    for (const d of controller.list()) await closeDoc(d.id, true);
    const file = { name: 'Twice.brick', bytes: zipSync({ 'manifest.json': strToU8(JSON.stringify({ app: 'PDFBrick', kind: 'project', v: 1, name: 'Twice', saved: '2026-12-01T00:00:00Z', docs: [{ file: 'docs/1.pdf', name: 'one.pdf' }], books: [], story: '' })), 'docs/1.pdf': await pdf() }) };
    await pr.openProject(file);
    const n = controller.list().length;
    H.answer = false;
    await pr.openProject(file);
    expect(H.asked.some(q => /is already open/.test(q))).toBe(true);
    expect(controller.list().length).toBe(n);
    await pr.closeProject(false);
  });
});

describe('R1 stale save: each tab saves with the file as it last knew it', () => {
  it('hands back the stamp from opening, then the one from its own save', async () => {
    H.stamps.length = 0;
    await openFiles([{ name: 'stamped.pdf', bytes: await pdf(), path: 'C:\\Docs\\stamped.pdf', stamp: 'opened-1' }]);
    const id = state.activeDoc!;
    await controller.apply(id, rotate([0], 90));
    await saveActive();
    await controller.apply(id, rotate([0], 90));
    await saveActive();
    expect(H.stamps).toEqual(['opened-1', 'written-1']);
    await closeDoc(id);
  });
});

describe('R1 project and drawing save retests (0.7.0 QA blockers, rerun at 0.8.0)', () => {
  const noWorker = async (f: () => Promise<void>) => { const g = globalThis as Record<string, unknown>, W = g.Worker; delete g.Worker; try { await f(); } finally { g.Worker = W; } };

  it('a drawing that cannot be put in stops the project save; no project file is written', () => noWorker(async () => {
    const pr = await import('../src/project/project');
    const id = await openAt('C:\\Docs\\inproject.pdf');
    box(id, 'unsaved drawing');
    const calls = H.saveAsCalls.length;
    const spy = vi.spyOn(controller, 'apply').mockRejectedValueOnce(new Error('layout failed'));
    try { await pr.saveProject(); } finally { spy.mockRestore(); }
    expect(H.saveAsCalls.length).toBe(calls);
    expect(H.toasts.some(m => /project was not saved/.test(m))).toBe(true);
    expect(drawings.isDirty(id)).toBe(true);
    await pr.closeProject(false);
    await closeDoc(id, true);
  }));

  it('a workbook changed while the project is written stays unsaved', () => noWorker(async () => {
    const pr = await import('../src/project/project');
    const { newSheet } = await import('../src/office/sheet-io');
    await pr.keepWorkbook({ id: 'Wrace', name: 'Race', book: [newSheet('Sheet1')] });
    H.saveAsAnswer = 'C:\\Docs\\Race.brick';
    let release!: () => void;
    H.gate = new Promise<void>(r => { release = r; });
    const saving = pr.saveProject();
    await wait(50);
    await pr.keepWorkbook({ id: 'Wrace', name: 'Race', book: [newSheet('Sheet2')] });
    release(); await saving;
    expect(pr.currentProject()?.dirty).toBe(true);
    await pr.closeProject(false);
  }));

  it('a drawing changed while Save lays out the drawings stays unsaved and is kept', async () => {
    const id = await openAt('C:\\Docs\\layout.pdf');
    state.activeDoc = id;
    box(id, 'first');
    const real = controller.apply.bind(controller);
    const spy = vi.spyOn(controller, 'apply').mockImplementationOnce(async (...a: Parameters<typeof controller.apply>) => { box(id, 'during layout'); return real(...a); });
    try { await saveActive(); } finally { spy.mockRestore(); }
    expect(drawings.isDirty(id)).toBe(true);
    expect(JSON.stringify([...drawings.allPages(id)])).toContain('during layout');
    await closeDoc(id, true);
  });

  it('a drawing changed while Flatten runs is not lost', async () => {
    const { commitDrawings } = await import('../src/draw/commit');
    const id = await openAt('C:\\Docs\\flatten.pdf');
    box(id, 'flatten me');
    const real = controller.apply.bind(controller);
    const spy = vi.spyOn(controller, 'apply').mockImplementationOnce(async (...a: Parameters<typeof controller.apply>) => { box(id, 'added during flatten'); return real(...a); });
    try { expect(await commitDrawings(id, 'flatten', true, true)).toBe(true); } finally { spy.mockRestore(); }
    expect(JSON.stringify([...drawings.allPages(id)])).toContain('added during flatten');
    expect(drawings.isDirty(id)).toBe(true);
    const flat = JSON.stringify([...drawings.allPages(id)]);
    expect(flat).not.toContain('flatten me');
    /* undo brings both back; redo leaves only the one drawn during the flatten */
    controller.undo(id);
    expect(JSON.stringify([...drawings.allPages(id)])).toMatch(/flatten me[\s\S]*added during flatten|added during flatten[\s\S]*flatten me/);
    controller.redo(id);
    expect(JSON.stringify([...drawings.allPages(id)])).toBe(flat);
    await closeDoc(id, true);
  });

  it('Save again while a save is being written: the file ends as the work is, and nothing is asked', async () => {
    const id = await openAt('C:\\Docs\\twice.pdf');
    state.activeDoc = id; H.stamps.length = 0; H.asked.length = 0;
    let letGo!: () => void; H.gate = new Promise<void>(r => { letGo = r; });
    await controller.apply(id, rotate([0], 90)); const first = saveActive(); await wait(30);
    await controller.apply(id, rotate([0], 90)); const second = saveActive();
    await controller.apply(id, rotate([0], 90)); const third = saveActive(); await wait(30);
    expect(H.stamps).toHaveLength(1);
    letGo(); H.gate = null;
    expect(await Promise.all([first, second, third])).toEqual([true, true, true]);
    /* (the second began with the stamp the first left, and has all three turns) */
    expect(H.stamps).toEqual([undefined, 'written-1']);
    expect(await angle(H.disk.get('c:\\docs\\twice.pdf'))).toBe(270);
    expect(controller.isDirty(id)).toBe(false); expect(H.asked).toEqual([]);
    await closeDoc(id, true);
  });
});
