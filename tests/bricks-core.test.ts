import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { flowFromText, flowToText, expand, versionOf } from '../src/bricks/flowfile';
import { register, type BrickCtx } from '../src/bricks/registry';
import { runFlow } from '../src/bricks/run';
import { dryRun } from '../src/bricks/dryrun';
import { claim, commit, hash, join, recover, safeName, MARKER, RUNS, type Disk } from '../src/bricks/safe';
import { plain } from '../src/bricks/sha256';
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
  const kids = (dir: string) => [...new Set([...files.keys(), ...dirs].filter(p => p.startsWith(dir + '/')).map(p => p.slice(dir.length + 1).split('/')[0]))];
  const d: Disk & { store: typeof files; links: typeof links } = {
    sep: '/', store: files, links,
    list: async dir => kids(dir),
    files: async dir => kids(dir).filter(n => files.has(`${dir}/${n}`)),
    read: async p => { const b = files.get(p); if (!b) throw new Error('missing'); return b; },
    write: async (p, b) => { if (++writes > failWritesAfter) throw new Error('disk full'); files.set(p, b); },
    rename: async (a, b) => {
      if (kids(a).length) { for (const [p, v] of [...files]) if (p.startsWith(`${a}/`)) { files.delete(p); files.set(b + p.slice(a.length), v); } if (dirs.delete(a)) dirs.add(b); return; }
      if (!files.has(a)) throw new Error('missing'); if (files.has(b)) throw new Error('exists'); files.set(b, files.get(a)!); files.delete(a);
    },
    remove: async p => { if (kids(p).length) throw new Error('not empty'); files.delete(p); dirs.delete(p); },
    exists: async p => files.has(p) || dirs.has(p) || kids(p).length > 0,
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
  const out = (name: string, s: string, from: string[] = []) => ({ name, read: async () => bytes(s), from });
  it('writes all outputs or none, and keeps both on a name clash', async () => {
    const d = memDisk(); d.store.set('/out/r.pdf', bytes('old'));
    expect((await commit(d, '/out', 'run-1', [out('r.pdf', '1'), out('r.html', '2')])).made).toEqual(['r (2).pdf', 'r.html']);
    expect(new TextDecoder().decode(d.store.get('/out/r.pdf'))).toBe('old');
    const full = memDisk(2); /* the heartbeat and the first result */
    await expect(commit(full, '/out', 'run-2', [out('a.pdf', '1'), out('b.pdf', '2')])).rejects.toThrow(/disk full/);
    expect([...full.store.keys()]).toEqual([]);
  });
  it('after a crash, a run with its marker is finished and one without is thrown away, once each was seen stopped twice', async () => {
    const d = memDisk(), at = (n: string) => `/out/${RUNS}/${n}`, hour = 3_600_000;
    const mark = async (s: string) => bytes(JSON.stringify({ v: 2, flow: 'F', inDir: '', outputs: [{ name: 'a.pdf', size: 1, hash: await hash(bytes(s)), from: [] }], moves: [] }));
    d.store.set(at('run-done/0'), bytes('a')); d.store.set(at(`run-done/${MARKER}`), await mark('a'));
    d.store.set(at('run-half/0'), bytes('b'));
    d.store.set(at('mine/notes.txt'), bytes('not PDFBrick\'s'));
    expect(await recover(d, '/out', hour)).toEqual([]);
    expect((await recover(d, '/out', hour + 61_000)).map(r => [r.flow, r.made])).toEqual([['F', ['a.pdf']]]);
    expect([...d.store.keys()].sort()).toEqual([at('mine/notes.txt'), '/out/a.pdf'].sort());
    // a result damaged in the crash is not put in place
    d.store.set(at('run-bad/0'), bytes('x')); d.store.set(at(`run-bad/${MARKER}`), await mark('a')); d.store.delete('/out/a.pdf');
    await recover(d, '/out', hour); await recover(d, '/out', hour + 61_000);
    expect(d.store.has('/out/a.pdf')).toBe(false);
  });
  it('a result put in place and then taken away sends its original back, not to Done (H7-17)', async () => {
    const hour = 3_600_000;
    for (const there of [true, false]) {
      const d = memDisk(), at = (n: string) => `/out/${RUNS}/run-x/${n}`;
      d.store.set(at(MARKER), bytes(JSON.stringify({ v: 2, flow: 'F', inDir: '/in', outputs: [{ name: 'a.pdf', size: 1, hash: await hash(bytes('a')), from: ['a.txt'] }], moves: [{ name: 'a.txt', to: 'Done' }] })));
      d.store.set(at('PLACED'), bytes(JSON.stringify({ 0: 'a.pdf' }))); d.store.set('/in/Processing/run-x/a.txt', bytes('t'));
      if (there) d.store.set('/out/a.pdf', bytes('changed by its owner since'));
      await recover(d, '/out', hour); await recover(d, '/out', hour + 61_000);
      expect([there, d.store.has('/in/Done/a.txt'), d.store.has('/in/Review/a.txt')]).toEqual([there, there, !there]);
    }
  });
  it('a run still going is left alone, and a clock set back does not free it', async () => {
    const d = memDisk(); d.store.set(`/out/${RUNS}/run-a/0`, bytes('a')); d.store.set(`/out/${RUNS}/run-a/.alive`, bytes('1000000|1'));
    for (const now of [1_010_000, 1_080_000, 990_000]) await recover(d, '/out', now);
    expect(d.store.has(`/out/${RUNS}/run-a/0`)).toBe(true);
  });
  it('paths keep what Windows puts in front of them', () => {
    const w = { sep: '\\' as const };
    expect(join(w, '\\\\?\\C:\\Scans\\', 'Done', 'a.pdf')).toBe('\\\\?\\C:\\Scans\\Done\\a.pdf');
    expect(join(w, '\\\\?\\UNC\\srv\\share', 'a')).toBe('\\\\?\\UNC\\srv\\share\\a');
    expect(join(w, '\\\\srv\\share', 'a')).toBe('\\\\srv\\share\\a');
    expect(join(w, 'C:\\', 'a')).toBe('C:\\a');
    expect(join({ sep: '/' }, '/in/', 'a')).toBe('/in/a');
  });
  it('names every system takes, showing what they are', () => {
    expect(['../x.pdf', 'CON.pdf', 'nul', 'a\u202efdp.exe', '.hidden', 'x. . ', '', 'a:b.pdf'].map(n => safeName(n))).toEqual(['_. x.pdf', 'CON_.pdf', 'nul_', 'afdp.exe', '_hidden', 'x', 'result', 'a b.pdf']);
    const long = safeName(`${'é'.repeat(300)}.pdf`); expect(long.length).toBeLessThanOrEqual(200); expect(long.endsWith('.pdf')).toBe(true);
  });
  it('sha-256 without the browser\'s help', async () => {
    const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    expect(hex(plain(bytes('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    for (const n of [0, 1, 55, 56, 63, 64, 65, 1000]) { const b = Uint8Array.from({ length: n }, (_, i) => i * 7); expect(hex(plain(b)), String(n)).toBe(await hash(b)); }
  });
});
