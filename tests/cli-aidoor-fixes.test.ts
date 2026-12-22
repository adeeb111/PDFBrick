// @vitest-environment happy-dom
// The command line as an AI app uses it: what a strict PDF/A checker would refuse is a warning, and a result never goes
// under a name that says another kind of file.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
const io = vi.hoisted(() => ({ file: new Uint8Array(), out: [] as string[], done: null as null | { code: number; out: string; err: string } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: never, o?: { headers: Record<string, string> }) => {
  if (c === 'cli_input') return io.file.slice().buffer;
  if (c === 'cli_output') { io.out.push(decodeURIComponent(o!.headers['x-name'])); return '/out/x.pdf'; }
  if (c === 'cli_done') io.done = a;
  return null;
} }));
vi.mock('../src/app/state', async orig => { const m = await orig<typeof import('../src/app/state')>(), { nodeRenderer } = await import('./helpers/node-pdfium'); return { ...m, renderer: Object.assign(Object.create(m.renderer), nodeRenderer(), { close: async () => {} }) }; });
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { runCli, wrongEnding } from '../src/app/cli';

async function go(tool: string, outName?: string) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); d.addPage([300, 300]).drawText('text', { font: f });
  io.file = new Uint8Array(await d.save()); io.out = []; io.done = null;
  await runCli({ mode: 'run', tool, flags: ['--json'], inputs: ['a.pdf'], withs: [], ...(outName ? { outFile: true, outName } : {}) });
  return { code: io.done!.code, ...JSON.parse(io.done!.out) as { ok: boolean; wrote: string[]; messages: string[]; warnings: string[] } };
}

describe('the AI door', () => {
  it('pdfa: what stops a strict validator is in warnings, once', async () => {
    const r = await go('pdfa');
    expect(io.out[0]).toContain('archive-draft');
    expect(r.warnings[0]).toMatch(/strict PDF\/A validator/); expect(r.warnings.length).toBeGreaterThan(1);
    for (const w of r.warnings) expect(r.messages.join('\n')).not.toContain(w);
    expect(r.messages.join()).toContain('PDF/A-2b copy');
  });
  it('a PDF is not written as x.xlsx', async () => {
    const r = await go('rotate', 'x.xlsx');
    expect(r).toMatchObject({ code: 1, ok: false, wrote: [] }); expect(io.out).toEqual([]);
    expect(r.warnings.join()).toMatch(/is a \.pdf file.*x\.xlsx.*ends in \.pdf/);
    expect(await go('rotate', 'x.PDF')).toMatchObject({ code: 0, ok: true });
  });
  it('names that fit, and names that say nothing, are taken', () => {
    const text = new TextEncoder().encode('a'), pdf = new TextEncoder().encode('%PDF-1.7');
    const no = (made: string, out: string | undefined, bytes = text) => wrongEnding({ name: made, bytes }, out) !== null;
    for (const [m, o] of [['a.jpg', 'b.JPEG'], ['a.tif', 'b.tiff'], ['a.md', 'b.txt'], ['a.csv', 'b.txt'], ['a.xfdf', 'b.xml'], ['a.docx', 'b.tmp'], ['a.docx', 'b'], ['a.exe', 'b.txt'], ['a', 'b.pdf']]) expect(no(m, o), `${m} ${o}`).toBe(false);
    for (const [m, o] of [['a.docx', 'b.pdf'], ['a.xlsx', 'b.csv'], ['a.png', 'b.jpg'], ['a.zip', 'b.txt'], ['a.json', 'b.csv'], ['a.exe', 'b.pdf']]) expect(no(m, o), `${m} ${o}`).toBe(true);
    /* a PDF is one whatever its own name was */
    expect(no('scan.bin', 'b.pdf', pdf)).toBe(false); expect(no('a.pdf', undefined, pdf)).toBe(false);
  });
});
