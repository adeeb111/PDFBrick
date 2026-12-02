import { describe, it, expect } from 'vitest';
import { Shell, shellEscape, shellUnescape } from '../src/terminal/sh';
import '../src/terminal/builtins';
import { Folders } from '../src/terminal/vfs';

const docs: Record<string, string> = { 'report.pdf': '--- page 1 ---\nInvoice 42 total 100\n--- page 2 ---\nThanks\n' };
function make() {
  const fs = new Folders({ names: () => Object.keys(docs), text: async n => docs[n] ?? null, size: n => docs[n]?.length ?? 0, time: () => 0 });
  const sh = new Shell(fs); sh.cwd = '/home';
  const run = async (src: string, stdin: string | null = null) => { let out = '', err = ''; const code = await sh.run(src, { stdin, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; };
  return { sh, fs, run };
}

describe('shell', () => {
  it('pipes, variables, $( ) and arithmetic', async () => {
    const { run } = make();
    expect((await run('x=3; echo $((x * 4)) "$(echo hi | tr a-z A-Z)"')).out).toBe('12 HI\n');
    expect((await run('printf "%s-%03d\\n" a 7')).out).toBe('a-007\n');
    expect((await run('echo c b a | tr " " "\\n" | sort | head -n 2')).out).toBe('a\nb\n');
  });
  it('files in ~, redirects, loops and ifs', async () => {
    const { run } = make();
    await run('for i in 1 2 3; do echo line$i >> a.txt; done');
    expect((await run('cat a.txt | wc -l')).out.trim()).toBe('3');
    expect((await run('if [ -f a.txt ]; then echo yes; else echo no; fi')).out).toBe('yes\n');
    expect((await run('n=0; while [ $n -lt 4 ]; do n=$((n+1)); done; echo $n')).out).toBe('4\n');
    expect((await run('mkdir -p d/e && cp a.txt d/e/b.txt && ls d/e')).out).toBe('b.txt\n');
    expect((await run('grep -n line2 a.txt')).out).toBe('2:line2\n');
    expect((await run('sed -n "2,3p" a.txt')).out).toBe('line2\nline3\n');
    expect((await run('sed "s/line/L/g;1d" a.txt')).out).toBe('L2\nL3\n');
    expect((await run('ls *.txt')).out).toBe('a.txt\n');
    expect((await run('case a.txt in *.txt) echo text;; *) echo other;; esac')).out).toBe('text\n');
    expect((await run('f() { echo "[$1]"; }; f hi')).out).toBe('[hi]\n');
  });
  it('open files are readable, not writable', async () => {
    const { run } = make();
    expect((await run('grep -c Invoice /files/report.pdf')).out).toBe('1\n');
    const r = await run('echo x > /files/new.txt'); expect(r.code).not.toBe(0);
    expect((await run('rm /files/report.pdf')).err).toMatch(/read-only/);
  });
  it('text tools', async () => {
    const { run } = make();
    const csv = 'name,qty\npen,3\ncup,10\npen,2\n';
    expect((await run('cut -d, -f1 | tail -n +2 | sort | uniq -c', csv)).out).toBe('      1 cup\n      2 pen\n');
    expect((await run("awk -F, 'NR>1 {s[$1]+=$2} END {for (k in s) print k, s[k]}' | sort", csv)).out).toBe('cup 10\npen 5\n');
    expect((await run('sort -t, -k2 -n | head -n 1', 'b,10\na,9\n')).out).toBe('a,9\n');
    expect((await run('seq 3 | paste -sd+')).out).toBe('1+2+3\n');
    expect((await run('seq 5 | xargs -n 2 echo')).out).toBe('1 2\n3 4\n5\n');
    expect((await run('echo "a  b" | tr -s " "')).out).toBe('a b\n');
    expect((await run('echo hello | rev')).out).toBe('olleh\n');
    expect((await run('printf "x 1\\nyy 22\\n" | column -t')).out).toBe('x   1\nyy  22\n');
    expect((await run('echo abc | sha256sum')).out).toMatch(/^[0-9a-f]{64}  -\n$/);
    expect((await run('echo hi | base64 | base64 -d')).out).toBe('hi\n');
    expect((await run("awk 'BEGIN { printf \"%5.1f|%s\\n\", 3.14159, toupper(\"ok\") }'")).out).toBe('  3.1|OK\n');
    expect((await run("echo 'a b c' | awk '{ $2 = \"X\"; print; print NF }'")).out).toBe('a X c\n3\n');
  });
  it('stops runaway loops', async () => {
    const { run } = make();
    const r = await run('while true; do :; done'); expect(r.err).toMatch(/too many steps/);
  });

  it('review fixes: sort -o, sort -nu, cut lists, grep patterns, unread files', async () => {
    const { run } = make();
    await run('echo original > result.txt');
    const r = await run('sort -o result.txt missing.txt');
    expect(r.code).not.toBe(0); expect(r.err).toMatch(/missing.txt: no such file/);
    expect((await run('cat result.txt')).out).toBe('original\n');              /* left as it was */
    expect((await run('printf "01\\n1\\n2\\n" | sort -nu')).out).toBe('01\n2\n');
    expect((await run('printf "b\\nB\\na\\n" | sort -fu')).out).toBe('a\nb\n');
    const c = await run('printf "a,b\\nc,d\\n" | cut -d, -f typo');
    expect(c.code).not.toBe(0); expect(c.err).toMatch(/not a list of fields/);
    expect((await run('printf "a,b\\n" | cut -d, -f 0')).code).not.toBe(0);
    expect((await run('printf "a,b,c\\n" | cut -d, -f 2-')).out).toBe('b,c\n');
    const g = await run('echo "x[y" | grep "["');
    expect(g.code).toBe(2); expect(g.err).toMatch(/grep -F/);
    expect((await run('echo "x[y" | grep -F "["')).out).toBe('x[y\n');
    expect((await run('cat result.txt nothere.txt')).code).toBe(1);             /* read one, not the other */
    expect((await run('cat result.txt nothere.txt')).out).toBe('original\n');
  });

  it('review fixes: failed < redirect, short-circuit arithmetic, exit in subshells', async () => {
    const { run } = make();
    const r = await run('cat < missing.txt || echo recovered');
    expect(r.out).toBe('recovered\n'); expect(r.code).toBe(0); expect(r.err).toMatch(/missing.txt: no such file/);
    expect((await run('if cat < nope.txt; then echo yes; else echo no; fi')).out).toBe('no\n');
    expect((await run('echo $((0 && 1 / 0)) $((1 ? 42 : 1 / 0)) $((0 ? 1 / 0 : 7))')).out).toBe('0 42 7\n');
    expect((await run('x=0; echo $((1 || ++x)) $x; echo $((0 && (x = 5))) $x')).out).toBe('1 0\n0 0\n');
    expect((await run('x=1; echo $((x && ++x)) $x')).out).toBe('1 2\n');
    expect((await run('echo $((1 / 0))')).err).toMatch(/division by 0/);
    const s1 = await run('(exit 7); echo survived $?');
    expect(s1.out).toBe('survived 7\n');
    const s2 = await run('echo "[$(exit 7)]"; echo survived');
    expect(s2.out).toBe('[]\nsurvived\n');
    expect((await run('v=$(cat missing.txt); echo done')).err).toMatch(/missing.txt: no such file/);
    expect((await run('exit 3; echo never')).code).toBe(3);
  });

  it('review fixes: mv onto itself, cp of several files, rm -f', async () => {
    const { run } = make();
    await run('echo keep > note.txt');
    for (const cmd of ['mv note.txt ./note.txt', 'mv note.txt .', 'mv note.txt ~/note.txt']) {
      const r = await run(cmd);
      expect(r.code).toBe(1); expect(r.err).toMatch(/same file/);
      expect((await run('cat note.txt')).out).toBe('keep\n');
    }
    await run('echo A > a.txt; echo B > b.txt; echo R > result.txt');
    const c = await run('cp a.txt b.txt result.txt');
    expect(c.code).toBe(1); expect(c.err).toMatch(/not a folder/);
    expect((await run('cat result.txt')).out).toBe('R\n');                 /* nothing written */
    await run('mkdir out');
    expect((await run('cp a.txt b.txt out && ls out')).out).toBe('a.txt  b.txt\n');
    expect((await run('cp a.txt a.txt')).code).toBe(1);
    const f = await run('rm -f missing.txt');
    expect(f.code).toBe(0); expect(f.err).toBe('');
    expect((await run('rm missing.txt')).code).toBe(1);
    expect((await run('rm -f /files/report.pdf')).code).toBe(1);             /* read-only stays an error */
    expect((await run('cp /files/report.pdf ~/report.pdf && ls -1 ~ | grep report')).out).toBe('report.txt\n');
    expect((await run('mv a.txt c.txt && cat c.txt && ls a.txt')).out).toBe('A\n');
  });

  it('review fixes: a save the computer will not keep is undone and reported; damaged saves load safely', async () => {
    let full = false, kept = '';
    const fs = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 }, d => { if (full) throw new Error('QuotaExceededError'); kept = d; });
    const sh = new Shell(fs); sh.cwd = '/home';
    const run = async (src: string) => { let out = '', err = ''; const code = await sh.run(src, { stdin: null, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; };
    await run('echo old > note.txt');
    full = true;
    const r = await run('echo new > note.txt');
    expect(r.code).toBe(1); expect(r.err).toMatch(/not written: this computer would not keep it/);
    expect((await run('cat note.txt')).out).toBe('old\n');                        /* undone in memory too */
    expect((await run('cp note.txt copy.txt')).err).toMatch(/would not keep it/);
    expect((await run('rm note.txt')).code).toBe(1);
    full = false;
    const again = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 });
    again.load(kept);
    expect(await again.read('/home/note.txt')).toBe('old\n');
    // the limit counts the saved text: 400,000 control characters are 2.4 MB once saved (each is written \\u0001)
    expect(await fs.write('/home/ctl.txt', '\u0001'.repeat(400_000))).toBe(false);
    expect(fs.whyNot('/home/ctl.txt')).toMatch(/~ is full/);
    expect(await fs.write('/home/plain.txt', 'a'.repeat(400_000))).toBe(true);
  });
  it('a damaged saved ~ keeps only sound entries and never blocks writes', async () => {
    const fs = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 });
    fs.load(JSON.stringify({ '/home/a.txt': null, '/home/b.txt': { text: 'b', time: 1 }, '/home/d': { dir: true, time: 1 }, '/home/d/c.txt': { text: 7, time: 1 }, '/etc/x': { text: 'x', time: 1 }, '/home/orphan/x.txt': { text: 'x', time: 1 }, '/home/../evil': { text: 'x', time: 1 } }));
    expect(await fs.read('/home/b.txt')).toBe('b');
    expect(await fs.list('/home')).toEqual(['b.txt', 'd/']);
    expect(await fs.write('/home/new.txt', 'n')).toBe(true);
    expect(await fs.write('/home/d/e.txt', 'e')).toBe(true);
    fs.load('[1,2]'); fs.load('nonsense'); fs.load('null');
    expect(await fs.read('/home/new.txt')).toBe('n');
  });

  it('a completed file name with shell characters is read as one name', async () => {
    const { run, fs } = make();
    for (const n of ['Quarter;1.txt', 'a*b.txt', 'my file.txt', "it's (draft) & $x.txt", 'q?[1].txt', '#tag.txt']) {
      await fs.write(`/home/${n}`, `${n}\n`);
      const r = await run(`cat ${shellEscape(n)}`);
      expect(r.err).toBe(''); expect(r.out).toBe(`${n}\n`);
      expect(shellUnescape(shellEscape(n))).toBe(n);
    }
    await fs.write('/home/aXb.txt', 'other\n');
    expect((await run(`cat ${shellEscape('a*b.txt')}`)).out).toBe('a*b.txt\n');   /* the * is not a pattern */
  });
});

describe('shell review fixes', () => {
  it('reads files line by line, handles CRLF and basic grep patterns', async () => {
    const { run } = make();
    await run('printf "a 1\\nb 2\\nc 3\\n" > t.txt');
    expect((await run('while read x y; do echo "$y$x"; done < t.txt')).out).toBe('1a\n2b\n3c\n');
    expect((await run('printf "one\\ntwo\\n" | while read l; do echo "<$l>"; done')).out).toBe('<one>\n<two>\n');
    expect((await run('printf "foo\\r\\nbar\\r\\n" | grep -x foo')).out).toBe('foo\n');
    expect((await run('printf "x (total) y\\ntotal\\n" | grep "(total)"')).out).toBe('x (total) y\n');
    expect((await run('printf "a|b\\na\\n" | grep "a|b"')).out).toBe('a|b\n');
    expect((await run('printf "a\\nb\\nc\\n" | egrep "a|b"')).out).toBe('a\nb\n');
    expect((await run('printf "ab\\nac\\n" | grep "a\\(b\\|c\\)"')).out).toBe('ab\nac\n');
  });
});

describe('shell review fixes (2)', () => {
  it('sort keys, sed 3g, seq, rm, uniq, cut, mkdir, xargs, wc, awk CONVFMT', async () => {
    const { run } = make();
    expect((await run('printf "a b y\\na b x\\nb a z\\n" | sort -k 2,2 -s')).out).toBe('b a z\na b y\na b x\n');
    expect((await run('printf "x2 b\\nx1 a\\n" | sort -k 1.2')).out).toBe('x1 a\nx2 b\n');
    expect((await run('echo aaaaa | sed "s/a/b/3g"')).out).toBe('aabbb\n');
    expect((await run('seq 5 1')).out).toBe('');
    await run('mkdir e');
    expect((await run('rm e')).code).toBe(1);
    expect((await run('printf "a\\na\\nb\\n" > u.txt; uniq u.txt v.txt; cat v.txt')).out).toBe('a\nb\n');
    expect((await run('echo "a:b:c" | cut -d : -f 1,3 --output-delimiter ,')).out).toBe('a,c\n');
    expect((await run('mkdir no/such')).code).toBe(1);
    expect((await run('mkdir -p no/such && ls no')).out).toBe('such/\n');
    expect((await run('echo "\'my file\' other" | xargs -n 1 echo')).out).toBe('my file\nother\n');
    expect((await run('printf "é" | wc -c')).out.trim()).toBe('2');
    expect((await run('printf "é" | wc -m')).out.trim()).toBe('1');
    expect((await run('awk \'BEGIN { CONVFMT = "%.2f"; x = 1.234; print "" x }\'')).out).toBe('1.23\n');
  });
});

describe('shell: 0.7.1 fixes', () => {
  it('mv inside ~ is one change: when ~ cannot keep it, nothing moves (issue #3)', async () => {
    let full = false;
    const fs = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 }, () => { if (full) throw new Error('QuotaExceededError'); });
    const sh = new Shell(fs); sh.cwd = '/home';
    const run = async (src: string) => { let out = '', err = ''; const code = await sh.run(src, { stdin: null, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; };
    await run('echo a > a.txt');
    full = true;
    const r = await run('mv a.txt b.txt'); expect(r.code).toBe(1); expect(r.err).toMatch(/not written/);
    full = false;
    expect((await run('cat a.txt')).out).toBe('a\n'); expect((await run('cat b.txt')).code).not.toBe(0);
    expect((await run('mv a.txt b.txt && cat b.txt')).out).toBe('a\n'); expect((await run('cat a.txt')).code).not.toBe(0);
  });
  it('a variable, a $( ) or a pipe stops at 4 MB instead of filling memory', async () => {
    const { run } = make();
    expect((await run('x=0123456789; while true; do x="$x$x"; done')).err).toMatch(/more than 4 MB/);
    expect((await run('y=$(for i in 1 2 3 4 5; do printf "%0900000d" 0; done)')).err).toMatch(/more than 4 MB/);
    expect((await run('for i in 1 2 3 4 5; do printf "%0900000d" 0; done | wc -c')).err).toMatch(/more than 4 MB/);
  });
  it('an alias with a pipe keeps it, and one that names itself runs the command', async () => {
    const { run } = make();
    await run(`alias srt='tr " " "\\n" | sort'`);
    expect((await run('echo b a | srt')).out).toBe('a\nb\n');
    await run(`alias echo='echo x | tr x y'`);
    expect((await run('echo')).out).toBe('y\n');
  });
  it('find, tree and du say when a folder is not there', async () => {
    const { run } = make();
    for (const c of ['find nope', 'tree nope', 'du nope']) { const r = await run(c); expect(r.code).toBe(1); expect(r.out).toBe(''); expect(r.err).toMatch(/nope: no such/); }
  });
  it('sed n and l, and sed -i that cannot write fails', async () => {
    const { run } = make();
    expect((await run('printf "1\\n2\\n3\\n4\\n" | sed -n "n;p"')).out).toBe('2\n4\n');
    expect((await run('printf "1\\n2\\n3\\n" | sed n')).out).toBe('1\n2\n3\n');
    expect((await run(`printf 'a\\tb\\n' | sed -n l`)).out).toBe('a\\tb$\n');
    expect((await run('sed -i s/a/b/ /files/report.pdf')).code).toBe(1);
  });
  it('read joins a\\ b and a line ending in \\, and -r keeps backslashes', async () => {
    const { run } = make();
    expect((await run('printf "a\\\\ b c\\n" | { read x y; echo "[$x][$y]"; }')).out).toBe('[a b][c]\n');
    expect((await run('printf "a\\\\ b c\\n" | { read -r x y; echo "[$x][$y]"; }')).out).toBe('[a\\][b c]\n');
    expect((await run(`printf 'a\\\\\\nb\\n' | { read x; echo "$x"; }`)).out).toBe('ab\n');
  });
  it('history 0, sleep, time and touch', async () => {
    const { sh, fs, run } = make();
    sh.history = ['a', 'b'];
    expect((await run('history 0')).out).toBe('');
    const s = await run('sleep abc'); expect(s.code).toBe(1); expect(s.err).toMatch(/sleep takes a time/);
    expect((await run('time')).err).toMatch(/say which command/);
    await run('echo x > t.txt'); const t0 = (await fs.info('/home/t.txt'))!.time;
    await new Promise(r => setTimeout(r, 5));
    await run('touch t.txt');
    expect((await fs.info('/home/t.txt'))!.time).toBeGreaterThan(t0);
    expect((await run('cat t.txt')).out).toBe('x\n');
  });
  it('grep with no file hands the open documents the same pattern and options', async () => {
    const fs = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 });
    let got: string[] = [];
    const sh = new Shell(fs, { grepdocs: { cmd: async a => { got = a; return 0; }, help: '', usage: '' } });
    await sh.run('grep -nc "(total)"', { stdin: null, out: () => undefined, err: () => undefined });
    expect(got).toEqual(['\\(total\\)', '', 'nc']);
    await sh.run('grep -iF "a|b"', { stdin: null, out: () => undefined, err: () => undefined });
    expect(got).toEqual(['a\\|b', 'i', '']);
  });
  it('grep -r stops 30 folders deep and says so', async () => {
    const { run } = make();
    await run(`d=$(printf 'd/%.0s' $(seq 1 32)); mkdir -p $d; echo x > \${d}f.txt`);
    const r = await run('grep -r x .'); expect(r.code).toBe(2); expect(r.err).toMatch(/more than 30 deep/);
  });
  it('awk: %u, /dev/stderr, misplaced next, break and return, RS as a pattern, print | refused; printf %b %q', async () => {
    const { run } = make();
    expect((await run(`awk 'BEGIN { printf "%u\\n", -1 }'`)).out).toBe('18446744073709551615\n');
    const e = await run(`awk 'BEGIN { print "oops" > "/dev/stderr"; print "ok" }'`); expect([e.out, e.err, e.code]).toEqual(['ok\n', 'oops\n', 0]);
    expect((await run(`awk 'BEGIN { return 1 }'`)).err).toMatch(/return is only for inside a function/);
    expect((await run(`awk 'BEGIN { next } END { print "done" }'`)).err).toMatch(/next cannot be used in BEGIN or END/);
    expect((await run(`awk 'BEGIN { break }'`)).err).toMatch(/break is only for inside a loop/);
    expect((await run(`awk 'function f() { while (1) { break } return 2 } BEGIN { print f() }'`)).out).toBe('2\n');
    expect((await run(`awk 'BEGIN { RS = "[,;]" } { print }'`, 'a,b;c')).out).toBe('a\nb\nc\n');
    expect((await run(`awk '{ print | "sort" }'`, 'x')).err).toMatch(/print \| "command" is not possible/);
    expect((await run(`printf '%b|%q\\n' 'a\\tb' "it's"`)).out).toBe("a\tb|'it'\\''s'\n");
  });
});
