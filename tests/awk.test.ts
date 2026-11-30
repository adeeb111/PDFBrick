import { describe, it, expect } from 'vitest';
import { runAwk } from '../src/terminal/awk';

const awk = (prog: string, text = '') => runAwk(prog, text ? [{ name: 'in', text }] : [], { vars: {}, tick: () => undefined });

describe('awk', () => {
  it('a copied number-looking field still compares as a number', () => {
    expect(awk('{ x = $1; if ($1 > 2) a = 1; if (x > 2) b = 1; print a + 0, b + 0 }', '10\n').out).toBe('1 1\n');
    expect(awk('{ x = $1; y = x; if (y > 2) print "big", y }', '10\n').out).toBe('big 10\n');
    expect(awk('{ x = $1; if (x > 2) print "after" }', 'abc\n').out).toBe('after\n');   /* text compares as text */
    expect(awk('$1 > 2 { n++ } END { print n }', '10\n3\n1\n').out).toBe('2\n');
    expect(awk('{ x = $1; x++; print x }', '41\n').out).toBe('42\n');
    expect(awk('{ a[$1] = $2 } END { for (k in a) print k, a[k] + 0 }', 'p 3\n').out).toBe('p 3\n');
  });
  it('exit in END runs END once; the last given code wins', () => {
    const r = awk('END { print "done"; exit 7 }', 'a\n');
    expect(r.out).toBe('done\n'); expect(r.code).toBe(7);
    expect(awk('BEGIN { exit 3 } END { exit 7 }').code).toBe(7);
    expect(awk('BEGIN { exit 3 } END { print "end"; exit }').code).toBe(3);
    expect(awk('BEGIN { exit 3 } END { print "end" }').out).toBe('end\n');
  });
  it('says getline is not supported instead of skipping it', () => {
    expect(() => awk('{ getline; print $0 }', 'a\nb\n')).toThrow(/getline is not supported/);
  });
});
