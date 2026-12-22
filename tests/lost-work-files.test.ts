// @vitest-environment happy-dom
// Work kept when files are switched, closed, restored after a crash, or changed by a tool: the right file, and never
// without a word.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
type Entry = { key: string; name: string; at: number; bytes: Uint8Array; office?: { lost?: string[] } };
const H = vi.hoisted(() => ({ store: new Map<string, Entry>(), toasts: [] as string[], asked: [] as string[], forms: [] as string[], written: [] as string[] }));
vi.mock('../src/core/recovery', () => ({ recovery: {
  put: async (e: Entry) => { H.store.set(e.key, { ...e }); return true; }, remove: async (k: string) => { H.store.delete(k); },
  list: async () => [...H.store.values()].map(e => ({ key: e.key, name: e.name, at: e.at, size: 1 })), get: async (k: string) => H.store.get(k) ?? null, clear: async () => { H.store.clear(); } } }));
vi.mock('../src/app/dom', async orig => ({ ...(await orig<object>()), toast: (m: string) => { H.toasts.push(m); }, download: () => undefined }));
vi.mock('../src/app/form', async orig => ({ ...(await orig<object>()), ask: async (q: string) => { H.asked.push(q); return false; }, askUnsaved: async (q: string) => { H.asked.push(q); return null; }, askForm: async (q: string, _f: unknown, _y: unknown, note?: string) => { H.forms.push(`${q} ${note ?? ''}`); return null; } }));
vi.mock('../src/app/native', async orig => ({ ...(await orig<object>()), isTauri: () => true, rememberRecent: () => undefined, fileKey: async () => null, allowAgain: async () => 'S1', fileOwner: async () => undefined, claimFile: async () => false,
  saveToPath: async (path: string) => { H.written.push(path); return 'S2'; }, pickSave: async () => { H.written.push('asked where'); return null; } }));
import { PDFDocument } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { controller, state } from '../src/app/state';
import { drawings } from '../src/draw/store';
import { typing } from '../src/app/typing';
import { rotate } from '../src/core/ops';
import { openFiles, switchDoc, closeDoc, runTool, saveActive, wireController, checkRecovery, restoreRecovered, clearCrashCopies, flushCopies } from '../src/app/actions';
import { docLosses } from '../src/office/losses';
import { originOf } from '../src/office/origin';

const pdf = async () => { const d = await PDFDocument.create(); d.addPage([200, 300]); return d.save(); };
const open = async (name: string) => (await openFiles([{ name, bytes: await pdf() }]))[0];
const text = (id: string, words: string) => drawings.change(id, 0, p => { p.texts.push({ id: words, text: words, x: 0, y: 0 }); });
const words = (id: string) => drawings.page(id, 0).texts.map(x => x.text);
const wait = (ms = 20) => new Promise(r => setTimeout(r, ms));
wireController();
beforeEach(() => { H.toasts.length = H.asked.length = H.forms.length = H.written.length = 0; });

describe('typing of the last moment', () => {
  /* (an editor that still has words to keep for the file they were typed in) */
  let left: (() => void) | null = null;
  const editor = () => { const f = left; left = null; f?.(); };
  beforeEach(() => { typing.add(editor); }); afterEach(() => { typing.delete(editor); });
  it('is kept in its file before another one comes in front', async () => {
    const a = await open('a.pdf'), b = await open('b.pdf'); switchDoc(a);
    let front: string | null = null;
    left = () => { front = state.activeDoc; text(a, 'typed'); };
    switchDoc(b);
    expect(front).toBe(a); expect(words(a)).toEqual(['typed']); expect(words(b)).toEqual([]);
  });
  it('is asked about when the file is closed at once', async () => {
    const a = await open('c.pdf');
    left = () => text(a, 'typed');
    await closeDoc(a);
    expect(H.asked.join()).toContain('unsaved changes'); expect(controller.list().some(d => d.id === a)).toBe(true);
  });
  it('is in the file saved at once', async () => {
    const a = await open('e.pdf'); let first = -1;
    left = () => { first = H.written.length; text(a, 'typed'); };
    await saveActive();
    expect(first).toBe(0); expect(words(a)).toEqual(['typed']);
  });
  it('is on the printed pages', async () => {
    const a = await open('f.pdf'); left = () => text(a, 'typed');
    const { snapshot } = await import('../src/app/print');
    expect(await snapshot(a)).not.toBe(controller.current(a).bytes); expect(words(a)).toEqual(['typed']);
  });
  it('is in the crash copy written on the way out', async () => {
    const a = await open('d.pdf');
    left = () => text(a, 'typed');
    dispatchEvent(new Event('pagehide')); await wait();
    expect([...H.store.values()].some(e => e.name === 'd.pdf')).toBe(true);
  });
});

describe('a tool', () => {
  it('never changes another file put in front while it was getting ready', async () => {
    const a = await open('contract.pdf'), b = await open('invoice.pdf'); switchDoc(a); text(a, 'mark');
    const at = { a: controller.current(a).id, b: controller.current(b).id }, run = runTool('page-numbers', rotate([0], 90));
    switchDoc(b); await run;
    expect(controller.current(b).id).toBe(at.b);
    expect(controller.get(a).revisions.some(r => /otate/.test(r.label))).toBe(false);
    expect(H.toasts.join()).toContain('was not started');
    switchDoc(a); await runTool('page-numbers', rotate([0], 90));
    expect(controller.get(a).revisions.some(r => /otate/.test(r.label))).toBe(true);
  });
});

describe('crash copies of a window that is open', () => {
  const held = (names: string[]) => Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: async () => undefined, query: async () => ({ held: names.map(name => ({ name })) }) } });
  afterEach(() => { Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined }); H.store.clear(); state.recoveryOffer = []; });
  const copies = async () => { H.store.clear(); for (const s of ['live', 'dead']) H.store.set(`${s}:d1`, { key: `${s}:d1`, name: `${s}.pdf`, at: Date.now(), bytes: await pdf() }); };
  it('are not offered in another one, nor cleared', async () => {
    await copies(); held(['pdfbrick-window:live']); await checkRecovery();
    expect(state.recoveryOffer.map(o => o.name)).toEqual(['dead.pdf']);
    await clearCrashCopies(); expect([...H.store.keys()]).toEqual(['live:d1']);
  });
  it('are all offered where the browser cannot tell', async () => {
    await copies(); await checkRecovery();
    expect(state.recoveryOffer.map(o => o.name).sort()).toEqual(['dead.pdf', 'live.pdf']);
  });
});

describe('a Word file restored after a crash', () => {
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', rel = (type: string, to: string) => strToU8(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/${type}" Target="${to}"/></Relationships>`);
  const docx = () => zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    '_rels/.rels': rel('officeDocument', 'word/document.xml'), 'word/_rels/document.xml.rels': rel('diagramData', 'diagrams/data1.xml'), 'word/diagrams/data1.xml': strToU8('<x/>'),
    'word/document.xml': strToU8('<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>First.</w:t></w:r></w:p></w:body></w:document>'),
  });
  it('says what would go from it before it is saved over', async () => {
    await openFiles([{ name: 'plan.docx', bytes: docx(), path: 'C:\\w\\plan.docx', stamp: 'S1' }]);
    const id = state.activeDoc!; expect(docLosses(id)).toBeUndefined();
    drawings.change(id, 0, p => { p.frames[0].html += '<p>Added</p>'; });
    flushCopies(); await wait();
    const copy = [...H.store.values()].find(e => e.key.endsWith(`:${id}`))!;
    H.store.clear(); H.store.set('gone:d1', { ...copy, key: 'gone:d1' });
    controller.close(id); drawings.close(id); (await import('../src/office/origin')).forgetOrigin(id);
    await checkRecovery(); await restoreRecovered();
    const back = state.activeDoc!; expect(back).not.toBe(id);
    expect(originOf(back)?.path).toBe('C:\\w\\plan.docx');
    expect(await saveActive()).toBe(false);
    expect(H.forms.join()).toContain('Save over'); expect(H.forms.join()).toContain('SmartArt');
    expect(H.written).toEqual([]);
  }, 60_000);
});
