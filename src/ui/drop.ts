// The one drop box every screen shows when it needs a file: what the screen does, an Open button, and the place to
// let a file go (a file can be dropped anywhere in the window; this box is where people look for it). While files
// are dragged over the window every drop box lights up and the window shows a quiet outline (shell.ts sets
// body.filedrag).
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';

const FILE = '<svg class="ico dropico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M12 11v6M9.5 13.5 12 11l2.5 2.5"/></svg>';

/** A drop box: `title`, one short line of what this screen does with a file, and Open. `extra` is more HTML (other
 *  buttons) under it. */
export function dropBox(title: string, line: string, extra = '') {
  return `<div class="drop">${FILE}<h1>${esc(title)}</h1><p>${esc(line)}</p>
    <div class="dropacts"><button class="primary press" data-open-files>${esc(t('Open a file'))}</button>${extra}</div>
    <small class="dropor">${esc(t('or drop it here'))}</small></div>`;
}

/** `dropBox` filling the screen (the empty state of a screen that needs a file). */
export function emptyDrop(title: string, line: string, extra = '') {
  return `<div class="empty">${dropBox(title, line, extra)}</div>`;
}

/* Open in any drop box: the same chooser as Open in the menu */
let wired = false;
export function wireDropBoxes() {
  if (wired) return;
  wired = true;
  document.addEventListener('click', e => {
    if (!(e.target as HTMLElement).closest?.('[data-open-files]')) return;
    void import('../app/actions').then(a => a.openFiles());
  });
}

/** Files being dragged over the window, or not: every drop box lights up, and the window is outlined. */
export function filesOver(on: boolean) {
  const b = document.body;
  if (on && !b.dataset.droptext) b.dataset.droptext = t('Drop to open');
  b.classList.toggle('filedrag', on);
}

/* A drag that starts inside the window (a page picture moved in Organize, a tile, a chapter, selected text) is never a
   file to open. The web view still hands such a drag over with "Files" in it when it carries a picture, so the window's
   own drop handlers ask here first. A drag counts as inside from its start until a second after it ends or is let go
   (the desktop app's drop arrives from Windows a moment after the page's own events); one whose end never shows (its
   page picture was redrawn while it moved) stops counting after a minute, so a later drop from Explorer still opens. */
let started = 0, endedAt = 0;
export function watchInsideDrags(doc: Document = document) {
  doc.addEventListener('dragstart', () => { started = Date.now(); }, true);
  const done = () => { if (started) { started = 0; endedAt = Date.now(); } };
  doc.addEventListener('drop', done, true);
  doc.addEventListener('dragend', done, true);
}
export function insideDrag(now = Date.now()) {
  return (started > 0 && now - started < 60_000) || (endedAt > 0 && now - endedAt < 1000);
}
