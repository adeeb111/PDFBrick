// Pinned tabs: files that open again each time PDFBrick starts (the desktop app, files saved on this PC).
// Only the path and name are kept, in localStorage, never the file itself.
import { state, controller, refresh } from './state';
import { toast, esc, replaceMenu } from './dom';
import { closeTabs, tabCount } from './close-tabs';
import { row } from '../ui/rows';
import { pathCase } from '../core/paths';
import { t, tn } from '../i18n/i18n';

export interface Pin { name: string; path: string }
const KEY = 'pdfbrick.pinned.v1';

export function pins(): Pin[] {
  /* (a damaged entry, whose path or name is not text, is skipped: comparing paths would throw on it) */
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((p): p is Pin => !!p && typeof p === 'object' && typeof p.path === 'string' && !!p.path && typeof p.name === 'string' && !!p.name).map(p => ({ name: p.name, path: p.path })) : [];
  } catch { return []; }
}
function store(list: Pin[]) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* not kept */ } }
/** Path is compared without case, as Windows does. */
const same = (a: string, b: string) => pathCase(a) === pathCase(b);
export const isPinned = (path: string | undefined) => !!path && pins().some(p => same(p.path, path));
export function setPin(path: string, name: string, on: boolean) {
  const rest = pins().filter(p => !same(p.path, path));
  store(on ? [...rest, { name, path }] : rest);
}
/** A pinned file renamed in Your files stays pinned, in its place, under its new name. */
export function repin(from: string, to: string, name: string) { if (isPinned(from)) store(pins().map(p => (same(p.path, from) ? { name, path: to } : p))); }

/** At start: opens the pinned files, then shows the start screen with their tabs beside it. A file that cannot be
 *  read now is said once and stays pinned (with Unpin in the message). A file opened from Explorer meanwhile stays the one shown. */
export async function openPinned() {
  // started without waiting at launch, so a failure is said here rather than lost
  try { await openPinnedFiles(); }
  catch (e) { toast(t('The pinned files could not be opened: {reason}', { reason: e instanceof Error ? e.message : String(e) }), 'bad'); }
}
async function openPinnedFiles() {
  const list = pins(); if (!list.length) return;
  const { readPaths } = await import('./native');
  const files = await readPaths(list.map(p => p.path), true);
  const found = new Set(files.map(f => pathCase(f.path ?? '')));
  const gone = list.filter(p => !found.has(pathCase(p.path)));
  // a pinned file that cannot be read now (a USB drive not plugged in, a network drive not yet connected, a file
  // another program holds) stays pinned and opens next time; one message says so, with a way to unpin it
  if (gone.length) {
    const first = gone.map(p => p.name).slice(0, 3).join(', ');
    const names = gone.length > 3 ? t('{names} and {n} more', { names: first, n: gone.length - 3 }) : first;
    toast(tn(gone.length, '{names}: pinned, but cannot be opened now (moved, or on a drive not connected). It stays pinned.', '{names}: pinned, but cannot be opened now (moved, or on a drive not connected). They stay pinned.', { names }), 'bad',
      { label: t('Unpin'), run: () => { store(pins().filter(p => !gone.some(g => same(g.path, p.path)))); refresh('chrome'); } });
  }
  if (!files.length) return;
  const before = state.activeDoc;
  const { openFiles, switchDoc, pathOf } = await import('./actions');
  await openFiles(files);
  if (before) { switchDoc(before); return; }
  if (state.activeDoc && isPinned(pathOf(state.activeDoc))) { state.atStart = true; state.workspace = 'home'; refresh('chrome', 'workspace', 'status'); }
}

/** Right-click on a file tab: pin or unpin it, or close it. */
export async function tabMenu(id: string, x: number, y: number) {
  const { pathOf, closeDoc } = await import('./actions');
  const path = pathOf(id), name = controller.get(id).name, on = isPinned(path);
  const m = document.createElement('div');
  m.className = 'menu newmenu tabmenu'; m.setAttribute('role', 'menu');
  Object.assign(m.style, { position: 'fixed', left: `${Math.max(8, Math.min(x, innerWidth - 328))}px`, top: `${y + 4}px` });
  m.innerHTML = (path
    ? `<button role="menuitem" data-k="pin">${row('pin', on ? t('Unpin tab') : t('Pin tab'), on ? t('It stops opening at start') : t('Opens each time PDFBrick starts'))}</button>`
    : `<button role="menuitem" disabled>${row('pin', t('Pin tab'), t('Save it on this PC first'))}</button>`)
    + ('__TAURI_INTERNALS__' in window ? (path ? `<button role="menuitem" data-k="folder">${row('folder', t('Show in folder'), path)}</button>` : `<button role="menuitem" disabled>${row('folder', t('Show in folder'), t('Save it on this PC first'))}</button>`) : '')
    + `<button role="menuitem" data-k="close">${row('close', t('Close'), esc(name))}</button>`
    + (tabCount() > 1 ? `<button role="menuitem" data-k="others">${row('close', t('Close the other tabs'), t('Each with unsaved changes asks first'))}</button><button role="menuitem" data-k="all">${row('close', t('Close all tabs'), t('Each with unsaved changes asks first'))}</button>` : '');
  document.body.append(m);
  const close = () => { m.remove(); removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true); };
  const out = (e: Event) => { if (!m.contains(e.target as Node)) close(); };
  // Escape is taken (the newest toast stays); the arrows, Home and End move between the items that can be pressed
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    const bs = [...m.querySelectorAll<HTMLButtonElement>('button:not([disabled])')], k = bs.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === 'ArrowDown' ? (k + 1) % bs.length : e.key === 'ArrowUp' ? (k + bs.length - 1) % bs.length : e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : -1;
    if (to >= 0 && bs.length) { e.preventDefault(); bs[to].focus(); }
  };
  replaceMenu('.newmenu', m, close);
  addEventListener('pointerdown', out, true); addEventListener('keydown', key, true);
  m.addEventListener('click', e => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return;
    close();
    if (k === 'pin' && path) { setPin(path, name, !on); toast(on ? t('{name} is unpinned.', { name }) : t('{name} is pinned: it opens each time PDFBrick starts.', { name })); refresh('chrome'); }
    if (k === 'folder' && path) void import('./native').then(m => m.showInFolder(path));
    if (k === 'close') void closeDoc(id);
    if (k === 'others' || k === 'all') void closeTabs(k === 'others' ? id : undefined);
  });
  m.querySelector<HTMLElement>('[data-k]')?.focus({ preventScroll: true });
}
