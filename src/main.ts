import './core/pdf-lib-limits';
import '@fontsource-variable/inter';
import './styles.css';
import './ui/workspaces.css';
import './mobile/mobile.css';
import { state, renderer, controller } from './app/state';
import { useSaveCheck } from './draw/pdf';
import { checkCandidate, checkPairs, onUnchecked } from './core/verify';
import { applyPrefs } from './ui/settings';
import { mountShell } from './app/shell';
import { wireController, checkRecovery, pathOf } from './app/actions';
import { wireKeys } from './app/keys';
/* (the MindBot trial's measuring hooks: only in a build made for measuring it) */
if (import.meta.env.VITE_MINDBOT_TRIAL_HOOKS === '1') void import('./mindbot/trial-hooks');
import { wireContextMenu } from './app/contextmenu';
import { watchMenus } from './app/fit-menus';
import { wireHints } from './ui/hint';
import { wantsMobile, mountMobile, chosePc } from './mobile/shell';
import { t, tn } from './i18n/i18n';
/* marks the page with the AI switch before anything is shown (its CSS hides Ask when off); Settings, which used to
 * bring it in, now loads later */
import './ai/switch';

/* a save is checked before it is kept (core/verify.ts): it opens, keeps its pages, and looks as it should */
useSaveCheck((before, after, pages, same, words) => checkCandidate(renderer as never, before, after, pages, same, words));
/* so is a change that should leave its pages looking as they did (properties, bookmarks, pages moved or removed) */
controller.useChangeCheck((before, after, pages, pairs, stop) => checkPairs(renderer as never, before, after, pages, pairs, undefined, stop));
onUnchecked(n => { void import('./app/dom').then(d => d.toast(tn(n, 'Kept, but {n} page could not be compared. Look through the file before you rely on it.', 'Kept, but {n} pages could not be compared. Look through the file before you rely on it.'))); });

// the browser offers to install PDFBrick Web (Chrome, Edge, Android): kept for the Save as an app button
addEventListener('beforeinstallprompt', e => { e.preventDefault(); (window as unknown as { __install?: Event }).__install = e; });
document.documentElement.dataset.web = String(!('__TAURI_INTERNALS__' in window));
applyPrefs(state.prefs);
// pdfbrick.exe run TOOL …: no window to see, only the job (app/cli.ts); the documents and their renderer still work
const cliJob = (window as unknown as { __PDFBRICK_CLI__?: import('./app/cli').CliJob }).__PDFBRICK_CLI__;
// a job that fails before it can answer (its code did not load, or it threw) still ends the run with exit code 2 and
// the reason, instead of waiting for --timeout
if (cliJob) {
  // no crash copies: nothing is offered back after a run, and the documents (maybe unlocked) would stay on disk
  wireController(false);
  void import('./app/cli').then(m => m.runCli(cliJob)).catch(async (e: unknown) => {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('cli_done', { code: 2, out: '', err: `PDFBrick could not run this: ${e instanceof Error ? e.message : String(e)}
` });
  });
}
else void startApp();

async function startApp() {
  // the language is loaded before anything is shown (English needs no file); the command line stays English
  const L = await import('./i18n/i18n');
  await L.setLang(L.pickLang(state.prefs.lang));
  /* the audience's window of presenter view: only the slide, nothing else of the app */
  if (new URLSearchParams(location.search).get('audience') === '1') { (await import('./workspaces/audience')).mountAudience(); return; }
  /* the window that shows what will go to an AI model, opened by the desktop app (ai.rs) */
  if (new URLSearchParams(location.search).get('aisend') === '1') { await (await import('./ai/send-window')).mountSend(); return; }
  /* a PC's "From my phone" code read with the phone's own camera: only a page to send files with (src/pair) */
  if (location.hash.startsWith('#pair=') && wantsMobile()) {
    const [L, P] = await Promise.all([import('./pair/link'), import('./pair/phone')]);
    if (L.pairReady()) { const code = L.readCode(location.hash, ''); history.replaceState(null, '', location.pathname + location.search); P.sendPage(document.getElementById('app')!, code); return; }
  }
  /* a shop's poster, read with a customer's phone: the page to print from (src/counter) */
  if (location.hash.startsWith('#print=')) {
    const [L, V] = await Promise.all([import('./pair/link'), import('./counter/visit')]);
    if (L.pairReady()) { const h = location.hash; history.replaceState(null, '', location.pathname + location.search); await V.visitShop(document.getElementById('app')!, h); return; }
  }
  // started with a file (double-click, Open with): show that it is opening instead of the start screen
  const opening = (window as unknown as { __PDFBRICK_OPENING__?: string[] }).__PDFBRICK_OPENING__;
  if (opening?.length) void import('./app/opening').then(m => m.showOpening(opening));
  wireController();
  mountShell(document.getElementById('app')!);
  // a phone gets its own screens on top; the PC window stays underneath for the parts with their own phone layouts
  if (wantsMobile()) mountMobile();
  /* the full layout chosen on a phone: a button in the top bar goes back to the phone layout */
  else if (chosePc()) {
    const b = document.querySelector<HTMLElement>('[data-act="phoneview"]');
    if (b) { const l = t('Phone layout'); b.hidden = false; b.setAttribute('aria-label', l); b.title = l; }
    /* the phone's Back: closes an open dialog first, otherwise goes back to the phone layout (asking about unsaved work) */
    history.pushState({ pcview: 1 }, '');
    addEventListener('popstate', () => {
      history.pushState({ pcview: 1 }, '');
      const top = [...document.querySelectorAll<HTMLElement>('.dialog-wrap')].at(-1);
      if (top) { (top.querySelector<HTMLElement>('.dialog') ?? top).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return; }
      void import('./mobile/shell').then(m => m.phoneLayout());
    });
  }
  wireKeys();
  wireContextMenu();
  watchMenus();
  wireHints();
  void import('./core/save-turn').then(s => s.saysItStarted());
  /* Ask learns from your indexed files while the app is open, in quiet moments, and says your reminders at their time */
  /* (the AI switch first: off, or on AI apps, the learner starts but does nothing; ai/switch.ts) */
  void import('./ai/switch').then(s => s.loadAiSwitch()).finally(() => void import('./agent/learner').then(m => m.startLearner()));
  void import('./mindbot/reminders').then(m => m.startReminders());
  // Tab stays inside an open dialog, so keyboard focus never wanders onto the page behind it
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const wraps = document.querySelectorAll<HTMLElement>('.dialog-wrap, .wfstudio'), top = wraps[wraps.length - 1];
    if (!top) return;
    const f = [...top.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(x => !(x as HTMLButtonElement).disabled && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1], at = document.activeElement as HTMLElement | null;
    if (!top.contains(at)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
  }, true);
  // links inside documents (kept from Word or Markdown) are never followed: the app would leave itself. The page's own
  // link layer (href="#") does its own thing. The phone screens' own links (a tool, All tools, Privacy) do go.
  document.addEventListener('click', e => { const a = (e.target as Element | null)?.closest?.('a[href]'); if (a && a.getAttribute('href') !== '#' && !a.closest('.mob, .mb-sheetwrap')) e.preventDefault(); }, true);
  // watched folders keep running in the desktop app whenever PDFBrick is open
  if ('__TAURI_INTERNALS__' in window) void import('./workflow/watch').then(w => {
    w.useOpenFiles(() => controller.list().map(d => pathOf(d.id)).filter(p => p !== undefined));
    w.start(); void w.wireTray();
  });
  void checkRecovery();
  // a link from the website's tool grid (app/#tool=merge) opens that tool
  void import('./app/deeplink').then(m => m.openFromLink());
  addEventListener('hashchange', () => void import('./app/deeplink').then(m => m.openFromLink()));

  // PDFBrick Web: keep the app on the device so it opens offline (not in the desktop app). startApp waits for the
  // language first, so the load event has usually fired already by now: a listener added then would never run.
  if (!('__TAURI_INTERNALS__' in window) && 'serviceWorker' in navigator && (location.protocol === 'https:' || (import.meta.env.PROD && location.hostname === 'localhost'))) {
    const register = () => void navigator.serviceWorker.register('./sw.js').catch(() => {});
    /* (a while after the start: keeping the files for offline never competes with the first taps) */
    const later = () => setTimeout(register, 8000);
    if (document.readyState === 'complete') later();
    else addEventListener('load', later, { once: true });
  }
}
