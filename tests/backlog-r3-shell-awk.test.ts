// Round-3 backlog, shell group: the Terminal's awk and its printf (awk.ts sprintf, shared with the shell's printf),
// checked against what gawk and C's printf do.
import { describe, it, expect } from 'vitest';
import { runAwk, sprintf } from '../src/terminal/awk';

const awk = (prog: string, text = '') => runAwk(prog, text ? [{ name: 'in', text }] : [], { vars: {}, tick: () => undefined });

describe('printf', () => {
  it('T2-4: zeros go after the sign, and %x / %o of a negative are unsigned', () => {
    expect(sprintf('%+05d|% 05d|%05d', [5, 5, -5])).toBe('+0005| 0005|-0005');
    expect(sprintf('%x|%o', [-1, -1])).toBe('ffffffffffffffff|1777777777777777777777');
  });
  it('T3-5: out-of-range %c and a precision over 100 print instead of throwing', () => {
    expect(() => sprintf('%c', [1114112])).not.toThrow();
    expect(sprintf('%c', [65.5])).toBe('A');
    expect(sprintf('%.200f', [3.14])).toMatch(/^3\.14\d{198}$/);
    expect(sprintf('%.200e', [1])).toMatch(/^1\.0{200}e\+00$/);
    expect(() => sprintf('%.200g', [1])).not.toThrow();
  });
  it('T3-6: the # flag, and no zero-padding of a whole number with a precision', () => {
    expect(sprintf('%#x|%#o|%#g|%#X', [255, 8, 1.5, 255])).toBe('0xff|010|1.50000|0XFF');
    expect(sprintf('%05.2d', [3])).toBe('   03');
    expect(sprintf('%#06x', [255])).toBe('0x00ff');
  });
  it('T4-12: a negative width from * is left-justified, a negative precision is none', () => {
    expect(sprintf('%*d|', [-5, 3])).toBe('3    |');
    expect(sprintf('%.*f', [-1, 3.14])).toBe('3.140000');
  });
  it('T86-5: %c of a number-looking field is that character', () => {
    expect(awk('{ printf "[%c|%c|%c]", $1, 65, "66" }', '65\n').out).toBe('[A|A|6]');
  });
});

describe('awk', () => {
  it('T3-7: octal escapes, and an unknown escape is its letter', () => {
    expect(awk('BEGIN { print "\\101\\102" }').out).toBe('AB\n');
    expect(awk('BEGIN { print "\\q" }').out).toBe('q\n');
    expect(awk('BEGIN { n = split("a.b", x, "\\."); print n }').out).toBe('2\n');
  });
  it('T3-8: FS="\\\\" splits on a backslash', () => {
    expect(awk('BEGIN { FS = "\\\\" } { print $2 }', 'a\\b\\c\n').out).toBe('b\n');
  });
  it('T3-9: sub and gsub write \\\\ as one backslash', () => {
    expect(awk('{ gsub(/a/, "\\\\\\\\"); print }', 'xax\n').out).toBe('x\\x\n');
    expect(awk('{ sub(/a/, "[&]"); print }', 'xax\n').out).toBe('x[a]x\n');
    expect(awk('{ sub(/a/, "\\\\&"); print }', 'xax\n').out).toBe('x&x\n');
  });
  it('T4-1: nextfile goes on to the next file', () => {
    const r = runAwk('{ print FILENAME, $0; nextfile }', [{ name: 'a', text: '1\n2\n' }, { name: 'b', text: '3\n4\n' }], { vars: {} });
    expect(r.out).toBe('a 1\nb 3\n');
  });
  it('T4-4: RS="" has no empty first record and no newline left on the last', () => {
    expect(awk('BEGIN { RS = "" } { print NR ":" $0 "|" }', '\n\na\nb\n\nc\n').out).toBe('1:a\nb|\n2:c|\n');
  });
  it('T4-5: split into something that is not an array is an error', () => {
    expect(() => awk('{ n = split($0, "x") }', 'a b\n')).toThrow(/array/);
  });
  it('T86-4: a built-in with a space before ( is still a call', () => {
    expect(awk('BEGIN { print length ("abc"), substr ("abc", 1, 2), toupper ("ab") }').out).toBe('3 ab AB\n');
  });
});
