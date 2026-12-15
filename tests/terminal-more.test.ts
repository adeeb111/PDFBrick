import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { Shell } from '../src/terminal/sh';
import '../src/terminal/builtins';
import { Folders } from '../src/terminal/vfs';

// an open PDF: /files gives its pages' text to cat and grep, and its own bytes to the byte tools
const pdf = Uint8Array.from('%PDF-1.7\n%\xe2\xe3\n1 0 obj\n<< /Type /Catalog >>\nendobj\n', c => c.charCodeAt(0));
const docs: Record<string, string> = { 'report.pdf': '--- page 1 ---\nInvoice 42\n' };
function make() {
  const fs = new Folders({ names: () => Object.keys(docs), text: async n => docs[n] ?? null, size: n => docs[n]?.length ?? 0, time: () => 0, bytes: n => (n === 'report.pdf' ? pdf : null) });
  const sh = new Shell(fs); sh.cwd = '/home';
  const run = async (src: string, stdin: string | null = null) => { let out = '', err = ''; const code = await sh.run(src, { stdin, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; };
  return { sh, fs, run };
}

describe('terminal: strings, bc, numfmt, xxd, od, jq, file', () => {
  it('strings', async () => {
    const { run } = make();
    expect((await run('printf "ab\\001hello\\002xyz12\\n" | strings')).out).toBe('hello\nxyz12\n');
    expect((await run('printf "ab\\001hello\\n" | strings -n 2')).out).toBe('ab\nhello\n');
    expect((await run('strings -n6 /files/report.pdf')).out).toBe('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
    const r = await run('strings nothere.bin'); expect(r.code).toBe(1); expect(r.err).toMatch(/nothere.bin: no such file/);
  });

  it('bc: arithmetic, scale, variables, -l', async () => {
    const { run } = make();
    expect((await run('echo "2+3*4" | bc')).out).toBe('14\n');
    expect((await run('echo "7/2" | bc')).out).toBe('3\n');
    expect((await run('echo "scale=2; 2/3" | bc')).out).toBe('.66\n');
    expect((await run('echo "scale=3; -1/4" | bc')).out).toBe('-.25\n');
    expect((await run('echo "0.1+0.2" | bc')).out).toBe('0\n');                     /* scale 0 cuts it, as AdeeboShell's bc */
    expect((await run('echo "scale=20; 0.1+0.2" | bc')).out).toBe('.3\n');         /* exact: no binary fraction left over */
    expect((await run('echo "2^10; 2^-1; (1+2)*3; 17%5" | bc')).out).toBe('1024\n0\n9\n2\n');
    expect((await run('printf "x=5\\ny = x*2 # a note\\nx+y\\nlast+1\\n" | bc')).out).toBe('15\n16\n');
    expect((await run('echo "sqrt(16); length(123.45)" | bc')).out).toBe('4\n5\n');
    expect((await run('echo "4*a(1)" | bc -l')).out).toBe('3.141592653589792\n');
    expect((await run('echo "1/3" | bc -l')).out).toBe('.33333333333333333333\n');
    expect((await run('echo "2^100" | bc')).out).toBe('1267650600228229401496703205376\n');
  });
  it('bc: errors go on, never eval', async () => {
    const { run } = make();
    const r = await run('printf "1/0\\n2+2\\ns(1)\\nfoo(1)\\n" | bc');
    expect(r.out).toBe('4\n'); expect(r.code).toBe(1);
    expect(r.err).toBe('bc: divide by zero\nbc: s(): not a bc function (s c a l e need bc -l)\nbc: foo(): not a bc function (s c a l e need bc -l)\n');
    expect((await run('echo "alert(1)" | bc -l')).err).toMatch(/alert\(\): not a bc function/);
    expect((await run('echo "2^0.5" | bc')).err).toMatch(/whole number/);
    expect((await run(`echo "${'('.repeat(300)}1${')'.repeat(300)}" | bc`)).err).toMatch(/200 deep/);
    expect((await run('echo "1 +" | bc')).err).toMatch(/missing/);
  });

  it('numfmt', async () => {
    const { run } = make();
    expect((await run('numfmt --to=si 1000 1500000 999')).out).toBe('1.0K\n1.5M\n999\n');
    expect((await run('numfmt --to=iec 1024 1536 123456789')).out).toBe('1.0K\n1.5K\n118M\n');
    expect((await run('numfmt --to=iec-i --suffix=B 2048')).out).toBe('2.0KiB\n');
    expect((await run('numfmt --from=iec 1K 2M')).out).toBe('1024\n2097152\n');
    expect((await run('numfmt --from si 1.5K')).out).toBe('1500\n');
    expect((await run('printf "1001\\n\\n2000000\\n" | numfmt --to=si')).out).toBe('1.1K\n2.0M\n');
    const r = await run('numfmt 1K abc 7');
    expect(r.out).toBe('7\n'); expect(r.code).toBe(2);
    expect(r.err).toBe('numfmt: 1K: a suffix needs --from=si, iec or auto\nnumfmt: invalid number: abc\n');
  });

  it('xxd and hexdump', async () => {
    const { run } = make();
    expect((await run('echo hi | xxd')).out).toBe('00000000: 6869 0a                                  hi.\n');
    expect((await run('printf "abcdefghij" | xxd -c 4')).out).toBe('00000000: 6162 6364  abcd\n00000004: 6566 6768  efgh\n00000008: 696a       ij\n');
    expect((await run('printf "abcdef" | xxd -p -l 4')).out).toBe('61626364\n');
    expect((await run('printf "abcdef" | xxd -ps -c 2')).out).toBe('6162\n6364\n6566\n');
    expect((await run('echo hi | hexdump')).out).toBe('00000000  68 69 0a ' + '   '.repeat(13) + ' |hi.|\n');   /* 16 columns of 3 */
    expect((await run('xxd -l 8 /files/report.pdf')).out).toBe('00000000: 2550 4446 2d31 2e37                      %PDF-1.7\n');
    expect((await run('xxd -l 12 -c 12 /files/report.pdf')).out).toBe('00000000: 2550 4446 2d31 2e37 0a25 e2e3  %PDF-1.7.%..\n');
  });

  it('od', async () => {
    const { run } = make();
    expect((await run('printf "abc" | od')).out).toBe('0000000 061141 000143\n0000003\n');
    expect((await run('printf "abc" | od -x')).out).toBe('0000000 6261 0063\n0000003\n');
    expect((await run('printf "ab" | od -d')).out).toBe('0000000 25185\n0000002\n');
    expect((await run('printf "a\\tb\\n\\001" | od -c')).out).toBe('0000000   a  \\t   b  \\n 001\n0000005\n');
    expect((await run('printf "AB" | od -t x1 -A x')).out).toBe('0000000 41 42\n0000002\n');
    expect((await run('printf "AB" | od -t x1 -A n')).out).toBe(' 41 42\n');
    expect((await run(`printf "${'x'.repeat(20)}" | od -t x1 -A d`)).out).toBe(`0000000${' 78'.repeat(16)}\n0000016${' 78'.repeat(4)}\n0000020\n`);
  });

  it('jq: a stream of values, one JSON object a line (what info --json and pages --json print)', async () => {
    const { run } = make();
    const lines = '{"page":1,"w":215.9}\n{"page":2,"w":210}\n';
    expect((await run("jq -c 'select(.page == 2)'", lines)).out).toBe('{"page":2,"w":210}\n');
    expect((await run("jq '.page'", lines)).out).toBe('1\n2\n');
    expect((await run('jq -r \'select(.w == 210) | .page\'', lines)).out).toBe('2\n');
  });

  it('jq: paths, pipes and functions', async () => {
    const { run } = make();
    const j = '{"name":"PDFBrick","items":[{"id":1,"tag":"a"},{"id":2,"tag":"b"},{"id":3,"tag":"a"}],"z":null,"2":true}';
    expect((await run("jq '.name'", j)).out).toBe('"PDFBrick"\n');
    expect((await run("jq -r '.name'", j)).out).toBe('PDFBrick\n');
    expect((await run("jq '.items[1].id'", j)).out).toBe('2\n');
    expect((await run("jq '.items[-1].tag'", j)).out).toBe('"a"\n');
    expect((await run("jq '.items[].id'", j)).out).toBe('1\n2\n3\n');
    expect((await run("jq '.[\"name\"]'", j)).out).toBe('"PDFBrick"\n');
    expect((await run("jq '.items | length'", j)).out).toBe('3\n');
    expect((await run("jq -c 'keys'", j)).out).toBe('["2","items","name","z"]\n');
    expect((await run("jq -c '.items[] | select(.tag == \"a\") | .id'", j)).out).toBe('1\n3\n');
    expect((await run("jq -c '.items | map(.id)'", j)).out).toBe('[1,2,3]\n');
    expect((await run("jq '.items[] | select(.id >= 2) | .tag' -r", j)).out).toBe('b\na\n');
    expect((await run("jq 'has(\"z\")'", j)).out).toBe('true\n');
    expect((await run("jq '.z | type'", j)).out).toBe('"null"\n');
    expect((await run("jq '.missing.deeper'", j)).out).toBe('null\n');
    expect((await run("jq '.name.x?'", j)).out).toBe('');
    expect((await run("jq -c '.items[0] | tostring'", j)).out).toBe('"{\\"id\\":1,\\"tag\\":\\"a\\"}"\n');
    expect((await run("jq -c '.'", j)).out).toBe(j + '\n');                         /* keys kept in order, "2" too */
    expect((await run("jq '.items[0]'", j)).out).toBe('{\n  "id": 1,\n  "tag": "a"\n}\n');
    expect((await run("jq '.[]' | head -n 1", '[[], {}, 1.5, false]')).out).toBe('[]\n');
  });
  it('jq: errors', async () => {
    const { run } = make();
    let r = await run('jq', '{}'); expect(r.code).toBe(2); expect(r.err).toMatch(/usage: jq/);
    r = await run("jq '.a'", 'not json'); expect(r.code).toBe(2); expect(r.err).toBe("jq: the input isn't JSON\n");
    r = await run("jq '.a.b'", '{"a":5}'); expect(r.code).toBe(3); expect(r.err).toBe('jq: can\'t index a number with "b"\n');
    r = await run("jq 'keys'", '"s"'); expect(r.code).toBe(3); expect(r.err).toBe('jq: keys of a string\n');
    r = await run("jq 'reduce .[] as $x (0; . + $x)'", '[1]'); expect(r.code).toBe(3); expect(r.err).toMatch(/this jq knows paths/);
    r = await run(`jq '${'select('.repeat(70)}.${')'.repeat(70)}'`, '[1]'); expect(r.code).toBe(3); expect(r.err).toMatch(/64 deep/);
    r = await run("jq '.a' nothere.json"); expect(r.code).toBe(1); expect(r.err).toMatch(/nothere.json: no such file/);
  });

  it('file', async () => {
    const { run } = make();
    await run('echo hello > a.txt; printf "{\\"a\\": 1}" > d.json; printf "x\\r\\ny\\r\\n" > w.txt; printf "#!/bin/sh\\necho\\n" > s.sh; mkdir sub; printf "" > e.txt; echo café > u.txt');
    expect((await run('file /files/report.pdf a.txt d.json w.txt s.sh sub e.txt u.txt')).out).toBe(
      '/files/report.pdf: PDF document, version 1.7\na.txt: ASCII text\nd.json: JSON data, ASCII text\nw.txt: ASCII text, with CRLF line terminators\n' +
      's.sh: script, #!/bin/sh, ASCII text\nsub: directory\ne.txt: empty\nu.txt: UTF-8 Unicode text\n');
    const r = await run('file nothere.txt a.txt');
    expect(r.code).toBe(1); expect(r.out).toBe('nothere.txt: cannot open (No such file or directory)\na.txt: ASCII text\n');
    expect((await run('file')).err).toMatch(/usage: file/);
  });

  it('help lists them', async () => {
    const { run } = make();
    for (const c of ['strings', 'bc', 'numfmt', 'xxd', 'hexdump', 'od', 'jq', 'file']) expect((await run(`help ${c}`)).code).toBe(0);
  });
});

describe('terminal: 0.7.1 fixes', () => {
  // a folder mounted with mount pick: a binary file there is hashed and dumped from its own bytes, never from its text
  const bin = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xfe, 0x00, 0x80, 0xc3]);
  const mnt = {
    names: () => ['Docs'], files: async (n: string) => (n === 'Docs' ? ['x.zip'] : null), writable: () => false, write: async () => null,
    text: async (_n: string, f: string) => (f === 'x.zip' ? new TextDecoder().decode(bin) : null),
    bytes: async (_n: string, f: string) => (f === 'x.zip' ? bin : null),
    stat: async (_n: string, f: string) => (f === 'x.zip' ? { size: bin.length, time: new Date(2026, 0, 2, 12).getTime() } : null), /* local noon: ls -l shows local time */
  };
  function withMount() {
    const fs = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 }, undefined, mnt);
    const sh = new Shell(fs); sh.cwd = '/home';
    return async (src: string) => { let out = '', err = ''; const code = await sh.run(src, { stdin: null, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; };
  }
  it('a binary in /mnt: sha256sum, xxd, file, ls -l and stat use the file itself', async () => {
    const run = withMount();
    expect((await run('sha256sum /mnt/Docs/x.zip')).out).toBe(`${createHash('sha256').update(bin).digest('hex')}  /mnt/Docs/x.zip\n`);
    expect((await run('xxd -p /mnt/Docs/x.zip')).out).toBe('504b0304fffe0080c3\n');
    expect((await run('file /mnt/Docs/x.zip')).out).toBe('/mnt/Docs/x.zip: Zip archive data\n');
    expect((await run('stat /mnt/Docs/x.zip')).out).toContain('Size: 9');
    expect((await run('ls -l /mnt/Docs')).out).toContain('2026-01-02');
  });
  it('a file in /mnt whose bytes cannot be read is never hashed or dumped from its text instead', async () => {
    const fs = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 }, undefined, { ...mnt, bytes: async () => null });
    const sh = new Shell(fs); sh.cwd = '/home';
    const run = async (src: string) => { let out = '', err = ''; const code = await sh.run(src, { stdin: null, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; };
    const h = await run('sha256sum /mnt/Docs/x.zip');
    expect(h.out).toBe('');
    expect(h.err).toMatch(/x\.zip: its bytes could not be read/);
    const x = await run('xxd -p /mnt/Docs/x.zip');
    expect(x.out).toBe(''); expect(x.code).toBe(1); expect(x.err).toMatch(/its bytes could not be read/);
    expect((await run('file /mnt/Docs/x.zip')).out).toBe('/mnt/Docs/x.zip: cannot open (its bytes could not be read)\n');
    expect((await run('sha256sum /mnt/Docs/gone.zip')).err).toMatch(/gone\.zip: no such file/);
  });
  it('numfmt: auto reads the suffix, the unit follows the rounding, negative numbers', async () => {
    const { run } = make();
    expect((await run('numfmt --from=auto 1K 1Ki')).out).toBe('1000\n1024\n');
    expect((await run('numfmt --to=si 999999 999.95 -1001 -5')).out).toBe('1.0M\n1.0K\n-1.1K\n-5\n');
    expect((await run('numfmt --to=iec 1048575 1100')).out).toBe('1.0M\n1.1K\n');
    expect((await run('strings -n')).err).toMatch(/-n needs a value/);
  });
  it('jq: JSON that reads back, -rc, quoted keys, ? after [ ], no length for a boolean', async () => {
    const { run } = make();
    expect((await run('jq -c .', '"a\\u0001b\\fc"')).out).toBe('"a\\u0001b\\fc"\n');
    expect((await run('jq .', '1e999')).out).toBe('1.7976931348623157e+308\n');
    expect((await run("jq -rc '.a'", '{"a":"x"}')).out).toBe('x\n');
    expect((await run(`jq 'has("\\"a\\"")'`, '{"a":2}')).out).toBe('false\n');
    expect((await run(`jq '.["a b"]'`, '{"a b":3}')).out).toBe('3\n');
    const q = await run(`jq '.a["b"]?'`, '{"a":5}'); expect([q.out, q.code]).toEqual(['', 0]);
    expect((await run(`jq '.a["b"]'`, '{"a":5}')).code).toBe(3);
    expect((await run('jq length', 'true')).err).toMatch(/boolean has no length/);
  });
  it('file: a long JSON file is JSON data; bc says when scale is cut', async () => {
    const { run } = make();
    await run('echo "[$(seq -s, 1 400)]" > big.json');
    expect((await run('file big.json')).out).toBe('big.json: JSON data, ASCII text\n');
    const r = await run('echo "scale=100; 1/3" | bc'); expect(r.err).toMatch(/scale goes up to 28/); expect(r.out).toBe('.' + '3'.repeat(28) + '\n');
  });
});
