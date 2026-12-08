// @vitest-environment happy-dom
// What a person types and reads in Sheets and hears read aloud, in their own language.
import { afterEach, describe, expect, it } from 'vitest';
import { formatText, literal, typedHere } from '../src/office/formula';
import { spokenLang } from '../src/text/spoken-lang';
import { useTable } from '../src/i18n/i18n';

afterEach(() => useTable('en', {}));

describe('typed in a cell', () => {
  const at = (loc: string) => (v: string) => literal(typedHere(v, loc));
  it('French: decimal commas, spaces between thousands, VRAI, 14h30', () => {
    const fr = at('fr-CA');
    expect(['1,5', '-1,5', '1 234,50', '1 234 567', '1.234,5', '12,5 %', '1.5'].map(fr)).toEqual([1.5, -1.5, 1234.5, 1234567, 1234.5, 0.125, 1.5]);
    expect([fr('VRAI'), fr('faux')]).toEqual([true, false]);
    expect(typedHere('14h30', 'fr')).toBe('14:30');
    expect(['25h99', 'rue 1,5', '1,2,3', "'1,5", '1.234'].map(v => typedHere(v, 'fr'))).toEqual(['25h99', 'rue 1,5', '1,2,3', "'1,5", '1.234']);
    expect(typedHere('=SUM(1,5;2)', 'fr')).toBe('=SUM(1.5;2)');
  });
  it('a place that writes 1,000 for a thousand keeps it', () => {
    expect(['en-CA', 'es-MX'].map(l => at(l)('1,000'))).toEqual([1000, 1000]);
    expect(at('es-ES')('1.234.567,5')).toBe(1234567.5);
    expect(at('es')('verdadero')).toBe(true);
  });
  it('Bengali, Arabic and Persian digits are digits; words with them stay words', () => {
    expect([at('bn')('১২৩'), at('en')('০১২৩৪৫৬৭৮৯'), at('ar')('٠١٢٣٤٥٦٧٨٩'), at('ar')('١٢٫٥'), at('en')('۰۱۲۳۴۵۶۷۸۹')]).toEqual([123, 123456789, 123456789, 12.5, 123456789]);
    expect(typedHere('রোড ১২', 'bn')).toBe('রোড ১২');
  });
});

describe('dates in a format code', () => {
  const day = 46001; /* 10 December 2025, a Wednesday */
  it('months and days are named in the chosen language, or in the one the code asks for', () => {
    expect(formatText(day, 'dddd d mmmm yyyy')).toBe('Wednesday 10 December 2025');
    useTable('fr', {});
    expect(formatText(day, 'dddd d mmmm yyyy')).toBe('mercredi 10 décembre 2025');
    expect(formatText(day, '[$-409]ddd d mmm')).toBe('Wed 10 Dec');
    useTable('en', {});
    expect(formatText(day, '[$-40C]mmmm')).toBe('décembre');
  });
});

it('read aloud in the language of the text', () => {
  expect(['Привет, как дела', 'Привіт, як справи у тебе, їжак', 'این یک متن فارسی است که می‌خوانیم', 'یہ اردو میں ہے اور پڑھی جائے گی', 'هذا نص باللغة العربية', 'გამარჯობა', 'Բարև ձեզ', 'ආයුබෝවන්', 'ନମସ୍କାର', 'ሰላም', 'Hello'].map(spokenLang))
    .toEqual(['ru', 'uk', 'fa', 'ur', 'ar', 'ka', 'hy', 'si', 'or', 'am', null]);
});
