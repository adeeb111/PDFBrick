// "Opening invoice.pdf…": shown from the first paint when the desktop app was started with a file, over the start
// screen, until the file is open (or could not be). Without it the start screen showed for a moment first.
import { t, tn } from '../i18n/i18n';

let cover: HTMLElement | null = null, timer = 0;

export function showOpening(names: string[]) {
  document.documentElement.setAttribute('data-opening', '');
  cover?.remove();
  cover = document.createElement('div');
  cover.className = 'openingcover';
  cover.setAttribute('role', 'status');
  const one = names.length === 1 ? names[0] : '', n = names.length;
  cover.innerHTML = `<div class="spin" aria-hidden="true"></div><p></p>`;
  cover.querySelector('p')!.textContent = one ? t('Opening {name}…', { name: one }) : tn(n, 'Opening {n} file…', 'Opening {n} files…');
  document.body.append(cover);
  // the cover never stays longer than this, whatever happens to the file; a file still loading then is said to be,
  // so the start screen underneath is not taken for the open having stopped
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (!cover) return;
    hideOpening();
    void import('./dom').then(m => m.toast(one ? t('Still opening {name}. It shows here when it is ready.', { name: one }) : tn(n, 'Still opening {n} file. It shows here when it is ready.', 'Still opening {n} files. It shows here when it is ready.')));
  }, 30_000);
}

export function hideOpening() {
  clearTimeout(timer);
  document.documentElement.removeAttribute('data-opening');
  cover?.remove(); cover = null;
}
