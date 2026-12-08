// @vitest-environment happy-dom
// The fixes for the security review PB-128 to PB-141 that live on the page side (the Rust ones are tested in ai.rs and
// bricks.rs): a file over the limit is never read, a file changed during a run fails rather than mixing versions, a
// sealed run cannot also be taken back, what was made from a rejected file goes with it, and Stop stays quick.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/bricks/builders';
import { itemFromFile } from '../src/bricks/builders';
import { register, type BrickCtx } from '../src/bricks/registry';
import { flowFromText } from '../src/bricks/flowfile';
import { runFlow } from '../src/bricks/run';
import { runFolder } from '../src/bricks/folder';
import { LIMITS, takeBack, type Disk } from '../src/bricks/safe';
import { nodeDisk } from './helpers/node-disk';

let seq = 0;
const ctx = (): BrickCtx => ({ log: () => {}, stop: { now: false }, id: () => `s${seq++}` });
const flow = (steps: unknown[]) => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'Review', steps }));
register({ id: 'test-read-twice', label: 'Read twice', takes: ['text'], mode: 'each', defaults: {}, fields: () => [],
  async run(items, _p, c) { const out = []; for (const it of items) { await it.read(); const b = await it.read(); out.push({ ...it, id: c.id(), name: `${it.name}.out`, read: async () => b }); } return out; } });
/* rejects "bad" files but returns a merged output naming every input, as a careless brick might */
register({ id: 'test-merge-careless', label: 'Merge', takes: ['text'], mode: 'all', defaults: {}, fields: () => [],
  async run(items, _p, c) {
    for (const it of items) if (it.name.startsWith('bad')) c.reject?.(it, 'broken');
    const only = items.filter(it => it.name.startsWith('bad'));
    return [{ id: c.id(), name: 'merged.txt', kind: 'text', size: 1, read: async () => new Uint8Array([1]), sources: items.flatMap(i => i.sources), losses: [] },
      ...only.map(it => ({ ...it, id: c.id(), name: `${it.name}.copy` }))];
  } });

let root = '', IN = '', OUT = '';
beforeEach(async () => { root = mkdtempSync(join(tmpdir(), 'pb-')); IN = join(root, 'In'); OUT = join(root, 'Out'); await fs.mkdir(IN); await fs.mkdir(OUT); });
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

describe('PB-137: a file over the size limit is refused before it is read', () => {
  it('never reads it', async () => {
    await fs.writeFile(join(IN, 'huge.txt'), 'x'); await fs.writeFile(join(IN, 'ok.txt'), 'fine');
    const base = nodeDisk(), read: string[] = [];
    const d: Disk = { ...base, entries: async p => (await base.entries!(p)).map(e => (e.name === 'huge.txt' ? { ...e, size: LIMITS.fileBytes + 1 } : e)), read: async p => { read.push(p); return base.read(p); } };
    const r = await runFolder(d, { inDir: IN, outDir: OUT, flow: flow([{ brick: 'test-read-twice', params: {} }]), ctx: ctx() });
    expect(read.some(p => p.endsWith('huge.txt'))).toBe(false);
    expect(r.review.map(x => x.files[0])).toEqual(['huge.txt']);
    expect(r.wrote).toEqual(['ok.txt.out']);
  });
});

describe('PB-138: a file changed while the flow runs fails, never mixes versions', () => {
  it('a second read that differs is refused', async () => {
    await fs.writeFile(join(IN, 'a.txt'), 'first');
    const base = nodeDisk();
    let n = 0;
    const d: Disk = { ...base, read: async p => { const b = await base.read(p); return p.endsWith('a.txt') && ++n >= 2 ? new Uint8Array([...b, 33]) : b; } };
    const r = await runFolder(d, { inDir: IN, outDir: OUT, flow: flow([{ brick: 'test-read-twice', params: {} }]), ctx: ctx() });
    expect(r.wrote).toEqual([]);
    expect(r.review[0]?.why).toMatch(/changed while the flow was running/);
  });
});

describe('PB-139: a run whose files were taken back writes nothing', () => {
  it('when its folder was taken back first, nothing is written and the files run again', async () => {
    await fs.writeFile(join(IN, 'a.txt'), 'x');
    const base = nodeDisk();
    /* another runner takes the folder just as the results are being written */
    let took = false;
    const d: Disk = { ...base, write: async (p, b) => {
      if (!took && p.includes('.pdfbrick-run')) { took = true; const procs = join(IN, 'Processing'), run = (await fs.readdir(procs))[0]; await base.rename(join(procs, run), join(procs, `${run}~taken`)); }
      return base.write(p, b);
    } };
    const r = await runFolder(d, { inDir: IN, outDir: OUT, flow: flow([{ brick: 'test-read-twice', params: {} }]), ctx: ctx() });
    expect(took).toBe(true);
    expect(r.stopped).toMatch(/paused too long/);
    expect((await fs.readdir(OUT)).filter(n => n !== '.pdfbrick-run')).toEqual([]);
  });
  it('taking back moves the whole run folder in one step first', async () => {
    const run = join(IN, 'Processing', 'run-x');
    await fs.mkdir(run, { recursive: true }); await fs.writeFile(join(run, 'a.txt'), 'x'); await fs.writeFile(join(run, '.alive'), '1');
    const d = nodeDisk(), renames: string[] = [];
    const spy: Disk = { ...d, rename: async (a, b) => { renames.push(`${a.split(/[\\/]/).pop()}→${b.split(/[\\/]/).pop()}`); return d.rename(a, b); } };
    const t = 10 * 60_000;
    await takeBack(spy, IN, t, 1000);
    expect(await takeBack(spy, IN, t + 120_000, 1000)).toEqual(['a.txt']);
    expect(renames[0]).toMatch(/^run-x→run-x~\w+$/);
  });
});

describe('PB-141: what was made from a rejected file goes with it', () => {
  it('a copy of the rejected file is dropped; the merge keeps only the good file as its source', async () => {
    const items = ['bad.txt', 'good.txt'].map((n, i) => itemFromFile(n, 2, async () => new Uint8Array([1, 2]), `i${i}`));
    const r = await runFlow(flow([{ brick: 'test-merge-careless', params: {} }]), items, ctx());
    expect(r.outputs.map(o => o.name)).toEqual(['merged.txt']);
    expect(r.outputs[0].sources.map(s => s.file)).toEqual(['good.txt']);
    expect(r.review.map(x => x.files)).toEqual([['bad.txt']]);
  });
});

describe('PB-140: Stop is quick on a large run', () => {
  it('5,000 files stop at once', async () => {
    const items = Array.from({ length: 5000 }, (_, i) => itemFromFile(`f${i}.txt`, 1, async () => new Uint8Array([1]), `i${i}`));
    const c = ctx(); c.stop.now = true;
    const t0 = performance.now();
    const r = await runFlow(flow([{ brick: 'test-read-twice', params: {} }]), items, c);
    expect(r.stopped).toBe('stopped by you');
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe('a run never deletes a file it could not move', () => {
  it('when moving an original back fails, the original stays (to be taken back next start)', async () => {
    await fs.writeFile(join(IN, 'a.txt'), 'precious');
    const base = nodeDisk();
    const d: Disk = { ...base, rename: async (a, b) => { if (a.includes('Processing') && !b.includes('Processing')) throw new Error('disk busy'); return base.rename(a, b); } };
    await runFolder(d, { inDir: IN, outDir: OUT, flow: flow([{ brick: 'test-read-twice', params: {} }]), ctx: ctx() });
    const left = await fs.readdir(join(IN, 'Processing'), { recursive: true });
    expect(left.some(f => String(f).endsWith('a.txt'))).toBe(true);
  });
});
