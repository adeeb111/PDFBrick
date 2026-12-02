// Folding the tool row (Open, Save, Merge… under Home; the formatting row under Edit) away, like Office's "show tabs only".
// Folded, the page gets the room; a click on Home, Edit, Draw… slides that tab's row down over the page, and it slides
// back up after a command, a click elsewhere or Esc. The button by the search box (or Ctrl+F1) folds and unfolds it.
import { t } from '../i18n/i18n';

const KEY = 'pdfbrick.toolsFolded';
const ROW = '.ws > .toolbar, .ws > .wribbon';
const UP = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';
const DOWN = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

export function folded(app: HTMLElement) { return app.classList.contains('tb-fold'); }

function paint(app: HTMLElement) {
  const b = app.querySelector<HTMLButtonElement>('[data-act="foldtools"]'); if (!b) return;
  const f = folded(app), tip = f ? t('Show the tool row ({key})', { key: 'Ctrl+F1' }) : t('Hide the tool row ({key})', { key: 'Ctrl+F1' });
  b.innerHTML = `${f ? DOWN : UP}<span>${f ? t('Unfold') : t('Fold')}</span>`; b.title = tip; b.setAttribute('aria-label', tip); b.setAttribute('aria-pressed', String(f));
}
export function setFolded(app: HTMLElement, on: boolean) {
  app.classList.toggle('tb-fold', on); app.classList.remove('tb-peek');
  try { localStorage.setItem(KEY, on ? '1' : ''); } catch { /* private window */ }
  paint(app);
}
const peek = (app: HTMLElement, on: boolean) => app.classList.toggle('tb-peek', on && folded(app));

export function wireToolFold(app: HTMLElement) {
  let saved = false; try { saved = localStorage.getItem(KEY) === '1'; } catch { /* none */ }
  app.classList.toggle('tb-fold', saved); paint(app);
  // capture: decide before the workspace switch re-renders the row
  app.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-act="foldtools"]')) { setFolded(app, !folded(app)); return; }
    if (!folded(app)) return;
    const tab = el.closest<HTMLElement>('.ribbon [data-ws]');
    if (tab) { const same = tab.getAttribute('aria-selected') === 'true'; peek(app, !(same && app.classList.contains('tb-peek'))); return; }
    // a command in the row (not a menu opener, not a field) is done: slide away
    const btn = el.closest<HTMLElement>('button');
    if (btn && btn.closest(ROW) && !btn.hasAttribute('aria-haspopup')) setTimeout(() => peek(app, false), 120);
  }, true);
  document.addEventListener('pointerdown', e => {
    if (!app.classList.contains('tb-peek')) return;
    const el = e.target as HTMLElement;
    if (el.closest(`${ROW}, .menu, .ribbon [data-ws], [data-act="foldtools"]`)) return;
    peek(app, false);
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'F1' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); setFolded(app, !folded(app)); return; }
    // an open menu in the row takes Escape first; the row slides away on the next one
    if (e.key === 'Escape' && app.classList.contains('tb-peek') && !document.querySelector(ROW.split(',').map(r => `${r.trim()} .menu:not([hidden])`).join(', '))) peek(app, false);
  });
}
