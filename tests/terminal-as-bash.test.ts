// The terminal's commands as bash, GNU sort, find and grep, and awk have them: every answer below was written by the real
// programs (LC_ALL=C). An option that is not known is refused, never passed over.
import { describe, it, expect } from 'vitest';
import { Shell } from '../src/terminal/sh';
import '../src/terminal/builtins';
import { Folders } from '../src/terminal/vfs';

const FILES: Record<string, string> = {"d.txt": "a b c\nb d\n", "e.csv": "b,10,x\na,9,y\nb,2,x\na,10,x\n", "f.txt": "b\nA\na\nB\n", "d/one.txt": "x\n", "d/none.txt": "", "d/two.csv": "1\n", "d/sub/three.md": "z\n"};
async function run(src: string) {
  const sh = new Shell(new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 })); sh.cwd = '/home';
  await sh.run('mkdir -p d/sub d/bare', { stdin: null, out: () => {}, err: () => {} });
  for (const [k, v] of Object.entries(FILES)) await sh.fs.write(`/home/${k}`, v);
  let out = '', err = ''; const code = await sh.run(src, { stdin: null, out: s => { out += s; }, err: s => { err += s; } });
  return { out, err, code };
}
const AS_BASH: [command: string, out: string, code: number][] = [
  ["awk '{ for(i=1;i<=NF;i++) print $i }' d.txt", "a\nb\nc\nb\nd\n", 0],
  ["awk 'BEGIN{ for(;;) { if (++n > 3) break; print n } }'", "1\n2\n3\n", 0],
  ["awk 'BEGIN{ for(i=0;i<3;i++); print i }'", "3\n", 0],
  ["awk 'BEGIN { for (i = 3; i > 0; i--) s = s i; print s }'", "321\n", 0],
  ["awk '{ for (i=1;i<=NF;i++)\n { n++; if ($i == \"b\") continue; t = t $i } } END { print n, t }' d.txt", "5 acd\n", 0],
  ["awk 'BEGIN{ for(i=0;i<2;i++) for(j=0;j<2;j++) print i j }'", "00\n01\n10\n11\n", 0],
  ["find d -empty | sort", "d/bare\nd/none.txt\n", 0],
  ["find d -not -name '*.txt' -type f | sort", "d/sub/three.md\nd/two.csv\n", 0],
  ["find d ! -name '*.txt' | sort", "d\nd/bare\nd/sub\nd/sub/three.md\nd/two.csv\n", 0],
  ["find d -maxdepth 1 | sort", "d\nd/bare\nd/none.txt\nd/one.txt\nd/sub\nd/two.csv\n", 0],
  ["find d -type f -not -empty | sort", "d/one.txt\nd/sub/three.md\nd/two.csv\n", 0],
  ["find d -maxdepth 0", "d\n", 0],
  ["find d e.csv -name '*.csv' | sort", "d/two.csv\ne.csv\n", 0],
  ["find d -type d -empty", "d/bare\n", 0],
  ["sort -t, -k1,1 -k2,2n e.csv", "a,9,y\na,10,x\nb,2,x\nb,10,x\n", 0],
  ["sort -t, -k2,2nr -k1,1 e.csv", "a,10,x\nb,10,x\na,9,y\nb,2,x\n", 0],
  ["sort -t, -k1,1r -k2n e.csv", "b,2,x\nb,10,x\na,9,y\na,10,x\n", 0],
  ["sort -n -k2 -t, e.csv", "b,2,x\na,9,y\na,10,x\nb,10,x\n", 0],
  ["sort -t, -k3,3 e.csv", "a,10,x\nb,10,x\nb,2,x\na,9,y\n", 0],
  ["sort -t, -s -k3,3 e.csv", "b,10,x\nb,2,x\na,10,x\na,9,y\n", 0],
  ["sort -r -t, -k3,3 e.csv", "a,9,y\nb,2,x\nb,10,x\na,10,x\n", 0],
  ["sort -u -t, -k1,1 e.csv", "a,9,y\nb,10,x\n", 0],
  ["sort -t, --key=2,2n --key=1,1r e.csv", "b,2,x\na,9,y\nb,10,x\na,10,x\n", 0],
  ["sort -f f.txt", "A\na\nB\nb\n", 0],
  ["sort -r f.txt", "b\na\nB\nA\n", 0],
  ["sort -t, -c -k1,1 -k2,2n e.csv", "", 1],
  ["sort -t, -k1,1 -k2,2n e.csv | sort -t, -c -k1,1 -k2,2n && echo ok", "ok\n", 0],
  ["printf '%s\\n' 007 1.50 0010 12345678901234567890 -0 1e3", "007\n1.50\n0010\n12345678901234567890\n-0\n1e3\n", 0],
  ["printf '%d%%\\n' 5 6", "5%\n6%\n", 0],
  ["printf '%*d|%-*s|\\n' 5 42 4 ab 3 1 2 x", "   42|ab  |\n  1|x |\n", 0],
  ["printf -- '-%s-\\n' x", "-x-\n", 0],
  ["printf '%s=%d\\n' a 1 b 2", "a=1\nb=2\n", 0],
  ["printf '%d %x %o\\n' 9007199254740993 255 8", "9007199254740993 ff 10\n", 0],
  ["printf '%d %d\\n' 010 0x1f", "8 31\n", 0],
  ["printf '%5.1f|%s\\n' 2.26 x 3", "  2.3|x\n  3.0|\n", 0],
  ["printf 'hi\\n' a b", "hi\n", 0],
  ["printf '%c%c\\n' 65 abc", "6a\n", 0],
  ["printf '100%%\\n'", "100%\n", 0],
  ["printf '%03d\\n' 7 12", "007\n012\n", 0],
  ["printf '%s,%s\\n' a", "a,\n", 0],
  ["while IFS=, read a b c; do echo \"$b/$a/$c\"; done < e.csv", "10/b/x\n9/a/y\n2/b/x\n10/a/x\n", 0],
  ["echo 'a,,c,d,e' | { IFS=, read x y z; echo \"$x|$y|$z\"; }", "a||c,d,e\n", 0],
  ["echo '1,2,' | { IFS=, read x y; echo \"$x|$y\"; }", "1|2\n", 0],
  ["echo ' a , b ' | { IFS=, read x y; echo \"$x|$y|\"; }", " a | b |\n", 0],
  ["echo ' a   b c ' | { read x y; echo \"$x|$y|\"; }", "a|b c|\n", 0],
  ["echo ' keep it ' | { IFS= read x; echo \"$x|\"; }", " keep it |\n", 0],
  ["echo 'a: b :c' | { IFS=': ' read x y z; echo \"$x|$y|$z\"; }", "a|b|c\n", 0],
  ["x=a:b::c; IFS=:; for i in $x; do echo \"<$i>\"; done", "<a>\n<b>\n<>\n<c>\n", 0],
  ["x='a b:c'; IFS=:; for i in $x; do echo \"<$i>\"; done", "<a b>\n<c>\n", 0],
  ["x='a b'; IFS=; for i in $x; do echo \"<$i>\"; done", "<a b>\n", 0],
  ["echo 'r:x:0:root' | { IFS=: read -r u p n rest; echo $u $n $rest; }", "r 0 root\n", 0],
  ["IFS=,; set -- a b; x=1,2; echo $x", "1 2\n", 0],
  ["echo $((1<<40)) $((2**62)) $((2**63)) $((9223372036854775807+1))", "1099511627776 4611686018427387904 -9223372036854775808 -9223372036854775808\n", 0],
  ["echo $((9007199254740993+1)) $((-7/2)) $((-7%3)) $((~5)) $((1<<33|1))", "9007199254740994 -3 -1 -6 8589934593\n", 0],
  ["echo $((5>>1)) $((-1>>1)) $((0xff & 0x0f)) $((010)) $((3>2?10:20))", "2 -1 15 8 10\n", 0],
  ["n=5; echo $((n++ + ++n)) $n $((n+=3)) $((n==10))", "12 7 10 1\n", 0],
  ["echo $((1000000007*1000000007))", "1000000014000000049\n", 0],
  ["x=9007199254740993; echo $((x))", "9007199254740993\n", 0],
  ["let 'a=1<<35'; echo $a", "34359738368\n", 0],
  ["((3>5)) || echo no", "no\n", 0],
  ["expr 6 / 2", "3\n", 0],
  ["grep -L b d.txt e.csv f.txt", "", 0],
  ["grep -L zzz d.txt; echo $?", "d.txt\n1\n", 0],
  ["grep -P '\\d+' e.csv", "b,10,x\na,9,y\nb,2,x\na,10,x\n", 0],
  ["grep -l b d.txt e.csv", "d.txt\ne.csv\n", 0],
];
describe('the terminal answers as the real programs do', () => {
  for (const [src, out, code] of AS_BASH) it(src, async () => { const r = await run(src); expect({ out: r.out, code: r.code, err: src.includes('-c -k') ? '' : r.err }).toEqual({ out, code, err: '' }); });
});
describe('what is not known is refused', () => {
  for (const src of ['find . -delete', 'find . -size +1k', 'find . -exec rm {} \\;', 'find . -type x', 'find . -name', 'find . -not', 'find . -o -empty', 'date -d tomorrow', 'date -I']) it(src, async () => {
    const r = await run(src); expect(r.out).toBe(''); expect(r.err).not.toBe(''); expect(r.code).not.toBe(0);
  });
  it('a refused find gives a pipe nothing to work on', async () => { await expect(run('find d -mtime 3 | xargs rm; cat d/one.txt')).resolves.toMatchObject({ out: 'x\n' }); });
});
