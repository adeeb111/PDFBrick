// The desktop app's reload keys. F5, Ctrl+F5, Ctrl+R and Ctrl+Shift+R reload the web view there, and no "Leave site?"
// warning can show (shell.ts). Crash copies bring open PDFs and Draw, Write and Slides work back, but a Sheets workbook
// or a Web Studio page is held only in memory, so with anything unsaved PDFBrick asks before a reload (R5C-02).
import { ask } from './form';
import { t } from '../i18n/i18n';

/** True for a key press that reloads the web view. */
export const isReloadKey = (e: KeyboardEvent) => !e.altKey && (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r'));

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
