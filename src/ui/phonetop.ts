// The phone top bar shared by the editors (Draw has its own copy in draw.ts, the same classes): back and the file's
// name on the left; undo, redo, save and ⋯ (the full menus) on the right; Save opens a short sheet of formats.
// Shown only on narrow screens (workspaces.css); on a PC the editors keep their menus.
import { esc } from '../app/dom';
import { icons } from './icons';
import { row, lead } from './rows';
import { state, controller } from '../app/state';
import { t } from '../i18n/i18n';

export type SaveItem = [key: string, icon: string, label: string, hint: string];

export const phoneTop = (saves: SaveItem[]) => `
  <div class="phonetop" aria-label="${esc(t('File'))}">
    <div class="pt-pill"><button class="iconbtn press" data-ph="back" aria-label="${esc(t('Back'))}">${icons.back}</button><span class="pt-name"></span></div>
    <div class="pt-pill"><button class="iconbtn press" data-ph="undo" aria-label="${esc(t('Undo'))}">${icons.undo}</button><button class="iconbtn press" data-ph="redo" aria-label="${esc(t('Redo'))}">${icons.redo}</button><button class="iconbtn press" data-ph="save" aria-label="${esc(t('Save or download'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/></svg></button><button class="iconbtn press" data-ph="more" aria-label="${esc(t('More'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/></svg></button></div>
  </div>
  <div class="phsave" role="menu" aria-label="${esc(t('Save'))}" hidden>${saves.map(([k, i, l, h]) => `<button role="menuitem" data-ph="save-${esc(k)}">${row(i, l, h)}</button>`).join('')}</div>`;

export type MoreItem = [key: string, icon: string, label: string, hint: string, run: () => void];

/** ⋯ on a phone: a short sheet (this editor's own extras, Close this file, All menus) instead of the PC menus.
 *  While the PC menus show, ⋯ hides them again. On a narrow PC window ⋯ shows the menus as before. */
export async function phoneMore(extra: MoreItem[] = []) {
  if (!document.body.classList.contains('mobile') || document.body.classList.contains('ph-chrome')) { document.body.classList.toggle('ph-chrome'); return; }
  const { sheet } = await import('../mobile/shell');
  const items: MoreItem[] = [...extra,
    ['close', 'close', t('Close this file'), t('Asks first if it is not saved'), async () => {
      const id = state.activeDoc; if (!id) return;
      await (await import('../app/actions')).closeDoc(id);
      if (!controller.list().some(d => d.id === id)) document.dispatchEvent(new Event('pdfbrick:home'));
    }],
    ['menus', 'contents', t('All menus'), t('Every tool, laid out as on a PC'), () => document.body.classList.add('ph-chrome')]];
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

/** Wires the bar inside `root`. `act` gets undo, redo and save-<key>; back and ⋯ are handled here. */
export function wirePhoneTop(root: HTMLElement, name: string, act: (what: string) => void, more: () => MoreItem[] = () => []) {
  const nm = root.querySelector('.pt-name'); if (nm) nm.textContent = name;
  root.addEventListener('click', e => {
    const p = (e.target as HTMLElement).closest<HTMLElement>('[data-ph]')?.dataset.ph; if (!p) return;
    const sheet = root.querySelector<HTMLElement>('.phsave');
    if (p === 'save') { if (sheet) sheet.hidden = !sheet.hidden; e.stopPropagation(); return; }
    if (sheet && (p === 'undo' || p === 'redo' || p === 'more' || p === 'back' || p.startsWith('save-'))) sheet.hidden = true;
    if (p === 'more') { e.stopPropagation(); void phoneMore(more()); return; }
    if (p === 'back') { e.stopPropagation(); void goBackOut(); return; }
    if (p === 'undo' || p === 'redo' || p.startsWith('save-')) { e.stopPropagation(); act(p); }
  }, true);
}
