// The phone top bar shared by the editors (Draw has its own copy in draw.ts, the same classes): back and the file's
// name on the left; undo, redo, save and ⋯ (the full menus) on the right; Save opens a short sheet of formats.
// Shown only on narrow screens (workspaces.css); on a PC the editors keep their menus.
import { esc } from '../app/dom';
import { icons } from './icons';
import { row } from './rows';

export type SaveItem = [key: string, icon: string, label: string, hint: string];

export const phoneTop = (saves: SaveItem[]) => `
  <div class="phonetop" aria-label="File">
    <div class="pt-pill"><button class="iconbtn press" data-ph="back" aria-label="Back">${icons.back}</button><span class="pt-name"></span></div>
    <div class="pt-pill"><button class="iconbtn press" data-ph="undo" aria-label="Undo">${icons.undo}</button><button class="iconbtn press" data-ph="redo" aria-label="Redo">${icons.redo}</button><button class="iconbtn press" data-ph="save" aria-label="Save or download"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/></svg></button><button class="iconbtn press" data-ph="more" aria-label="All menus">⋯</button></div>
  </div>
  <div class="phsave" role="menu" aria-label="Save" hidden>${saves.map(([k, i, l, h]) => `<button role="menuitem" data-ph="save-${esc(k)}">${row(i, l, h)}</button>`).join('')}</div>`;

/** Wires the bar inside `root`. `act` gets undo, redo and save-<key>; back and ⋯ are handled here. */
export function wirePhoneTop(root: HTMLElement, name: string, act: (what: string) => void) {
  const nm = root.querySelector('.pt-name'); if (nm) nm.textContent = name;
  root.addEventListener('click', e => {
    const p = (e.target as HTMLElement).closest<HTMLElement>('[data-ph]')?.dataset.ph; if (!p) return;
    const sheet = root.querySelector<HTMLElement>('.phsave');
    if (p === 'save') { if (sheet) sheet.hidden = !sheet.hidden; e.stopPropagation(); return; }
    if (sheet && (p === 'undo' || p === 'redo' || p === 'more' || p === 'back' || p.startsWith('save-'))) sheet.hidden = true;
    if (p === 'more') { document.body.classList.toggle('ph-chrome'); e.stopPropagation(); return; }
    if (p === 'back') {
      e.stopPropagation();
      document.body.classList.remove('ph-format', 'ph-chrome');
      /* came from the website's card: back is the website; otherwise PDFBrick's own start screen */
      let site = false; try { site = sessionStorage.getItem('pdfbrick.fromsite') === '1'; } catch { /* no storage */ }
      /* the phone screens have their own home, which the back arrow returns to */
      if (site && !document.body.classList.contains('mobile')) location.href = new URL('../', location.href).href;
      else document.querySelector<HTMLElement>('.hometab')?.click();
      return;
    }
    if (p === 'undo' || p === 'redo' || p.startsWith('save-')) { e.stopPropagation(); act(p); }
  }, true);
}
