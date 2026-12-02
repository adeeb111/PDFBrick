// A tool's own page leaves out what it does not have (Undo, Ctrl+Z, new tabs, "save the file to keep it") in every
// language, not only in English: the messages reach it already translated.
import { describe, it, expect } from 'vitest';
import { forToolPage } from '../src/app/tool-page-words';
import type { Lang } from '../src/i18n/i18n';
import strings from '../src/i18n/strings.json';
import fr from '../src/i18n/fr.json';
import es from '../src/i18n/es.json';
import ar from '../src/i18n/ar.json';
import bn from '../src/i18n/bn.json';
import zh from '../src/i18n/zh.json';

type Entry = string | Record<string, string>;
const TABLES: Record<Exclude<Lang, 'en'>, Record<string, Entry>> = { fr, es, ar, bn, zh } as never;
const TAB: Record<Lang, RegExp> = { en: /new tab/, fr: /nouvel onglet/, es: /pestaña nueva/, ar: /علامة تبويب جديدة/, bn: /নতুন ট্যাবে/, zh: /新标签页/ };
const UNDO: Record<Lang, RegExp> = { en: /\bUndo\b/i, fr: /Annuler (?:l[ea]s?\b|rétablit|retire|fonctionne)/, es: /Deshacer\b/, ar: /تراجع/, bn: /আনডু/, zh: /撤消|撤销/ };

/** The tool messages that talk about Undo, Ctrl+Z or new tabs, as plain wordings (one per plural form's "other"). */
const messages = (strings as string[]).filter(k => /Ctrl\+Z|\b[Uu]ndo\b|new tab|file to keep it/.test(k) && /[.)]$/.test(k));
const say = (e: Entry | undefined, en: string) => typeof e === 'string' ? e : e?.other ?? en;
const english = (k: string) => k.includes('|') ? k.split('|')[1] : k;

describe('tool page messages in every language', () => {
  it('has messages to check', () => expect(messages.length).toBeGreaterThan(30));
  for (const lang of ['fr', 'es', 'ar', 'bn', 'zh'] as const) {
    it(`leaves out Undo, Ctrl+Z and new tabs in ${lang}`, () => {
      for (const k of messages) {
        const en = forToolPage(english(k), 'en');
        const got = forToolPage(say(TABLES[lang][k], english(k)), lang);
        expect(got, `${lang}: ${k}`).not.toMatch(/Ctrl\+Z/);
        if (!TAB.en.test(en)) expect(got, `${lang}: ${k}`).not.toMatch(TAB[lang]);
        if (!UNDO.en.test(en)) expect(got, `${lang}: ${k}`).not.toMatch(UNDO[lang]);
        /* what English keeps, the translation keeps too (it is not emptied by mistake) */
        if (en) expect(got, `${lang}: ${k}`).not.toBe('');
      }
    });
  }

  it('says a new copy is ready, the page way', () => {
    expect(forToolPage('{name} : copie réparée ouverte dans un nouvel onglet (3 pages).', 'fr')).toBe('{name} : copie réparée prête (3 pages).');
    expect(forToolPage('Livret créé. Il s\'est ouvert dans un nouvel onglet.', 'fr')).toBe('Livret créé.');
    expect(forToolPage('Filigrane ajouté. Annuler le retire.', 'fr')).toBe('Filigrane ajouté.');
    expect(forToolPage('Repair the open file? Choose Cancel to pick a damaged file that will not open instead.', 'en')).toContain('Cancel');
    expect(forToolPage('Réparer le fichier ouvert ? Choisissez Annuler pour choisir un fichier endommagé.', 'fr')).toContain('Annuler');
    expect(forToolPage('Folleto creado. Se abrió en una pestaña nueva.', 'es')).toBe('Folleto creado.');
    expect(forToolPage('{name}: فُتحت النسخة المُصلحة في علامة تبويب جديدة (3 صفحة).', 'ar')).toBe('{name}: النسخة المُصلحة جاهزة (3 صفحة).');
    expect(forToolPage('বুকলেট তৈরি হয়েছে। এটি নতুন ট্যাবে খুলেছে।', 'bn')).toBe('বুকলেট তৈরি হয়েছে।');
    expect(forToolPage('已删除第 1 页。按 Ctrl+Z 可恢复。', 'zh')).toBe('已删除第 1 页。');
    expect(forToolPage('小册子已生成。它已在新标签页中打开。', 'zh')).toBe('小册子已生成。');
  });
});
