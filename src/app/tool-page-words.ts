// A tool's own page on the website (solo.ts) has no Undo, no tabs and, on a phone, no Ctrl key: its result is offered
// with a Download button instead. The tools' messages are written for the app, so on that page the parts about Undo,
// Ctrl+Z and new tabs are left out (or said the page's way) rather than promising something the page does not have.
// The messages arrive already translated, so each language has its own words for Undo, a new tab and "save the file to
// keep it" (as its translations say them); Ctrl+Z is the same in every language.
import { t, currentLang, type Lang } from '../i18n/i18n';

/** True while a tool's own page is on screen. */
export const onToolPage = () => typeof document !== 'undefined' && !!document.body?.classList.contains('solo');

interface Words {
  /** a sentence, clause or bracket that mentions Undo */
  undo: RegExp;
  /** "This cannot be undone.": a warning that uses the same verb as Undo, and stays */
  final?: RegExp;
  /** a bracket that mentions a new tab */
  tab: RegExp;
  /** a sentence that is only "It opened as a new tab" (it starts that way) */
  tabSentence: RegExp;
  /** "opened as a new tab" said the page's way ("is ready") */
  ready: [RegExp, string | ((...m: string[]) => string)][];
  /** "Save the file to keep it" (the page offers a Download button instead) */
  keep: RegExp;
}

const WORDS: Record<Lang, Words> = {
  en: {
    undo: /\b[Uu]ndo\b/, tab: /new tab/, tabSentence: /^It opened as a new tab/,
    ready: [[/\bopened as a new tab\b/g, 'is ready']], keep: /^Save (?:each|the) file to keep it/,
  },
  fr: {
    /* "Annuler" is also the Cancel button: only its Undo uses ("Annuler le retire", "un seul Annuler", "Annulez la dernière") */
    undo: /\b[Aa]nnuler (?:l[ea]s?\b|la\b|rétablit|retire|réassemble|fonctionne|ou\b)|\b(?:un seul|le bouton) Annuler\b|\bAnnulez la dernière|\bAnnuler(?: partout|, rétablir| ?:)|[Hh]istorique d['’]annulation/,
    tab: /nouvel onglet/, tabSentence: /^(?:Il|Elle)s? s'est ouverte?s? dans un nouvel onglet/,
    ready: [
      [/s'est ouvert(e?)(s?) dans un nouvel onglet/g, (_m, e, s) => `est prêt${e}${s}`],
      [/ouvert(e?)(s?) dans un nouvel onglet/g, (_m, e, s) => `prêt${e}${s}`],
    ],
    keep: /^Enregistrez (?:le|chaque) fichier pour le conserver/,
  },
  es: {
    undo: /\b[Dd]eshacer\b|\bDeshaz\b/, final: /\bno se puede deshacer\b/,tab: /pestaña nueva/, tabSentence: /^Se abrió en una pestaña nueva/,
    ready: [
      [/se abrió en una pestaña nueva/gi, 'ya está disponible'],
      [/abiert([ao])(s?) en una pestaña nueva/g, (_m, a, s) => `list${a}${s}`],
    ],
    keep: /^Guarda (?:el|cada) archivo para conservarlo/,
  },
  ar: {
    undo: /تراجع/, final: /لا يمكن التراجع/,tab: /علامة تبويب جديدة/, tabSentence: /^فُتحت? في علامة تبويب جديدة/,
    ready: [
      [/فُتحت (\S+(?: \S+)*?) في علامة تبويب جديدة/g, (_m, what) => `${what} جاهزة`],
      [/\s*و?فُتحت? في علامة تبويب جديدة/g, ''],
    ],
    keep: /^احفظ (?:الملف|كل ملف) للاحتفاظ/,
  },
  bn: {
    undo: /আনডু|আগের অবস্থায়/, tab: /নতুন ট্যাবে/, tabSentence: /^এটি .*নতুন ট্যাবে খুলেছে/,
    ready: [[/নতুন ট্যাবে (?:খোলা হয়েছে|খুলেছে)/g, 'তৈরি']],
    keep: /^রাখতে (?:ফাইলটি|প্রতিটি ফাইল) সংরক্ষণ করুন/,
  },
  zh: {
    undo: /撤消|撤销/, final: /无法撤[消销]/,tab: /新标签页/, tabSentence: /^它已在.*新标签页中打开/,
    ready: [[/已在新标签页中打开/g, '已就绪']],
    keep: /^请?保存(?:每个)?文件/,
  },
};

/** A message as the tool page says it (empty when all of it was about Undo or tabs). */
export function forToolPage(msg: string, lang: Lang = currentLang()): string {
  if (!msg) return msg;
  const w = WORDS[lang] ?? WORDS.en, ctrlZ = /Ctrl\+Z/;
  const about = (s: string) => ctrlZ.test(s) || (w.undo.test(s) && !w.final?.test(s));
  let out = msg
    // "(Ctrl+Z undoes it until you close the file)", "(also open as a new tab)", in round or full-width brackets
    .replace(/\s*[(（][^)）]*[)）]/g, m => about(m) || w.tab.test(m) ? '' : m)
    // "Fill in the form fills them; undo takes them away."
    .replace(/\s*[;؛；][^;؛；.。।?!？！]*/g, m => about(m) ? '' : m);
  // sentences end in . ? ! followed by a space, or in a Chinese full stop (no space after it)
  const sentences = out.split(/(?<=[.?!।؟])\s+|(?<=[。？！])/)
    .filter(s => s && !about(s) && !w.tabSentence.test(s) && !w.keep.test(s))
    .map(s => w.ready.reduce((acc, [re, to]) => acc.replace(re, to as string), s));
  out = sentences.reduce((acc, s) => !acc ? s : /[。？！]$/.test(acc) ? acc + s : `${acc} ${s}`, '');
  return out.trim();
}

/** Words written for a keyboard, said for a phone, which has no Ctrl key: Ctrl+Z becomes the Undo button, in the
 *  chosen language. The key name is the same in every language, so it is what is matched, not the words around it. */
export function forPhone(text: string): string {
  const button = t('the Undo button');
  const cap = button.charAt(0).toLocaleUpperCase(currentLang()) + button.slice(1);
  return text.replace(/(^|[.?!:]\s+)?Ctrl\+Z/g, (_m, start: string | undefined) => start !== undefined ? start + cap : button);
}
