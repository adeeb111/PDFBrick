import { describe, it, expect } from 'vitest';
import { Shell } from '../src/terminal/sh';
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
    expect((await run('cat result.txt')).out).toBe('original\n');              // left as it was
    expect((await run('printf "01\\n1\\n2\\n" | sort -nu')).out).toBe('01\n2\n');
    expect((await run('printf "b\\nB\\na\\n" | sort -fu')).out).toBe('a\nb\n');
    const c = await run('printf "a,b\\nc,d\\n" | cut -d, -f typo');
    expect(c.code).not.toBe(0); expect(c.err).toMatch(/not a list of fields/);
    expect((await run('printf "a,b\\n" | cut -d, -f 0')).code).not.toBe(0);
    expect((await run('printf "a,b,c\\n" | cut -d, -f 2-')).out).toBe('b,c\n');
    const g = await run('echo "x[y" | grep "["');
    expect(g.code).toBe(2); expect(g.err).toMatch(/grep -F/);
    expect((await run('echo "x[y" | grep -F "["')).out).toBe('x[y\n');
    expect((await run('cat result.txt nothere.txt')).code).toBe(1);             // read one, not the other
    expect((await run('cat result.txt nothere.txt')).out).toBe('original\n');
  });
});
