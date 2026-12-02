// The language menu at the top of the window, beside View and day/night: a wrong pick is one click from undone, from
// any screen, without finding Settings in a language one cannot read. The chip shows a globe and the language in its
// own name; the menu lists Automatic (with the language it picks now) and then each language named in itself, the
// chosen one ticked. It sets the same setting as Settings ▸ Language, and the two always agree.
import { state, refresh } from './state';
import { esc } from './dom';
import { icons } from '../ui/icons';
import { savePrefs } from '../ui/settings';
import { t, LANGS, setLang, pickLang, currentLang } from '../i18n/i18n';

const GLOBE = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3"/></svg>';
const nameOf = (c: string) => LANGS.find(([k]) => k === c)?.[1] ?? c;

/** The chip's face: the language shown now, in its own name (its two-letter code on a narrow window). */
export function langChip(app: HTMLElement) {
  const chip = app.querySelector<HTMLElement>('.langchip');
  if (!chip) return;
  const now = currentLang(), name = nameOf(now), label = `${t('Language')}: ${name}`;
  chip.innerHTML = `${GLOBE}<b lang="${now}" dir="auto">${esc(name)}</b><span class="lcode" aria-hidden="true">${now.toUpperCase()}</span><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
  chip.setAttribute('aria-label', label); chip.title = label;
}

/** Closes the menu, if open: its listeners go, and focus goes back to the chip when asked. */
export let closeLangMenu: ((refocus?: boolean) => void) | null = null;

export function toggleLangMenu(app: HTMLElement) {
  const menu = app.querySelector<HTMLElement>('.langmenu')!, chip = app.querySelector<HTMLElement>('.langchip')!;
  if (closeLangMenu) { closeLangMenu(); return; }
  const pref = state.prefs.lang ?? 'auto', auto = pickLang('auto');
  const item = (v: string, b: string, sub: string, lang?: string) =>
    `<button role="menuitemradio" tabindex="-1" aria-checked="${v === pref}" data-lang-pick="${v}"><span class="lm-text"><b${lang ? ` lang="${lang}" dir="auto"` : ''}>${esc(b)}</b>${sub ? `<span lang="${auto}" dir="auto">${esc(sub)}</span>` : ''}</span>${v === pref ? icons.check.replace('class="ico"', 'class="ico sm lm-tick"') : ''}</button>`;
  menu.setAttribute('aria-label', t('Language'));
  menu.innerHTML = item('auto', t('Automatic'), nameOf(auto)) + '<hr>' + LANGS.map(([c, n]) => item(c, n, '', c)).join('');
  menu.hidden = false; chip.setAttribute('aria-expanded', 'true');
  const items = () => [...menu.querySelectorAll<HTMLElement>('[data-lang-pick]')];
  const off = (e: Event) => { if (!(e.target as HTMLElement).closest('.langwrap')) closeLangMenu?.(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeLangMenu?.(true); return; }
    if (e.key === 'Tab') { closeLangMenu?.(); return; }
    const all = items(), at = all.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' ? (at + 1) % all.length : e.key === 'ArrowUp' ? (at - 1 + all.length) % all.length : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1;
    if (to >= 0) { e.preventDefault(); all[to]?.focus(); }
  };
  document.addEventListener('pointerdown', off, true);
  menu.addEventListener('keydown', key);
  closeLangMenu = (refocus = false) => {
    menu.hidden = true; chip.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', off, true); menu.removeEventListener('keydown', key);
    closeLangMenu = null;
    if (refocus) chip.focus();
  };
  (menu.querySelector<HTMLElement>('[aria-checked="true"]') ?? items()[0])?.focus();
}

/** A pick from the menu: saved like Settings ▸ Language, the new words loaded, then the shell relabels itself
 *  ('pdfbrick-lang') and the screen showing now is drawn again in the new language. Open files, their undo history
 *  and the Terminal stay as they were; nothing reloads. */
export async function chooseLangFromMenu(app: HTMLElement, v: string) {
  closeLangMenu?.(true);
  if (v === (state.prefs.lang ?? 'auto')) return;
  state.prefs = { ...state.prefs, lang: v }; savePrefs(state.prefs);
  await setLang(pickLang(v));
  document.dispatchEvent(new Event('pdfbrick-lang'));
  refresh('workspace');
  langChip(app);
}
