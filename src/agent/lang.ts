// Ask in your language. Ask speaks English; it can read your files in any script, but understanding a language needs
// more than its letters. So Ask's own words are one file anyone can translate: Ask writes it to a folder on this PC
// (Documents\PDFBrick\Ask languages), you (or any AI tool) translate it and save it there, and Ask speaks it from then
// on. A translated line keeps its {addr} and {v} places, or Ask keeps the English for that line: a translation cannot
// break an answer. Facts, numbers and quotes from your files are never translated: they stay as the files have them.
import { SAY } from './talk';
import { MOMENT_LINES } from './voice';

/** Ask's own fixed words (the replies said whole; lines with a {v} or {addr} keep them). */
const ASK_WORDS = [
  'Hi. Ask me about your files, or tell me what to do with them.', 'I couldn\'t find that in your files.',
  'No folders are indexed yet. Add the folders with your files, then ask again.', 'No file in your indexed folders fits that.',
  'Checking your folders for new or changed files. Unchanged ones are skipped, so it is quick. Ask away in the meantime.',
  'Got it. Facts only from now on. Say "you can talk again" to change it.', 'Good to be back. Small talk is on again.',
  'Done, I\'ve forgotten that.', 'I didn\'t have that, so there\'s nothing to forget.',
];

export interface Pack { code: string; language: string; lines: Record<string, string> }
const KEY = 'pdfbrick.ask.lang';
let packs = new Map<string, Pack>(), current = (() => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } })();

/** Every English line Ask says, once each. */
export function englishLines(): string[] {
  return [...new Set([...ASK_WORDS, ...Object.values(SAY).flat(), ...Object.values(MOMENT_LINES).flat()])];
}
/** The file to translate: what it is, how to translate it, and every line (English = English, to be replaced). */
export function template(): string {
  return JSON.stringify({
    language: 'English', code: 'en',
    how: 'Translate every value (the text after the colon) into your language, and set "language" (its name) and "code" (its two letters, such as bn, ar, fr). Keep {addr} and {v} exactly as they are. Save the file in this folder under a new name, such as bn.json.',
    lines: Object.fromEntries(englishLines().map(l => [l, l])),
  }, null, 2);
}

const places = (s: string) => (s.match(/\{(addr|v)\}/g) ?? []).sort().join(',');
/** A translation read and checked: a line is used only when it keeps the same {addr} and {v} places, is not empty and
 *  is not far longer than the English; any other line stays English. Null when the file is not a translation. */
export function readPack(name: string, text: string): Pack | null {
  let j: { language?: unknown; code?: unknown; lines?: unknown };
  try { j = JSON.parse(text); } catch { return null; }
  const code = String(j.code || name.replace(/\.json$/i, '')).toLowerCase().trim();
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(code) || code === 'en' || !j.lines || typeof j.lines !== 'object') return null;
  const lines: Record<string, string> = {};
  for (const [en, tr] of Object.entries(j.lines as Record<string, unknown>)) {
    if (typeof tr !== 'string' || !tr.trim() || tr === en || tr.length > en.length * 4 + 40) continue;
    if (places(en) !== places(tr) || /<[a-z/!]/i.test(tr)) continue;
    lines[en] = tr.trim();
  }
  return Object.keys(lines).length ? { code, language: String(j.language || code), lines } : null;
}

/** The translations in the folder, read again (the desktop app writes the English file there each time). */
export async function loadPacks(read: (template: string) => Promise<{ dir: string; files: [string, string][] }>): Promise<{ dir: string; packs: Pack[] }> {
  const { dir, files } = await read(template());
  packs = new Map(files.map(([n, t]) => readPack(n, t)).filter((p): p is Pack => !!p).map(p => [p.code, p]));
  read_ = true;
  return { dir, packs: [...packs.values()] };
}
let read_ = false;
/** True once the folder has been read this session. */
export const packsRead = () => read_;

/** Ask's language now ('' is English). */
export const language = () => (packs.has(current) ? current : '');
export function setLanguage(code: string) { current = code; try { localStorage.setItem(KEY, code); } catch { /* for this session */ } }
/** A line of Ask's in its language now: the translation when there is one, else the English. */
export const tr = (en: string) => packs.get(language())?.lines[en] ?? en;
/** The name of a language Ask has. */
export const nameOf = (code: string) => packs.get(code)?.language ?? code;
export const has = (code: string) => packs.has(code);

/* the language of a message, by its letters: only the scripts that say which language they are */
const SCRIPTS: [RegExp, string, string][] = [
  [/[ঀ-৿]/u, 'bn', 'বাংলা'], [/[؀-ۿ]/u, 'ar', 'العربية'], [/[ऀ-ॿ]/u, 'hi', 'हिन्दी'],
  [/[぀-ヿ]/u, 'ja', '日本語'], [/[가-힯]/u, 'ko', '한국어'], [/[一-鿿]/u, 'zh', '中文'],
  [/[Ѐ-ӿ]/u, 'ru', 'русский'], [/[֐-׿]/u, 'he', 'עברית'], [/[฀-๿]/u, 'th', 'ไทย'],
  [/[஀-௿]/u, 'ta', 'தமிழ்'], [/[Ͱ-Ͽ]/u, 'el', 'Ελληνικά'], [/[਀-੿]/u, 'pa', 'ਪੰਜਾਬੀ'],
];
/** The language a message is written in, when its letters say so (most of its letters in that script). */
export function scriptOf(text: string): { code: string; name: string } | null {
  const letters = [...text].filter(c => /\p{L}/u.test(c));
  if (letters.length < 3) return null;
  for (const [re, code, name] of SCRIPTS) if (letters.filter(c => re.test(c)).length / letters.length >= 0.5) return { code, name };
  return null;
}

/** Words that open or fill a question in French, Spanish and German, and are not English ones. */
const OTHER = new Set(('quel quelle quels quelles combien quand comment qui est où pourquoi le les des une du au aux dans pour avec sur ce cette mon ma mes il elle nous vous je montant ' +
  'cuánto cuanto cuánta cuándo cuando cuál cual cuáles quién quien dónde donde cómo como qué que por el los las una del en con para es este esta mi su yo ' +
  'wie was wer wann wo warum welche welcher der das ist und für mit ein eine ich').split(' '));
const ENGLISH = /\b(the|what|when|who|how|where|which|is|are|does|do|my|this|of|and|to|for|a|in)\b/gi;
/** True when a message is plainly in another language than English (its letters, or two of its small words). */
export function notEnglish(text: string): boolean {
  if (scriptOf(text) || /[¿¡]/.test(text)) return true;
  const ws = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  return ws.filter(w => OTHER.has(w)).length >= 2 && ws.filter(w => OTHER.has(w)).length > (text.match(ENGLISH) ?? []).length;
}
