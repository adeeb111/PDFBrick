// The note that some characters could not be drawn (no font has them: Text to PDF, a sheet as PDF) was built in
// English and stayed English in every language; it is now looked up like any other text, with each language's plurals.
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { missingSentence } from '../src/text/line';
import { useTable } from '../src/i18n/i18n';

const table = (l: string) => JSON.parse(readFileSync(`src/i18n/${l}.json`, 'utf8'));

describe('characters that could not be drawn', () => {
  afterEach(() => useTable('en', {}));
  it('says nothing when every character was drawn', () => { expect(missingSentence([])).toBe(''); });
  it('reads in English with one and many', () => {
    expect(missingSentence(['😀'])).toBe('1 character (😀) could not be drawn: no font on this computer has it, so it shows as an empty box.');
    expect(missingSentence([...'abcdefghij'])).toBe('10 characters (a b c d e f g h …) could not be drawn: no font on this computer has them, so they show as empty boxes.');
  });
  it('reads in the chosen language', () => {
    useTable('fr', table('fr'));
    expect(missingSentence(['😀', '🎉'])).toBe('2 caractères (😀 🎉) n’ont pas pu être dessinés : aucune police de cet ordinateur ne les contient, ils s’affichent donc comme des cases vides.');
    useTable('ar', table('ar'));
    expect(missingSentence(['😀', '🎉'])).toContain('حرفين');
    expect(missingSentence(['😀', '🎉', '🎈'])).toContain('3 أحرف');
    useTable('bn', table('bn'));
    expect(missingSentence(['😀'])).toContain('আঁকা যায়নি');
    useTable('zh', table('zh'));
    expect(missingSentence(['😀'])).toContain('无法绘制');
  });
});
