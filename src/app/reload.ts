// The desktop app's reload keys. F5, Ctrl+F5, Ctrl+R and Ctrl+Shift+R reload the web view there, and no "Leave site?"
// warning can show (shell.ts). Crash copies bring open PDFs, Draw, Write and Slides work and Sheets workbooks back,
// but a Web Studio page is held only in memory, and a copy can be some seconds behind, so with anything unsaved PDFBrick asks before a reload (R5C-02).
import { ask } from './form';
import { t } from '../i18n/i18n';

/** True for a key press that reloads the web view. On a layout without Latin letters (Arabic, Russian) Ctrl+R still
 *  reloads but e.key is that layout's letter, so the key's place (code KeyR) counts there; on a Latin layout the letter
 *  does (on Dvorak the R place types P, and Ctrl+P prints). */
export const isReloadKey = (e: KeyboardEvent) => !e.altKey && (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'r' || (e.code === 'KeyR' && !/^[a-z]$/i.test(e.key)))));

/** F5 with a deck open starts the slideshow, as in PowerPoint (owner): from the first slide, Shift+F5 from `current`,
 *  the slide shown. The page it starts from, or null for any other key. The shell takes the key before the reload guard,
 *  so a deck's F5 never reloads; in any other file F5 reloads as before. */
export const slideshowFrom = (e: KeyboardEvent, current: number): number | null => (e.key === 'F5' && !e.ctrlKey && !e.metaKey && !e.altKey ? (e.shiftKey ? current : 0) : null);

/** Asks before a reload while `unsaved` names anything. `reload` is the page's own reload (tests pass their own). */
export function guardReload(unsaved: () => string[], reload: () => void = () => location.reload()) {
  let asking = false;
  addEventListener('keydown', e => {
    /* (a key a view already used for itself is not a reload) */
    if (e.defaultPrevented || !isReloadKey(e)) return;
    const names = unsaved();
    if (!names.length) return;
    e.preventDefault();
    /* (a second press, or the key held down, while the question is open adds nothing) */
    if (asking) return;
    asking = true;
    const shown = names.length > 3 ? t('{names} and {n} more', { names: names.slice(0, 3).join(', '), n: names.length - 3 }) : names.join(', ');
    void ask(t('Reload PDFBrick? Unsaved changes may be lost: {names}', { names: shown }), 'Reload', { cancelFirst: true })
      .then(ok => { if (ok) reload(); })
      .finally(() => { asking = false; });
  });
}
