// @vitest-environment happy-dom
// The automation engine under attack: one thing going wrong at any single moment, two runners sharing a results folder,
// Stop part way, files no brick works on, and the kinds of file people really have. The rule behind all of it: an
// original is never deleted, never filed as Done without its result, and never run into two results.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, strFromU8, zipSync, strToU8 } from 'fflate';
import '../src/bricks/builders';
import { itemFromFile } from '../src/bricks/builders';
import { register, type BrickCtx } from '../src/bricks/registry';
import { flowFromText } from '../src/bricks/flowfile';
import { runFlow } from '../src/bricks/run';
import { runFolder } from '../src/bricks/folder';
import { dryRun } from '../src/bricks/dryrun';
import { appProbe } from '../src/bricks/probe';
import { RUNS } from '../src/bricks/safe';
import { nodeDisk } from './helpers/node-disk';

let seq = 0;
const ctx = (): BrickCtx => ({ log: () => {}, stop: { now: false }, id: () => `n${seq++}` });
const flow = (steps: unknown[]) => flowFromText(JSON.stringify({ pdfbrick: 'brickflow', schema: 1, name: 'Deep', steps }));
const enc = (s: string) => new TextEncoder().encode(s);
const file = (name: string, b: Uint8Array) => itemFromFile(name, b.length, async () => b, `d${seq++}`, b.subarray(0, 8));
const fx = (n: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', n)));
const ANY = ['pdf', 'image', 'word', 'sheet', 'slides', 'text', 'html', 'other'] as never;

register({ id: 'gate-one', label: 'One', takes: ANY, mode: 'each', defaults: {}, fields: () => [],
  run: async (items, _p, c) => items.map(it => ({ ...it, id: c.id(), name: `${it.name}.one` })) });
register({ id: 'gate-two', label: 'Two', takes: ANY, mode: 'each', defaults: {}, fields: () => [],
  async run(items, _p, c) { const n = c as BrickCtx & { two?: number }; n.two = (n.two ?? 0) + 1; if (n.two === 2) c.stop.now = true; return items.map(it => ({ ...it, id: c.id(), name: `${it.name}.two` })); } });
register({ id: 'gate-text', label: 'Only text', takes: ['text'], mode: 'each', defaults: {}, fields: () => [],
  run: async (items, _p, c) => items.map(it => ({ ...it, id: c.id(), name: `${it.name}.out` })) });

let root = '', IN = '', OUT = '';
beforeEach(async () => { root = mkdtempSync(join(tmpdir(), 'bricks-deep-')); IN = join(root, 'In'); OUT = join(root, 'Out'); await fs.mkdir(IN); await fs.mkdir(OUT); });
afterEach(async () => { await fs.rm(root, { recursive: true, force: true, maxRetries: 10 }); });
const ls = async (d: string) => (await fs.readdir(d).catch(() => [] as string[])).sort();
/** Every file under a folder, by its name. */
const tree = async (d: string): Promise<string[]> => (await fs.readdir(d, { withFileTypes: true, recursive: true })).filter(e => e.isFile()).map(e => e.name);
const put = async (...n: string[]) => { for (const x of n) await fs.writeFile(join(IN, x), `file ${x}`); };
const ONE = () => flow([{ brick: 'gate-one', params: {} }]);
const at = (min: number) => () => Date.now() + min * 60_000;

describe('an original is never deleted', () => {
  it('when Done cannot be used (a file of that name, a link, no rights)', async () => {
    await put('a.txt', 'b.txt');
    await fs.writeFile(join(IN, 'Done'), 'not a folder');
    await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx() }).catch(() => undefined);
    expect(await tree(IN)).toEqual(expect.arrayContaining(['a.txt', 'b.txt']));
  });
  it('when a stopped run is taken back and a file cannot be moved', async () => {
    const dir = join(IN, 'Processing', 'run-x');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(join(dir, 'a.txt'), 'precious'); await fs.writeFile(join(dir, '.alive'), '1');
    const d = nodeDisk({ failOn: (op, p) => op === 'rename' && p.endsWith('a.txt') });
    for (const m of [10, 20]) await runFolder(d, { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx(), names: [], now: at(m) }).catch(() => undefined);
    expect(await tree(IN)).toContain('a.txt');
  });
  it('one change failing at any moment: nothing lost, every result once', async () => {
    const reset = async () => { for (const d of [IN, OUT]) { await fs.rm(d, { recursive: true, force: true, maxRetries: 10 }); await fs.mkdir(d); } await put('a.txt', 'b.txt', 'c.txt'); };
    await reset();
    const clean = nodeDisk();
    await runFolder(clean, { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx() });
    const wrong: string[] = [];
    for (let k = 1; k <= clean.changes(); k++) {
      await reset();
      let n = 0, what = '';
      const d = nodeDisk({ failOn: (op, p) => { if (++n !== k) return false; what = `${op} ${p.slice(root.length)}`; return true; } });
      await runFolder(d, { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx() }).catch(() => undefined);
      for (const m of [10, 20, 30]) await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx(), now: at(m) });
      const done = (await ls(join(IN, 'Done'))).join(), out = (await ls(OUT)).join();
      if (done !== 'a.txt,b.txt,c.txt' || out !== 'a.txt.one,b.txt.one,c.txt.one') wrong.push(`${k} (${what}): Done ${done} | Out ${out} | In ${(await tree(IN)).join()}`);
    }
    expect(wrong).toEqual([]);
  }, 300_000); /* about 30 failures, four runs each, on the real disk: ten times slower on Windows' than on Linux' */
});

describe('two runners, one results folder', () => {
  it('one starting while the other is writing takes nothing from it', async () => {
    const IN2 = join(root, 'In2'); await fs.mkdir(IN2); await fs.writeFile(join(IN2, 'z.txt'), 'z');
    await put('a.txt', 'b.txt', 'c.txt');
    const slow = nodeDisk(), write = slow.write;
    slow.write = async (p, b) => {
      await write(p, b);
      /* the first result is written; another runner (the command line, another watch) starts now */
      if (p.includes(RUNS) && /[\\/]0$/.test(p)) await runFolder(nodeDisk(), { inDir: IN2, outDir: OUT, flow: ONE(), ctx: ctx() });
    };
    await runFolder(slow, { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx() }).catch(() => undefined);
    const out = await ls(OUT), back = (await ls(IN)).filter(n => n.endsWith('.txt'));
    expect(out).toContain('z.txt.one');
    for (const n of ['a', 'b', 'c']) expect(Number(out.includes(`${n}.txt.one`)) + Number(back.includes(`${n}.txt`)), n).toBe(1);
    expect(out).toContain('a.txt.one');
  });
  it('one starting between the marker and the renames does not make results twice', async () => {
    await put('a.txt', 'b.txt');
    const slow = nodeDisk(), write = slow.write, rename = slow.rename;
    let met = false;
    const other = async () => { if (met) return; met = true; await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx() }).catch(() => undefined); };
    slow.write = async (p, b) => { await write(p, b); if (p.includes('COMMIT')) await other(); };
    slow.rename = async (a, b) => { await rename(a, b); if (b.includes('COMMIT')) await other(); };
    await runFolder(slow, { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx() }).catch(() => undefined);
    for (const m of [10, 20]) await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx(), now: at(m) });
    expect(await ls(OUT)).toEqual(['a.txt.one', 'b.txt.one']);
    expect(await ls(join(IN, 'Done'))).toEqual(['a.txt', 'b.txt']);
  });
});

describe('one bad thing does not stop a folder for good', () => {
  it('a marker cut short by a power cut', async () => {
    await put('a.txt');
    const tmp = join(OUT, RUNS, 'run-cut'); await fs.mkdir(tmp, { recursive: true });
    await fs.writeFile(join(tmp, 'COMMIT'), '{"outputs":["x'); await fs.writeFile(join(tmp, '0'), 'x');
    for (const m of [10, 20]) await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx(), now: at(m) }).catch(() => undefined);
    expect(await ls(OUT)).toEqual(['a.txt.one']);
  });
  it('a file that cannot be read goes to Review; the others run', async () => {
    await put('a.txt', 'locked.txt');
    const d = nodeDisk(), read = d.read;
    d.read = async p => { if (p.endsWith('locked.txt')) throw new Error('The file is larger than 512 MB.'); return read(p); };
    const r = await runFolder(d, { inDir: IN, outDir: OUT, flow: ONE(), ctx: ctx() });
    expect(await ls(OUT)).toEqual(['a.txt.one']);
    expect(r.review).toEqual([{ files: ['locked.txt'], why: expect.stringMatching(/512 MB/) }]);
    expect(await ls(join(IN, 'Review'))).toContain('locked.txt');
  });
  it('a results folder that is not there, or a missing folded brick, is said before any file is taken', async () => {
    await put('a.txt');
    const d = nodeDisk();
    await expect(runFolder(d, { inDir: IN, outDir: join(root, 'Gone'), flow: ONE(), ctx: ctx() })).rejects.toThrow(/results folder/);
    await expect(runFolder(d, { inDir: IN, outDir: OUT, flow: flow([{ module: 'Clean', version: '0'.repeat(64) }]), ctx: ctx() })).rejects.toThrow(/not on this PC/);
    expect(d.changes()).toBe(0);
  });
});

describe('Done means done', () => {
  it('a file no brick works on goes to Review with the reason, not to Done', async () => {
    await put('a.txt', 'plan.dwg');
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-text', params: {} }]), ctx: ctx() });
    expect(await ls(join(IN, 'Done'))).toEqual(['a.txt']);
    expect(await ls(join(IN, 'Review'))).toEqual(['plan.dwg', 'plan.dwg.reason.txt']);
    expect(r.review[0].why).toMatch(/no brick/i);
  });
  it('Stop part way through a flow writes only files every brick has finished with', async () => {
    await put('a.txt', 'b.txt', 'c.txt');
    const r = await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-two', params: {} }, { brick: 'gate-one', params: {} }]), ctx: ctx() });
    expect(r.stopped).toBe('stopped by you');
    expect(await ls(OUT)).toEqual([]);
    expect((await ls(IN)).filter(n => n.endsWith('.txt'))).toEqual(['a.txt', 'b.txt', 'c.txt']);
  });
  it('the reason is beside its own file when Review already has one of that name', async () => {
    await fs.mkdir(join(IN, 'Review')); await fs.writeFile(join(IN, 'Review', 'plan.dwg'), 'old'); await fs.writeFile(join(IN, 'Review', 'plan.dwg.reason.txt'), 'old reason');
    await put('plan.dwg');
    await runFolder(nodeDisk(), { inDir: IN, outDir: OUT, flow: flow([{ brick: 'gate-text', params: {} }]), ctx: ctx() });
    expect(await ls(join(IN, 'Review'))).toEqual(['plan (2).dwg', 'plan (2).dwg.reason.txt', 'plan.dwg', 'plan.dwg.reason.txt']);
    expect(await fs.readFile(join(IN, 'Review', 'plan.dwg.reason.txt'), 'utf8')).toBe('old reason');
  });
  it('a file set aside by a brick that keeps the files is not used by the next one', async () => {
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'web', keep: true } }, { brick: 'gate-one', params: {} }]), [file('broken.xlsx', new Uint8Array([0x50, 0x4b, 3, 4, 9, 9])), file('a.txt', enc('A'))], ctx());
    expect(r.review.map(v => v.files)).toEqual([['broken.xlsx']]);
    /* (what lists it names the file: its reason does not name it once more) */
    expect(r.review[0].why).not.toContain('broken.xlsx');
    expect(r.outputs.map(o => o.name).sort()).toEqual(['Combined.html', 'a.txt.one']);
  });
});

describe('the files people really have', () => {
  const web = async (...f: ReturnType<typeof file>[]) => { const r = await runFlow(flow([{ brick: 'combine', params: { into: 'web' } }]), f, ctx()); return { r, html: r.outputs[0] ? new TextDecoder().decode(await r.outputs[0].read()) : '' }; };
  const bytes = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));
  it('a CSV or text file in Windows\' own letters keeps them', async () => {
    const { html } = await web(file('a.csv', bytes('Name,City\nZo\xeb,Montr\xe9al')), file('b.txt', bytes('Caf\xe9')), file('c.txt', new Uint8Array([0xff, 0xfe, 0x48, 0, 0xe9, 0])));
    expect(html).toContain('Montréal'); expect(html).toContain('Café'); expect(html).toContain('Hé'); expect(html).not.toContain('�');
  });
  it('RTF and OpenDocument are read, as the dry run says', async () => {
    const ns = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"';
    const odt = zipSync({ mimetype: strToU8('application/vnd.oasis.opendocument.text'), 'content.xml': strToU8(`<office:document-content ${ns}><office:body><office:text><text:p>From Writer</text:p></office:text></office:body></office:document-content>`) });
    const ods = zipSync({ 'content.xml': strToU8(`<office:document-content ${ns}><office:body><office:spreadsheet><table:table table:name="S"><table:table-row><table:table-cell><text:p>From Calc</text:p></table:table-cell></table:table-row></table:table></office:spreadsheet></office:body></office:document-content>`) });
    const all = () => [file('a.rtf', bytes('{\\rtf1 From WordPad\\par}')), file('b.odt', odt), file('c.ods', ods)];
    const { r, html } = await web(...all());
    expect(r.review).toEqual([]);
    for (const s of ['From WordPad', 'From Writer', 'From Calc']) expect(html).toContain(s);
  });
  it('old .doc, .xls and .ppt: the dry run and the run say the same', async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Uint8Array(600)]);
    const d = await dryRun(flow([{ brick: 'combine', params: { into: 'web' } }]), [file('a.doc', ole), file('b.xls', ole)], appProbe);
    expect(d.files.map(f => f.mark)).toEqual(['none', 'none']);
    const { r } = await web(file('a.doc', ole), file('b.xls', ole), file('c.txt', enc('C')));
    expect(r.review.map(v => v.files[0]).sort()).toEqual(['a.doc', 'b.xls']);
    for (const v of r.review) expect(v.why).not.toMatch(/zip|undefined|invalid/i);
  });
  it('a damaged picture goes to Review, not into the page as a broken one', async () => {
    const { r } = await web(file('bad.jpg', enc('not a picture')), file('ok.jpg', fx('photo.jpg')));
    expect(r.review.map(v => v.files)).toEqual([['bad.jpg']]);
  });
  it('sheets named alike, with signs Excel forbids, get names Excel takes', async () => {
    const many = Array.from({ length: 120 }, (_, i) => file(`${'  '.repeat(i % 2)}A very long name for a table [x] '${i % 2}.csv`, enc('a,b\n1,2')));
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'sheet' } }]), many, ctx());
    const xml = strFromU8(unzipSync(await r.outputs[0].read())['xl/workbook.xml']);
    const names = [...xml.matchAll(/<sheet [^>]*name="([^"]*)"/g)].map(m => m[1].replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, '&'));
    expect(names.length).toBe(120);
    expect(new Set(names.map(n => n.toLowerCase())).size).toBe(120);
    for (const n of names) { expect(n.length, n).toBeLessThanOrEqual(31); expect(n).not.toMatch(/[\\/?*[\]:]|^'|'$/); }
  });
  it('two workbooks each with a table of one name: every table has its own name', async () => {
    const b = fx('office-corpus/orders-table.xlsx');
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'sheet' } }]), [file('jan.xlsx', b), file('feb.xlsx', b)], ctx());
    const z = unzipSync(await r.outputs[0].read());
    const t = Object.keys(z).filter(n => /^xl\/tables\//.test(n)).map(n => strFromU8(z[n]));
    const names = t.map(x => /\bdisplayName="([^"]*)"/.exec(x)![1].toLowerCase());
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names).size).toBe(names.length);
  });
  it('codes with zeros in front stay as they are in a workbook', async () => {
    const r = await runFlow(flow([{ brick: 'combine', params: { into: 'sheet' } }]), [file('a.csv', enc('Code,Qty\n00123,5'))], ctx());
    const { readXlsx } = await import('../src/office/sheet-io');
    expect(readXlsx(await r.outputs[0].read())[0].cells.get('1,0')).toMatch(/00123$/);
  });
});
