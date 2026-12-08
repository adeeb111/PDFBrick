// Languages (issue #4): the list of English strings is current, each translation covers it exactly and keeps every
// {placeholder}, and t() / tn() fall back to English and pick plural forms.
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { collect, OUT } from '../scripts/i18n-strings.mjs';
import { t, tn, useTable, dateTime, timeOfDay } from '../src/i18n/i18n';

const ROOT = join(__dirname, '..');
const strings: string[] = JSON.parse(readFileSync(join(ROOT, OUT), 'utf8'));

describe('strings.json', () => {
  it('has one form in each plural slot, not two joined by a bar', () => {
    for (const l of ['fr', 'es', 'ar', 'bn', 'zh']) {
      const d = JSON.parse(readFileSync(`src/i18n/${l}.json`, 'utf8')) as Record<string, string | Record<string, string>>;
      expect(Object.entries(d).filter(([, v]) => typeof v === 'object' && Object.values(v).some(x => x.includes('|'))).map(([k]) => k), l).toEqual([]);
    }
  });
  it('is current (run npm run i18n after changing text given to t() or tn())', () => {
    const now = collect(ROOT);
    expect(now.strings).toEqual(strings);
    expect(now.dynamic, 'texts put together at run time stay English: give t() a whole text with {holes}').toBeLessThanOrEqual(6);
  }, 60_000); /* reads every source file with the TypeScript parser */
  it('is sorted and has no duplicates', () => {
    expect([...new Set(strings)].sort()).toEqual(strings);
  });
});

const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();
type Entry = string | Record<string, string>;

for (const code of ['fr', 'es', 'ar', 'bn', 'zh']) {
  const file = join(ROOT, 'src', 'i18n', `${code}.json`);
  describe(`${code}.json`, () => {
    const table: Record<string, Entry> = JSON.parse(readFileSync(file, 'utf8'));
    it('has an entry for every English string', () => {
      expect(strings.filter(s => !(s in table))).toEqual([]);
    });
    it('has no entries that are not in strings.json', () => {
      const known = new Set(strings);
      expect(Object.keys(table).filter(k => !known.has(k))).toEqual([]);
    });
    it('gives a count message its plural forms, never one string with both (tester Q)', () => {
      expect(Object.entries(table).filter(([en, tr]) => en.includes('|') && typeof tr === 'string').map(([en]) => en)).toEqual([]);
    });
    it('keeps every {placeholder} of the English', () => {
      const bad: string[] = [];
      for (const [en, tr] of Object.entries(table)) {
        // a plural pair "one|other": each form keeps the other form's places ({n} may be left out where a language
        // words a single item without the number, as "one page")
        const want = holes(en.includes('|') ? en.split('|')[1] : en).filter(h => h !== '{n}' || !en.includes('|'));
        for (const form of typeof tr === 'string' ? [tr] : Object.values(tr)) if (want.some(h => !form.includes(h))) bad.push(en);
      }
      expect(bad).toEqual([]);
    });
  });
}

describe('t() and tn()', () => {
  afterEach(() => useTable('en', {}));
  it('falls back to English and fills {vars}', () => {
    useTable('fr', { 'Open a file': 'Ouvrir un fichier' });
    expect(t('Open a file')).toBe('Ouvrir un fichier');
    expect(t('Close {name}', { name: 'a.pdf' })).toBe('Close a.pdf');
    expect(t('Page {page} of {pages}', { page: 2 })).toBe('Page 2 of {pages}');
  });
  it('fills {vars} in a translation', () => {
    useTable('fr', { 'Close {name}': 'Fermer {name}' });
    expect(t('Close {name}', { name: 'a.pdf' })).toBe('Fermer a.pdf');
  });
  it('picks English plural forms when there is no translation', () => {
    expect(tn(1, '{n} page', '{n} pages')).toBe('1 page');
    expect(tn(3, '{n} page', '{n} pages')).toBe('3 pages');
  });
  it("picks each language's own plural forms", () => {
    useTable('fr', { '{n} page|{n} pages': { one: '{n} page', other: '{n} pages' } });
    /* French counts 0 as one */
    expect(tn(0, '{n} page', '{n} pages')).toBe('0 page');
    useTable('ar', { '{n} page|{n} pages': { zero: 'لا صفحات', one: 'صفحة واحدة', two: 'صفحتان', few: '{n} صفحات', many: '{n} صفحة', other: '{n} صفحة*' } });
    expect(tn(0, '{n} page', '{n} pages')).toBe('لا صفحات');
    expect(tn(2, '{n} page', '{n} pages')).toBe('صفحتان');
    expect(tn(5, '{n} page', '{n} pages')).toBe('5 صفحات');
    expect(tn(11, '{n} page', '{n} pages')).toBe('11 صفحة');
    expect(tn(100, '{n} page', '{n} pages')).toBe('100 صفحة*');
  });
  it('uses other when a form is missing, and a single wording for every count', () => {
    useTable('zh', { '{n} page|{n} pages': '{n} 页' });
    expect(tn(1, '{n} page', '{n} pages')).toBe('1 页');
    useTable('es', { '{n} page|{n} pages': { other: '{n} páginas' } });
    expect(tn(1, '{n} page', '{n} pages')).toBe('1 páginas');
  });
});

describe('dateTime', () => {
  afterEach(() => useTable('en', {}));
  const at = new Date(2026, 11, 2, 17, 34);
  it('names the part of the day in Bengali instead of a Latin PM', () => {
    useTable('bn', {});
    for (const s of [dateTime(at), timeOfDay(at), dateTime(at, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })]) {
      expect(s).not.toMatch(/[AP]M/);
      expect(s).toContain('৫:৩৪');
    }
  });
  it('keeps each other language\'s own clock', () => {
    useTable('fr', {});
    expect(dateTime(at)).toContain('17:34');
  });
});
