import { describe, it, expect } from 'vitest';
import { tokenize, globMatch, parseSed, pattern, commonStart } from '../src/terminal/parse';

describe('Terminal parsing', () => {
  it('splits words and keeps quoted spaces', () => {
    expect(tokenize('merge "Garden plan.pdf" b.pdf -o all.pdf')).toEqual(['merge', 'Garden plan.pdf', 'b.pdf', '-o', 'all.pdf']);
    expect(tokenize("grep ''")).toEqual(['grep', '']);
    expect(() => tokenize('grep "open')).toThrow(/quote/);
  });
  it('matches names with * and ? and ignores case', () => {
    expect(globMatch('*.pdf', 'Plan.PDF')).toBe(true);
    expect(globMatch('scan?.pdf', 'scan1.pdf')).toBe(true);
    expect(globMatch('scan?.pdf', 'scan12.pdf')).toBe(false);
    expect(globMatch('a+b.pdf', 'a+b.pdf')).toBe(true);
  });
  it('reads sed expressions', () => {
    const one = parseSed('s/2025/2026/');
    expect('2025 and 2025'.replace(one.find, one.replace)).toBe('2026 and 2025');
    const all = parseSed('s|a/b|c|gi');
    expect('A/B a/b'.replace(all.find, all.replace)).toBe('c c');
    expect(() => parseSed('s/x/')).toThrow();
    expect(() => parseSed('s/x/y/q')).toThrow(/flags/);
  });
  it('falls back to plain text for broken patterns', () => {
    expect(pattern('(1', false).test('page (1)')).toBe(true);
    expect(pattern('tom', true).test('Tomatoes')).toBe(true);
  });
  it('completes to the common start', () => {
    expect(commonStart(['rotate', 'rm', 'reverse'])).toBe('r');
    expect(commonStart(['Garden plan.pdf', 'Garden pack.pdf'])).toBe('Garden p');
  });
});
