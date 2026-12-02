// The language picked for 'auto' (PT-518, UI-025) and English shown inside Arabic (PT-437, UI-024).
import { describe, it, expect, afterEach } from 'vitest';
import { pickLang, t, tn, useTable, locale } from '../src/i18n/i18n';

const pcSetTo = (langs: string[]) => Object.defineProperty(navigator, 'languages', { value: langs, configurable: true });

describe('pickLang', () => {
  it('gives Simplified Chinese only to a PC set to Simplified Chinese', () => {
    for (const l of ['zh-CN', 'zh-SG', 'zh-Hans', 'zh-Hans-HK', 'zh']) { pcSetTo([l]); expect(pickLang('auto'), l).toBe('zh'); }
  });
  it('gives a PC set to Traditional Chinese its next language, else English', () => {
    for (const l of ['zh-TW', 'zh-HK', 'zh-MO', 'zh-Hant', 'zh-Hant-TW']) { pcSetTo([l]); expect(pickLang('auto'), l).toBe('en'); }
    pcSetTo(['zh-HK', 'fr-CA']); expect(pickLang('auto')).toBe('fr');
  });
  it('keeps the person\'s own choice of Chinese', () => {
    pcSetTo(['zh-TW']); expect(pickLang('zh')).toBe('zh');
  });
  it('still follows other languages by their first part', () => {
    pcSetTo(['ar-SA']); expect(pickLang('auto')).toBe('ar');
    pcSetTo(['de-DE', 'es-MX']); expect(pickLang('auto')).toBe('es');
    pcSetTo(['de-DE']); expect(pickLang('auto')).toBe('en');
  });
});

describe('English shown in a right-to-left language', () => {
  afterEach(() => useTable('en', {}));
  it('is isolated left to right so its full stop stays at its end', () => {
    useTable('ar', {});
    expect(t('Welcome. What do you mostly do?')).toBe('\u2066Welcome. What do you mostly do?\u2069');
    expect(tn(2, '{n} page', '{n} pages')).toBe('\u20662 pages\u2069');
  });
  it('leaves translations and left-to-right languages alone', () => {
    useTable('ar', { 'Open a file': 'افتح ملفا' });
    expect(t('Open a file')).toBe('افتح ملفا');
    useTable('fr', {});
    expect(t('Open a file')).toBe('Open a file');
  });
  it('is not wrapped twice, nor wraps a translation looked up again', () => {
    useTable('ar', { 'Open a file': 'افتح ملفا' });
    expect(t(t('Open a file'))).toBe(t('Open a file'));
    expect(t(t('Close'))).toBe(t('Close'));
  });
});

describe('values put into a sentence', () => {
  afterEach(() => useTable('en', {}));
  it('are isolated in a right-to-left language, so a Latin file name keeps its order in an Arabic sentence', () => {
    useTable('ar', { '{name} could not be read.': 'تعذرت قراءة {name}.', '{n} file|{n} files': { other: '{n} ملفات في {where}' } });
    expect(t('{name} could not be read.', { name: 'report (2).pdf' })).toBe('تعذرت قراءة \u2068report (2).pdf\u2069.');
    /* numbers are left as they are */
    expect(tn(3, '{n} file', '{n} files', { where: 'C:\\Docs' })).toBe('3 ملفات في \u2068C:\\Docs\u2069');
    /* English still shown is isolated as a whole, with its value isolated inside */
    expect(t('Close {name}', { name: 'a.pdf' })).toBe('\u2066Close \u2068a.pdf\u2069\u2069');
    /* an empty value adds nothing */
    expect(t('{name} could not be read.', { name: '' })).toBe('تعذرت قراءة .');
  });
  it('are left alone in a left-to-right language', () => {
    useTable('fr', { '{name} could not be read.': '{name} n’a pas pu être lu.' });
    expect(t('{name} could not be read.', { name: 'report.pdf' })).toBe('report.pdf n’a pas pu être lu.');
    useTable('en', {});
    expect(t('Close {name}', { name: 'a.pdf' })).toBe('Close a.pdf');
  });
});

describe('locale for dates (PT-332, UI-021)', () => {
  afterEach(() => useTable('en', {}));
  it('is the chosen language, in the PC variety of it when they match', () => {
    Object.defineProperty(navigator, 'language', { value: 'en-GB', configurable: true });
    useTable('en', {}); expect(locale()).toBe('en-GB');
    useTable('fr', {}); expect(locale()).toBe('fr');
    const when = new Date(Date.UTC(2026, 11, 1, 15, 30)).toLocaleDateString(locale(), { month: 'long', timeZone: 'UTC' });
    expect(when).toBe('décembre');
  });
});
