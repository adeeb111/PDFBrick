import { describe, it, expect } from 'vitest';
import { Shell } from '../src/terminal/sh';
import '../src/terminal/builtins';
import '../src/terminal/more';
import { Folders } from '../src/terminal/vfs';

// Each expected output here is what GNU coreutils, sed, grep, gawk and bash print for the same line (checked side by
// side in Git Bash): the Terminal's tools imitate them, so a difference is a wrong answer, not a style.
function make() {
  const fs = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 });
  const sh = new Shell(fs); sh.cwd = '/home';
  return async (src: string) => { let out = '', err = ''; const code = await sh.run(src, { stdin: null, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; };
}
const out = async (src: string) => (await make()(src)).out;

describe('Terminal text tools against the Unix tools they imitate', () => {
  it('paste - - takes the piped lines in turn, not all of them again for each -', async () => {
    expect(await out("printf 'a\\nb\\n' | paste - -")).toBe('a\tb\n');
    expect(await out('seq 10 | paste - - - -')).toBe('1\t2\t3\t4\n5\t6\t7\t8\n9\t10\t\t\n');
    expect(await out("printf 'a\\nb\\nc\\n' | paste -sd,")).toBe('a,b,c\n');
  });
  it('seq -w takes no value (it pads), and -s does', async () => {
    expect(await out('seq -w 8 10')).toBe('08\n09\n10\n');
    expect(await out('seq -s, 3')).toBe('1,2,3\n');
  });
  it('tail -n +0 and head/tail with negative counts', async () => {
    const five = "printf 'a\\nb\\nc\\nd\\ne\\n'";
    expect(await out(`${five} | tail -n +0`)).toBe('a\nb\nc\nd\ne\n');
    expect(await out(`${five} | tail -n +2`)).toBe('b\nc\nd\ne\n');
    expect(await out(`${five} | head -n -2`)).toBe('a\nb\nc\n');
    expect(await out(`${five} | tail -n -2`)).toBe('d\ne\n');
  });
  it('uniq -f, -s and -w compare only part of each line', async () => {
    expect(await out("printf 'x a\\ny a\\nz b\\n' | uniq -f1")).toBe('x a\nz b\n');
    expect(await out("printf 'xa\\nya\\nzb\\n' | uniq -s1")).toBe('xa\nzb\n');
    expect(await out("printf 'ab\\nac\\nbd\\n' | uniq -w1")).toBe('ab\nbd\n');
    expect(await out("printf 'x a\\ny a\\nz b\\n' | uniq -c -f 1")).toBe('      2 x a\n      1 z b\n');
  });
  it('cut --complement keeps what is not named, and -b is taken as characters', async () => {
    expect(await out("printf 'a:b:c\\n' | cut -d: --complement -f2")).toBe('a:c\n');
    expect(await out("printf 'abcdef\\n' | cut --complement -c2-4")).toBe('aef\n');
    expect(await out("printf 'abc\\n' | cut -b1-2")).toBe('ab\n');
  });
  it('nl leaves the room of the number on an empty line, and -b a numbers every line', async () => {
    expect(await out("printf 'a\\nb\\n\\nc\\n' | nl")).toBe('     1\ta\n     2\tb\n       \n     3\tc\n');
    expect(await out("printf 'a\\nb\\n\\nc\\n' | nl -ba")).toBe('     1\ta\n     2\tb\n     3\t\n     4\tc\n');
  });
  it('sort -c checks and sorts nothing; -g sorts by number; -f puts A before a; -b skips leading blanks', async () => {
    const r = await make()("printf 'b\\na\\n' | sort -c");
    expect(r.out).toBe(''); expect(r.code).toBe(1); expect(r.err).toMatch(/disorder: a/);
    expect((await make()("printf 'a\\nb\\n' | sort -c")).code).toBe(0);
    expect(await out("printf '2\\n10\\n1e1\\n1\\n' | sort -g")).toBe('1\n2\n10\n1e1\n');
    expect(await out("printf 'b\\na\\nB\\nA\\n' | sort -f")).toBe('A\na\nB\nb\n');
    expect(await out("printf ' b\\na\\n' | sort -b")).toBe('a\n b\n');
  });
  it('a --long=value keeps every = after the first', async () => {
    expect(await out("printf 'a=b\\n' | sed --expression=s/a=b/ok/")).toBe('ok\n');
  });
  it('echo -E turns -e off and is not printed', async () => {
    expect(await out("echo -E 'a\\tb'")).toBe('a\\tb\n');
    expect(await out("echo -e 'a\\tb'")).toBe('a\tb\n');
  });
});

describe('grep, sed and awk patterns as POSIX writes them', () => {
  it('[[:space:]] [[:digit:]] [[:alpha:]] and the rest are classes, not the letters of their names', async () => {
    expect(await out("printf 'a b\\nab\\n' | grep '[[:space:]]'")).toBe('a b\n');
    expect(await out("printf 'a1\\nab\\n' | grep -E '[[:digit:]]+'")).toBe('a1\n');
    expect(await out("printf 'ab_1\\n' | grep -o '[^[:alnum:]]'")).toBe('_\n');
    expect(await out("printf 'a b\\n' | sed 's/[[:space:]]/_/'")).toBe('a_b\n');
    expect(await out("printf 'Hi 42\\n' | awk '{gsub(/[[:upper:]]/, \"X\"); print}'")).toBe('Xi 42\n');
    expect(await out("printf 'a:b\\n' | awk -F'[[:punct:]]' '{print $2}'")).toBe('b\n');
  });
  it('\\< and \\> are the start and end of a word; [] ] lists a ]', async () => {
    expect(await out("printf 'word\\nwords\\nsword\\n' | grep '\\<word\\>'")).toBe('word\n');
    expect(await out("printf 'a]b\\nab\\n' | grep '[]]'")).toBe('a]b\n');
  });
  it('in a basic pattern a ^ or $ in the middle is a plain character', async () => {
    expect(await out("printf 'a^b\\nab\\n' | grep 'a^b'")).toBe('a^b\n');
    expect(await out("printf 'cost$5\\n' | grep 't$5'")).toBe('cost$5\n');
    expect(await out("printf 'ab\\nb\\n' | grep '^b$'")).toBe('b\n');
    expect(await out("printf 'x\\n' | grep -c '^x\\|^y'")).toBe('1\n');
  });
  it('grep -e twice finds lines with either; -m stops after so many', async () => {
    expect(await out("printf 'abc\\nxyz\\nqq\\n' | grep -e a -e z")).toBe('abc\nxyz\n');
    expect(await out("printf 'one\\ntwo\\nfour\\n' | grep -m1 o")).toBe('one\n');
    expect(await out("printf 'one\\ntwo\\nfour\\n' | grep -c -m 2 o")).toBe('2\n');
  });
  it('sed -e twice runs both; an empty match next to a match is not replaced; I and \\t', async () => {
    expect(await out("printf 'a\\nb\\nc\\n' | sed -e 1d -e 2d")).toBe('c\n');
    expect(await out("printf 'aaa\\n' | sed 's/a*/X/g'")).toBe('X\n');
    expect(await out("printf 'abc\\n' | sed 's/b*/X/g'")).toBe('XaXcX\n');
    expect(await out("printf 'abc\\n' | sed 's/B/x/I'")).toBe('axc\n');
    expect(await out("printf 'x\\n' | sed 's/x/a\\tb/'")).toBe('a\tb\n');
  });
});

describe('the shell language', () => {
  it('"$@" gives each argument as a word of its own', async () => {
    expect(await out('f() { for a in "$@"; do echo "[$a]"; done; }; f \'a b\' c')).toBe('[a b]\n[c]\n');
    expect(await out('f() { for a in "$@"; do echo "[$a]"; done; echo n=$#; }; f')).toBe('n=0\n');
  });
  it('set -- and shift set the arguments', async () => {
    expect(await out('set -- a b c; echo $2 $#; shift; echo $1 $#; shift 2; echo $#')).toBe('b 3\nb 2\n0\n');
    expect(await out("x='a b'; set -- $x; echo $#")).toBe('2\n');
  });
  it('local keeps a function\'s variable to itself', async () => {
    expect(await out('f() { local x=1; echo $x; }; x=2; f; echo $x')).toBe('1\n2\n');
    expect(await out('f() { local y=1; }; f; echo "[${y-unset}]"')).toBe('[unset]\n');
  });
  it('brace expansion: lists, ranges, zeros, steps, letters; quoted braces stay', async () => {
    expect(await out('echo a{1,2,3}b')).toBe('a1b a2b a3b\n');
    expect(await out('echo {1..5} {5..1} {01..03} {1..10..3} {a..c}')).toBe('1 2 3 4 5 5 4 3 2 1 01 02 03 1 4 7 10 a b c\n');
    expect(await out('echo {a,b}{1,2}')).toBe('a1 a2 b1 b2\n');
    expect(await out('for i in {1..3}; do echo $i; done')).toBe('1\n2\n3\n');
    expect(await out("echo '{a,b}' \"{1..3}\" {} {x} x\\{a,b\\}")).toBe('{a,b} {1..3} {} {x} x{a,b}\n');
    expect(await out('x=5; echo ${x}{a,b}')).toBe('5a 5b\n');
  });
  it('(( )) and for (( )) work out sums; ( ( ) ) is still a subshell', async () => {
    expect(await out('x=3; ((x+=4)); echo $x')).toBe('7\n');
    expect(await out('(( 2 > 1 )) && echo yes; (( 0 )) || echo no')).toBe('yes\nno\n');
    expect(await out('for ((i=0; i<3; i++)); do echo $i; done')).toBe('0\n1\n2\n');
    expect(await out('for ((i=0; i<9; i++)); do [ $i = 2 ] && break; echo $i; done')).toBe('0\n1\n');
    expect(await out('( (echo inner) ); ((echo a); echo b)')).toBe('inner\na\nb\n');
  });
  it("$'…' reads its backslash escapes", async () => {
    expect(await out("echo $'e\\tf' $'a\\x41'")).toBe('e\tf aA\n');
  });
});

describe('awk functions', () => {
  it('fill an array passed in as a variable never set, and leave a plain variable plain', async () => {
    expect(await out(`awk 'function f(arr) { arr["k"] = 1 } BEGIN { f(z); print z["k"] }'`)).toBe('1\n');
    expect(await out(`awk 'function f(arr) { n = 1 } BEGIN { f(z); z = "abc"; print length(z) }'`)).toBe('3\n');
    expect(await out(`awk 'function g(s) { return s "!" } BEGIN { print g(w) "|" g("x") }'`)).toBe('!|x!\n');
  });
});

describe('jq strings with \\( )', () => {
  it('puts each value in, as jq does', async () => {
    expect(await out(`echo '[{"n":"a","v":2},{"n":"b","v":[1]}]' | jq -r '.[] | "\\(.n)=\\(.v)"'`)).toBe('a=2\nb=[1]\n');
    expect(await out(`echo '{"a":"x"}' | jq '"<\\(.a)>"'`)).toBe('"<x>"\n');
  });
});
