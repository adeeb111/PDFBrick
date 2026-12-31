// The phone top bar shared by the editors (Draw has its own copy in draw.ts, the same classes): back and the file's
// name on the left; undo, redo, save and ⋯ (the full menus) on the right; Save opens a short sheet of formats.
// Shown only on narrow screens (workspaces.css); on a PC the editors keep their menus.
import { esc } from '../core/esc';
import { icons } from './icons';
import { row, lead } from './rows';
import { state, controller } from '../app/state';
import { t } from '../i18n/i18n';

export type SaveItem = [key: string, icon: string, label: string, hint: string];

export const phoneTop = (saves: SaveItem[]) => `
  <div class="phonetop" aria-label="${esc(t('File'))}">
    <div class="pt-pill"><button class="iconbtn press" data-ph="back" aria-label="${esc(t('Back'))}">${icons.back}</button><span class="pt-name"></span></div>
    <div class="pt-pill"><button class="iconbtn press" data-ph="undo" aria-label="${esc(t('Undo'))}">${icons.undo}</button><button class="iconbtn press" data-ph="redo" aria-label="${esc(t('Redo'))}">${icons.redo}</button><button class="iconbtn press" data-ph="save" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t('Save or download'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/></svg></button><button class="iconbtn press" data-ph="more" aria-label="${esc(t('More'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/></svg></button></div>
  </div>
  <div class="phsave" role="menu" aria-label="${esc(t('Save'))}" hidden>${saves.map(([k, i, l, h]) => `<button role="menuitem" data-ph="save-${esc(k)}">${row(i, l, h)}</button>`).join('')}</div>`;

export type MoreItem = [key: string, icon: string, label: string, hint: string, run: () => void];

/** ⋯ on a phone: a short sheet (this editor's own extras, Close this file, All menus) instead of the PC menus.
 *  `tools`: an editor with a phone list of its tools shows that instead of the menus.
 *  While the PC menus show, ⋯ hides them again. On a narrow PC window ⋯ shows the menus as before. */
export async function phoneMore(extra: MoreItem[] = [], tools?: () => void) {
  if (!document.body.classList.contains('mobile') || document.body.classList.contains('ph-chrome')) { document.body.classList.toggle('ph-chrome'); return; }
  const { sheet } = await import('../mobile/shell');
  const items: MoreItem[] = [...extra,
    ['close', 'close', t('Close this file'), t('It stays in Recent on this phone'), async () => {
      const id = state.activeDoc; if (!id) return;
      await (await import('../app/actions')).closeDoc(id);
      if (!controller.list().some(d => d.id === id)) document.dispatchEvent(new Event('pdfbrick:home'));
    }],
    tools ? ['menus', 'contents', t('All tools'), t('Everything else, by name'), tools]
      : ['menus', 'contents', t('All menus'), t('Every tool, laid out as on a PC'), () => document.body.classList.add('ph-chrome')]];
  sheet(t('More'), items.map(([k, i, l, h]) => `<button class="mb-row press" data-k="${esc(k)}">${lead(i)}<span><b>${esc(l)}</b><small>${esc(h)}</small></span></button>`).join(''), (s, close) => s.addEventListener('click', e => {
    const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k, it = items.find(x => x[0] === k); if (!it) return;
    close(); it[4]();
  }));
}

/** Back from an editor: to the website when the website's card opened it (unsaved work is kept for Restore), else to the phone home on a phone, else the start screen. */
export function goBackOut() {
  document.body.classList.remove('ph-format', 'ph-chrome');
  let site = false; try { site = sessionStorage.getItem('pdfbrick.fromsite') === '1'; } catch { /* no storage */ }
  if (site) {
    // unsaved work is not lost: a copy is kept, and the app offers Restore next time it opens
    // the website is the page before this one: going back keeps its place; opened straight, its address is used
    if (document.referrer.startsWith(location.origin) && history.length > 1) history.back();
    else location.href = new URL('../', location.href).href;
    return;
  }
  if (document.body.classList.contains('mobile')) { document.dispatchEvent(new Event('pdfbrick:home')); return; }
  document.querySelector<HTMLElement>('.hometab')?.click();
}

/* the phone layout (the same media query as the phone screens in mobile/shell.ts, kept here so this file stays light) */
const PHONE = '(max-width: 720px), (max-height: 500px) and (pointer: coarse)';
let outsideWired = false;
/** The Save list shown or put away, and its button saying which. Shown, the keyboard moves into it, as in a menu. */
export function showSave(list: HTMLElement, on: boolean) {
  list.hidden = !on; (list.parentElement ?? document).querySelector('[data-ph="save"]')?.setAttribute('aria-expanded', String(on));
  if (on) list.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
}
/** The arrows, Home and End move between the Save list's choices. */
function saveListKeys(e: KeyboardEvent) {
  const list = (e.target as Element | null)?.closest?.<HTMLElement>('.phsave'); if (!list) return;
  const bs = [...list.querySelectorAll<HTMLElement>('button:not(:disabled)')], k = bs.indexOf(document.activeElement as HTMLElement);
  const to = e.key === 'ArrowDown' ? (k + 1) % bs.length : e.key === 'ArrowUp' ? (k + bs.length - 1) % bs.length : e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : -1;
  if (to >= 0 && bs.length) { e.preventDefault(); bs[to].focus(); }
}

/** The Save list under the top bar and Draw's Style panel close as the other phone sheets do: a tap outside them, or
 *  Escape (which then closes only that, not a toast or the selection as well). Wired once, for every editor. */
export function closePopupsOnOutside() {
  if (outsideWired) return;
  outsideWired = true;
  const formatOpen = () => document.body.classList.contains('ph-format') && !!globalThis.matchMedia?.(PHONE).matches;
  const closeFormat = () => { document.body.classList.remove('ph-format'); document.querySelectorAll('[data-ph="format"]').forEach(b => b.setAttribute('aria-expanded', 'false')); };
  document.addEventListener('pointerdown', e => {
    const at = e.target as Element | null;
    document.querySelectorAll<HTMLElement>('.phsave:not([hidden])').forEach(s => { if (!at?.closest?.('.phsave, [data-ph="save"]')) showSave(s, false); });
    if (formatOpen() && !at?.closest?.('.drawpanel, [data-ph="format"], .mb-sheetwrap, .dialog-wrap, .menu')) closeFormat();
  }, true);
  document.addEventListener('keydown', saveListKeys);
  document.addEventListener('keydown', e => {
    /* a sheet or dialog on top takes its own Escape first */
    /* also when the focus is not inside it (this listener runs first, while the key travels down to the sheet) */
    if (e.key !== 'Escape' || e.defaultPrevented || (e.target as Element | null)?.closest?.('.mb-sheetwrap, .dialog-wrap') || document.querySelector('.mb-sheetwrap, .dialog-wrap')) return;
    const open = [...document.querySelectorAll<HTMLElement>('.phsave:not([hidden])')];
    if (open.length) {
      open.forEach(s => showSave(s, false));
      e.preventDefault(); e.stopPropagation();
      document.querySelector<HTMLElement>('[data-ph="save"]')?.focus({ preventScroll: true });
      return;
    }
    if (formatOpen() && !(e.target as Element | null)?.closest?.('input, textarea, select')) {
      closeFormat(); e.preventDefault(); e.stopPropagation();
      document.querySelector<HTMLElement>('[data-ph="format"]')?.focus({ preventScroll: true });
    }
  }, true);
}

/** Wires the bar inside `root`. `act` gets undo, redo and save-<key>; back and ⋯ are handled here. */
export function wirePhoneTop(root: HTMLElement, name: string, act: (what: string) => void, more: () => MoreItem[] = () => []) {
  const nm = root.querySelector('.pt-name'); if (nm) nm.textContent = name;
  closePopupsOnOutside();
  root.addEventListener('click', e => {
    const p = (e.target as HTMLElement).closest<HTMLElement>('[data-ph]')?.dataset.ph; if (!p) return;
    const sheet = root.querySelector<HTMLElement>('.phsave');
    if (p === 'save') { if (sheet) showSave(sheet, !!sheet.hidden); e.stopPropagation(); return; }
    if (sheet && (p === 'undo' || p === 'redo' || p === 'more' || p === 'back' || p.startsWith('save-'))) showSave(sheet, false);
    if (p === 'more') { e.stopPropagation(); void phoneMore(more()); return; }
    if (p === 'back') { e.stopPropagation(); void goBackOut(); return; }
    if (p === 'undo' || p === 'redo' || p.startsWith('save-')) { e.stopPropagation(); act(p); }
  }, true);
}
