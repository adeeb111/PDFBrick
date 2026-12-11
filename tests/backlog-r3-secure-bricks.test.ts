import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/bricks/builders';
import { itemFromFile } from '../src/bricks/builders';
import { register, type BrickCtx } from '../src/bricks/registry';
import { flowFromText } from '../src/bricks/flowfile';
import { runFolder } from '../src/bricks/folder';
import { dryRun } from '../src/bricks/dryrun';
import { LIMITS } from '../src/bricks/safe';
import { nodeDisk } from './helpers/node-disk';

let seq = 0;
const ctx = (): BrickCtx => ({ log: () => {}, stop: { now: false }, id: () => `s${seq++}` });
const flow = (steps: unknown[]) => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'Settle', steps }));
const enc = (s: string) => new TextEncoder().encode(s);
const file = (name: string, b: Uint8Array) => itemFromFile(name, b.length, async () => b, `f${seq++}`, b.subarray(0, 8));
const ANY = ['pdf', 'image', 'word', 'sheet', 'slides', 'text', 'html', 'other'] as never;
register({ id: 'settle-copy', label: 'Copy', takes: ANY, mode: 'each', defaults: {}, fields: () => [],
  async run(items, _p, c) { return Promise.all(items.map(async it => { const b = await it.read(); return { ...it, id: c.id(), name: `${it.name}.out`, read: async () => b }; })); } });

let root = '', IN = '', OUT = '';
const saved = { ...LIMITS };
beforeEach(async () => { root = mkdtempSync(join(tmpdir(), 'bricks-settle-')); IN = join(root, 'In'); OUT = join(root, 'Out'); await fs.mkdir(IN); await fs.mkdir(OUT); });
afterEach(async () => { Object.assign(LIMITS, saved); await fs.rm(root, { recursive: true, force: true }); });

describe('a file of the last seconds is looked at twice (H8-7)', () => {
  it('one still growing is left for the next run and said; one that held still and one written long ago are taken', async () => {
    for (const [n, b] of [['growing.txt', 'g'], ['fresh.txt', 'f'], ['old.txt', 'o']]) await fs.writeFile(join(IN, n), b);
    const d = nodeDisk(), base = d.entries!.bind(d), at = Date.now();
    let reads = 0;
    d.entries = async dir => { reads++; return (await base(dir)).map(e => (e.name === 'growing.txt' ? { ...e, size: e.size + reads, modified: Date.now() } : e.name === 'fresh.txt' ? { ...e, modified: at } : e)); };
    const r = await runFolder(d, { inDir: IN, outDir: OUT, flow: flow([{ brick: 'settle-copy', params: {} }]), ctx: ctx(), settleMs: 5 });
    expect(reads).toBeGreaterThanOrEqual(2);
    expect(r.taken.sort()).toEqual(['fresh.txt', 'old.txt']);
    expect(r.notes.join(' ')).toContain('growing.txt: still being written');
    expect(await fs.readdir(IN)).toContain('growing.txt');
  });
  it('a file the disk calls busy is left too', async () => {
    await fs.writeFile(join(IN, 'open.txt'), 'x');
    const d = nodeDisk(), base = d.entries!.bind(d);
    d.entries = async dir => (await base(dir)).map(e => ({ ...e, busy: true }));
    const r = await runFolder(d, { inDir: IN, outDir: OUT, flow: flow([{ brick: 'settle-copy', params: {} }]), ctx: ctx(), settleMs: 5 });
    expect(r.taken).toEqual([]);
    expect(r.notes.join(' ')).toContain('open.txt: still being written');
  });
});

describe('the dry run with a file over a limit (H8-15)', () => {
  it('marks it as going to Review, and still checks the rest', async () => {
    LIMITS.fileBytes = 5;
    const r = await dryRun(flow([{ brick: 'settle-copy', params: {} }]), [file('big.txt', enc('x'.repeat(10))), file('ok.txt', enc('a'))]);
    expect(r.files[0]).toMatchObject({ name: 'big.txt', mark: 'none' });
    expect(r.files[0].why.join(' ')).toContain('it will go to Review');
    expect(r.files[1]).toMatchObject({ name: 'ok.txt', mark: 'full' });
    expect(r.bricks.length).toBe(1);
  });
});
