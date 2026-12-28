// PDFBrick in other languages. Text is looked up by its English wording: t('Open a file') gives the chosen language's
// words for it, or the English when there are none yet, so nothing ever shows blank. Each language is a JSON file
// (src/i18n/<code>.json, English -> translation), loaded only when chosen. `npm run i18n` lists every English string
// the app passes through t() (src/i18n/strings.json); tests/i18n.test.ts fails when a language misses one.
// Command names, flags and pdfbrick.exe options are never translated: a script must work on every PC.

import { LANGS, RTL, useTable, type Entry, type Lang } from './say';
export * from './say';

const files = import.meta.glob<{ default: Record<string, Entry> }>('./*.json');

/** The PC's language as one of ours, or undefined. Chinese is only Simplified (zh-CN, zh-SG, zh-Hans…): a PC set to
 *  Traditional Chinese (zh-TW, zh-HK, zh-MO, zh-Hant…) is not given it on its own, because Simplified is a different
 *  script, not just a spelling; it falls to the PC's next language, else English. Whoever wants the Simplified
 *  translation anyway picks it in Settings (pref 'zh'), and that choice is always kept. */
function fromPc(tag: string): Lang | undefined {
  const parts = tag.toLowerCase().split('-'), base = parts[0];
  if (base === 'zh' && (parts.includes('hant') || (!parts.includes('hans') && parts.some(p => p === 'tw' || p === 'hk' || p === 'mo')))) return undefined;
  return LANGS.some(([c]) => c === base) ? base as Lang : undefined;
}

/** The language to use for a setting: 'auto' follows Windows (the browser's language), else English. */
export function pickLang(pref: string | undefined): Lang {
  if (pref && pref !== 'auto' && LANGS.some(([c]) => c === pref)) return pref as Lang;
  const want = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [];
  for (const l of want) { const got = l ? fromPc(l) : undefined; if (got) return got; }
  return 'en';
}

/** Loads a language and sets the page's language and direction (Arabic reads right to left). */
export async function setLang(l: Lang) {
  let next: Record<string, Entry> = {};
  if (l !== 'en') {
    const load = files[`./${l}.json`];
    try { if (load) next = (await load()).default; } catch { /* a language file that cannot load: English, not a broken app */ }
  }
  useTable(l, next);
  if (typeof document !== 'undefined') { document.documentElement.lang = l; document.documentElement.dir = RTL.has(l) ? 'rtl' : 'ltr'; }
}

/** One language's plain wordings, whatever language the app is in (a shop's poster is in its customers' language). */
export async function wordsIn(l: Lang): Promise<(s: string) => string> {
  const load = l === 'en' ? undefined : files[`./${l}.json`]; let w: Record<string, Entry> = {}; try { if (load) w = (await load()).default; } catch { /* English */ }
  return s => { const e = w[s]; return typeof e === 'string' ? e : s; };
}
