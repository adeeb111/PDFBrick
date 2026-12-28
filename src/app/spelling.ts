// Spelling on Linux: the web view there checks nothing until it is told the language, one for the whole window, and only when
// the system has a dictionary for it (src-tauri/src/pageview.rs). On Windows each text is checked in its own by itself.
import { onLinux } from '../core/system';
import { currentLang } from '../i18n/i18n';
import { isTauri } from './native';

let now = '', known: Promise<boolean> = Promise.resolve(true);
/** Checks in this language from now on; false when this computer has no dictionary for it, so nothing is underlined. */
export function spellIn(lang: string): Promise<boolean> {
  if (!onLinux() || !isTauri()) return Promise.resolve(true);
  if (lang !== now) { now = lang; known = import('@tauri-apps/api/core').then(m => m.invoke<boolean>('spell_in', { lang })).catch(() => false).then(is => { if (!is && now === lang) now = ''; /* (asked again: it may be installed by then) */ return is; }); }
  return known;
}

let following = false;
/** The text being written in gives the language (a document or slide its own, anything else the app's). */
export function followSpelling() {
  if (following || !onLinux()) return; following = true;
  document.addEventListener('focusin', e => {
    const el = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[spellcheck="true"]');
    if (el) void spellIn(el.closest<HTMLElement>('[lang]:not(html)')?.lang || currentLang());
  });
}
/** Debian's package with a language's dictionary. */
export const spellPackage = (lang: string) => ({ en: 'hunspell-en-us', de: 'hunspell-de-de', pt: 'hunspell-pt-br' } as Record<string, string>)[lang] ?? `hunspell-${lang}`;
