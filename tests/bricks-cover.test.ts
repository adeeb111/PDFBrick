// @vitest-environment happy-dom
// The corners of the automation engine the release gates do not reach: every limit through a whole run, all or
// nothing, recovery that fails too, what the dry run counts, folded bricks that run, and what a result may not carry.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import '../src/bricks/builders';
import { itemFromFile, noRemote } from '../src/bricks/builders';
import { register, type BrickCtx } from '../src/bricks/registry';
import { expand, flowFromText, flowToText, versionOf, MAX_DEPTH } from '../src/bricks/flowfile';
import { runFlow } from '../src/bricks/run';
import { runFolder } from '../src/bricks/folder';
import { dryRun } from '../src/bricks/dryrun';
import { appProbe } from '../src/bricks/probe';
import { parent } from '../src/bricks/cli';
import { commit, freeName, recover, LIMITS, RUNS } from '../src/bricks/safe';
import { newSheet, readXlsx, writeXlsx } from '../src/office/sheet-io';
import { nodeDisk } from './helpers/node-disk';
import type { Flow } from '../src/bricks/types';

let seq = 0;
const ctx = (): BrickCtx => ({ log: () => {}, stop: { now: false }, id: () => `n${seq++}` });
const flow = (steps: unknown[]) => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'Cover', steps }));
const enc = (s: string) => new TextEncoder().encode(s);
const file = (name: string, b: Uint8Array) => itemFromFile(name, b.length, async () => b, `c${seq++}`, b.subarray(0, 8));
const ANY = ['pdf', 'image', 'word', 'sheet', 'slides', 'text', 'html', 'other'] as never;

register({ id: 'cover-copy', label: 'Copy', takes: ANY, mode: 'each', defaults: {}, fields: () => [],
  async run(items, _p, c) { return Promise.all(items.map(async it => { const b = await it.read(); if (new TextDecoder().decode(b) === 'bad') throw new Error('bad file'); return { ...it, id: c.id(), name: `${it.name}.out`, read: async () => b }; })); } });
register({ id: 'cover-all', label: 'All at once', takes: ANY, mode: 'all', defaults: {}, fields: () => [],
  async run(items, _p, c) { for (const [i] of items.entries()) { if (i === 1) c.stop.now = true; c.check!(); } return items.map(it => ({ ...it, id: c.id() })); } });

let root = '', IN = '', OUT = '';
beforeEach(async () => { root = mkdtempSync(join(tmpdir(), 'bricks-cover-')); IN = join(root, 'In'); OUT = join(root, 'Out'); await fs.mkdir(IN); await fs.mkdir(OUT); });
const saved = { ...LIMITS };
afterEach(async () => { Object.assign(LIMITS, saved); await fs.rm(root, { recursive: true, force: true }); });
const ls = async (d: string) => (await fs.readdir(d).catch(() => [] as string[])).sort();
const put = async (files: Record<string, string | Uint8Array>) => { for (const [n, b] of Object.entries(files)) await fs.writeFile(join(IN, n), b); };
const COPY = () => flow([{ brick: 'cover-copy', params: {} }]);

describe('each limit, through a whole run', () => {
  it('size, pixels and what an Office file unpacks to: the file goes to Review, the rest are done', async () => {
    Object.assign(LIMITS, { fileBytes: 5000, pixels: 1_000_000, unpackedBytes: 50_000 });
    const png = new Uint8Array(40); png.set([0x89, 0x50, 0x4e, 0x47]); png.set([0, 0, 0x10, 0, 0, 0, 0x10, 0], 16);
    await put({ 'big.txt': 'x'.repeat(6000), 'wide.png': png, 'bomb.xlsx': zipSync({ 'a.xml': new Uint8Array(60_000) }), 'fake.docx': enc('PK\x03\x04 nothing more'), 'ok.txt': 'fine' });
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: COPY(), ctx: ctx() });
    expect(r.wrote).toEqual(['ok.txt.out']);
    expect(r.review.map(x => x.files[0]).sort()).toEqual(['big.txt', 'bomb.xlsx', 'fake.docx', 'wide.png']);
    expect(await ls(join(IN, 'Done'))).toEqual(['ok.txt']);
  });
  it('more files than one run takes: the rest stay and are named as left', async () => {
    LIMITS.batchFiles = 2;
    await put({ 'a.txt': 'a', 'b.txt': 'b', 'c.txt': 'c' });
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: COPY(), ctx: ctx() });
    expect(r.taken).toEqual(['a.txt', 'b.txt']);
    expect(r.notes.join(' ')).toContain('1 file is left for the next run');
    expect(await ls(IN)).toContain('c.txt');
  });
});

describe('all or nothing, and bricks that stop a run', () => {
  it('one file fails: nothing is written, every file is in Review with a reason', async () => {
    await put({ 'a.txt': 'a', 'b.txt': 'bad' });
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: COPY(), ctx: ctx(), allOrNothing: true });
    expect(r.wrote).toEqual([]);
    expect(await ls(OUT)).toEqual([]);
    expect(await ls(join(IN, 'Review'))).toEqual(['a.txt', 'a.txt.reason.txt', 'b.txt', 'b.txt.reason.txt']);
  });
  it('a must-pass brick that fails stops the run the same way', async () => {
    await put({ 'a.txt': 'a', 'b.txt': 'bad' });
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'cover-copy', params: {}, mustPass: true }]), ctx: ctx() });
    expect(r.stopped).toContain('bad file');
    expect(await ls(OUT)).toEqual([]);
    expect((await ls(join(IN, 'Review'))).filter(n => !n.endsWith('.reason.txt'))).toEqual(['a.txt', 'b.txt']);
  });
  it('Stop is heard inside a brick that works on all files at once: they all go back', async () => {
    await put({ 'a.txt': 'a', 'b.txt': 'b', 'c.txt': 'c' });
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'cover-all', params: {} }]), ctx: ctx() });
    expect([r.byYou, r.wrote, r.back]).toEqual([true, [], ['a.txt', 'b.txt', 'c.txt']]);
    expect(await ls(IN)).toEqual(['a.txt', 'b.txt', 'c.txt']);
  });
});

describe('recovery', () => {
  it('stopped in the run, then again at each step of the recovery: every file is done once', { timeout: 60_000 }, async () => {
    for (let k = 1; k < 12; k++) {
      await fs.rm(root, { recursive: true, force: true }); await fs.mkdir(IN, { recursive: true }); await fs.mkdir(OUT);
      await put({ 'a.txt': 'a', 'b.txt': 'b' });
      let clock = Date.now();
      const run = (failAfter?: number) => { clock += 5 * 60_000; const now = clock; return runFolder(nodeDisk({ failAfter }), { inDir: IN, outDir: OUT, flow: COPY(), ctx: ctx(), now: () => now }).catch(() => null); };
      await run(9);
      await run(k);
      for (let i = 0; i < 4; i++) await run();
      expect([k, await ls(OUT), (await ls(join(IN, 'Done')))]).toEqual([k, ['a.txt.out', 'b.txt.out'], ['a.txt', 'b.txt']]);
    }
  });
  it('other files in the runs folder are left alone; nothing to write leaves nothing behind', async () => {
    await fs.mkdir(join(OUT, RUNS, 'mine', 'deep'), { recursive: true });
    await fs.writeFile(join(OUT, RUNS, 'notes.txt'), 'x'); await fs.writeFile(join(OUT, RUNS, 'mine', 'deep', 'y.txt'), 'y');
    for (const min of [10, 20, 30]) await recover(nodeDisk(), OUT, Date.now() + min * 60_000);
    expect(await ls(join(OUT, RUNS))).toEqual(['mine', 'notes.txt']);
    const other = join(root, 'Other'); await fs.mkdir(other);
    expect((await commit(nodeDisk(), other, 'run-x', [])).made).toEqual([]);
    expect(await ls(other)).toEqual([]);
  });
  it('a free name is the first one, whatever its case, with or without an ending', async () => {
    for (const n of ['A.pdf', 'a (2).PDF', 'plain']) await fs.writeFile(join(OUT, n), '');
    const d = nodeDisk();
    expect([await freeName(d, OUT, 'A.pdf'), await freeName(d, OUT, 'plain'), await freeName(d, OUT, 'new.pdf')]).toEqual(['A (3).pdf', 'plain (2)', 'new.pdf']);
  });
});

describe('the dry run counts as the run does', () => {
  it('"first" leaves the other files for the bricks below; a file that cannot be read is said, not thrown', async () => {
    const f = flow([{ brick: 'topdf', params: {}, first: 1 }, { brick: 'combine', params: { into: 'web' }, only: ['text'] }]);
    const gone = { ...file('c.txt', enc('c')), read: async () => { throw new Error('the drive is gone'); } };
    const r = await dryRun(f, [file('a.txt', enc('a')), file('b.txt', enc('b')), gone]);
    expect(r.bricks.map(b => b.takes)).toEqual([1, 1]);
    expect(r.files[2]).toMatchObject({ name: 'c.txt', mark: 'none' });
  });
  it('a workbook whose names or formulas reach elsewhere says so before it runs', async () => {
    const s = newSheet('A');
    s.cells.set('0,0', '=WEBSERVICE("https://example.com")'); s.names = { Far: '[Other.xlsx]Sheet1!$A$1' };
    const r = await dryRun(flow([{ brick: 'combine', params: { into: 'sheet' } }]), [file('a.xlsx', writeXlsx([s], 'a')), file('b.xlsx', writeXlsx([newSheet('B')], 'b'))], appProbe);
    expect(r.files[0].why.join(' ')).toMatch(/links to other workbooks.*from the web or another program/);
    expect(r.files[1].mark).toBe('full');
  });
  it('a brick this PDFBrick does not have is in the list, and stops the run', async () => {
    const f: Flow = { kind: 'brickflow', schema: 1, name: 'x', steps: [{ brick: 'from-the-future', params: {} }] };
    const r = await dryRun(f, [file('a.txt', enc('a'))]);
    expect([r.bricks.length, !!r.willStop]).toEqual([1, true]);
    expect((await runFlow(f, [file('a.txt', enc('a'))], ctx())).stopped).toContain('from-the-future');
  });
});

describe('flow files', () => {
  it('the folder a file is in, as Windows and as others write it', () => {
    expect([parent('C:\\A\\a.pdf'), parent('C:\\A\\b.pdf'), parent('/x/y/a.pdf')]).toEqual(['C:\\A', 'C:\\A', '/x/y']);
  });
  it('settings of the wrong shape, hidden signs and an empty "only" are refused', () => {
    const step = (x: object) => () => flow([{ brick: 'combine', params: {}, ...x }]);
    for (const bad of [{ params: 'high' }, { params: [] }, { params: null }, { params: { name: 'a\nb' } }, { params: { name: 'a\u202efdp' } }, { only: [] }, { mode: 'all' }, { first: 0 }, { first: 1.5 }]) expect(step(bad), JSON.stringify(bad)).toThrow();
    expect(step({ first: 3, only: ['pdf'] })).not.toThrow();
  });
  it('a folded brick runs inside a flow; one too deep is refused', async () => {
    const texts = new Map<string, Flow>(), source = (n: string, v: string) => texts.get(`${n}@${v}`);
    const keep = async (name: string, steps: unknown[]) => { const text = flowToText({ kind: 'brickmodule', schema: 1, name, steps: steps as never }), version = await versionOf(text); texts.set(`${name}@${version}`, flowFromText(text)); return { module: name, version }; };
    let m = await keep('m0', [{ brick: 'cover-copy', params: {} }]);
    const r = await runFlow(flow([m]), [file('a.txt', enc('a'))], ctx(), source);
    expect(r.outputs.map(o => o.name)).toEqual(['a.txt.out']);
    expect(r.trace[0].brick).toContain('m0');
    for (let i = 1; i <= MAX_DEPTH; i++) m = await keep(`m${i}`, [m]);
    expect(() => expand(flow([m]), source)).toThrow('deep');
  });
});

describe('what a result may not carry', () => {
  it('hidden sheets, and formulas or names that reach elsewhere, stay out of a combined workbook', async () => {
    const a = newSheet('Open'), b = newSheet('Salaries');
    b.hidden = true; b.cells.set('0,0', '4200');
    a.cells.set('0,0', '=Salaries!A1'); a.cells.set('1,0', '=WEBSERVICE("https://example.com/"&A1)'); a.cells.set('2,0', '=1+2');
    a.names = { Far: '[Other.xlsx]Sheet1!$A$1' };
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'sheet' } }]), [file('book.xlsx', writeXlsx([a, b], 'b')), file('rows.csv', enc('x,y\n+HYPERLINK("http://example.com"),@SUM(1)\n=1+1,-5'))], ctx());
    const book = readXlsx(await r.outputs[0].read()), /* (a text that starts with = is marked as Text: it is never worked out) */
      cells = book.flatMap(s => [...s.cells].filter(([k]) => s.styles.get(k)?.fmt !== 'text').map(([, v]) => v));
    expect(book.some(s => s.hidden || s.name === 'Salaries')).toBe(false);
    expect(cells.filter(v => v.startsWith('='))).toEqual(['=1+2']);
    expect(book.some(s => Object.values(s.names ?? {}).some(v => v.includes('Other.xlsx')))).toBe(false);
    expect(r.notes.join(' ')).toMatch(/hidden sheet is left out/);
  });
  it('a text that starts with an apostrophe keeps it, from a workbook and from CSV', async () => {
    const s = newSheet('A');
    s.cells.set('0,0', "''tis");
    const book = writeXlsx([s], 't'), twice = writeXlsx(readXlsx(book), 't');
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'web' } }]), [file('a.xlsx', twice)], ctx());
    expect(new TextDecoder().decode(await r.outputs[0].read())).toContain('<th>&#39;tis</th>');
    const w = await runFlow(flow([{ brick: 'combine', params: { into: 'sheet' } }]), [file('b.csv', enc("'n roll,x"))], ctx());
    expect(readXlsx(await w.outputs[0].read())[0].cells.get('0,0')).toBe("''n roll");
  });
  it('nothing in a page loads by itself or runs', () => {
    const out = noRemote('<img src="https://x.example/a.png"><img src="data:image/png;base64,AA=="><video poster="//x.example/p"></video><p style="background:url(https://x.example/b)">t</p><a href="java\nscript:alert(1)">bad</a><a href="file:///c:/x">f</a><a href="https://ok.example">ok</a><form action="javascript:1"></form><iframe src="https://x.example"></iframe><object data="x"></object><base href="https://x.example"><meta http-equiv="refresh" content="0;url=https://x.example">');
    expect(out).not.toMatch(/x\.example|script:|file:|<iframe|<object|<base|<meta/i);
    expect(out).toContain('data:image/png;base64,AA==');
    expect(out).toContain('href="https://ok.example"');
  });
});

it('two broken files with one problem are one reason in a run\'s numbers, without a file\'s name in it', async () => {
  const { batchOf } = await import('../src/workflow/bricks-ui');
  const r = await runFlow(flow([{ brick: 'cover-copy' }]), ['one.pdf', 'two.pdf'].map(n => file(n, enc('not a pdf'))), ctx());
  expect(r.review.map(x => x.files)).toEqual([['one.pdf'], ['two.pdf']]);
  const b = batchOf({ total: 2, review: r.review, idle: [], done: 0, bytesIn: 0, bytesOut: 0 });
  expect(b.reasons).toEqual([{ why: 'the PDF is damaged, or not really a PDF', n: 2 }]);
});
