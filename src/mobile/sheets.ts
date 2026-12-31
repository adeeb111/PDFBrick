// Sheets on a phone: its name and Undo at the top, big cells, and at the bottom, near the thumb, the cell's contents and
// five named tools. Every button presses the sheet's own (office/sheet.ts); All tools lists the rest.
import { esc } from '../core/esc';
import { icons } from '../ui/icons';
import { onKept } from '../app/kept';
import { t } from '../i18n/i18n';
import { sheet as lift } from './shell';
import { lead } from '../ui/rows';

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const DOTS = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></g></svg>';

export function phoneSheet(el: HTMLElement) {
  const icon = (k: string, l: string, ic: string) => `<button class="iconbtn press" data-s="${k}" aria-label="${esc(l)}">${ic}</button>`;
  const tool = (k: string, l: string, ic: string) => `<button class="press" data-s="${k}">${ic}<span>${esc(l)}</span></button>`;
  el.classList.add('phs');
  el.insertAdjacentHTML('afterbegin', `<div class="phw-top phs-top">${icon('close', t('Back'), icons.back)}<div class="phs-name"><small></small></div>${icon('undo', t('Undo'), icons.undo)}${icon('saveas', t('Save'), icons.save)}${icon('more', t('More'), DOTS)}</div>`);
  el.insertAdjacentHTML('beforeend', `<div class="phs-tools" role="toolbar" aria-label="${esc(t('Tools'))}">${tool('sum', t('Sum'), '<b>Σ</b>')}${tool('format', t('Format'), '<b>Aa</b>')}${tool('sort', t('Sort'), svg('<path d="M7 5v14M4 16l3 3 3-3M13 7h7M13 12h5M13 17h3"/>'))}${tool('chart', t('Chart'), svg('<path d="M5 20V11M12 20V5M19 20v-6M3 20h18"/>'))}${tool('sheets', t('Sheets'), svg('<path d="M8 4h12v12H8zM4 8v12h12"/>'))}</div>`);
  /* (the enlarged grid lies in a box of the size it is given) */
  const grid = el.querySelector('.grid')!, box = document.createElement('div');
  box.className = 'gridbox'; grid.before(box); box.append(grid);
  /* the name stays the sheet's own box, so renaming works as on the PC */
  const said = el.querySelector('.phs-name small')!;
  el.querySelector('.phs-name')!.prepend(el.querySelector('.sname')!);
  said.textContent = t('Kept on this phone as you type');
  const off = onKept(ok => { if (!el.isConnected) { off(); return; } said.textContent = ok ? t('Saved on this phone') : t('Not kept on this phone: save it'); });
  const press = (c: string) => el.querySelector<HTMLElement>(`.sbar [data-c="${c}"]`)?.click();
  const field = el.querySelector<HTMLTextAreaElement>('.finput')!; field.enterKeyHint = 'next';
  /* (Enter goes on to the cell below with the keyboard still up, as when filling in a column) */
  field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.altKey && e.defaultPrevented && el.isConnected && !field.readOnly) { field.focus({ preventScroll: true }); field.select(); } });
  /* the sheet fills what the keyboard leaves of the screen */
  const vv = window.visualViewport, fit = () => {
    if (!el.isConnected) { vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit); return; }
    el.style.setProperty('--vh', `${vv?.height ?? innerHeight}px`); el.style.setProperty('--vt', `${vv?.offsetTop ?? 0}px`);
    el.classList.toggle('kbd', !!vv && innerHeight - vv.height > 120); window.dispatchEvent(new Event('pdfbrick:grid'));
  };
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); fit();

  const row = (k: string, ic: string, l: string) => `<button class="mb-row press" data-k="${k}">${lead(ic)}<span><b>${esc(l)}</b></span></button>`;
  const choose = (title: string, body: string, go: (k: string) => void, stay = false) => lift(title, body, (s, close) => s.addEventListener('click', e => { const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return; if (!stay) close(); go(k); }));
  const format = () => {
    const b = (k: string, l: string, inner: string) => `<button class="press" data-k="${k}" aria-label="${esc(l)}">${inner}</button>`;
    const kinds = [['general', t('General')], ['number', '1,234.56'], ['currency', '$'], ['percent', '%'], ['date', t('Date')]];
    choose(t('Format'), `<div class="phw-panel phs-fmt"><div class="phw-row">${b('b', t('Bold'), '<b>B</b>')}${b('i', t('Italic'), '<i>I</i>')}${b('left', t('Align left'), svg('<path d="M4 6h16M4 12h10M4 18h13"/>'))}${b('center', t('Centre'), svg('<path d="M4 6h16M7 12h10M6 18h12"/>'))}${b('right', t('Align right'), svg('<path d="M4 6h16M10 12h10M7 18h13"/>'))}</div><div class="phw-row">${kinds.map(([k, l]) => b(`fmt:${k}`, l, `<span>${esc(l)}</span>`)).join('')}</div></div>`, k => {
      if (!k.startsWith('fmt:')) { press(k); return; }
      const s = el.querySelector<HTMLSelectElement>('.sbar select[data-c="fmt"]')!; s.value = k.slice(4); s.dispatchEvent(new Event('change', { bubbles: true }));
    }, true);
  };
  const sheets = () => {
    const tabs = [...el.querySelectorAll<HTMLElement>('.stabs [data-sheet]')];
    choose(t('Sheets'), `<div class="mb-scroll">${tabs.map(x => `<button class="mb-row press" data-k="${esc(x.dataset.sheet!)}"${x.getAttribute('aria-current') === 'true' ? ' aria-current="true"' : ''}>${lead('sheet')}<span><b dir="auto">${esc(x.textContent ?? '')}</b></span></button>`).join('')}${row('add', 'import', t('Add sheet'))}</div>`,
      k => (k === 'add' ? el.querySelector<HTMLElement>('.tabsbar [data-c="addsheet"]') : el.querySelector<HTMLElement>(`.stabs [data-sheet="${k}"]`))?.click());
  };
  const share = async () => {
    const S = await import('../phone/share');
    el.dispatchEvent(new CustomEvent('pdfbrick:book', { detail: (name: string, book: () => Uint8Array) => S.shareFile({ name, kind: 'xls', book }) }));
  };
  const everyTool = async () => {
    const parts = [...el.querySelectorAll<HTMLElement>('[data-stab-go]')].filter(b => b.dataset.stabGo !== 'file').map(b => ({ id: b.dataset.stabGo!, label: b.textContent!.trim(), from: [...el.querySelectorAll<HTMLElement>(`.stools [data-stab="${b.dataset.stabGo}"]`)] }));
    parts.push({ id: 'file', label: t('File'), from: [...el.querySelectorAll<HTMLElement>('.stools [data-stab="file"]')] });
    (await import('./alltools')).allTools(parts, ['filesave', 'filesaveas'], b => b.click());
  };
  el.addEventListener('click', e => {
    const k = (e.target as Element).closest<HTMLElement>('[data-s]')?.dataset.s; if (!k) return;
    if (k === 'format') format();
    else if (k === 'sheets') sheets();
    else if (k === 'sort') choose(t('Sort'), row('sortaz', 'roadmap', t('A to Z, small to large')) + row('sortza', 'roadmap', t('Z to A, large to small')), press);
    else if (k === 'more') choose(t('More'), row('share', 'sharing', t('Share')) + row('redo', 'rotate', t('Redo')) + row('rowins', 'lanes', t('Insert row above')) + row('colins', 'lanes', t('Insert column left')) + row('rowdel', 'close', t('Delete row')) + row('coldel', 'close', t('Delete column')) + row('all', 'contents', t('All tools')),
      x => { if (x === 'all') void everyTool(); else if (x === 'share') void share(); else press(x); });
    else press(k);
  });
}
