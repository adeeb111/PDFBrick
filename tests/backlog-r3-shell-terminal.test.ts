// Round-3 backlog, shell group: the Terminal's shell language (sh.ts), its commands (builtins.ts, more.ts) and the
// interactive replace (parse.ts), each checked against what bash and GNU coreutils do.
import { describe, it, expect } from 'vitest';
import { Shell } from '../src/terminal/sh';
import '../src/terminal/builtins';
import { Folders } from '../src/terminal/vfs';
import { parseSed } from '../src/terminal/parse';
import { parse as formula, evaluate } from '../src/forms/expr';

function make() {
  const fs = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 });
  const sh = new Shell(fs); sh.cwd = '/home';
  const run = async (src: string, stdin: string | null = null) => { let out = '', err = ''; const code = await sh.run(src, { stdin, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; };
  return { sh, fs, run };
}

describe('shell language', () => {
  it('H9-16: words that all expand to nothing still do their redirection', async () => {
    const { run } = make();
    await run('echo old > out.txt');
    await run('"$empty" > out.txt');
    expect((await run('cat out.txt')).out).toBe('');
  });
  it('H9-17: ${#@} and ${#*} count the arguments', async () => {
    const { run } = make();
    expect((await run('f() { echo ${#@} ${#*} $#; }; f a bb ccc')).out).toBe('3 3 3\n');
  });
  it('H9-18: ${x#pat} and ${x/pat/rep} still work with the unanchored pattern', async () => {
    const { run } = make();
    expect((await run('x=a.b.c; echo ${x#*.} ${x##*.} ${x%.*} ${x%%.*} ${x/./-} ${x//./-}')).out).toBe('b.c c a.b a a-b.c a-b-c\n');
  });
  it('T3-1: an unquoted variable holding a pattern is globbed', async () => {
    const { run } = make();
    await run('touch a.txt b.txt c.md');
    expect((await run("v='*.txt'; echo $v")).out).toBe('a.txt b.txt\n');
    expect((await run("v='*.txt'; echo \"$v\"")).out).toBe('*.txt\n');
    expect((await run("v='*.none'; echo $v")).out).toBe('*.none\n');
  });
  it('T3-2: functions, aliases, exports and cd - made in a subshell stay there', async () => {
    const { run } = make();
    await run('(f() { echo in; }; alias zz=ls; export INNER=1; cd /; cd /home)');
    expect((await run('f')).code).toBe(127);
    expect((await run('alias zz')).code).toBe(1);
    expect((await run('env')).out).not.toContain('INNER');
    await run('x=$(g() { :; }; echo)');
    expect((await run('g')).code).toBe(127);
  });
  it('T3-3: $(( )) reads 0x hex and 0 octal', async () => {
    const { run } = make();
    expect((await run('echo $((010)) $((0x10)) $((0xff + 1)) $((10))')).out).toBe('8 16 256 10\n');
    expect((await run('echo $((08))')).code).not.toBe(0);
  });
  it('T3-4: ${x:offset:-length} counts back from the end', async () => {
    const { run } = make();
    expect((await run('x=abcdef; echo ${x:1:-1} ${x:0:-2}')).out).toBe('bcde abcd\n');
  });
  it('T4-3: a quoted default inside a quoted ${…} is read as the default', async () => {
    const { run } = make();
    expect((await run('echo "${x:-"d"}"')).out).toBe('d\n');
    expect((await run('echo "${x:-"a b"}!"')).out).toBe('a b!\n');
    expect((await run('echo "${x:-it\'s}"')).out).toBe("it's\n");
  });
  it('T4-6: ${x/a\\/b/c} replaces a/b', async () => {
    const { run } = make();
    expect((await run('x=xa/by; echo ${x/a\\/b/c}')).out).toBe('xcy\n');
  });
  it('T3-21: time times a whole pipeline, and time -p uses the POSIX lines', async () => {
    const { run } = make();
    const r = await run('time echo hi | tr a-z A-Z');
    expect(r.out).toBe('HI\n');
    expect(r.err).toMatch(/real \d+\.\d{3}s/);
    const p = await run('time -p echo x');
    expect(p.out).toBe('x\n');
    expect(p.err).toMatch(/^real \d+\.\d{2}\nuser 0\.00\nsys 0\.00\n$/);
    expect((await run('echo time')).out).toBe('time\n');
  });
});

describe('text commands', () => {
  it('T2-1, T2-6: sed reads \\\\ as a backslash, in the pattern and in the replacement', async () => {
    const { run } = make();
    expect((await run("printf 'a\\\\b\\n' | sed 's/\\\\/x/'")).out).toBe('axb\n');
    expect((await run("echo a | sed 's/a/\\\\/'")).out).toBe('\\\n');
  });
  it('T2-2: wc -l counts line ends', async () => {
    const { run } = make();
    expect((await run("printf 'a' | wc -l")).out.trim()).toBe('0');
    expect((await run("printf 'a\\nb' | wc -l")).out.trim()).toBe('1');
    expect((await run("printf 'a\\nb\\n' | wc -l")).out.trim()).toBe('2');
  });
  it('T2-3: diff -u writes @@ hunks with three lines of context', async () => {
    const { run } = make();
    await run('seq 1 10 > a.txt; seq 1 10 | sed "s/^5$/five/" > b.txt');
    expect((await run('diff -u a.txt b.txt')).out).toBe('--- a.txt\n+++ b.txt\n@@ -2,7 +2,7 @@\n 2\n 3\n 4\n-5\n+five\n 6\n 7\n 8\n');
    await run('printf "x\\n" > c.txt; printf "x\\ny\\n" > d.txt');
    expect((await run('diff -u c.txt d.txt')).out).toBe('--- c.txt\n+++ d.txt\n@@ -1 +1,2 @@\n x\n+y\n');
  });
  it('T2-5: basename / and dirname / are /', async () => {
    const { run } = make();
    expect((await run('basename /; dirname /; dirname /a; dirname a/b')).out).toBe('/\n/\n/\n' + 'a\n');
  });
  it('T3-14: sed c over a range writes its text once', async () => {
    const { run } = make();
    expect((await run("seq 4 | sed '2,3c\\X'")).out).toBe('1\nX\n4\n');
    expect((await run("seq 3 | sed '2c\\X'")).out).toBe('1\nX\n3\n');
  });
  it('T3-18: paste -d takes a list of separators', async () => {
    const { run } = make();
    expect((await run("seq 3 | paste -sd ',;'")).out).toBe('1,2;3\n');
  });
  it('T3-19: bare export and export -p list only what is exported', async () => {
    const { run } = make();
    await run('mine=1; export SHOWN=2');
    const e = (await run('export')).out;
    expect(e).toContain('export SHOWN=2'); expect(e).not.toContain('mine=');
    expect((await run('export -p')).out).toBe(e);
    expect((await run('set')).out).toContain('mine=1');
  });
  it('T3-20: test with a word left over is an error, not true', async () => {
    const { run } = make();
    expect((await run('test a = a extra && echo yes')).out).toBe('');
    expect((await run('[ a = a extra ]')).code).not.toBe(0);
    expect((await run('[ a = a ] && echo yes')).out).toBe('yes\n');
  });
  it('T4-13: a flag that needs a value and has none is an error', async () => {
    const { run } = make();
    const g = await run('grep -e', 'a\nb\n');
    expect(g.code).not.toBe(0); expect(g.out).toBe('');
    expect((await run('awk -F', 'a b\n')).code).not.toBe(0);
  });
  it('T4-14: xargs -n with something that is not a number is an error', async () => {
    const { run } = make();
    expect((await run('xargs -n abc echo', 'a b c\n')).code).not.toBe(0);
    expect((await run('xargs -n 2 echo', 'a b c\n')).out).toBe('a b\nc\n');
  });
  it('T9-6: xargs -0 and -d keep empty items', async () => {
    const { run } = make();
    expect((await run('xargs -0 -n1 echo got:', 'a\0\0b\0')).out).toBe('got: a\ngot: \ngot: b\n');
    expect((await run('xargs -d: -n1 echo', 'a::b')).out).toBe('a\n\nb\n');
  });
  it('T4-15, T4-16: column and base64 print nothing for empty input', async () => {
    const { run } = make();
    expect((await run('column -t', '')).out).toBe('');
    expect((await run('base64', '')).out).toBe('');
  });
  it('T4-17: ls -l and stat show the local time', async () => {
    const t = Date.UTC(2026, 0, 2, 3, 4, 5);
    const fs = new Folders({ names: () => ['a.pdf'], text: async () => 'x', size: () => 1, time: () => t });
    const sh = new Shell(fs); sh.cwd = '/files';
    let out = ''; await sh.run('ls -l; stat a.pdf', { stdin: null, out: s => { out += s; }, err: () => undefined });
    const d = new Date(t), p = (n: number) => String(n).padStart(2, '0');
    const local = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    expect(out).toContain(local);
    expect(out).toContain(`${local}:${p(d.getSeconds())}`);
  });
});

describe('bc, numfmt, od, jq', () => {
  it('T3-15: bc stops at quit', async () => {
    const { run } = make();
    expect((await run('bc', '1+1\nquit\n2+2\n')).out).toBe('2\n');
  });
  it('T4-8: bc length(0) is 1', async () => {
    const { run } = make();
    expect((await run('bc', 'length(0)\nlength(123)\n')).out).toBe('1\n3\n');
  });
  it('T4-9: bc reads a comment over several lines', async () => {
    const { run } = make();
    const r = await run('bc', '/* a header\n   comment */\n1+2\n');
    expect(r.out).toBe('3\n'); expect(r.err).toBe('');
  });
  it('T3-16: numfmt says when --to or --from is not a unit it knows', async () => {
    const { run } = make();
    expect((await run('numfmt --to=bogus 1000')).code).not.toBe(0);
    expect((await run('numfmt --from=bogus 1K')).code).not.toBe(0);
    expect((await run('numfmt --to=si 1500')).out).toBe('1.5K\n');
  });
  it('T3-17: od -c writes \\a \\b \\v \\f', async () => {
    const { run } = make();
    expect((await run("printf '\\a\\b\\v\\f' | od -c")).out).toContain('  \\a  \\b  \\v  \\f');
  });
  it('T3-10: jq select orders null and booleans before numbers', async () => {
    const { run } = make();
    expect((await run("jq -c 'select(.a > 1)'", '{}\n{"a":true}\n{"a":5}\n')).out).toBe('{"a":5}\n');
    expect((await run("jq -c 'select(.a < 1)'", '{}\n{"a":5}\n')).out).toBe('{}\n');
    expect((await run("jq -c 'select(.a > \"x\")'", '{}\n{"a":"y"}\n')).out).toBe('{"a":"y"}\n');
  });
  it('T3-12: jq .. is the value and everything inside it', async () => {
    const { run } = make();
    expect((await run("jq -c '..'", '{"a":[1]}')).out).toBe('{"a":[1]}\n[1]\n1\n');
  });
  it('T4-10: jq has() on a string, a number or an array with a "key" is an error', async () => {
    const { run } = make();
    expect((await run("jq 'has(\"a\")'", '"x"')).code).not.toBe(0);
    expect((await run("jq 'has(\"a\")'", '[1]')).code).not.toBe(0);
    expect((await run("jq 'has(\"a\")'", '{"a":1}')).out).toBe('true\n');
    expect((await run("jq 'has(0)'", '[1]')).out).toBe('true\n');
  });
});

describe('seddoc and forms', () => {
  it('T4-2: seddoc s/\\\\/x/ replaces a backslash', () => {
    const r = parseSed('s/\\\\/x/');
    expect('a\\b'.replace(r.find, r.replace)).toBe('axb');
    expect(parseSed('s/a/\\\\/').replace).toBe('\\');
  });
  it('T3-23: ROUND takes more than 10 places', () => {
    expect(evaluate(formula('ROUND(0.123456789012345, 12)'), () => '')).toBe(0.123456789012);
    expect(evaluate(formula('ROUND(123456789012345678, -15)'), () => '')).toBe(123000000000000000);
    expect(evaluate(formula('ROUND(1.005, 2)'), () => '')).toBe(1.01);
  });
});
