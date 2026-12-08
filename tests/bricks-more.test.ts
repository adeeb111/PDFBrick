// @vitest-environment happy-dom
// The plan's remaining pieces: limits, several results from one run, Keep pages, the run view's file lists, retrying
// Review, the dry run's hashes and notes, links to other workbooks, and the ready-made workflows.
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, mkdtempSync, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { unzipSync, zipSync } from 'fflate';
import '../src/bricks/builders';
import { itemFromFile } from '../src/bricks/builders';
import { flowFromText, flowToText } from '../src/bricks/flowfile';
import { runFlow } from '../src/bricks/run';
import { dryRun } from '../src/bricks/dryrun';
import { appProbe } from '../src/bricks/probe';
import { retryReview, runFolder } from '../src/bricks/folder';
import { LIMITS } from '../src/bricks/safe';
import { pictureSize, pdfPages, unpackedSize } from '../src/bricks/limits';
import { studioFlow } from '../src/bricks/studio-flow';
import { examples, pageList } from '../src/workflow/steps';
import { nodeDisk } from './helpers/node-disk';
import type { BrickCtx } from '../src/bricks/registry';

const fx = (n: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', n)));
let seq = 0;
const file = (name: string, b: Uint8Array) => itemFromFile(name, b.length, async () => b, `m${seq++}`, b.subarray(0, 8));
const ctx = (): BrickCtx => ({ log: () => {}, stop: { now: false }, id: () => `n${seq++}` });
const flow = (steps: unknown[]) => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'T', steps }));
async function pdf(n: number) { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([200 + i, 300]); return d.save(); }
const saved = { ...LIMITS };
afterEach(() => { Object.assign(LIMITS, saved); });

describe('limits, in every mode', () => {
  it('reads sizes from headers', async () => {
    const jpg = pictureSize(fx('photo.jpg'));
    expect(jpg && jpg.w > 0 && jpg.h > 0).toBe(true);
    expect(await pdfPages(await pdf(3))).toBe(3);
    expect(unpackedSize(fx('office-corpus/budget.xlsx'))).toBeGreaterThan(1000);
  });
  it('a file over a limit goes to Review with the reason; the rest run', async () => {
    LIMITS.pages = 2;
    const r = await runFlow(flow([{ brick: 'reverse', params: {} }]), [file('big.pdf', await pdf(3)), file('ok.pdf', await pdf(2))], ctx());
    expect(r.review).toEqual([{ files: ['big.pdf'], why: expect.stringMatching(/3 pages, more than the limit of 2/) }]);
    expect(r.outputs.map(o => o.name)).toEqual(['ok.pdf']);
  });
  it('a run longer than the time limit stops', async () => {
    LIMITS.runMs = -1;
    expect((await runFlow(flow([{ brick: 'reverse', params: {} }]), [file('a.pdf', await pdf(1))], ctx())).stopped).toMatch(/longer than/);
  });
});

describe('Combine into', () => {
  it('"keep the files" makes several results from one run: one PDF and one web page', async () => {
    const f = flow([{ brick: 'combine', params: { into: 'pdf', name: 'All', keep: true } }, { brick: 'combine', params: { into: 'web', name: 'All' } }]);
    const r = await runFlow(f, [file('a.md', new TextEncoder().encode('# A')), file('b.txt', new TextEncoder().encode('B'))], ctx());
    expect(r.outputs.map(o => o.name).sort()).toEqual(['All.html', 'All.pdf']);
    expect(new TextDecoder().decode(await r.outputs.find(o => o.name === 'All.html')!.read())).not.toMatch(/All\.pdf/);
  });
  it('the dry run says pictures are shrunk for a web page', async () => {
    const d = await dryRun(flow([{ brick: 'combine', params: { into: 'web' } }]), [file('p.jpg', fx('photo.jpg'))]);
    expect(d.notes.join(' ')).toMatch(/shrunk to screen size/);
    expect(Object.keys(d.hashes)).toEqual(['p.jpg']);
  });
});

describe('Keep pages', () => {
  it('keeps the pages asked for, in order, each once', async () => {
    expect(pageList('1-2, 5, last', 6)).toEqual([0, 1, 4, 5]);
    expect(pageList('2-last', 3)).toEqual([1, 2]);
    const r = await runFlow(flow([{ brick: 'pages', params: { which: '2-last' } }]), [file('a.pdf', await pdf(3))], ctx());
    const d = await PDFDocument.load(await r.outputs[0].read());
    expect(d.getPages().map(p => p.getWidth())).toEqual([201, 202]);
  });
});

describe('the run view', () => {
  it('knows the files in the basket before and after each brick', async () => {
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'web', name: 'One' } }]), [file('a.md', new TextEncoder().encode('# A')), file('b.md', new TextEncoder().encode('# B'))], ctx());
    expect(r.trace[0].beforeNames).toEqual(['a.md', 'b.md']);
    expect(r.trace[0].afterNames).toEqual(['One.html']);
  });
});

describe('the dry run on workbooks', () => {
  it('warns that links to other workbooks use their last saved values', async () => {
    const parts = unzipSync(fx('office-corpus/budget.xlsx'));
    parts['xl/externalLinks/externalLink1.xml'] = new TextEncoder().encode('<externalLink/>');
    const d = await dryRun(flow([{ brick: 'combine', params: { into: 'web' } }]), [file('linked.xlsx', zipSync(parts))], appProbe);
    expect(d.files[0].mark).toBe('partial');
    expect(d.files[0].why.join(' ')).toMatch(/links to other workbooks/);
  });
});

describe('retrying Review', () => {
  it('puts the files back with their reasons gone, and they run again', async () => {
    const root = mkdtempSync(join(tmpdir(), 'bricks-retry-')), IN = join(root, 'In'), OUT = join(root, 'Out');
    await fs.mkdir(IN); await fs.mkdir(OUT);
    await fs.writeFile(join(IN, 'bad.pdf'), 'not really a pdf');
    const f = flow([{ brick: 'reverse', params: {} }]);
    const r1 = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: f, ctx: ctx() });
    expect(r1.review.length).toBe(1);
    expect((await fs.readdir(join(IN, 'Review'))).sort()).toEqual(['bad.pdf', 'bad.pdf.reason.txt']);
    await fs.writeFile(join(IN, 'Review', 'bad.pdf'), await pdf(2)); /* fixed */
    expect(await retryReview(nodeDisk(), IN)).toEqual(['bad.pdf']);
    expect(await fs.readdir(IN)).toEqual(['bad.pdf']);
    const r2 = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: f, ctx: ctx() });
    expect(r2.wrote).toEqual(['bad.pdf']);
    await fs.rm(root, { recursive: true, force: true });
  });
});

describe('ready-made workflows', () => {
  it('include the four from the plan and an any-file one, each a flow the engine accepts', () => {
    const ids = examples().map(e => e.id);
    for (const id of ['ex-scans', 'ex-contracts', 'ex-invoices', 'ex-bulk', 'ex-webpage']) expect(ids).toContain(id);
    for (const e of examples()) {
      const f = studioFlow(e);
      // a password is never saved in a file: that one runs in Studio only
      if (e.steps.some(s => s.step === 'protect')) expect(() => flowFromText(flowToText(f))).toThrow(/password/);
      else expect(flowFromText(flowToText(f)).steps.length).toBe(e.steps.length);
    }
  });
});

describe('a brick on all files at once', () => {
  it('sets aside a file it cannot read, to Review, and combines the rest', async () => {
    const enc = (x: string) => new TextEncoder().encode(x), broken = () => file('broken.xlsx', new Uint8Array([0x50, 0x4b, 3, 4, 9, 9]));
    for (const into of ['pdf', 'web', 'sheet']) {
      const good = into === 'sheet' ? [file('a.csv', enc('x,y\n1,2')), file('b.csv', enc('p,q\n3,4'))] : [file('a.txt', enc('A')), file('b.md', enc('# B'))];
      const r = await runFlow(flow([{ brick: 'combine', params: { into, name: 'All' } }]), [broken(), ...good], ctx());
      expect(r.review.map(v => v.files), into).toEqual([['broken.xlsx']]);
      expect(r.outputs.length, into).toBe(1);
    }
  });
});
