// The Terminal's jobs (&, jobs, wait, fg, kill), ls into a file, the shell basics, and the area and highlight engines
// that crop --box, redact --box and highlight use.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFDict, degrees } from 'pdf-lib';
import { Shell } from '../src/terminal/sh';
import '../src/terminal/builtins';
import '../src/terminal/basics';
import '../src/terminal/more';
import { Folders } from '../src/terminal/vfs';
import { areaOnPages } from '../src/core/area';
import { addHighlights } from '../src/core/highlight';

function make() {
  const fs = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 });
  const sh = new Shell(fs); sh.cwd = '/home';
  const run = async (src: string) => { let out = '', err = ''; const code = await sh.run(src, { stdin: null, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; };
  return { sh, run };
}

describe('jobs', () => {
  it('a line ended by & runs beside the rest; jobs lists it, wait gives its output and code', async () => {
    const { sh, run } = make();
    const r = await run('(sleep 0.3; echo late) & echo now');
    expect(r.out).toBe('now\n');
    expect(r.err).toMatch(/^\[1\] /);
    expect((await run('jobs')).out).toMatch(/\[1\]\s+Running/);
    expect(JSON.parse((await run('jobs --json')).out.trim())).toMatchObject({ job: '%1', state: 'running' });
    const w = await run('wait %1');
    expect(w.out).toBe('late\n');
    expect(sh.jobs[0].state).toBe('done');
    expect((await run('jobs')).out).toMatch(/\[1\]\s+Done/);
  });
  it('a job has its own folder and variables; kill stops it; at most 4 run at once', async () => {
    const { sh, run } = make();
    await run('x=1; (cd /; x=2; sleep 1) &');
    expect(sh.cwd).toBe('/home');
    expect((await run('echo $x')).out).toBe('1\n');
    await run('kill %1');
    expect(sh.jobs[0].state).toBe('stopped');
    await run('sleep 1 & sleep 1 & sleep 1 & sleep 1 &');
    expect((await run('sleep 1 &')).err).toMatch(/at most 4 jobs/);
    sh.stopJobs();
  });
  it('fg waits for the newest job', async () => {
    const { run } = make();
    await run('echo one &');
    expect((await run('fg')).out).toBe('one\n');
  });
});

describe('basics', () => {
  it('timeout stops only its own command: the line goes on with 124', async () => {
    const { run } = make();
    const r = await run('timeout 1 sleep 3; echo code=$?');
    expect(r.out).toBe('code=124\n');
    expect(r.err).toContain('stopped after 1 s');
  }, 20_000);
  it("jq adds: strings joined, numbers added; 1e+2 stays one number", async () => {
    const { run } = make();
    expect((await run(`echo '{"verdict":"ok","level":"good","n":2}' | jq -r '.verdict + " / " + .level'`)).out).toBe('ok / good\n');
    expect((await run(`echo '{"n":2}' | jq '.n + 3'`)).out).toBe('5\n');
    expect((await run(`echo 'null' | jq '1e+2'`)).out).toBe('100\n');
  });
  it('ls into a file writes one name a line, as into a pipe', async () => {
    const { run } = make();
    await run('touch a.txt b.txt; ls > list.txt');
    /* (the file is written when ls ends, so it is not in its own list) */
    expect((await run('cat list.txt')).out).toBe('a.txt\nb.txt\n');
  });
  it('eval, pushd and popd, cksum, join, expand, fmt, yes | head', async () => {
    const { run } = make();
    expect((await run('c="echo hi"; eval $c')).out).toBe('hi\n');
    await run('mkdir -p d');
    expect((await run('pushd d >/dev/null; pwd; popd >/dev/null; pwd')).out).toBe('/home/d\n/home\n');
    expect((await run('printf "abc" | cksum')).out).toBe('1219131554 3\n');
    await run('printf "1 a\\n2 b\\n" > l.txt; printf "1 x\\n2 y\\n" > r.txt');
    expect((await run('join l.txt r.txt')).out).toBe('1 a x\n2 b y\n');
    expect((await run('printf "a\\tb\\n" | expand -t 4')).out).toBe('a   b\n');
    expect((await run('echo one two three | fmt -w 8')).out).toBe('one two\nthree\n');
    expect((await run('yes ok | head -2')).out).toBe('ok\nok\n');
  });
});

describe('areas and highlights', () => {
  it('an area in mm, pt or % on the pages named, in the page as shown', async () => {
    const doc = await PDFDocument.create(); doc.addPage([600, 800]); doc.addPage([600, 800]).setRotation(degrees(90));
    const bytes = await doc.save();
    const a = await areaOnPages(bytes, '10,10,50,50', '%', '');
    expect(a.get(0)).toEqual({ x: 60, y: 80, w: 300, h: 400 });
    expect(a.get(1)).toEqual({ x: 80, y: 60, w: 400, h: 300 });
    expect((await areaOnPages(bytes, '0,0,72,72', 'pt', '2')).size).toBe(1);
    await expect(areaOnPages(bytes, '1,2,3', 'mm', '')).rejects.toThrow(/x,y,width,height/);
    await expect(areaOnPages(bytes, '900,0,10,10', 'mm', '')).rejects.toThrow(/off page 1/);
  });
  it('highlights are real /Highlight annotations with QuadPoints and an appearance', async () => {
    const doc = await PDFDocument.create(); doc.addPage([600, 800]);
    const out = await addHighlights(await doc.save(), new Map([[0, [{ x: 100, y: 100, w: 50, h: 12 }]]]), 'green', 'checked');
    expect(out.n).toBe(1);
    const back = await PDFDocument.load(out.bytes), annots = back.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray), a = annots.lookup(0, PDFDict);
    expect(a.get(PDFName.of('Subtype'))?.toString()).toBe('/Highlight');
    expect(a.lookup(PDFName.of('QuadPoints'), PDFArray).size()).toBe(8);
    expect(a.lookup(PDFName.of('Rect'), PDFArray).asArray().map(n => Number(n.toString()))).toEqual([100, 688, 150, 700]);
    expect(a.has(PDFName.of('AP'))).toBe(true);
  });
});
