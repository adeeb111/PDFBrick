// PDFBrick in other languages. Text is looked up by its English wording: t('Open a file') gives the chosen language's
// words for it, or the English when there are none yet, so nothing ever shows blank. Each language is a JSON file
// (src/i18n/<code>.json, English -> translation), loaded only when chosen. `npm run i18n` lists every English string
// the app passes through t() (src/i18n/strings.json); tests/i18n.test.ts fails when a language misses one.
// Command names, flags and pdfbrick.exe options are never translated: a script must work on every PC.

export type Lang = 'en' | 'fr' | 'es' | 'ar' | 'bn' | 'zh';
/** The languages, each named in itself (as people look for their own). */
export const LANGS: [Lang, string][] = [['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['ar', 'العربية'], ['bn', 'বাংলা'], ['zh', '中文']];
const RTL = new Set<Lang>(['ar']);

/** A translation: one wording, or one per plural form (Intl.PluralRules: zero, one, two, few, many, other). */
export type Entry = string | Partial<Record<Intl.LDMLPluralRule, string>>;
let lang: Lang = 'en';
let table: Record<string, Entry> = {};
let plural = new Intl.PluralRules('en');

const files = import.meta.glob<{ default: Record<string, Entry> }>('./*.json');

/** The language to use for a setting: 'auto' follows Windows (the browser's language), else English. */
export function pickLang(pref: string | undefined): Lang {
  if (pref && pref !== 'auto' && LANGS.some(([c]) => c === pref)) return pref as Lang;
  const want = (typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : []).map(l => l.toLowerCase().split('-')[0]);
  return (want.find(w => LANGS.some(([c]) => c === w)) as Lang | undefined) ?? 'en';
}

/** Loads a language and sets the page's language and direction (Arabic reads right to left). */
export async function setLang(l: Lang) {
  let next: Record<string, Entry> = {};
  if (l !== 'en') {
    const load = files[`./${l}.json`];
    try { if (load) next = (await load()).default; } catch { /* a language file that cannot load: English, not a broken app */ }
  }
  lang = l; table = next; plural = new Intl.PluralRules(l);
  if (typeof document !== 'undefined') { document.documentElement.lang = l; document.documentElement.dir = RTL.has(l) ? 'rtl' : 'ltr'; }
}

export const currentLang = () => lang;

/** For tests: a language with a table given inline, without loading its file. */
export function useTable(l: Lang, t: Record<string, Entry>) { lang = l; table = t; plural = new Intl.PluralRules(l); }

const fill = (s: string, vars?: Record<string, string | number>) => vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;

/** The chosen language's words for this English text; {name} places are filled from vars. */
export function t(english: string, vars?: Record<string, string | number>): string {
  const e = table[english];
  return fill(typeof e === 'string' && e ? e : typeof e === 'object' && e?.other ? e.other : english, vars);
}

/** A count with its words: tn(n, '{n} page', '{n} pages'). Each language has its own plural forms (Arabic six, French
 *  counts 0 as one); the English pair is the key, written "{n} page|{n} pages". */
export function tn(n: number, one: string, other: string, vars?: Record<string, string | number>): string {
  const e = table[`${one}|${other}`], all = { n, ...vars };
  if (e && typeof e === 'object') { const f = e[plural.select(n)] ?? e.other; if (f) return fill(f, all); }
  if (typeof e === 'string' && e) return fill(e, all);
  return fill(n === 1 ? one : other, all);
}
