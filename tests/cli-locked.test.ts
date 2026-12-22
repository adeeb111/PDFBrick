// @vitest-environment happy-dom
/* A PDF that opens without a password but is locked against changes: the command line (and so the AI door) opens it as the
   window does, says the window's words, and writes a file without the locks. One that needs a password is refused. */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const io = vi.hoisted(() => ({ files: [] as string[], out: [] as { name: string; bytes: Uint8Array }[], done: null as null | { code: number; out: string; err: string } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: never, o?: { headers: Record<string, string> }) => {
  if (c === 'cli_input') return new Uint8Array(readFileSync(`tests/fixtures/locked/${io.files[(a as { index: number }).index]}`)).buffer;
  if (c === 'cli_output') { io.out.push({ name: decodeURIComponent(o!.headers['x-name']), bytes: a }); return `/out/${o!.headers['x-name']}`; }
  if (c === 'cli_done') io.done = a;
  return null;
} }));
vi.mock('../src/app/state', async orig => { const m = await orig<typeof import('../src/app/state')>(), { nodeRenderer } = await import('./helpers/node-pdfium'); return { ...m, renderer: Object.assign(Object.create(m.renderer), nodeRenderer(), { close: async () => {} }) }; });
import { PDFDocument } from 'pdf-lib';
import { runCli } from '../src/app/cli';
import { lockedSaid } from '../src/app/unlock';

async function go(mode: 'run' | 'read' | 'check', tool: string, file: string, flags: string[] = [], more = {}) {
  io.files = [file]; io.out = []; io.done = null;
  await runCli({ mode, tool, flags, inputs: [file], withs: [], ...more });
  return { ...io.done!, files: io.out };
}
const LOCKED = 'owner-locked.pdf', NEEDS = 'needs-password.pdf', SAID = lockedSaid(LOCKED);

describe('locked PDFs on the command line', () => {
  it('a tool runs on it, with the window\'s words as a warning and no locks on the result', async () => {
    const r = await go('run', 'rotate', LOCKED);
    expect(r.code).toBe(0); expect(r.err.trim()).toBe(SAID);
    expect((await PDFDocument.load(r.files[0].bytes)).getPage(0).getRotation().angle).toBe(90);
    const j = await go('run', 'rotate', LOCKED, ['--json']);
    expect(JSON.parse(j.out)).toMatchObject({ ok: true, warnings: [SAID] });
  });
  it('a file asked for with -o goes out as the working copy even when nothing changed', async () => {
    const r = await go('run', 'remove-annotations', LOCKED, [], { outFile: true });
    expect(r.code).toBe(0); expect((await PDFDocument.load(r.files[0].bytes)).isEncrypted).toBe(false);
    expect(r.out).not.toContain('unchanged');
  });
  it('unlock takes the file itself, and checking works', async () => {
    const u = await go('run', 'unlock', LOCKED);
    expect(u.code).toBe(0); expect(u.files[0].name).toBe('owner-locked-unlocked.pdf');
    expect((await PDFDocument.load(u.files[0].bytes)).isEncrypted).toBe(false);
    expect(JSON.parse((await go('check', '', LOCKED, ['--pages', '1', '--json'])).out)).toMatchObject({ passed: 1, warnings: [SAID] });
  });
  it('one that needs a password to open is refused everywhere', async () => {
    for (const [mode, tool, flags] of [['run', 'rotate', []], ['run', 'unlock', []], ['read', '', []], ['check', '', ['--pages', '1']]] as const) {
      const r = await go(mode, tool, NEEDS, [...flags]);
      expect(r.code).toBe(1); expect(r.files).toEqual([]); expect(r.err).toMatch(/locked with a password|needs its password/);
    }
  });
});
