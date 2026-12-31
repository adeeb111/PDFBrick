// @vitest-environment happy-dom
// Found by testing 1.3.0 as an AI app uses it: Bates numbers over several files, settings of tools that work on a second
// file, a chart on another page, a file that cannot be searched.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const io = vi.hoisted(() => ({ files: new Map<string, Uint8Array>(), inputs: [] as string[], withs: [] as string[], out: [] as Uint8Array[], done: null as null | { code: number; out: string; err: string } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: never) => {
  if (c === 'cli_input') { const { index, kind } = a as { index: number; kind?: string }, name = (JSON.stringify(a).includes('with') || kind === 'with' ? io.withs : io.inputs)[index]; return io.files.get(name)!.slice().buffer; }
  if (c === 'cli_output') { io.out.push(a); return '/out/x.pdf'; }
  if (c === 'cli_done') io.done = a;
  return null;
} }));
vi.mock('../src/app/state', async orig => { const m = await orig<typeof import('../src/app/state')>(), { nodeRenderer } = await import('./helpers/node-pdfium'); return { ...m, renderer: Object.assign(Object.create(m.renderer), nodeRenderer(), { close: async () => {} }) }; });
/* (the stamp's font is not here: what it is asked to write is kept instead) */
const drawn = vi.hoisted(() => [] as string[]);
vi.mock('../src/tools/_text', async orig => { const m = await orig<typeof import('../src/tools/_text')>(); m.Stamper.prototype.draw = async function (_p, lines) { drawn.push(...lines.map(l => (l as { s: string }).s)); }; return m; });
/* (the kit's worker is not here: its work is done in the test itself) */
vi.mock('../src/core/kit', async () => ({ kit: (await import('../kit/src/client')).makeKit() }));
import { PDFDocument } from 'pdf-lib';
import { runCli } from '../src/app/cli';
import { findWords } from '../src/app/cli-read';

const pages = async (n: number) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([300, 300]).drawText('text'); return d.save(); };
async function go(mode: 'run' | 'help', tool: string, inputs: string[], withs: string[] = [], flags: string[] = []) {
  io.inputs = inputs; io.withs = withs; io.out = []; io.done = null;
  await runCli({ mode, tool, flags: ['--json', ...flags], inputs, withs } as never);
  return { code: io.done!.code, lines: io.done!.out.trim().split('\n').filter(Boolean).map(l => JSON.parse(l)), err: io.done!.err };
}

describe('tools for AI apps', () => {
  it('Bates numbers run on from file to file, and stop at one that fails', async () => {
    io.files.set('a.pdf', await pages(2)); io.files.set('b.pdf', await pages(3)); io.files.set('bad.pdf', new TextEncoder().encode('no'));
    const r = await go('run', 'bates', ['a.pdf', 'b.pdf'], [], ['--start=5']);
    expect(r.lines.map(l => l.ok)).toEqual([true, true]);
    expect(drawn).toEqual([5, 6, 7, 8, 9].map(n => `ABC00000${n}`));
    const f = await go('run', 'bates', ['a.pdf', 'bad.pdf', 'b.pdf']);
    expect(f.lines.map(l => l.ok)).toEqual([true, false, false]); expect(f.lines[2].warnings.join()).toMatch(/not numbered.*bad\.pdf/);
  });
  it('the settings of Overlay are found with its second file, and an unknown setting names the real ones', async () => {
    const r = await go('help', 'overlay', ['a.pdf'], ['b.pdf']);
    expect(r.lines[0].settings.length).toBeGreaterThan(1);
    const w = await go('run', 'overlay', ['a.pdf'], ['b.pdf'], ['--wher=x']);
    expect(w.code).toBe(2); for (const s of r.lines[0].settings) expect(w.lines[0].warnings.join()).toContain(s.flag.slice(2));
  });
  it('Chart to table takes a page', async () => {
    const r = await go('help', 'chart-data', ['b.pdf']); expect(r.lines[0].settings[0]).toMatchObject({ flag: '--page', max: 3 });
  });
  it('a picture is not searched, and that is said', async () => {
    await expect(findWords({ name: 'x.png', bytes: Uint8Array.of(0x89, 0x50, 0, 0) } as never, 'word')).rejects.toThrow(/not a kind of file/);
    expect((await findWords({ name: 'x.txt', bytes: new TextEncoder().encode('a word') } as never, 'word')).hits.length).toBe(1);
    expect((await findWords({ name: 'x.log', bytes: new TextEncoder().encode('a word') } as never, 'word')).hits.length).toBe(1);
  });
});
