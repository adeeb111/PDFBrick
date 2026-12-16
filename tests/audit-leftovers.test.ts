/* The engineering audit of 15 December 2026, its second half: hidden copies and attached files in Redact (PB-A08, A09),
   versions let go (A10), unpack and crash-copy limits (A11, A12), late work (A14), the release chain (A18), and pages or
   objects that would have gone without a word. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { redact } from '../src/secure/redact';
import { hiddenCopies } from '../src/secure/find-elsewhere';
import { DocumentController } from '../src/core/controller';
import { safeUnzip, TooBig } from '../src/formats/zip';
import { checkPairs, onUnchecked } from '../src/core/verify';
import { fewer } from '../src/office/check-package';
import type { Renderer } from '../src/engine/pdfium';

const load = (b: Uint8Array) => PDFDocument.load(b, { updateMetadata: false });

describe('Redact: a second copy that is not seen (PB-A09)', () => {
  /* page 1 is marked; "jane roe" is also shown on page 2, so it is known to be in the file */
  const pages = (onTwo = 'Jane Roe') => ({ withDoc: async (x: Uint8Array, fn: (e: unknown, d: unknown) => Promise<unknown>) => fn({ getPageTextRuns: (_: unknown, p: { index: number }) => ({ toPromise: async () => ({ runs: p.index ? [{ text: onTwo, rect: { origin: { x: 300, y: 300 }, size: { width: 50, height: 10 } } }] : [] }) }), redactTextInRects: () => ({ toPromise: async () => true }), saveAsCopy: () => ({ toPromise: async () => x.slice().buffer }) }, { pages: [{ index: 0 }, { index: 1 }] }) }) as unknown as Renderer;
  const book = async (f: (d: PDFDocument) => void) => { const d = await PDFDocument.create(); d.addPage([600, 800]); d.addPage([600, 800]); d.getPage(1).node.set(PDFName.of('Contents'), d.context.register(d.context.stream('BT (Jane Roe) Tj ET'))); f(d); return d.save(); };
  const form = (d: PDFDocument, s: string) => d.context.register(d.context.stream(`BT (${s}) Tj ET`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9] }));
  const list = (d: PDFDocument, name: string, ref: unknown) => d.getPage(1).node.set(PDFName.of('Resources'), d.context.obj({ XObject: { [name]: ref as never } }));
  it('tells a drawing no page draws, and text in other data, from what the pages show', async () => {
    expect(hiddenCopies(await load(await book(() => {})), ['Jane Roe'])).toMatchObject({ drawn: new Set(), data: new Set() });
    expect(hiddenCopies(await load(await book(d => list(d, 'X', form(d, 'Jane Roe')))), ['Jane Roe']).drawn).toEqual(new Set(['Jane Roe']));
    const shown = await book(d => { list(d, 'X', form(d, 'Jane Roe')); d.getPage(1).node.set(PDFName.of('Contents'), d.context.register(d.context.stream('/X Do'))); });
    expect(hiddenCopies(await load(shown), ['Jane Roe']).drawn.size).toBe(0);
    const data = await book(d => d.catalog.set(PDFName.of('Extra'), d.context.obj({ Note: PDFString.of('for Jane Roe only') })));
    expect(hiddenCopies(await load(data), ['Jane Roe']).data).toEqual(new Set(['Jane Roe']));
    expect(hiddenCopies(await load(data), ['Jan']).data.size).toBe(0);
  });
  const marks = new Map([[0, [{ x: 10, y: 10, w: 20, h: 20 }]]]);
  it('takes the drawing nobody sees out of the file', async () => {
    const b = await book(d => list(d, 'X', form(d, 'Jane Roe'))), r = await redact(pages(), b, marks, false, ['Jane Roe']);
    expect(hiddenCopies(await load(r.out), ['Jane Roe']).drawn.size).toBe(0);
  });
});

describe('Redact: a confidential file (PB-A08)', () => {
  const none = { withDoc: async (b: Uint8Array, fn: (e: unknown, d: unknown) => Promise<unknown>) => fn({ getPageTextRuns: () => ({ toPromise: async () => ({ runs: [] }) }), redactTextInRects: () => ({ toPromise: async () => true }), saveAsCopy: () => ({ toPromise: async () => b.slice().buffer }) }, { pages: [{ index: 0 }] }) } as unknown as Renderer;
  it('has no attached files left, whatever could be read in them', async () => {
    const d = await PDFDocument.create(); d.addPage([600, 800]);
    await d.attach(strToU8('%PDF- cannot be read here'), 'x.pdf'); await d.attach(strToU8('about Jane Roe'), 'a.txt');
    const b = await d.save(), marks = new Map([[0, [{ x: 10, y: 10, w: 20, h: 20 }]]]);
    expect(await redact(none, b, marks, false, ['jane roe'])).toMatchObject({ passed: false, attached: 'holding' });
    const r = await redact(none, b, marks, false, ['jane roe'], true);
    expect(r).toMatchObject({ passed: true, attached: undefined });
    expect(new TextDecoder('latin1').decode(r.out)).not.toContain('EmbeddedFile');
  });
});

it('the versions before a confidential redaction are let go (PB-A10)', async () => {
  const d = await PDFDocument.create(); d.addPage(); d.addPage();
  const c = new DocumentController(), id = await c.open('a.pdf', await d.save());
  await c.apply(id, { kind: 'x', label: 'x', run: async b => { const p = await PDFDocument.load(b); p.removePage(0); return p.save(); } });
  expect(c.canUndo(id)).toBe(true);
  const now = c.current(id);
  c.forgetOthers(id);
  expect([c.canUndo(id), c.canRedo(id), c.get(id).revisions.length, c.current(id) === now, c.isDirty(id)]).toEqual([false, false, 1, true, true]);
});

describe('limits', () => {
  it('text that unpacks to more than its share is refused, though the whole is allowed (PB-A11)', () => {
    const xml = new Uint8Array(700_000), z = zipSync({ 'a.xml': xml, 'b.XML': xml, 'c.png': new Uint8Array(300_000) });
    expect(Object.keys(safeUnzip(z, { maxTotal: 4_000_000 })).length).toBe(3);
    expect(() => safeUnzip(z, { maxTotal: 2_000_000 })).toThrow(TooBig);
    expect(Object.keys(safeUnzip(z, { maxTotal: 2_000_000, maxText: 2_000_000 })).length).toBe(3);
  });
  it('every timeout says what becomes of late work (PB-A14)', () => {
    /* the type asks for it: a call without it does not compile */
    expect(readFileSync(join(__dirname, '../src/core/time-limit.ts'), 'utf8')).toMatch(/onLate: \(\(\) => void\) \| 'dropped'\)/);
  });
});

describe('crash copies have one budget for all of them (PB-A12)', () => {
  const g = globalThis as { indexedDB?: unknown }, was = g.indexedDB;
  afterEach(() => { g.indexedDB = was; });
  it('one past it is not made, the others stay, and a document\'s own last copy gives its place up', async () => {
    const { recovery, MAX_ALL_BYTES } = await import('../src/core/recovery');
    const stores: Record<string, Map<string, { key: string }>> = { docs: new Map(), meta: new Map([['old', { key: 'old', size: MAX_ALL_BYTES - 100 }]]) as never };
    const req = <T,>(fn: () => T) => { const r: { result?: T; onsuccess?: () => void } = {}; r.result = fn(); queueMicrotask(() => r.onsuccess?.()); return r; };
    const db = { objectStoreNames: { contains: () => true }, close() {}, transaction: () => { const t: Record<string, unknown> = { objectStore: (n: string) => ({ getAll: () => req(() => [...stores[n].values()]), put: (v: { key: string }) => req(() => stores[n].set(v.key, v)) }) }; setTimeout(() => (t.oncomplete as () => void)?.()); return t; } };
    g.indexedDB = { open: () => { const r: Record<string, unknown> = { result: db }; queueMicrotask(() => (r.onsuccess as () => void)()); return r; } };
    const e = (key: string, n: number, drawings?: string) => ({ key, name: key, at: 1, bytes: new Uint8Array(n), drawings });
    expect(await recovery.put(e('a', 60))).toBe(true);
    expect(await recovery.put(e('b', 60))).toBe(false);
    expect(await recovery.put(e('a', 90))).toBe(true);
    /* the drawings kept beside it count too */
    expect(await recovery.put(e('a', 90, 'x'.repeat(20)))).toBe(false);
    expect([...stores.meta.keys()]).toEqual(['old', 'a']);
  });
});

describe('what a check did not get to is said', () => {
  const all = (n: number) => [...Array(n).keys()].map(i => [i, i] as [number, number]);
  const slow = (ms: number) => ({ withDoc: async (b: Uint8Array, f: (e: unknown, d: unknown) => unknown) => f(b, { pages: Array(b[0]).fill(0) }), pixels: async () => { if (ms) await new Promise(r => setTimeout(r, ms)); return { data: new Uint8ClampedArray(16), width: 2, height: 2 }; } }) as never;
  it('when its caller stops waiting, once, with how many', async () => {
    const said = vi.fn(); onUnchecked(said);
    const stop = new AbortController(), file = Uint8Array.of(50, 1);
    setTimeout(() => stop.abort(), 120);
    expect(await checkPairs(slow(5), file, file, 50, all(50), 8, stop.signal)).toBeNull();
    expect(said).toHaveBeenCalledOnce();
    expect(said.mock.calls[0][0]).toBeGreaterThan(0); expect(said.mock.calls[0][0]).toBeLessThanOrEqual(50);
    said.mockClear();
    const late = new AbortController();
    expect(await checkPairs(slow(0), file, file, 50, all(50), 8, late.signal)).toBeNull();
    late.abort();
    expect(said).not.toHaveBeenCalled();
    onUnchecked(() => {});
  });
  it('an Office file that lost a chart with everything that named it', () => {
    const was = new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus/chart-deck.pptx'))), z = unzipSync(was);
    expect(fewer(was, was)).toEqual([]);
    for (const n of Object.keys(z)) if (/\/charts\/chart/.test(n)) delete z[n];
    expect(fewer(was, zipSync(z))).toEqual(['charts']);
  });
});

describe('the release chain (PB-A18)', () => {
  const wf = (f: string) => readFileSync(join(__dirname, '../.github/workflows', f), 'utf8');
  it('states what made each download, and a published installer must be one built here', () => {
    for (const f of ['windows.yml', 'store.yml']) { expect(wf(f)).toMatch(/actions\/attest-build-provenance@[0-9a-f]{40}/); expect(wf(f)).toMatch(/attestations: write/); }
    expect(wf('windows.yml')).toMatch(/gh attestation verify [^\n]*--source-digest/);
    /* (the job that runs the packages' own code never has the right to sign) */
    expect(/\n {2}build:\n([\s\S]*?)\n {2}audit:/.exec(wf('windows.yml').replace(/\r/g, ''))![1]).not.toMatch(/id-token|: write/);
  });
  it('an installer has the same contents before and after it is signed by hand, and others when it was changed', () => {
    const py = process.platform === 'win32' ? 'python' : 'python3', dir = mkdtempSync(join(tmpdir(), 'pb-unsigned-'));
    const out = (b: Uint8Array) => { writeFileSync(join(dir, 'a.exe'), b); execFileSync(py, [join(__dirname, '../scripts/unsigned.py'), join(dir, 'a.exe'), join(dir, 'a.c')], { stdio: 'pipe' }); return readFileSync(join(dir, 'a.c')); };
    /* a program's headers, 5 bytes past a multiple of 8 */
    const exe = new Uint8Array(1029).fill(7), v = new DataView(exe.buffer);
    exe.set(strToU8('MZ')); v.setUint32(0x3c, 128, true); exe.set([0x50, 0x45, 0, 0], 128); v.setUint16(152, 0x20b, true); v.setUint32(152 + 64, 1234, true); v.setBigUint64(152 + 112 + 32, 0n, true);
    const signed = new Uint8Array(1032 + 64).fill(9); signed.set(exe); signed.fill(0, 1029, 1032);
    const s = new DataView(signed.buffer); s.setUint32(152 + 64, 99, true); s.setUint32(152 + 144, 1032, true); s.setUint32(152 + 148, 64, true);
    expect(out(signed).equals(out(exe))).toBe(true);
    const other = signed.slice(); other[900] ^= 1;
    expect(out(other).equals(out(exe))).toBe(false);
    /* something added after the signature is not passed over */
    expect(() => out(Uint8Array.from([...signed, 1]))).toThrow();
  });
});
