// @vitest-environment happy-dom
// After words are taken out of an open file, the file on disk still has them until it is saved (owner's source review,
// December 2026). Its path is held: the index of your folders does not read it back, and Ask does not learn from it,
// until the version with the words taken out is saved over it (checked against the undo history) or the file is closed
// without that. The hold is kept in localStorage, so a restart does not let it go.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
/* (MindBot's facts are made in a worker, and the one above never answers) */
vi.mock('../src/mindbot/facts', () => ({ saveFacts: () => undefined }));
const H = vi.hoisted(() => ({ disk: new Map<string, Uint8Array>(), how: 'discard' as 'discard' | 'save' | null, saveAs: 'C:\\Docs\\copy.pdf' as string | null, text: 'Account Zeltrax-4471', gate: null as null | Promise<void>, reading: null as null | (() => void), forgot: [] as string[], asked: [] as string[], answer: {} as Record<string, string> | null, changed: false }));
vi.mock('../src/core/recovery', () => ({ MAX_RECOVERY_BYTES: 1 << 28, recovery: { put: async () => true, remove: async () => {}, list: async () => [], get: async () => null, clear: async () => {} } }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<typeof import('../src/app/dom')>()), toast: () => {}, download: () => undefined }));
vi.mock('../src/app/form', async orig => ({ ...(await orig<typeof import('../src/app/form')>()), ask: async () => true, askUnsaved: async () => H.how, askForm: async (title: string) => { H.asked.push(title); return H.answer; } }));
vi.mock('../src/app/native', async orig => ({
  ...(await orig<typeof import('../src/app/native')>()),
  isTauri: () => true, rememberRecent: () => undefined, fileKey: async () => null,
  saveToPath: async (path: string, bytes: Uint8Array, over?: boolean) => { if (H.changed && !over) throw new Error('CHANGED: x'); H.changed = false; H.disk.set(path.toLowerCase(), bytes.slice()); return 'stamp'; },
  saveAsPath: async (_n: string, bytes: Uint8Array) => { const p = H.saveAs; if (p) H.disk.set(p.toLowerCase(), bytes.slice()); return p; },
}));
/* the folder index: one folder with one PDF, read through a stand-in for the page text */
import './fake-idb';
const indexedPaths = async () => (await (await import('../src/search/folders')).indexed()).map(e => e.path);
vi.mock('../src/core/kit', async () => ({ kit: { ...(await import('../kit/src/client')).makeKit(), pdfReader: () => ({ read: async () => { H.reading?.(); if (H.gate) await H.gate; return { pages: [{ page: 1, lines: [H.text] }], total: 1 }; } }) } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (cmd: string, o?: { path?: string }) => {
  if (cmd === 'kept_forget') { H.forgot.push(o?.path ?? 'all'); return null; }
  if (cmd === 'search_folders') return ['C:\\Docs'];
  if (cmd === 'list_search_files') return [{ path: 'C:\\Docs\\a.pdf', size: 10, modified: Date.now() }];
  return new ArrayBuffer(4);
} }));
import { PDFDocument } from 'pdf-lib';
import { controller, state, renderer } from '../src/app/state';
import { rotate } from '../src/core/ops';
import { openFiles, saveActive, closeDoc, wireController, wasPutBack } from '../src/app/actions';

const P = 'C:\\Docs\\a.pdf';
async function pdf() { const d = await PDFDocument.create(); d.addPage([200, 300]); return d.save(); }
async function openAt(path: string) { await openFiles([{ name: path.split('\\').pop()!, bytes: await pdf(), path }]); return state.activeDoc!; }
/* a change standing in for Redact (what it takes out does not matter here: the hold follows the revision) */
async function redactAt(id: string, path = P) { const rev = await controller.apply(id, rotate([0], 90)); (await import('../src/secure/redact-hold')).hold(id, path, rev); return rev; }
const held = async (p = P) => (await import('../src/secure/redact-hold')).isHeld(p);
const words = async () => { const F = await import('../src/search/folders'); return [...(await F.filesWords((await F.indexed()).map(e => e.path))).values()].flatMap(e => e.units.map(u => u.text)).join(' '); };
(renderer as unknown as { sync: unknown }).sync = async () => ({ doc: { pages: [{}] } });
state.prefs.openPdf = 'edit' as never;
wireController();
beforeEach(async () => {
  H.how = 'discard'; H.saveAs = 'C:\\Docs\\copy.pdf'; H.text = 'Account Zeltrax-4471';
  for (const d of controller.list()) await closeDoc(d.id, true);
  localStorage.removeItem('pdfbrick.redact.held');
});

describe('the copies kept before each save (kept.rs)', () => {
  it('none of the file stays once it is saved with the words taken out; an ordinary save, or one with the change undone, leaves them', async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    H.forgot.length = 0;
    const id = await openAt(P);
    await controller.apply(id, rotate([0], 90));
    expect(await saveActive()).toBe(true);
    await redactAt(id);
    controller.undo(id);
    await saveActive();
    expect(H.forgot).toEqual([]);
    controller.redo(id);
    expect(await saveActive()).toBe(true);
    await vi.waitFor(() => expect(H.forgot).toEqual([P]));
  });
  /* found 2026-12-21: with one redaction gone from the undo history, no save counted as taking words out any more */
  it.each([
    ['undone and redacted again another way', async (id: string) => { controller.undo(id); await redactAt(id); }],
    ['followed by one that keeps no older version', async (id: string) => { await redactAt(id); controller.forgetOthers(id); }],
  ])('a redaction %s: the next save clears them and lets the file go', async (_how, then) => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    H.forgot.length = 0;
    const id = await openAt(P);
    await redactAt(id); await then(id);
    expect((await import('../src/secure/redact-hold')).takesOut(id, P)).toBe(true);
    expect(await saveActive()).toBe(true);
    await vi.waitFor(() => expect(H.forgot).toEqual([P]));
    expect(await held()).toBe(false);
  });
  it('the second of two redactions undone: the words of the first leave the copies, and the file stays held', async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    H.forgot.length = 0;
    const id = await openAt(P);
    await redactAt(id); await redactAt(id); controller.undo(id);
    expect(await saveActive()).toBe(true);
    await vi.waitFor(() => expect(H.forgot).toEqual([P]));
    expect(await held()).toBe(true);
  });
});

describe('other ways a redaction gets to its file', () => {
  const start = () => { (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}; H.forgot.length = 0; };
  it('restored after a crash: the save takes the words out as it would have before it', async () => {
    start();
    const A = await import('../src/app/actions'), { recovery } = await import('../src/core/recovery');
    const kept: import('../src/core/recovery').RecoveryEntry[] = [], put = vi.spyOn(recovery, 'put').mockImplementation(async e => { kept.push(e); return true; });
    const id = await openAt(P);
    await redactAt(id); A.flushCopies();
    expect(kept.at(-1)!.redacted).toBe(P);
    /* (the crash: nothing is closed properly; the hold itself is on the disk) */
    const entry = { ...kept.at(-1)!, key: 'before:1' };
    await closeDoc(id, true); await new Promise(r => setTimeout(r, 0));
    vi.spyOn(recovery, 'get').mockResolvedValue(entry);
    state.recoveryOffer = [{ key: entry.key, name: entry.name, at: 1, size: 1, path: P }];
    await A.restoreRecovered();
    const back = state.activeDoc!;
    expect(await held()).toBe(true);
    expect((await import('../src/secure/redact-hold')).takesOut(back, P)).toBe(true);
    H.saveAs = P;
    expect(await saveActive(true)).toBe(true);
    await vi.waitFor(() => expect(H.forgot).toEqual([P]));
    expect(await held()).toBe(false);
    put.mockRestore(); vi.restoreAllMocks();
  });
  it('Save as over the original, written another way by Windows', async () => {
    start();
    const id = await openAt('\\\\?\\C:\\Docs\\a.pdf');
    await redactAt(id, '\\\\?\\C:\\Docs\\a.pdf');
    expect(await held('c:/docs/A.pdf')).toBe(true);
    H.saveAs = P;
    expect(await saveActive(true)).toBe(true);
    await vi.waitFor(() => expect(H.forgot).toHaveLength(1));
    expect(await held()).toBe(false);
  });
  it('a kept copy opened, redacted and saved over its file', async () => {
    start();
    const A = await import('../src/app/actions');
    await openFiles([{ name: 'a (2026-12-21).pdf', bytes: await pdf(), copyOf: P }]);
    const id = state.activeDoc!;
    expect(A.pathOf(id)).toBeUndefined();
    await redactAt(id, A.fileOf(id));
    H.saveAs = P;
    expect(await saveActive()).toBe(true);
    await vi.waitFor(() => expect(H.forgot).toEqual([P]));
  });
  it('saved, undone and saved, then redone and saved: the version with the words leaves no copy', async () => {
    start();
    const id = await openAt(P), h = await import('../src/secure/redact-hold');
    await redactAt(id); await saveActive();
    controller.undo(id); await saveActive();
    controller.redo(id);
    expect(h.takesOut(id, P)).toBe(true);
    await saveActive();
    await vi.waitFor(() => expect(H.forgot).toEqual([P, P]));
  });
  it('saved as another file and redacted again: both files are let go on closing', async () => {
    start();
    const id = await openAt(P);
    await redactAt(id); await saveActive(true);
    await redactAt(id, 'C:\\Docs\\copy.pdf'); await saveActive();
    expect([await held(), await held('C:\\Docs\\copy.pdf')]).toEqual([true, false]);
    await closeDoc(id); await new Promise(r => setTimeout(r, 0));
    expect([await held(), await held('C:\\Docs\\copy.pdf')]).toEqual([false, false]);
  });
  it('a project put inside a PDF over the file', async () => {
    start();
    const id = await openAt(P), h = await import('../src/secure/redact-hold');
    h.copiedTo(P); expect(H.forgot).toEqual([]);
    await redactAt(id); h.copiedTo(P);
    await vi.waitFor(() => expect(H.forgot).toEqual([P]));
    expect(await held()).toBe(true);
  });
});

describe('the index and Ask leave a held file alone', () => {
  it('the next index check does not read the original back in, and reads the saved file once the hold goes', async () => {
    const F = await import('../src/search/folders');
    await F.refreshIndex();
    expect(await words()).toContain('Zeltrax-4471');
    const id = await openAt(P);
    const rev = await redactAt(id);
    const { forgetRedacted } = await import('../src/secure/redact-forget');
    expect(await forgetRedacted(P, ['Zeltrax-4471'])).toEqual([]);
    await F.refreshIndex();
    expect(await words()).not.toContain('Zeltrax-4471');
    expect(await indexedPaths()).toEqual([]);
    /* (Ask reads the index: it is not given the file either) */
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    expect((await (await import('../src/agent/ask-docs')).indexDocs()).map(d => d.path)).toEqual([]);
    expect(rev.keep).toBe(true);
    /* saved with the words taken out: let go, and read again as it is now */
    H.text = 'Account [removed]';
    expect(await saveActive()).toBe(true);
    expect(await held()).toBe(false);
    expect(rev.keep).toBe(false);
    await F.refreshIndex();
    expect(await words()).toContain('[removed]');
    expect(await words()).not.toContain('Zeltrax');
  });

  it('a file held while the index was reading it is not kept', async () => {
    const F = await import('../src/search/folders');
    await F.forgetIndex();
    const id = await openAt(P);
    let open!: () => void;
    H.gate = new Promise(r => { open = r; });
    const reading = new Promise<void>(r => { H.reading = r; });
    const slow = F.refreshIndex();
    await reading;
    await redactAt(id);
    open(); H.gate = null; H.reading = null;
    await slow;
    expect(await indexedPaths()).toEqual([]);
  });

  it('the learner keeps nothing from the files (MindBot answers, and forgets a held file itself), so a hold has nothing there to leave out', () => {
    const src = readFileSync('src/agent/learner.ts', 'utf8');
    expect(src).not.toMatch(/saveKnow|saveGraph|learnKnowledge|indexDocs/);
  });
});

describe('when the hold goes', () => {
  it('Undo past the change, then Save, keeps it held; saved with the change, it goes', async () => {
    const id = await openAt(P);
    await redactAt(id);
    controller.undo(id);
    /* (undone, then saved: the file on disk has the words again) */
    expect(await saveActive()).toBe(true);
    expect(await held()).toBe(true);
    controller.redo(id);
    expect(await saveActive()).toBe(true);
    expect(await held()).toBe(false);
  });

  it('Undo past the change and another change instead: saving that keeps it held', async () => {
    const id = await openAt(P);
    await redactAt(id);
    controller.undo(id);
    await controller.apply(id, rotate([0], 180));
    expect(await saveActive()).toBe(true);
    expect(await held()).toBe(true);
    /* closing it lets it go: the file on disk is what was chosen */
    await closeDoc(id);
    await new Promise(r => setTimeout(r, 0));
    expect(await held()).toBe(false);
  });

  it('closed without saving: it goes (the file on disk is the original, by choice)', async () => {
    const id = await openAt(P);
    await redactAt(id);
    H.how = 'discard';
    await closeDoc(id);
    await new Promise(r => setTimeout(r, 0));
    expect(controller.list().some(d => d.id === id)).toBe(false);
    expect(await held()).toBe(false);
  });

  it('saved as another file: still held until it is closed', async () => {
    const id = await openAt(P);
    await redactAt(id);
    expect(await saveActive(true)).toBe(true);
    expect(H.disk.has('c:\\docs\\copy.pdf')).toBe(true);
    expect(await held()).toBe(true);
    await closeDoc(id);
    await new Promise(r => setTimeout(r, 0));
    expect(await held()).toBe(false);
  });

  it('is kept across a restart, and goes when that file is opened and closed again', async () => {
    const id = await openAt(P);
    await redactAt(id);
    expect(JSON.parse(localStorage.getItem('pdfbrick.redact.held')!)).toEqual(['c:/docs/a.pdf']);
    /* the app closes without closing the document (a crash): a new start reads the hold back */
    vi.resetModules();
    expect(await held()).toBe(true);
    expect(await held('c:/DOCS/a.pdf')).toBe(true);
    await closeDoc(id, true);
    await new Promise(r => setTimeout(r, 0));
    expect((await import('../src/secure/redact-hold')).isHeld(P)).toBe(false);
    expect(localStorage.getItem('pdfbrick.redact.held')).toBeNull();
  });

  it('PDFBrick closing lets go of the files its open documents held', async () => {
    const id = await openAt(P);
    await redactAt(id);
    const h = await import('../src/secure/redact-hold');
    h.leaving();
    expect(h.isHeld(P)).toBe(false);
    expect(readFileSync('src/app/shell.ts', 'utf8')).toContain("await import('../secure/redact-hold').then(h => h.leaving())");
  });
});

describe('saving over a file that is not the version opened', () => {
  it('names what happened: put back from History here, or changed by another program', async () => {
    const id = await openAt(P);
    H.asked.length = 0; H.answer = { how: 'over' };
    await controller.apply(id, rotate([0], 90)); await wasPutBack('c:/docs/a.pdf'); H.changed = true;
    expect(await saveActive()).toBe(true);
    await controller.apply(id, rotate([0], 90)); H.changed = true;
    expect(await saveActive()).toBe(true);
    expect(H.asked).toEqual(['a.pdf was put back to an earlier version', 'a.pdf was changed outside PDFBrick']);
  });
});

it('on Linux a file opened through a link, or with .. or // in its path, is held as the one file it is', async () => {
  const g = globalThis as { __PDFBRICK_LINUX__?: boolean }; g.__PDFBRICK_LINUX__ = true;
  try {
    const { realPath, pathKey } = await import('../src/core/paths'), { hold, isHeld, closed } = await import('../src/secure/redact-hold'), REAL = '/home/a/Docs/Report.pdf', LINK = '/home/a/link/Report.pdf';
    const id = await openAt(P), rev = await controller.apply(id, rotate([0], 90));
    /* (held before the disk was asked, as after a crash) */
    void hold(id, LINK, rev); expect(await held(REAL)).toBe(false);
    realPath(LINK, REAL); realPath('/home/a/x/..//Docs/Report.pdf', REAL);
    for (const p of [REAL, LINK, '/home/a/x/..//Docs/Report.pdf']) expect(isHeld(p), p).toBe(true);
    expect(isHeld('/home/a/Docs/report.pdf')).toBe(false); expect(pathKey('/a\\b')).toBe('/a\\b');
    closed(id, LINK); expect(isHeld(REAL)).toBe(false); expect(isHeld(LINK)).toBe(false);
  } finally { delete g.__PDFBRICK_LINUX__; }
});
