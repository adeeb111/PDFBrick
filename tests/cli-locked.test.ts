// @vitest-environment happy-dom
/* A PDF that opens without a password but is locked against changes: the command line (and so the AI door) opens it as the
   window does, says the window's words, and does what the file's author allows (core/rights.ts). One that needs a password
   is refused. */
import { beforeAll, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const io = vi.hoisted(() => ({ files: [] as string[], made: {} as Record<string, Uint8Array>, out: [] as { name: string; bytes: Uint8Array }[], done: null as null | { code: number; out: string; err: string } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: never, o?: { headers: Record<string, string> }) => {
  if (c === 'cli_input') { const n = io.files[(a as { index: number }).index]; return new Uint8Array(io.made[n] ?? readFileSync(`tests/fixtures/locked/${n}`)).buffer; }
  if (c === 'cli_output') { io.out.push({ name: decodeURIComponent(o!.headers['x-name']), bytes: a }); return `/out/${o!.headers['x-name']}`; }
  if (c === 'cli_done') io.done = a;
  return null;
} }));
vi.mock('../src/app/state', async orig => { const m = await orig<typeof import('../src/app/state')>(), { nodeRenderer } = await import('./helpers/node-pdfium'); return { ...m, renderer: Object.assign(Object.create(m.renderer), nodeRenderer(), { close: async () => {} }) }; });
import { PDFDocument } from 'pdf-lib';
import { runCli } from '../src/app/cli';
import { lockedSaid } from '../src/app/unlock';
import { refused } from '../src/core/rights';
import { nodeRenderer } from './helpers/node-pdfium';
import { pdfRights } from '../src/core/pdf-rights';

async function go(mode: 'run' | 'read' | 'check', tool: string, file: string, flags: string[] = [], more = {}) {
  io.files = [file]; io.out = []; io.done = null;
  await runCli({ mode, tool, flags, inputs: [file], withs: [], ...more });
  return { ...io.done!, files: io.out };
}
const LOCKED = 'owner-locked.pdf', NEEDS = 'needs-password.pdf', SAID = lockedSaid(LOCKED);

/* locked with a password for the permissions alone: OPEN allows everything, PAGES only its pages to be put in order */
const OPEN = 'open.pdf', PAGES = 'pages.pdf', OWNER = 'owner-test-pw';
beforeAll(async () => {
  const d = await PDFDocument.create(); d.addPage([300, 400]);
  const plain = await d.save();
  type Locker = { withDoc(b: Uint8Array, fn: (e: any, doc: any) => Promise<Uint8Array>): Promise<Uint8Array> };
  const lock = (flags: number) => (nodeRenderer() as unknown as Locker).withDoc(plain, async (e, doc) => { await e.setDocumentEncryption(doc, '', OWNER, flags).toPromise(); return new Uint8Array(await e.saveAsCopy(doc).toPromise()); });
  io.made[OPEN] = await lock(-4); io.made[PAGES] = await lock(1 << 10);
}, 120_000);

describe('locked PDFs on the command line', () => {
  it('a tool its author allows runs on it, with the window\'s words as a warning, and the result keeps its author\'s limits', async () => {
    const r = await go('run', 'rotate', PAGES);
    expect(r.err.trim()).toBe(lockedSaid(PAGES)); expect(r.code).toBe(0);
    expect((await PDFDocument.load(r.files[0].bytes, { ignoreEncryption: true })).getPage(0).getRotation().angle).toBe(90);
    expect(await pdfRights(r.files[0].bytes)).toMatchObject({ assemble: true, edit: false, copy: false });
    const j = await go('run', 'rotate', PAGES, ['--json']);
    expect(JSON.parse(j.out)).toMatchObject({ ok: true, warnings: [lockedSaid(PAGES)] });
  });
  it('a tool its author does not allow is refused in plain words, and nothing is written', async () => {
    const r = await go('run', 'rotate', LOCKED);
    expect(r.code).toBe(1); expect(r.files).toEqual([]); expect(r.err).toContain(refused('assemble'));
    const m = await go('run', 'compress', PAGES);
    expect(m.code).toBe(1); expect(m.files).toEqual([]); expect(m.err).toContain(refused('edit'));
    const w = await go('read', '', PAGES);
    expect(w.code).toBe(1); expect(w.err).toContain(refused('copy'));
  });
  it('a file asked for with -o goes out as the working copy even when nothing changed; a limited one as it was', async () => {
    const r = await go('run', 'remove-annotations', OPEN, [], { outFile: true });
    expect(r.code).toBe(0); expect((await PDFDocument.load(r.files[0].bytes)).isEncrypted).toBe(false);
    expect(r.out).not.toContain('unchanged');
    const p = await go('run', 'word-count', PAGES, [], { outFile: true });
    for (const f of p.files.filter(x => /\.pdf$/.test(x.name))) expect(Buffer.from(f.bytes).equals(Buffer.from(io.made[PAGES]))).toBe(true);
  });
  it('unlock takes the file itself; a limited one needs the password of its permissions; and checking works', async () => {
    const u = await go('run', 'unlock', OPEN);
    expect(u.code).toBe(0); expect(u.files[0].name).toBe('open-unlocked.pdf');
    expect((await PDFDocument.load(u.files[0].bytes)).isEncrypted).toBe(false);
    const no = await go('run', 'unlock', PAGES);
    expect(no.code).toBe(1); expect(no.files).toEqual([]); expect(no.err).toContain('its author limits what may be done with it');
    const yes = await go('run', 'unlock', PAGES, ['--pw', OWNER]);
    expect(yes.err).toBe(''); expect(yes.code).toBe(0);
    expect((await PDFDocument.load(yes.files[0].bytes)).isEncrypted).toBe(false);
    expect(JSON.parse((await go('check', '', LOCKED, ['--pages', '1', '--json'])).out)).toMatchObject({ passed: 1, warnings: [SAID] });
  });
  it('one that needs a password to open is refused everywhere', async () => {
    for (const [mode, tool, flags] of [['run', 'rotate', []], ['run', 'unlock', []], ['read', '', []], ['check', '', ['--pages', '1']]] as const) {
      const r = await go(mode, tool, NEEDS, [...flags]);
      expect(r.code).toBe(1); expect(r.files).toEqual([]); expect(r.err).toMatch(/locked with a password|needs its password/);
    }
  });
});
