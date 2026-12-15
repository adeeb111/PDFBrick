// @vitest-environment happy-dom
// The 12 release gates of the automation engine (plan: "Release gates"). All must pass before the automation branch
// merges into dev-1.1. They run on the real file system, in a fresh temporary folder each.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { promises as fs, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/bricks/builders';
import { itemFromFile } from '../src/bricks/builders';
import { register, type BrickCtx } from '../src/bricks/registry';
import { flowFromText, flowToText, expand, versionOf } from '../src/bricks/flowfile';
import { runFlow } from '../src/bricks/run';
import { runFolder } from '../src/bricks/folder';
import { dryRun } from '../src/bricks/dryrun';
import { hash, RUNS } from '../src/bricks/safe';
import { nodeDisk } from './helpers/node-disk';
import type { Flow } from '../src/bricks/types';

let seq = 0;
const ctx = (): BrickCtx => ({ log: () => {}, stop: { now: false }, id: () => `n${seq++}` });
const flow = (steps: unknown[]) => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'Gate', steps }));
const fx = (n: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', n)));

// a quick brick that works on any file: one output per file, named after it
register({ id: 'gate-copy', label: 'Copy', takes: ['pdf', 'image', 'word', 'sheet', 'slides', 'text', 'html', 'other'], mode: 'each', defaults: { copies: 1 }, fields: () => [],
  async run(items, p, c) {
    const out = [];
    for (const it of items) for (let k = 0; k < Number(p.copies); k++) { const b = await it.read(); out.push({ ...it, id: c.id(), name: `${it.name}${k ? `.${k}` : ''}.out`, size: b.length, read: async () => b }); }
    return out;
  } });
// presses Stop once it has done three files
register({ id: 'gate-stopper', label: 'Stopper', takes: ['text'], mode: 'each', defaults: {}, fields: () => [],
  async run(items, _p, c) { const done = (c as BrickCtx & { n?: number }); done.n = (done.n ?? 0) + 1; if (done.n >= 3) c.stop.now = true; return items.map(it => ({ ...it, id: c.id(), name: `${it.name}.out` })); } });

let root = '', IN = '', OUT = '';
beforeEach(async () => { root = mkdtempSync(join(tmpdir(), 'bricks-gate-')); IN = join(root, 'In'); OUT = join(root, 'Out'); await fs.mkdir(IN); await fs.mkdir(OUT); });
afterEach(async () => { await fs.rm(root, { recursive: true, force: true, maxRetries: 10 }); });
const put = async (n: number, ext = 'txt') => { for (let i = 0; i < n; i++) await fs.writeFile(join(IN, `f${i}.${ext}`), `file ${i}`); };
const ls = async (d: string) => (await fs.readdir(d).catch(() => [] as string[])).filter(n => n !== RUNS).sort();
const later = () => Date.now() + 10 * 60_000;

describe('release gates', { timeout: 60_000 }, () => {
  it('1. killed at every stage of a run, it recovers: every file done exactly once, nothing lost', async () => {
    // how many changes to the disk a clean run makes
    await put(3);
    const clean = nodeDisk();
    await runFolder(clean, { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-copy', params: { copies: 2 } }]), ctx: ctx() });
    const steps = clean.changes();
    expect(steps).toBeGreaterThan(10);
    for (let k = 0; k < steps; k++) {
      await fs.rm(IN, { recursive: true, force: true, maxRetries: 10 }); await fs.rm(OUT, { recursive: true, force: true, maxRetries: 10 }); await fs.mkdir(IN); await fs.mkdir(OUT);
      await put(3);
      await runFolder(nodeDisk({ failAfter: k }), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-copy', params: { copies: 2 } }]), ctx: ctx() }).catch(() => undefined);
      // PDFBrick starts again later: the stopped run is finished or, once seen stopped twice a minute apart, taken
      // back; then whatever is left is run
      await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-copy', params: { copies: 2 } }]), ctx: ctx(), now: later });
      await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-copy', params: { copies: 2 } }]), ctx: ctx(), now: () => later() + 120_000 });
      expect(await ls(join(IN, 'Done')), `stopped after change ${k}`).toEqual(['f0.txt', 'f1.txt', 'f2.txt']);
      expect(await ls(OUT), `stopped after change ${k}`).toEqual(['f0.txt.1.out', 'f0.txt.out', 'f1.txt.1.out', 'f1.txt.out', 'f2.txt.1.out', 'f2.txt.out']);
      expect(await ls(IN)).toEqual(['Done']);
    }
  }, 300_000); /* every stage, three runs each: about 100 runs on the real disk, ten times slower on Windows' than on Linux' */

  it('2. Studio, the command line and the tray runner on one folder at once: each file taken once', async () => {
    await put(60);
    await fs.mkdir(join(IN, 'Results'));
    const f = flow([{ brick: 'gate-copy', params: {} }]);
    const rs = await Promise.all(['studio', 'cli', 'tray'].map(r => runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: f, ctx: ctx(), run: `run-${r}` })));
    const taken = rs.flatMap(r => r.taken);
    expect(taken.length).toBe(60);
    expect(new Set(taken).size).toBe(60);
    expect((await ls(OUT)).length).toBe(60);
    expect((await ls(join(IN, 'Done'))).length).toBe(60);
  });

  it('3. 1,000 mixed files: none lost, none duplicated', async () => {
    const kinds = ['txt', 'csv', 'html', 'md', 'jpg'];
    for (let i = 0; i < 1000; i++) await fs.writeFile(join(IN, `m${i}.${kinds[i % kinds.length]}`), kinds[i % 5] === 'jpg' ? fx('photo.jpg') : `row ${i}`);
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-copy', params: {} }]), ctx: ctx() });
    expect(r.wrote.length).toBe(1000);
    expect(new Set(await ls(OUT)).size).toBe(1000);
    expect((await ls(join(IN, 'Done'))).length).toBe(1000);
    expect(r.review).toEqual([]);
  }, 180_000);

  it('4. malicious .brickflow and .brickmodule files are refused', async () => {
    const bad: unknown[] = [
      { pdfbrick: 'brickflow', schema: 1, name: 'x', steps: [{ brick: 'compress', params: {}, exec: 'calc.exe' }] },
      { pdfbrick: 'brickflow', schema: 1, name: 'x', steps: [{ brick: 'shell', params: { cmd: 'del *' } }] },
      { pdfbrick: 'brickflow', schema: 1, name: 'x', steps: [{ brick: 'compress', params: {} }], inDir: 'C:\\Windows' },
      { pdfbrick: 'brickflow', schema: 1, name: 'x', steps: [{ brick: 'protect', params: { pw: 'x' } }] },
      { pdfbrick: 'brickflow', schema: 1, name: 'x', steps: [{ module: 'Clean', version: 'latest' }] },
      { pdfbrick: 'brickflow', schema: 99, name: 'x', steps: [{ brick: 'compress', params: {} }] },
      { pdfbrick: 'brickflow', schema: 1, name: 'x', steps: Array.from({ length: 101 }, () => ({ brick: 'reverse', params: {} })) },
      { pdfbrick: 'brickmodule', schema: 1, name: 'x', steps: [{ brick: 'watermark', params: { color: 'javascript:alert(1)' } }] },
    ];
    for (const b of bad) expect(() => flowFromText(JSON.stringify(b)), JSON.stringify(b).slice(0, 80)).toThrow();
    expect(() => flowFromText('{"pdfbrick":"brickflow","schema":1,"name":"x","steps":[{"brick":"compress","params":{"__proto__":{"admin":true}}}]}')).toThrow();
    expect(() => flowFromText('not json')).toThrow();
    // a folded brick that contains itself through another
    const v = '0'.repeat(64);
    const a: Flow = { kind: 'brickmodule', schema: 1, name: 'A', steps: [{ module: 'B', version: v }] };
    const b: Flow = { kind: 'brickmodule', schema: 1, name: 'B', steps: [{ module: 'A', version: v }] };
    expect(() => expand(a, n => (n === 'A' ? a : b))).toThrow(/contains itself/);
    // a combined file's name cannot climb out of the results folder
    await fs.writeFile(join(IN, 'a.txt'), 'x');
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'combine', params: { into: 'web', name: '..\\..\\..\\Windows\\evil' } }]), ctx: ctx() });
    expect(r.wrote[0]).not.toMatch(/[\\/]/);
    expect(await ls(OUT)).toEqual(r.wrote);
  });

  it('5. destination drive unplugged while writing: nothing half-written, originals back to run again', async () => {
    await put(3);
    const d = nodeDisk({ failOn: (op, p) => op === 'write' && p.includes(RUNS) && p.endsWith('/1') });
    await expect(runFolder(d, { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-copy', params: {} }]), ctx: ctx() })).rejects.toThrow(/stopped/);
    expect(await ls(OUT)).toEqual([]);
    expect((await ls(IN)).filter(n => n.endsWith('.txt'))).toEqual(['f0.txt', 'f1.txt', 'f2.txt']);
  });

  it('6. disk full during a run with several outputs: all or none', async () => {
    await put(2);
    const d = nodeDisk({ failOn: (op, p) => op === 'write' && p.includes(RUNS) && p.endsWith('/3') });
    await expect(runFolder(d, { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-copy', params: { copies: 2 } }]), ctx: ctx() })).rejects.toThrow();
    expect(await ls(OUT)).toEqual([]);
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-copy', params: { copies: 2 } }]), ctx: ctx() });
    expect(r.wrote.length).toBe(4);
  });

  it('7. a file changed after the dry run is checked again and said', async () => {
    await put(2);
    const f = flow([{ brick: 'gate-copy', params: {} }]);
    const hashes = { 'f0.txt': await hash(new Uint8Array(await fs.readFile(join(IN, 'f0.txt')))), 'f1.txt': await hash(new Uint8Array(await fs.readFile(join(IN, 'f1.txt')))) };
    await fs.writeFile(join(IN, 'f1.txt'), 'changed after the dry run');
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: f, ctx: ctx(), hashes });
    expect(r.notes.join('\n')).toMatch(/f1\.txt: changed since the dry run/);
    expect(r.notes.join('\n')).not.toMatch(/f0\.txt: changed/);
  });

  it('8. formulas survive, checked in another spreadsheet program (openpyxl)', async () => {
    await fs.writeFile(join(IN, 'budget.xlsx'), fx('office-corpus/budget.xlsx'));
    await fs.writeFile(join(IN, 'budget 2.xlsx'), fx('office-corpus/budget.xlsx'));
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'combine', params: { into: 'sheet', name: 'Both' } }]), ctx: ctx() });
    const py = `import openpyxl,sys,json\nwb=openpyxl.load_workbook(sys.argv[1])\nprint(json.dumps({ws.title:sum(1 for row in ws.iter_rows() for c in row if isinstance(c.value,str) and c.value.startswith('=')) for ws in wb.worksheets}))`;
    let counts: Record<string, number>;
    try { counts = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', py, join(OUT, r.wrote[0])]).toString()); }
    /* (GitHub's build installs it: there the check is never skipped) */
    catch (e) { if (process.env.CI) throw e; console.warn('python3 with openpyxl is not here: gate 8 checked with PDFBrick only'); return; }
    const vals = Object.values(counts);
    expect(vals.length).toBeGreaterThanOrEqual(2);
    expect(vals[0]).toBeGreaterThan(0);
    expect(vals.at(-1)).toBe(vals[0]);
  });

  it('9. the same results from every way of running', async () => {
    for (const n of ['a.md', 'b.csv', 'c.txt']) await fs.writeFile(join(IN, n), `# ${n}\n\nhello, 1, 2`);
    const f = flow([{ brick: 'combine', params: { into: 'web', name: 'Same' } }]);
    const items = await Promise.all((await ls(IN)).map(async (n, i) => { const b = new Uint8Array(await fs.readFile(join(IN, n))); return itemFromFile(n, b.length, async () => b, `x${i}`); }));
    const studio = await runFlow(f, items, ctx());
    const viaFolder = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: f, ctx: ctx() });
    expect(new TextDecoder().decode(await fs.readFile(join(OUT, viaFolder.wrote[0])))).toBe(new TextDecoder().decode(await studio.outputs[0].read()));
  });

  it('10. a flow saved now runs the same after an upgrade; a pinned brick is never swapped for a newer one', async () => {
    const saved = '{\n  "pdfbrick": "brickflow",\n  "schema": 1,\n  "name": "Archive",\n  "steps": [\n    { "brick": "ocr", "params": { "lang": "eng" } },\n    { "brick": "compress", "params": { "level": "low" }, "only": ["pdf"] },\n    { "brick": "combine", "params": { "into": "pdf", "name": "Archive", "order": "name", "marks": true } }\n  ]\n}\n';
    const f = flowFromText(saved);
    expect(flowFromText(flowToText(f))).toEqual(f);
    const v1: Flow = { kind: 'brickmodule', schema: 1, name: 'Clean', steps: [{ brick: 'compress', params: { level: 'low' } }] };
    const v2: Flow = { kind: 'brickmodule', schema: 1, name: 'Clean', steps: [{ brick: 'compress', params: { level: 'high' } }] };
    const [h1, h2] = [await versionOf(flowToText(v1)), await versionOf(flowToText(v2))];
    const uses = flow([{ module: 'Clean', version: h1 }]);
    const lib = (_n: string, ver: string) => (ver === h1 ? v1 : ver === h2 ? v2 : undefined);
    expect(expand(uses, lib).steps[0].params.level).toBe('low');
    expect(() => expand(uses, (_n, ver) => (ver === h2 ? v2 : undefined))).toThrow(/version this flow was built with/);
  });

  it('11. Stop leaves the originals and what was written intact; the rest goes back to run later', async () => {
    await put(6);
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-stopper', params: {} }]), ctx: ctx() });
    expect(r.stopped).toBe('stopped by you');
    expect(await ls(OUT)).toEqual(['f0.txt.out', 'f1.txt.out', 'f2.txt.out']);
    expect(await ls(join(IN, 'Done'))).toEqual(['f0.txt', 'f1.txt', 'f2.txt']);
    expect((await ls(IN)).filter(n => n.endsWith('.txt'))).toEqual(['f3.txt', 'f4.txt', 'f5.txt']);
    for (const n of ['f0.txt', 'f3.txt']) expect(await fs.readFile(join(IN, n === 'f0.txt' ? 'Done' : '', n), 'utf8')).toMatch(/^file /);
  });

  it('12. an offline flow makes no network traffic, and its page cannot load anything from elsewhere', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', (u: unknown) => { calls.push(String(u)); throw new Error('no network'); });
    vi.stubGlobal('XMLHttpRequest', function () { calls.push('xhr'); throw new Error('no network'); });
    vi.stubGlobal('WebSocket', function () { calls.push('ws'); throw new Error('no network'); });
    try {
      await fs.writeFile(join(IN, 'page.html'), '<html><body><img src="https://tracker.example/p.gif"><p style="background:url(https://x.example/a.png)">Hi</p><iframe src="https://x.example"></iframe><a href="https://ok.example">link</a></body></html>');
      await fs.writeFile(join(IN, 'notes.md'), '# Notes\n\n![remote](https://x.example/i.png)');
      const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'combine', params: { into: 'web', name: 'Offline' } }]), ctx: ctx() });
      const html = await fs.readFile(join(OUT, r.wrote[0]), 'utf8');
      expect(calls).toEqual([]);
      expect(html).not.toMatch(/src="https?:|url\(https?:|<iframe/i);
      expect(html).toMatch(/default-src 'none'/);
      expect(html).toContain('href="https://ok.example"');
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('a run that was only asleep', () => {
  it('is not taken from while it may still be working; a run taken from writes nothing', async () => {
    await put(2);
    const { takeBack } = await import('../src/bricks/safe');
    await fs.mkdir(join(IN, 'Processing', 'run-asleep'), { recursive: true });
    await fs.rename(join(IN, 'f0.txt'), join(IN, 'Processing', 'run-asleep', 'f0.txt'));
    await fs.writeFile(join(IN, 'Processing', 'run-asleep', '.alive'), '1000');
    const d = nodeDisk();
    // the PC wakes: the run looks stale, but the first look only notes it
    expect(await takeBack(d, IN, 10_000_000, 120_000)).toEqual([]);
    // it beats again (it was only asleep): the note no longer counts
    await fs.writeFile(join(IN, 'Processing', 'run-asleep', '.alive'), '10000000');
    expect(await takeBack(d, IN, 10_060_000, 120_000)).toEqual([]);
    // it really stopped: stale on two looks a minute apart, then taken back
    expect(await takeBack(d, IN, 10_200_000, 120_000)).toEqual([]);
    expect(await takeBack(d, IN, 10_270_000, 120_000)).toEqual(['f0.txt']);
  });
});

describe('the dry run on the gates folder', () => {
  it('never stops a run on quality alone', async () => {
    const d = await dryRun(flow([{ brick: 'gate-copy', params: {} }]), [itemFromFile('a.dwg', 1, async () => new Uint8Array([1]), 'a')]);
    expect(d.willStop).toBeUndefined();
    writeFileSync(join(root, 'ok'), '');
  });
});
