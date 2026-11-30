import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { looksLike, sniff, formatOf } from '../src/formats/registry';

const f = (n: string) => formatOf(n)!;
const enc = (s: string) => new TextEncoder().encode(s);

describe('content checks', () => {
  it('a PDF named .csv is not a CSV, and says it is a PDF', () => {
    const pdf = enc('%PDF-1.7\n1 0 obj');
    expect(looksLike(f('a.csv'), pdf)).toBe(false);
    expect(sniff(pdf)?.id).toBe('pdf');
    expect(looksLike(f('a.csv'), enc('a,b\n1,2\n'))).toBe(true);
  });
  it('binary bytes are not Markdown', () => {
    expect(looksLike(f('a.md'), new Uint8Array([1, 0, 2, 0, 3]))).toBe(false);
  });
  it('a text file starting with r is not Stata data', () => {
    expect(looksLike(f('a.dta'), enc('readme text'))).toBe(false);
    expect(looksLike(f('a.dta'), new Uint8Array([0x72, 0x02, 0x01, 0x00]))).toBe(true);
  });
  it('ZIP formats are told apart by their parts', () => {
    const epub = zipSync({ mimetype: strToU8('application/epub+zip'), 'META-INF/container.xml': strToU8('<x/>') });
    const docx = zipSync({ 'word/document.xml': strToU8('<x/>'), '[Content_Types].xml': strToU8('<x/>') });
    expect(looksLike(f('a.docx'), epub)).toBe(false);
    expect(sniff(epub)?.id).toBe('epub');
    expect(looksLike(f('a.docx'), docx)).toBe(true);
    expect(looksLike(f('a.epub'), docx)).toBe(false);
  });
});
