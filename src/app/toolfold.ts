// Folding the tool row (Open, Save, Merge… under Home; the formatting row under Edit) away, like Office's "show tabs only".
// Folded, the page gets the room; a click on Home, Edit, Draw… slides that tab's row down over the page, and it slides
// back up after a command, a click elsewhere or Esc. The button by the search box (or Ctrl+F1) folds and unfolds it.
import { t } from '../i18n/i18n';
import { toast } from './dom';

const KEY = 'pdfbrick.toolsFolded';
const ROW = '.ws > .toolbar, .ws > .wribbon';
/* the tabs stay on screen when the tools are folded: the app's own, and in the editor its row (Home, Insert…, File and
   More, app/onerow.ts) */
const TABS = '.ribbon [data-ws], .wtrow [data-tab], .wtrow [data-ws]';
const UP = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';
const DOWN = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

export function folded(app: HTMLElement) { return app.classList.contains('tb-fold'); }
/** Whether this screen has a tool row at all: the start screen with no file open, and some parts, have none. */
const hasRow = (app: HTMLElement) => !!app.querySelector(ROW);

function paint(app: HTMLElement) {
  const b = app.querySelector<HTMLButtonElement>('[data-act="foldtools"]'); if (!b) return;
  const none = !hasRow(app);
  b.setAttribute('aria-disabled', String(none)); b.classList.toggle('nofold', none);
  if (none) { const tip = t('Nothing to fold on this page'); b.innerHTML = `${UP}<span>${t('Fold')}</span>`; b.title = tip; b.setAttribute('aria-label', tip); b.removeAttribute('aria-pressed'); return; }
  const f = folded(app), tip = f ? t('Show the tool row ({key})', { key: 'Ctrl+F1' }) : t('Hide the tool row ({key})', { key: 'Ctrl+F1' });
  b.innerHTML = `${f ? DOWN : UP}<span>${f ? t('Unfold') : t('Fold')}</span>`; b.title = tip; b.setAttribute('aria-label', tip); b.setAttribute('aria-pressed', String(f));
}
export function setFolded(app: HTMLElement, on: boolean) {
  app.classList.toggle('tb-fold', on); app.classList.remove('tb-peek');
  try { localStorage.setItem(KEY, on ? '1' : ''); } catch { /* private window */ }
  paint(app);
}
/** Fold or unfold; where there is no row, say so instead of changing a setting nothing shows. */
function toggle(app: HTMLElement) {
  if (!hasRow(app)) { toast(t('Nothing to fold on this page')); return; }
  setFolded(app, !folded(app));
}
const peek = (app: HTMLElement, on: boolean) => app.classList.toggle('tb-peek', on && folded(app));

export function wireToolFold(app: HTMLElement) {
  let saved = false; try { saved = localStorage.getItem(KEY) === '1'; } catch { /* none */ }
  app.classList.toggle('tb-fold', saved); paint(app);
  /* a language picked from the menu or Settings: the button says Fold in it too */
  document.addEventListener('pdfbrick-lang', () => paint(app));
  /* rows come and go with the file and the part shown: the button follows, once per frame at most */
  let had = hasRow(app), queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (hasRow(app) !== had) { had = !had; paint(app); } }); }).observe(app, { childList: true, subtree: true });
  // capture: decide before the workspace switch re-renders the row
  app.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-act="foldtools"]')) { toggle(app); return; }
    if (!folded(app)) return;
    const tab = el.closest<HTMLElement>(TABS);
    if (tab) { const same = tab.getAttribute('aria-selected') === 'true'; peek(app, !(same && app.classList.contains('tb-peek'))); return; }
    // a command in the row (not a menu opener, not a field) is done: slide away
    const btn = el.closest<HTMLElement>('button');
    if (btn && btn.closest(ROW) && !btn.hasAttribute('aria-haspopup') && btn.getAttribute('role') !== 'tab') setTimeout(() => peek(app, false), 120);
  }, true);
  document.addEventListener('pointerdown', e => {
    if (!app.classList.contains('tb-peek')) return;
    const el = e.target as HTMLElement;
    if (el.closest(`${ROW}, .menu, ${TABS}, [data-act="foldtools"]`)) return;
    peek(app, false);
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'F1' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); toggle(app); return; }
    // an open menu in the row takes Escape first; the row slides away on the next one
    if (e.key === 'Escape' && app.classList.contains('tb-peek') && !document.querySelector(ROW.split(',').map(r => `${r.trim()} .menu:not([hidden])`).join(', '))) peek(app, false);
  });
}
