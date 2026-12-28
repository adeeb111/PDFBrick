// The words of the app without its language files: t(), tn() and how dates and numbers are written, for code that also
// runs where there is no window (kit/). The language's table is put in by useTable(): the app does it when a language is
// chosen (i18n.ts), any other host may give a table of its own, and without one everything is in English.

export type Lang = 'en' | 'fr' | 'es' | 'ar' | 'bn' | 'zh';
/** The languages, each named in itself (as people look for their own). The Chinese is Simplified, and says so, so a
 *  reader of Traditional Chinese knows what they are picking. */
export const LANGS: [Lang, string][] = [['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['ar', 'العربية'], ['bn', 'বাংলা'], ['zh', '简体中文']];
export const RTL = new Set<Lang>(['ar']);

/** A translation: one wording, or one per plural form (Intl.PluralRules: zero, one, two, few, many, other). */
export type Entry = string | Partial<Record<Intl.LDMLPluralRule, string>>;
export interface Words { lang: Lang; table: Record<string, Entry> }
let lang: Lang = 'en';
let table: Record<string, Entry> = {};
let plural = new Intl.PluralRules('en');

export const currentLang = () => lang;

/* (a host of the kit may give any language: Hebrew, Persian and Urdu are read from the right too, whatever the region) */
const fromRight = () => RTL.has(lang) || /^(?:ar|he|iw|fa|ur|ps|sd|ug|yi|dv|ckb)(?:-|$)/i.test(lang);

/** The locale for dates and numbers shown to the person: the chosen language, in the PC's own variety of it when the
 *  PC uses that language (English on a British or Canadian PC keeps that PC's date order), so a date inside
 *  a translated sentence is never in the PC's other language. Arabic with the digits its texts here use (1, 2, 3):
 *  Egypt's data, for one, would write other digits beside them. */
export function locale(): string {
  const pc = typeof navigator !== 'undefined' ? navigator.language : '';
  /* (the Chinese here is Simplified: a PC in Taiwan or Hong Kong would write its numbers and dates in the other script) */
  const l = lang === 'zh' && /-(hant|tw|hk|mo)\b/i.test(pc) ? 'zh-Hans' : pc && pc.toLowerCase().split('-')[0] === lang ? pc : lang;
  return lang === 'ar' && !l.includes('-u-') ? `${l}-u-nu-latn` : l;
}

/** A date and/or time in the chosen language. Bengali's locale data writes the 12-hour clock with a Latin "PM"
 *  ("৫:৩৪ PM"), so in Bengali the part of the day is named in Bengali instead ("৫:৩৪ বিকাল"). Styles are spelled out
 *  as fields there, because the part of the day cannot be combined with dateStyle/timeStyle. */
export function dateTime(at: number | Date, o: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }): string {
  const d = typeof at === 'number' ? new Date(at) : at;
  if (lang !== 'bn') return d.toLocaleString(locale(), o);
  const { dateStyle, timeStyle, ...rest } = o;
  const f: Intl.DateTimeFormatOptions = { ...rest };
  if (dateStyle) Object.assign(f, dateStyle === 'short' ? { day: 'numeric', month: 'numeric', year: '2-digit' } : { day: 'numeric', month: dateStyle === 'medium' ? 'short' : 'long', year: 'numeric' });
  if (timeStyle) Object.assign(f, { hour: 'numeric', minute: '2-digit' }, timeStyle === 'short' ? {} : { second: '2-digit' });
  if (f.hour && !f.hourCycle && f.hour12 !== false) { f.hour = 'numeric'; f.dayPeriod = 'short'; }
  return new Intl.DateTimeFormat(locale(), f).format(d);
}

/** A time of day in the chosen language (hours, minutes and seconds unless other fields are given). */
export const timeOfDay = (at: number | Date, o: Intl.DateTimeFormatOptions = { timeStyle: 'medium' }) => dateTime(at, o);

/** Puts a language and its table in place. */
export function useTable(l: Lang, t: Record<string, Entry>) { lang = l; table = t; plural = new Intl.PluralRules(l); }

/** Does one thing (not one that waits) in another language's words, then goes on in the ones there were. */
export function inWords<T>(w: Words | undefined, f: () => T): T { if (!w) return f(); const was = [lang, table] as const; try { useTable(w.lang, w.table); return f(); } finally { useTable(...was); } }
/** The chosen language with its words for these sentences only, to hand to the kit's worker. */
export const wordsOf = (english: readonly string[]): Words => ({ lang, table: Object.fromEntries(english.flatMap(k => (table[k] === undefined ? [] : [[k, table[k]]]))) });

/** A value put into a sentence (a file name, a person's name, an address) in a right-to-left language is wrapped in
 *  first-strong isolates (U+2068 ... U+2069): a Latin file name inside an Arabic sentence then keeps its own order, and
 *  its dots, brackets and numbers stay with it instead of moving to the sentence's ends. Numbers are left as they are
 *  (a count reads the same either way), and nothing changes in a left-to-right language. */
const iso = (v: string | number) => typeof v === 'string' && v && fromRight() ? `⁨${v}⁩` : String(v);
const fill = (s: string, vars?: Record<string, string | number>) => vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? iso(vars[k]) : m)) : s;

/** English shown in a right-to-left language (no translation yet) is wrapped in Unicode isolates (left-to-right
 *  isolate ... pop isolate): without them an Arabic page lays the English out right to left and puts its full stop or
 *  question mark on the wrong side ("?Welcome. What do you mostly do"). The marks are invisible, and work in text,
 *  titles, placeholders and toasts alike, wherever the text ends up. Text with right-to-left letters or isolates in it
 *  is never wrapped: it is a translation, or already wrapped, given to t() a second time (ask() and askForm() look up
 *  the text they are given, which callers may have looked up already). */
const RTL_TEXT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u2066-\u2069]/;
/* decided on the English as written, before values go in: a value's own isolates do not count */
const fellBack = (english: string, s: string) => fromRight() && !RTL_TEXT.test(english) ? `\u2066${s}\u2069` : s;

/** Text from t() or tn() without the invisible direction marks put around values for display: for text that is kept
 *  as data (a file's or a database's name, words put on a drawing), so the marks never reach a file, a store, or a
 *  name compared later. */
export const plain = (s: string) => s.replace(/[\u2066-\u2069]/g, '');

/** The chosen language's words for this English text; {name} places are filled from vars. */
export function t(english: string, vars?: Record<string, string | number>): string {
  const e = table[english];
  const got = typeof e === 'string' && e ? e : typeof e === 'object' && e?.other ? e.other : undefined;
  return got !== undefined ? fill(got, vars) : fellBack(english, fill(english, vars));
}

/** A count with its words: tn(n, '{n} page', '{n} pages'). Each language has its own plural forms (Arabic six, French
 *  counts 0 as one); the English pair is the key, written "{n} page|{n} pages". */
export function tn(n: number, one: string, other: string, vars?: Record<string, string | number>): string {
  const e = table[`${one}|${other}`], all = { n, ...vars };
  if (e && typeof e === 'object') { const f = e[plural.select(n)] ?? e.other; if (f) return fill(f, all); }
  if (typeof e === 'string' && e) return fill(e, all);
  const en = n === 1 ? one : other;
  return fellBack(en, fill(en, all));
}
