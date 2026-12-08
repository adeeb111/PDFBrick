// @vitest-environment happy-dom
// pdfbrick run FLOW.brickflow FOLDER: the page side, with the desktop bridge (bricks.rs) played by the real file system.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { promises as fs, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nodeDisk } from './helpers/node-disk';

const disk = nodeDisk();
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, a: Record<string, unknown> | Uint8Array, o?: { headers: Record<string, string> }) => {
    if (cmd === 'brick_read') return (await disk.read((a as { path: string }).path)).buffer;
    if (cmd === 'brick_write') return disk.write(decodeURIComponent(o!.headers['x-path']), a as Uint8Array);
    const { opName, path, to } = a as { opName: string; path: string; to?: string };
    if (opName === 'files') { const st = await fs.stat(path); if (!st.isDirectory()) throw new Error('not a folder'); return disk.files!(path); }
    return (disk as unknown as Record<string, (p: string, t?: string) => unknown>)[opName](path, to);
  },
}));
Object.defineProperty(navigator, 'userAgent', { value: 'Linux', configurable: true });

let root = '';
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'bricks-cli-')); });
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });
const FLOW = JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'Pack', steps: [{ brick: 'combine', params: { into: 'web', name: 'Pack' } }] });

describe('pdfbrick run FLOW.brickflow', () => {
  it('a folder: results in Results, originals in Done, exit 0', async () => {
    const IN = join(root, 'Scans');
    await fs.mkdir(IN);
    await fs.writeFile(join(IN, 'a.md'), '# A');
    await fs.writeFile(join(IN, 'b.csv'), 'x,y\n1,2');
    const { runBricksCli } = await import('../src/bricks/cli');
    const out: string[] = [], err: string[] = [];
    const code = await runBricksCli({ flags: [], paths: [IN], withs: ['Pack.brickflow'] }, async () => new TextEncoder().encode(FLOW), s => out.push(s), s => err.push(s));
    expect(code).toBe(0);
    expect(await fs.readdir(join(IN, 'Results'))).toEqual(['Pack.html']);
    expect((await fs.readdir(join(IN, 'Done'))).sort()).toEqual(['a.md', 'b.csv']);
    expect(out.join('\n')).toMatch(/wrote .*Pack\.html/);
  });
  it('--dry-run moves and writes nothing, and shows marks with bars', async () => {
    const IN = join(root, 'Scans');
    await fs.mkdir(IN);
    await fs.writeFile(join(IN, 'a.md'), '# A');
    await fs.writeFile(join(IN, 'plan.dwg'), 'x');
    const { runBricksCli } = await import('../src/bricks/cli');
    const out: string[] = [];
    const code = await runBricksCli({ flags: ['--dry-run'], paths: [IN], withs: ['Pack.brickflow'] }, async () => new TextEncoder().encode(FLOW), s => out.push(s), () => {});
    expect(code).toBe(1);
    expect((await fs.readdir(IN)).sort()).toEqual(['Results', 'a.md', 'plan.dwg']);
    expect(out.join('\n')).toMatch(/✕ can't read\s+▰+▱+ 1/);
    expect(out.join('\n')).toMatch(/✕ plan\.dwg: PDFBrick cannot read/);
  });
  it('a flow file that is not safe is refused with exit 2, nothing touched', async () => {
    const IN = join(root, 'Scans');
    await fs.mkdir(IN);
    await fs.writeFile(join(IN, 'a.md'), '# A');
    const { runBricksCli } = await import('../src/bricks/cli');
    const err: string[] = [];
    const bad = JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'x', steps: [{ brick: 'combine', params: {}, run: 'cmd /c del' }] });
    expect(await runBricksCli({ flags: [], paths: [IN], withs: ['x.brickflow'] }, async () => new TextEncoder().encode(bad), () => {}, s => err.push(s))).toBe(2);
    expect(err[0]).toMatch(/not part of a PDFBrick flow/);
    expect(await fs.readdir(IN)).toEqual(['a.md']);
  });
  it('--retry runs what is in Review again', async () => {
    const IN = join(root, 'Scans');
    await fs.mkdir(join(IN, 'Review'), { recursive: true });
    await fs.writeFile(join(IN, 'Review', 'a.md'), '# A');
    await fs.writeFile(join(IN, 'Review', 'a.md.reason.txt'), 'it failed');
    const { runBricksCli } = await import('../src/bricks/cli');
    const out: string[] = [];
    expect(await runBricksCli({ flags: ['--retry'], paths: [IN], withs: ['Pack.brickflow'] }, async () => new TextEncoder().encode(FLOW), s => out.push(s), () => {})).toBe(0);
    expect(out[0]).toBe('back from Review: a.md');
    expect(await fs.readdir(join(IN, 'Results'))).toEqual(['Pack.html']);
    expect((await fs.readdir(IN)).sort()).toEqual(['Done', 'Results']);
  });
  it('files named one by one are only read; results go beside them', async () => {
    await fs.writeFile(join(root, 'a.md'), '# A');
    const { runBricksCli } = await import('../src/bricks/cli');
    expect(await runBricksCli({ flags: [], paths: [join(root, 'a.md')], withs: ['Pack.brickflow'] }, async () => new TextEncoder().encode(FLOW), () => {}, () => {})).toBe(0);
    expect((await fs.readdir(root)).sort()).toEqual(['Pack.html', 'a.md']);
  });
});
