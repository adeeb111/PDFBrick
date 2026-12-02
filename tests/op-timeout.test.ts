// PB-05: an operation past its time limit is not only abandoned but told to stop (its AbortSignal), so it does not
// compute on unseen; its late result never lands; and repeated timeouts on a large PDF leave no memory behind.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { PDFDocument } from 'pdf-lib';
import { DocumentController, stopIfAborted, type Operation } from '../src/core/controller';
import { merge, rotate, reorder } from '../src/core/ops';

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;
const heap = () => { for (let i = 0; i < 4; i++) gc(); return process.memoryUsage().heapUsed; };
const tick = () => new Promise(r => setTimeout(r, 0));
const BIG = '/home/claude/qa/corpus/14-300-pages.pdf';

async function makePdf(n: number) {
  const d = await PDFDocument.create();
  for (let i = 0; i < n; i++) d.addPage([200, 200]);
  return d.save();
}

describe('operations past their time limit stop', () => {
  it('the signal is aborted on timeout and a checking operation stops at its next step', async () => {
    const c = new DocumentController({ maxRevisions: 30, maxRevisionBytes: 1e9, operationTimeoutMs: 20 });
    const id = await c.open('a.pdf', await makePdf(1));
    let steps = 0, sawAbort = false;
    const slow: Operation = { kind: 's', label: 'Slow tool', async run(bytes, signal) {
      signal?.addEventListener('abort', () => { sawAbort = true; });
      for (;;) { stopIfAborted(signal); steps++; await tick(); }
      return bytes;
    } };
    await expect(c.apply(id, slow)).rejects.toThrow(/abandoned; the file is unchanged/);
    await c.settled();
    expect(sawAbort).toBe(true);
    const at = steps;
    await new Promise(r => setTimeout(r, 30));
    expect(steps).toBe(at); /* nothing runs on */
    expect(c.get(id).revisions.length).toBe(1);
  });

  it('an abandoned change that ignores the signal never lands, and the document can be changed meanwhile', async () => {
    const c = new DocumentController({ maxRevisions: 30, maxRevisionBytes: 1e9, operationTimeoutMs: 20 });
    const id = await c.open('a.pdf', await makePdf(2));
    let finish!: () => void;
    const gate = new Promise<void>(r => { finish = r; });
    const stubborn: Operation = { kind: 's', label: 'Stubborn', async run(bytes) { await gate; return rotate([0], 180).run(bytes); } };
    await expect(c.apply(id, stubborn)).rejects.toThrow(/abandoned/);
    const rev = await c.apply(id, rotate([1], 90));
    finish();
    await c.settled();
    /* only the later change is in the history; the abandoned one's result was thrown away */
    expect(c.get(id).revisions.map(r => r.label)).toEqual(['Opened', rev.label]);
    expect(c.current(id)).toBe(rev);
  });

  it.runIf(existsSync(BIG))('repeated timeouts on a 300-page PDF stop early and memory returns to baseline', async () => {
    const big = new Uint8Array(readFileSync(BIG));
    const others = [1, 2, 3].map(i => ({ name: `m${i}.pdf`, bytes: big }));
    /* the full merge, for comparison */
    const full = new DocumentController({ maxRevisions: 30, maxRevisionBytes: 1e9, operationTimeoutMs: 600_000 });
    const fid = await full.open('big.pdf', big);
    let t0 = performance.now();
    await full.apply(fid, merge(others));
    const fullMs = performance.now() - t0;
    full.close(fid);

    const c = new DocumentController({ maxRevisions: 30, maxRevisionBytes: 1e9, operationTimeoutMs: 5 });
    const id = await c.open('big.pdf', big);
    const base = heap();
    const order = [...Array(300).keys()].reverse();
    const runs = 20, spent: number[] = [];
    for (let i = 0; i < runs; i++) {
      t0 = performance.now();
      await expect(c.apply(id, i % 2 ? reorder(order) : merge(others))).rejects.toThrow(/abandoned/);
      await c.settled();
      spent.push(performance.now() - t0);
    }
    const after = heap();
    const mb = (n: number) => (n / 1048576).toFixed(1);
    const mergeSpent = spent.filter((_, i) => i % 2 === 0), avg = mergeSpent.reduce((a, b) => a + b, 0) / mergeSpent.length;
    console.log(`[PB-05] full merge ${fullMs.toFixed(0)} ms; abandoned merge ran on ${avg.toFixed(0)} ms on average; heap baseline ${mb(base)} MB, after ${runs} timeouts ${mb(after)} MB (+${mb(after - base)} MB)`);
    expect(c.get(id).revisions.length).toBe(1);
    expect(avg).toBeLessThan(fullMs); /* stopped before finishing */
    expect(after - base).toBeLessThan(8 * 1048576);
  }, 300_000);
});
