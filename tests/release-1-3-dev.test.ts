// @vitest-environment happy-dom
// Found in the release check of 1.3 in the developer tools: accents of an old web page, unsaved code, totals with a
// discount or a payment, awk's numbers, files the Terminal must not overwrite, old notebooks, packets with no length.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { read, asUtf8, saysUtf8, agrees } from '../src/web/charset';
import { put, textOf, type Site } from '../src/web/site';
import { openCode, LineEnds, encodeText } from '../src/code/editor';
import { unsavedElsewhere } from '../src/app/state';
import { model, simulate, asFormulas } from '../src/inspect/simulate';
import { consistency } from '../src/inspect/consistency';
import { runAwk, sprintf } from '../src/terminal/awk';
import { notebookToHtml } from '../src/formats/notebook';
import { Shell } from '../src/terminal/sh';
import '../src/terminal/builtins';
import { Folders } from '../src/terminal/vfs';
import { headers } from '../src/packets/capread';

const utf = new TextEncoder(), text = (b: Uint8Array) => new TextDecoder().decode(b);
const elsewhere = () => [...unsavedElsewhere].flatMap(f => f());

describe('Web Studio: the bytes and the encoding a page names agree', () => {
  const old = '<!DOCTYPE html>\n<html><head><meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1"><title>Menu</title></head><body><p>Cr&egrave;me</p></body></html>';
  const site = (files: Record<string, string>): Site => ({ name: 's', files: new Map(Object.entries(files).map(([k, v]) => [k, utf.encode(v)])), changed: new Set() });
  it('a page with its accents as &egrave; says UTF-8 once a real accent is in it', () => {
    const s = site({ 'index.html': old });
    put(s, 'index.html', textOf(s, 'index.html')!); expect(s.changed.size).toBe(0);
    put(s, 'index.html', old.replace('Cr&egrave;me', 'Crème'));
    expect(text(s.files.get('index.html')!)).toBe(old.replace('iso-8859-1', 'utf-8').replace('Cr&egrave;me', 'Crème'));
    /* with no accent put in, the page still reads right as it is */
    const p = site({ 'index.html': old }); put(p, 'index.html', old.replace('Menu', 'Card')); expect(text(p.files.get('index.html')!)).toContain('iso-8859-1');
  });
  it('a page that names no encoding does, once it needs one', () => {
    expect(agrees('<html><head></head><p>é</p>', 'a.html')).toBe('<html><head><meta charset="utf-8"></head><p>é</p>');
    expect(agrees('<html><head></head><p>e</p>', 'a.html')).toBe('<html><head></head><p>e</p>');
    expect(agrees('<meta charset=UTF-8><p>é</p>', 'a.html')).toBe('<meta charset=UTF-8><p>é</p>');
  });
  it('goes by the real charset tag, not one in a comment or a description', () => {
    const p = '<html><head><!-- <meta charset="shift_jis"> --><meta name="description" content="what charset=koi8-r means"><meta charset="windows-1251"></head><p>', b = Uint8Array.from([...utf.encode(p), 0xcf, 0xf0, 0xe8]);
    expect(read(b)).toEqual({ text: `${p}При`, enc: 'windows-1251' });
    expect(asUtf8(b, 'a.html')).toBe(`${p.replace('windows-1251', 'utf-8')}При`);
    expect(saysUtf8("<meta content='text/html; charset=big5' http-equiv=content-type>", 'a.html')).toBe("<meta content='text/html; charset=utf-8' http-equiv=content-type>");
  });
});

describe('code editor', () => {
  afterEach(() => { document.body.innerHTML = ''; vi.doUnmock('../src/app/native'); vi.resetModules(); });
  const type = (v: string) => { const ta = document.querySelector<HTMLTextAreaElement>('.cvtext')!; ta.value = v; ta.dispatchEvent(new Event('input')); };
  it('a file with changes is asked about when PDFBrick closes or reloads', async () => {
    await openCode({ name: 'a.py', bytes: utf.encode('x = 1\n') }); expect(elsewhere()).toEqual([]);
    type('x = 2\n'); expect(elsewhere()).toEqual(['a.py']);
    type('x = 1\n'); expect(elsewhere()).toEqual([]);
  });
  it('words typed while the file is being written are still unsaved', async () => {
    let done = () => {}; const wrote: string[] = [];
    vi.doMock('../src/app/native', () => ({ isTauri: () => true, changedElsewhere: () => false, fromDesktop: String, saveToPath: (_p: string, b: Uint8Array) => { wrote.push(text(b)); return new Promise<string>(ok => { done = () => ok('s2'); }); } }));
    await openCode({ name: 'a.txt', bytes: utf.encode('one\n'), path: 'C:\\x\\a.txt', stamp: 's' });
    type('one two\n'); document.querySelector<HTMLElement>('[data-cv="save"]')!.click();
    await vi.waitFor(() => expect(wrote).toEqual(['one two\n']));
    type('one two three\n'); done(); await new Promise(r => setTimeout(r, 20));
    expect(elsewhere()).toEqual(['a.txt']); expect(document.querySelector('.cvname')!.textContent).toBe('● a.txt');
  });
  it('each line keeps its own line end', () => {
    const e = new LineEnds('a\r\nb\nc\rd\n', '\n');
    expect(e.written('a\nb\nc\nd\n')).toBe('a\r\nb\nc\rd\n');
    e.now('a\nbb\nc\nd\n'); e.now('a\nbb\nnew\nc\nd\n');
    expect(e.written('a\nbb\nnew\nc\nd!\n')).toBe('a\r\nbb\nnew\nc\rd!\n');
    expect(e.written('c\nd!\n')).toBe('c\rd!\n');
    expect(text(encodeText(e.written('c\nd!'), 'utf-8', false).bytes)).toBe('c\rd!');
  });
  it('a big file draws only the lines in view', async () => {
    await openCode({ name: 'big.log', bytes: utf.encode('a line of a log file\n'.repeat(60_000)) });
    expect(document.querySelector('.cvhl code')!.textContent!.length).toBeLessThan(5_000);
    expect(document.querySelector('.cvnums')!.textContent!.startsWith('1\n2\n3')).toBe(true);
    expect(document.querySelector('.cvnums')!.textContent!.length).toBeLessThan(1_000);
  });
});

describe('totals with a discount or a payment written without a minus', () => {
  const paid = [['Item', 'Amount'], ['Work', '300.00'], ['Parts', '200.00'], ['Total', '500.00'], ['Paid', '100.00'], ['Total due', '400.00']];
  const off = [['Item', 'Amount'], ['Work', '300.00'], ['Parts', '200.00'], ['Subtotal', '500.00'], ['Discount', '50.00'], ['Total', '450.00']];
  const last = (rows: string[][], at = '1,1', to = '310.00') => simulate(rows, new Map([[at, to]])).rows.map(r => r[1]).slice(-3);
  it('the Simulator takes them off', () => {
    expect(last(paid)).toEqual(['510.00', '100.00', '410.00']); expect(last(off)).toEqual(['510.00', '50.00', '460.00']);
    expect(last(off, '4,1', '60.00')).toEqual(['500.00', '60.00', '440.00']); expect(last(off, '4,1', '-60.00')).toEqual(['500.00', '-60.00', '440.00']);
    const signed = off.map(r => (r[0] === 'Discount' ? ['Discount', '-50.00'] : r)); expect(last(signed)).toEqual(['510.00', '-50.00', '460.00']);
    const due = paid.map(r => (r[0] === 'Total due' ? ['Balance due', '400.00'] : r)); expect(last(due)).toEqual(['510.00', '100.00', '410.00']);
  });
  it('a line that is a charge after all is added, as its figures say', () => {
    const fee = [['Item', 'Amount'], ['Work', '300.00'], ['Credit card fee', '10.00'], ['Total', '310.00']];
    expect(last(fee)).toEqual(['310.00', '10.00', '320.00']);
  });
  it('the formulas for Sheets take them off too', () => {
    expect(asFormulas(paid)[5][1]).toBe('=SUM(B2:B3)-B5'); expect(asFormulas(off)[5][1]).toBe('=SUM(B2:B3)-B5');
  });
  it('a total that adds up neither way is left as written, and named', () => {
    const odd = off.map(r => (r[0] === 'Total' ? ['Total', '470.00'] : r));
    expect(model(odd).unsure).toEqual([{ r: 5, label: 'Total' }]); expect(last(odd)).toEqual(['510.00', '50.00', '470.00']); expect(model(off).unsure).toEqual([]);
  });
  it('Check does not call them wrong, and still finds a wrong one', () => {
    const bad = (rows: string[][]) => consistency([{ paras: [], tables: [rows] }]).findings;
    expect(bad(paid)).toEqual([]); expect(bad(off)).toEqual([]);
    expect(bad(paid.map(r => (r[0] === 'Total due' ? ['Total due', '410.00'] : r)))).toMatchObject([{ id: 'total', sum: '400.00', said: '410.00' }]);
  });
});

describe('awk and printf', () => {
  const awk = (prog: string, input = '', vars?: Record<string, string>) => runAwk(prog, [{ name: '', text: input }], { vars }).out;
  it('-v values and what was never set compare as awk compares them', () => {
    expect(awk('$1>min', '5\n12\n7\n91\n', { min: '10' })).toBe('12\n91\n');
    expect(awk('{ if (n[$1]==0) print "first", $1; n[$1]++ }', 'a\nb\na\n')).toBe('first a\nfirst b\n');
    expect(awk('BEGIN { print x==0, x=="", x!=0, (x ? 1 : 0), length(x), "[" x "]"; printf "%s|%d|%c|\n", x, x, x }')).toBe('1 1 0 0 0 []\n|0||\n');
    expect(awk('{ print ($5==0), ($2=="") }', 'a\n')).toBe('1 1\n');
    expect(awk('BEGIN { if (v=="10") print "text" } $1<v', '9\n', { v: 'abc' })).toBe('9\n');
  });
  it('exact halves go to the even digit, as in C', () => {
    expect(['0.125', '0.375', '2.345'].map(v => sprintf('%.2f', [v]))).toEqual(['0.12', '0.38', '2.35']);
    expect(['0.5', '1.5', '2.5', '-2.5'].map(v => sprintf('%.0f', [v]))).toEqual(['0', '2', '2', '-2']);
  });
});

describe('older notebooks', () => {
  it('keep their code, headings, printed results and errors', async () => {
    const v3 = { nbformat: 3, metadata: { name: 'n' }, worksheets: [{ cells: [{ cell_type: 'heading', level: 2, source: ['Old title'] }, { cell_type: 'code', language: 'python', input: ['print(41+1)'], outputs: [{ output_type: 'stream', stream: 'stdout', text: ['42\n'] }, { output_type: 'pyout', text: ['seen'] }, { output_type: 'display_data', png: 'iVBORw0KGgo=' }, { output_type: 'pyerr', ename: 'E', evalue: 'why', traceback: [] }] }] }, { cells: [{ cell_type: 'markdown', source: 'second sheet' }] }] };
    const r = await notebookToHtml(JSON.stringify(v3), 'n'), words = r.html.replace(/<[^>]+>/g, '');
    for (const w of ['Old title', '41', '42', 'seen', 'E: why', 'second sheet']) expect(words).toContain(w);
    expect(r).toMatchObject({ code: 1, pictures: 1, cells: 3 }); expect(r.html).toMatch(/<h2/);
  });
});

describe('the Terminal does what an option says, or says it cannot', () => {
  const run = async (src: string, files: Record<string, string> = {}) => {
    const sh = new Shell(new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 })); sh.cwd = '/home';
    for (const [k, v] of Object.entries(files)) await sh.fs.write(`/home/${k}`, v);
    let out = '', err = ''; const code = await sh.run(src, { stdin: null, out: s => { out += s; }, err: s => { err += s; } });
    return { out, err, code, file: (n: string) => sh.fs.read(`/home/${n}`) };
  };
  const two = { a: 'keep\n', b: 'new\n' };
  it('-n and -i never replace or delete a file', async () => {
    for (const c of ['cp -n b a', 'mv -n b a', 'cp --no-clobber b a', 'cp -f -n b a']) { const r = await run(c, two); expect([c, await r.file('a'), await r.file('b')]).toEqual([c, 'keep\n', 'new\n']); }
    for (const c of ['cp -i b a', 'mv -i b a', 'rm -i a', 'rm -ri a']) { const r = await run(c, two); expect([c, await r.file('a'), r.code]).toEqual([c, 'keep\n', 1]); expect(r.err).toContain('-i'); }
    for (const c of ['cp b a', 'mv b a', 'mv -i -f b a', 'cp -p b a']) expect([c, await (await run(c, two)).file('a')]).toEqual([c, 'new\n']);
    expect(await (await run('cp -n b c', two)).file('c')).toBe('new\n'); expect(await (await run('rm -i -f a', two)).file('a')).toBeNull();
  });
  it('an option it does not have is refused', async () => {
    for (const c of ["grep -r --exclude='*.md' keep .", 'uniq -D a', 'grep -b keep a', 'nl -w3 a', 'cat -A a', 'ls -R', 'sort --bogus a', 'tail -f a', 'sed -z s/a/b/ a', 'cp -u b a']) { const r = await run(c, two); expect([c, r.code !== 0, r.out]).toEqual([c, true, '']); expect(r.err).toContain('is not an option'); }
    const r = await run('set -eo pipefail; echo on', two); expect(r.err).toContain('set: -eo pipefail does nothing here'); expect(r.out).toBe('on\n');
  });
  it('the ones that were passed over and are small now work', async () => {
    expect(await run('sort -C a', { a: 'b\na\n' })).toMatchObject({ out: '', err: '', code: 1 });
    expect((await run('tail -q -n1 a b', two)).out).toBe('keep\nnew\n'); expect((await run('grep -y KEEP a', two)).out).toBe('keep\n');
    expect((await run('ls -1S', { s: '1', big: '12345', m: '123' })).out).toBe('big\nm\ns\n'); expect((await run('ls -1r', two)).out).toBe('b\na\n');
    expect((await run("echo 'ann lee' | sed 's/\\(a[a-z]*\\) \\(.*\\)/\\u\\1 \\U\\2\\E!/'")).out).toBe('Ann LEE!\n');
    expect((await run("printf 'a\\na\\n' | sed '0,/a/s/a/b/'")).out).toBe('b\na\n');
    expect((await run("printf '\\101\\u00e9 %d' \"'A\"; printf -v v '%03d' 7; echo \" $v\"")).out).toBe('Aé 65 007\n');
  });
  it('sed -i keeps the line ends, a last line without one, and the copy asked for', async () => {
    const f = { w: 'a\r\nb\r\nc', m: 'a\r\nb\nc\n', u: 'a\nb\n' };
    expect(await (await run("sed -i 's/b$/B/' w", f)).file('w')).toBe('a\r\nB\r\nc');
    expect(await (await run("sed -i 's/b/B/' m", f)).file('m')).toBe('a\r\nB\nc\n');
    const r = await run("sed -i.bak 's/b/B/' u", f); expect([await r.file('u'), await r.file('u.bak')]).toEqual(['a\nB\n', 'a\nb\n']);
  });
});

describe('packets', () => {
  it('a length left to the network card (0) is the rest of the frame', () => {
    const tcp = [0x04, 0xd2, 0, 80, 0, 0, 0, 1, 0, 0, 0, 1, 0x50, 0x18, 0xff, 0xff, 0, 0, 0, 0, 72, 105];
    const f = Uint8Array.from([2, 0, 0, 0, 0, 2, 2, 0, 0, 0, 0, 1, 8, 0, 0x45, 0, 0, 0, 0, 1, 0, 0, 64, 6, 0, 0, 192, 0, 2, 1, 192, 0, 2, 2, ...tcp]);
    const h = JSON.stringify(headers(f, 1)); expect(h).toContain('0 (left to the network card; 42 in the frame)'); expect(h).toContain('1234'); expect(h).not.toContain('below its header');
  });
});
