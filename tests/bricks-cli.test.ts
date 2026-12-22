// @vitest-environment happy-dom
// pdfbrick run FLOW.brickflow FOLDER: the page side, with the desktop bridge (bricks.rs) played by the real file system.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { promises as fs, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nodeDisk } from './helpers/node-disk';
import { reasonText } from '../src/bricks/safe';

const disk = nodeDisk();
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, a: Record<string, unknown> | Uint8Array, o?: { headers: Record<string, string> }) => {
    if (cmd === 'brick_read') { const { path, head } = a as { path: string; head?: number }; return (head ? await disk.head!(path, head) : await disk.read(path)).buffer; }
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
  it('a folded brick given with --with, two folders, results in -o; bricks can read pages', async () => {
    const [{ runBricksCli }, { register }, { flowToText, versionOf }] = await Promise.all([import('../src/bricks/cli'), import('../src/bricks/registry'), import('../src/bricks/flowfile')]);
    const seen: unknown[] = [], renderer = { mine: true } as never;
    register({ id: 'cli-see', label: 'See', takes: ['text'], mode: 'each', defaults: {}, fields: () => [], run: async (items, _p, c) => { seen.push(c.renderer); return items.map(it => ({ ...it, id: c.id(), name: `${it.name}.out` })); } });
    const mod = flowToText({ kind: 'brickmodule', schema: 1, name: 'Seen', steps: [{ brick: 'cli-see', params: {} }] });
    const main = JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'Two', steps: [{ module: 'Seen', version: await versionOf(mod) }] });
    const A = join(root, 'A'), B = join(root, 'B'), OUT = join(root, 'Out'), out: string[] = [], err: string[] = [];
    for (const d of [A, B, OUT]) await fs.mkdir(d);
    await fs.writeFile(join(A, 'x.txt'), 'a'); await fs.writeFile(join(B, 'x.txt'), 'b');
    const go = (withs: string[]) => runBricksCli({ flags: ['--json'], paths: [A, B], withs, out: OUT }, async i => new TextEncoder().encode([main, mod][i]), s => out.push(s), s => err.push(s), { renderer });
    expect(await go(['Two.brickflow'])).toBe(2);
    expect(await fs.readdir(A)).toEqual(['x.txt']);
    out.length = 0;
    expect(await go(['Two.brickflow', 'Seen.brickmodule'])).toBe(0);
    expect((await fs.readdir(OUT)).sort()).toEqual(['x.txt (2).out', 'x.txt.out']);
    expect(seen).toEqual([renderer, renderer]);
    expect(JSON.parse(out[0])[B]).toMatchObject({ taken: ['x.txt'], made: { 'x.txt': ['x.txt (2).out'] }, review: [] });
  });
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
  it('files of a run that was ended are said, and run at once when it is sure; those of a live run are only said', async () => {
    const { runBricksCli } = await import('../src/bricks/cli'), IN = join(root, 'Scans'), was = join(IN, 'Processing', 'run-a-b');
    const go = async () => { const said: string[] = [], say = (s: string) => said.push(s); await runBricksCli({ flags: [], paths: [IN], withs: ['Pack.brickflow'] }, async () => new TextEncoder().encode(FLOW), say, say); return said.join('\n'); };
    await fs.mkdir(was, { recursive: true });
    await fs.writeFile(join(was, 'a.md'), '# A'); await fs.writeFile(join(was, '.alive'), `${Date.now()}|1`); await fs.writeFile(join(was, '.out'), join(IN, 'Results'));
    const live = await go();
    expect(live).toContain('0 files done'); expect(live).toContain('1 file in Processing: another run has it');
    /* the minute it waits goes by at once */
    let later = 200_000; const now = Date.now.bind(Date), timer = globalThis.setTimeout;
    vi.spyOn(Date, 'now').mockImplementation(() => now() + later);
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((f: () => void, ms?: number) => { if ((ms ?? 0) > 50_000) { later += ms!; return timer(f, 0); } return timer(f, ms); }) as never);
    try {
      const ended = await go();
      expect(ended).toContain('making sure for a minute'); expect(ended).toContain('1 file done');
      expect(await fs.readdir(join(IN, 'Done'))).toEqual(['a.md']);
    } finally { vi.restoreAllMocks(); }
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
    expect((await fs.readdir(IN)).sort()).toEqual(['a.md', 'plan.dwg']);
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
    await fs.writeFile(join(IN, 'Review', 'a.md.reason.txt'), reasonText('it failed'));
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
  const run = async (flags: string[], paths: string[], flow = FLOW, out?: string) => {
    const { runBricksCli } = await import('../src/bricks/cli'), said: string[] = [], warned: string[] = [];
    const code = await runBricksCli({ flags, paths, withs: ['x.brickflow'], out }, async () => new TextEncoder().encode(flow), s => said.push(s), s => warned.push(s));
    return { code, said, warned, json: () => JSON.parse(said[said.length - 1]) };
  };
  it('a result that lost the signature of the PDF it was made from says so, from a folder or a file', async () => {
    const [{ readIdentity }, { signPdf }, { PDFDocument }] = await Promise.all([import('../src/secure/certs'), import('../src/secure/sign-pdf'), import('pdf-lib')]);
    const d = await PDFDocument.create(); d.addPage([300, 400]);
    const b = await signPdf(await d.save(), readIdentity(new Uint8Array(await fs.readFile('tests/fixtures/sign/signer-aes.p12')), 'test-only'), { visible: 'none' }), A = join(root, 'S');
    await fs.mkdir(A); await fs.writeFile(join(A, 's.pdf'), b); await fs.writeFile(join(root, 's.pdf'), b);
    const flow = JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'R', steps: [{ brick: 'rotate', params: { by: 90 } }] }), GONE = [expect.stringMatching(/^s.*\.pdf: .*its signatures no longer match it/)];
    const r = await run(['--json'], [A, join(root, 's.pdf')], flow);
    expect(r.json()[A].warnings).toEqual(GONE); expect(r.json().files.warnings).toEqual(GONE);
  });
  it('a run that fails ends with 1 and still prints its JSON; the next folder runs', async () => {
    const A = join(root, 'A'), B = join(root, 'B');
    for (const d of [A, B]) { await fs.mkdir(d); await fs.writeFile(join(d, 'a.md'), '# A'); }
    await fs.writeFile(join(A, 'Done'), 'a file where the folder goes');
    const r = await run(['--json'], [A, B]);
    expect(r.code).toBe(1);
    expect(r.json()[A].error).toMatch(/Done is not a folder PDFBrick can use/);
    expect(r.json()[B]).toMatchObject({ wrote: ['Pack.html'], made: { 'a.md': ['Pack.html'] }, taken: ['a.md'], review: [], stopped: null });
    expect((await fs.readdir(A)).sort()).toEqual(['Done', 'Results', 'a.md']);
  });
  it('a wrong flow file is said in JSON too; a folder that is not there is not taken for a file', async () => {
    expect((await run(['--json'], [root], '{')).json().error).toMatch(/not JSON/);
    const r = await run([], [join(root, 'none')]);
    expect(r.code).toBe(1); expect(r.warned.join()).toMatch(/cannot be read/);
  });
  it('--retry --dry-run counts what is in Review and moves nothing', async () => {
    const IN = join(root, 'Scans');
    await fs.mkdir(join(IN, 'Review'), { recursive: true });
    await fs.writeFile(join(IN, 'Review', 'a.md'), '# A'); await fs.writeFile(join(IN, 'Review', 'a.md.reason.txt'), reasonText('it failed'));
    const r = await run(['--retry', '--dry-run', '--json'], [IN]);
    expect(r.json()[IN].files.map((f: { name: string }) => f.name)).toEqual(['a.md']);
    expect(await fs.readdir(IN)).toEqual(['Review']);
  });
  it('--all-or-nothing on named files writes nothing when one fails; two files of one name are told apart', async () => {
    const A = join(root, 'A'), B = join(root, 'B');
    for (const d of [A, B]) await fs.mkdir(d);
    await fs.writeFile(join(A, 'x.md'), '# A'); await fs.writeFile(join(B, 'x.md'), '# B'); await fs.writeFile(join(B, 'bad.docx'), 'no zip');
    const none = await run(['--all-or-nothing'], [join(A, 'x.md'), join(B, 'bad.docx')]);
    expect(none.code).toBe(1); expect(await fs.readdir(A)).toEqual(['x.md']);
    const r = await run(['--json'], [join(A, 'x.md'), join(B, 'x.md')]);
    expect(r.code).toBe(0); expect(Object.keys(r.json().files.made)).toEqual(['Pack.html']); expect(r.json().files.made['Pack.html']).toEqual(['x.md', 'x.md [2]']);
  });
});
