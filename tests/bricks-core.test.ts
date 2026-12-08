import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { flowFromText, flowToText, expand, versionOf } from '../src/bricks/flowfile';
import { register, type BrickCtx } from '../src/bricks/registry';
import { runFlow } from '../src/bricks/run';
import { dryRun } from '../src/bricks/dryrun';
import { claim, commit, recover, pathProblem, RUNS, MARKER, type Disk } from '../src/bricks/safe';
import { kindOf } from '../src/bricks/kinds';
import type { Flow, Item } from '../src/bricks/types';

async function pdf(n = 2) { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([300 + i * 10, 400]); return d.save(); }
let seq = 0;
const item = (name: string, bytes: Uint8Array): Item => ({ id: `in${seq++}`, name, kind: kindOf(name, bytes), size: bytes.length, read: async () => bytes, sources: [{ file: name }], losses: [] });
const ctx = (): BrickCtx => ({ log: () => {}, stop: { now: false }, id: () => `n${seq++}` });
const flow = (steps: unknown[]) => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'T', steps }));

register({ id: 'test-fail', label: 'Fails on b', takes: ['pdf'], mode: 'each', defaults: {}, fields: () => [],
  run: async ([it]) => { if (it.name.startsWith('b')) throw new Error('cannot'); return [{ ...it, id: `f${seq++}` }]; } });
register({ id: 'test-check', label: 'Check', takes: ['pdf'], mode: 'all', defaults: {}, fields: () => [],
  run: async () => { throw new Error('totals do not match'); } });

describe('flow files', () => {
  it('reads back what it writes, and refuses anything it does not know', () => {
    const f = flow([{ brick: 'compress', params: { level: 'high' }, only: ['pdf'], first: 5 }]);
    expect(flowFromText(flowToText(f)).steps).toEqual(f.steps);
    expect(() => flow([{ brick: 'compress', params: {}, script: 'rm -rf' }])).toThrow(/script/);
    expect(() => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'x', steps: [{ brick: 'compress', params: {} }], folder: 'C:\\' }))).toThrow(/folder/);
    expect(() => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 9, name: 'x', steps: [] }))).toThrow(/newer PDFBrick/);
    expect(() => flow([{ brick: 'protect', params: {} }])).toThrow(/password/);
    expect(() => flow([{ brick: 'compress', params: { level: 'extreme' } }])).toThrow(/choose/);
    expect(() => flow([{ brick: 'compress', params: { colour: 1 } }])).toThrow(/not a setting/);
    expect(() => flow([{ module: 'Clean scan', version: 'latest' }])).toThrow(/pinned/);
  });
  it('opens folded bricks, pinned, and refuses loops and missing versions', async () => {
    const inner: Flow = { kind: 'brickmodule', schema: 1, name: 'Clean', steps: [{ brick: 'compress', params: { level: 'low' } }] };
    const v = await versionOf(flowToText(inner));
    const outer = flow([{ module: 'Clean', version: v }, { brick: 'reverse', params: {} }]);
    expect(expand(outer, (n, ver) => (n === 'Clean' && ver === v ? inner : undefined)).steps.map(s => s.brick)).toEqual(['compress', 'reverse']);
    expect(() => expand(outer, () => undefined)).toThrow(/not on this PC/);
    const self: Flow = { kind: 'brickmodule', schema: 1, name: 'Loop', steps: [{ module: 'Loop', version: v }] };
    expect(() => expand(self, () => self)).toThrow(/contains itself/);
  });
});

describe('running a flow', () => {
  it('each brick does its part and passes the rest through; a failed file goes to Review alone', async () => {
    const f = flow([{ brick: 'reverse', params: {} }, { brick: 'test-fail', params: {} }]);
    const r = await runFlow(f, [item('a.pdf', await pdf()), item('b.pdf', await pdf()), item('photo.png', new Uint8Array([0x89, 0x50, 1]))], ctx());
    expect(r.outputs.map(o => o.name)).toEqual(['a.pdf']);
    expect(r.untouched.map(o => o.name)).toEqual(['photo.png']);
    expect(r.review).toEqual([{ files: ['b.pdf'], why: expect.stringMatching(/Fails on b: cannot/) }]);
    expect(r.outputs[0].sources).toEqual([{ file: 'a.pdf' }]);
    expect(r.stopped).toBeUndefined();
  });
  it('takes files in a fixed order and respects "first"', async () => {
    const f = flow([{ brick: 'reverse', params: {}, first: 2 }]);
    const r = await runFlow(f, [item('10.pdf', await pdf()), item('2.pdf', await pdf()), item('1.pdf', await pdf())], ctx());
    expect(r.outputs.map(o => o.name)).toEqual(['1.pdf', '2.pdf']);
  });
  it('a required brick with nothing to do, a failed must-pass brick and Stop each end the run', async () => {
    const png = () => item('x.png', new Uint8Array([0x89, 0x50]));
    expect((await runFlow(flow([{ brick: 'reverse', params: {}, required: true }]), [png()], ctx())).stopped).toMatch(/required/);
    expect((await runFlow(flow([{ brick: 'reverse', params: {} }]), [png()], ctx())).notes[0]).toMatch(/nothing to do/);
    expect((await runFlow(flow([{ brick: 'test-check', params: {}, mustPass: true }]), [item('a.pdf', await pdf())], ctx())).stopped).toMatch(/totals do not match/);
    const c = ctx(); c.stop.now = true;
    expect((await runFlow(flow([{ brick: 'reverse', params: {} }]), [item('a.pdf', await pdf())], c)).stopped).toMatch(/stopped by you/);
  });
});

describe('the dry run', () => {
  it('marks each file, says what each brick will find, and never stops on quality alone', async () => {
    const f = flow([{ brick: 'compress', params: {} }]);
    const d = await dryRun(f, [item('a.docx', new Uint8Array([1])), item('b.dwg', new Uint8Array([1])), item('page.html', new TextEncoder().encode('<p onclick="x()">hi</p>'))],
      { losses: it => (it.kind === 'word' ? ['text boxes'] : []) });
    expect(d.counts).toEqual({ full: 0, partial: 2, none: 1 });
    expect(d.files.find(x => x.name === 'b.dwg')!.why[0]).toMatch(/cannot read/);
    expect(d.files.find(x => x.name === 'page.html')!.why[0]).toMatch(/scripts/);
    expect(d.bricks[0].nothing).toBe(true);
    expect(d.suggestions[0]).toMatch(/Make PDFs/);
    expect(d.willStop).toBeUndefined();
    const req = await dryRun(flow([{ brick: 'compress', params: {}, required: true }]), [item('a.png', new Uint8Array([0x89, 0x50]))]);
    expect(req.willStop).toMatch(/required/);
  });
});

/** A disk in memory: renames are atomic and fail when the target exists, as on Windows. */
function memDisk(failWritesAfter = Infinity) {
  const files = new Map<string, Uint8Array>(), dirs = new Set<string>(), links = new Set<string>();
  let writes = 0;
  const d: Disk & { store: typeof files; links: typeof links } = {
    sep: '/', store: files, links,
    list: async dir => [...new Set([...files.keys(), ...dirs].filter(p => p.startsWith(dir + '/')).map(p => p.slice(dir.length + 1).split('/')[0]))],
    read: async p => { const b = files.get(p); if (!b) throw new Error('missing'); return b; },
    write: async (p, b) => { if (++writes > failWritesAfter) throw new Error('disk full'); files.set(p, b); },
    rename: async (a, b) => { if (!files.has(a)) throw new Error('missing'); if (files.has(b)) throw new Error('exists'); files.set(b, files.get(a)!); files.delete(a); },
    remove: async p => { files.delete(p); dirs.delete(p); },
    exists: async p => files.has(p) || dirs.has(p),
    mkdir: async p => { dirs.add(p); },
    isLink: async p => links.has(p),
  };
  return d;
}
const bytes = (s: string) => new TextEncoder().encode(s);

describe('safe runs', () => {
  it('two runners reaching the same file: only one takes it', async () => {
    const d = memDisk(); d.store.set('/in/a.pdf', bytes('x'));
    const [x, y] = await Promise.all([claim(d, '/in', 'a.pdf', 'r1'), claim(d, '/in', 'a.pdf', 'r2')]);
    expect([x, y].filter(Boolean)).toEqual(['/in/Processing/r1/a.pdf']);
  });
  it('writes all outputs or none, and keeps both on a name clash', async () => {
    const d = memDisk(); d.store.set('/out/r.pdf', bytes('old'));
    expect(await commit(d, '/out', 'run1', [{ name: 'r.pdf', bytes: bytes('1') }, { name: 'r.html', bytes: bytes('2') }])).toEqual(['r (2).pdf', 'r.html']);
    expect(new TextDecoder().decode(d.store.get('/out/r.pdf'))).toBe('old');
    const full = memDisk(1);
    await expect(commit(full, '/out', 'run2', [{ name: 'a.pdf', bytes: bytes('1') }, { name: 'b.pdf', bytes: bytes('2') }])).rejects.toThrow(/disk full/);
    expect([...full.store.keys()].filter(k => !k.includes(RUNS))).toEqual([]);
  });
  it('after a crash, a run with its marker is finished and one without is thrown away', async () => {
    const d = memDisk();
    d.store.set(`/out/${RUNS}/done/0`, bytes('a')); d.store.set(`/out/${RUNS}/done/${MARKER}`, bytes('["a.pdf"]'));
    d.store.set(`/out/${RUNS}/half/0`, bytes('b'));
    expect(await recover(d, '/out')).toEqual(['a.pdf']);
    expect([...d.store.keys()]).toEqual(['/out/a.pdf']);
  });
  it('refuses "..", folders not picked, network paths and links', async () => {
    const d = memDisk(); d.links.add('/in/sneaky');
    expect(await pathProblem(d, '/in/a.pdf', ['/in'])).toBe('');
    expect(await pathProblem(d, '/in/../etc', ['/in'])).toMatch(/\.\./);
    expect(await pathProblem(d, '/elsewhere/a.pdf', ['/in'])).toMatch(/outside/);
    expect(await pathProblem(d, '/in/sneaky', ['/in'])).toMatch(/link/);
    expect(await pathProblem(d, '\\\\server\\share\\a.pdf', ['/in'])).toMatch(/outside/);
  });
});
