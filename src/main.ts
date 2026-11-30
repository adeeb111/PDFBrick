import '@fontsource-variable/inter';
import './styles.css';
import './ui/workspaces.css';
import { state } from './app/state';
import { applyPrefs } from './ui/settings';
import { mountShell } from './app/shell';
import { wireController, checkRecovery } from './app/actions';
import { wireKeys } from './app/keys';
import { wireContextMenu } from './app/contextmenu';
import { wireHints } from './ui/hint';

document.documentElement.dataset.web = String(!('__TAURI_INTERNALS__' in window));
applyPrefs(state.prefs);
// started with a file (double-click, Open with): show that it is opening instead of the start screen
const opening = (window as unknown as { __PDFBRICK_OPENING__?: string[] }).__PDFBRICK_OPENING__;
if (opening?.length) void import('./app/opening').then(m => m.showOpening(opening));
wireController();
mountShell(document.getElementById('app')!);
wireKeys();
wireContextMenu();
wireHints();
// links inside documents (kept from Word or Markdown) are never followed: the app would leave itself. The page's own
// link layer (href="#") does its own thing.
document.addEventListener('click', e => { const a = (e.target as Element | null)?.closest?.('a[href]'); if (a && a.getAttribute('href') !== '#') e.preventDefault(); }, true);
// watched folders keep running in the desktop app whenever PDFBrick is open
if ('__TAURI_INTERNALS__' in window) void import('./workflow/watch').then(w => w.start());
void checkRecovery();
// a link from the website's tool grid (app/#tool=merge) opens that tool
void import('./app/deeplink').then(m => m.openFromLink());
addEventListener('hashchange', () => void import('./app/deeplink').then(m => m.openFromLink()));

// PDFBrick Web: keep the app on the device so it opens offline (not in the desktop app).
if (!('__TAURI_INTERNALS__' in window) && 'serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
