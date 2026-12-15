// One row of tabs in the editor (UI redesign, 1.1). Write, Slides and the PDF editor used to stack two rows of tabs: the
// app's own (File, Edit, Draw, Tools, Inspect) and the editor's (Home, Insert, Layout...). While the editor is open, its
// row takes the app's place: Back and Forward and a File tab go to its start, the other places go into a More menu, and
// Suggestions, Read, Fold and search go to its end. The same elements move (nothing is copied), so their handlers, the
// Ctrl+F search box and every global lookup keep working; leaving the editor puts them back.
import { state, onRefresh } from './state';
import { esc } from './dom';
import { openMenu, toggleMenu } from './menu';
import { t } from '../i18n/i18n';

let held: { nav: HTMLElement | null; parts: HTMLElement[] } | null = null;
const CLUSTER = ['.suggestbtn', '.readmode', '.foldtools', '.search', '[data-act="folders"]', '[data-act="terminal"]'];

/** Moves the app's row parts into the editor's row while the editor is on screen, and back when it is not. */
export function syncRow(app: HTMLElement) {
  const ribbon = app.querySelector<HTMLElement>('.ribbon');
  if (!ribbon) return;
  /* held by reference from the first look: when the editor is closed its row leaves the page with these inside, and they
     must still come back to the app's row */
  held ??= { nav: ribbon.querySelector<HTMLElement>(':scope > .navarrows'), parts: CLUSTER.map(s => ribbon.querySelector<HTMLElement>(`:scope > ${s}`)).filter((x): x is HTMLElement => !!x) };
  const { nav, parts } = held;
  const row = app.querySelector<HTMLElement>('.ws .wtrow');
  const on = !!row && state.workspace === 'edit' && !state.atStart;
  const shell = app.classList.contains('app') ? app : app.querySelector<HTMLElement>('.app') ?? app;
  if (on && row) {
    const lead = row.querySelector<HTMLElement>('.wtlead')!, right = row.querySelector<HTMLElement>('.wtright')!;
    if (nav && nav.parentElement !== lead) lead.prepend(nav);
    for (const p of parts) if (p.parentElement !== right) right.append(p);
    shell.classList.add('onerow');
  } else {
    if (nav && nav.parentElement !== ribbon) ribbon.prepend(nav);
    for (const p of parts) if (p.parentElement !== ribbon) ribbon.append(p);
    shell.classList.remove('onerow');
  }
}

/** The editor's tabs that are cut off or out of sight in a window too narrow for all of them (longer words in another
 *  language take more room). */
export function cutTabs(row: HTMLElement): HTMLElement[] {
  const box = row.querySelector<HTMLElement>('.wtabs'); if (!box) return [];
  const b = box.getBoundingClientRect();
  return [...box.querySelectorAll<HTMLElement>('.wtab:not([hidden])')].filter(x => { const r = x.getBoundingClientRect(); return r.right > b.right + 1 || r.left < b.left - 1; });
}

/** The More menu of the editor's row: the editor's tabs there was no room for, then the app's other places (Draw, Tools,
 *  Inspect and the packs' own), as the app's tab row shows them now, so a hidden pack stays hidden. */
function openMore(btn: HTMLElement, app: HTMLElement) {
  const menu = btn.nextElementSibling as HTMLElement;
  const tabs = [...app.querySelectorAll<HTMLElement>('.wstabs .tab[data-ws]')].filter(b => !b.hidden && getComputedStyle(b).display !== 'none' && b.dataset.ws !== 'home' && b.dataset.ws !== 'edit');
  const cut = cutTabs(btn.closest<HTMLElement>('.wtrow')!).map(b => `<button class="mi" role="menuitem" data-cuttab="${esc(b.dataset.tab!)}">${esc(b.textContent ?? '')}</button>`).join('');
  menu.innerHTML = (cut ? `${cut}<span class="misep" role="separator"></span>` : '') + tabs.map(b => `<button class="mi" role="menuitem" data-ws="${esc(b.dataset.ws!)}">${esc(b.textContent ?? '')}</button>`).join('');
  openMenu(btn, menu);
}

/** The editor row's lead (File) and end (More, Plain/Details) as markup, for the editor to put around its tabs. */
export function rowEnds(): { lead: string; right: string } {
  const plain = ribbonPlain();
  const seg = (k: 'plain' | 'details', label: string) => `<button class="rowsegb press" data-ribbon="${k}" aria-pressed="${(k === 'plain') === plain}">${esc(label)}</button>`;
  return {
    lead: `<button class="wsjump press" data-ws="home">${esc(t('File'))}</button>`,
    right: `<span class="menuwrap"><button class="wsjump press" data-wsmore aria-haspopup="menu" aria-expanded="false">${esc(t('More'))}<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button><span class="menu" role="menu" hidden></span></span>
      <span class="rowseg" role="group" aria-label="${esc(t('Ribbon'))}">${seg('plain', t('Plain'))}${seg('details', t('Details'))}</span>`,
  };
}

const PLAIN_KEY = 'pdfbrick.ribbon';
/** Plain (one line, the everyday buttons) is the default; Details is the full ribbon with its groups. */
export function ribbonPlain(): boolean { try { return localStorage.getItem(PLAIN_KEY) !== 'details'; } catch { return true; } }
export function setRibbonPlain(on: boolean) { try { localStorage.setItem(PLAIN_KEY, on ? 'plain' : 'details'); } catch { /* this session only */ } }

/** Wires the editor row once for the app: keeps it in step on every refresh, opens More, switches Plain and Details. */
export function wireOneRow(app: HTMLElement) {
  onRefresh(() => syncRow(app));
  app.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    const more = el.closest<HTMLElement>('[data-wsmore]');
    if (more) { const m = more.nextElementSibling as HTMLElement; if (m.hidden) openMore(more, app); else toggleMenu(more, m); return; }
    const cut = el.closest<HTMLElement>('[data-cuttab]');
    if (cut) { const tab = cut.closest('.wtrow')!.querySelector<HTMLElement>(`.wtab[data-tab="${cut.dataset.cuttab}"]`); tab?.click(); tab?.scrollIntoView({ block: 'nearest', inline: 'center' }); return; }
    const seg = el.closest<HTMLElement>('[data-ribbon]');
    if (seg) {
      const plain = seg.dataset.ribbon === 'plain';
      setRibbonPlain(plain);
      app.querySelectorAll<HTMLElement>('[data-ribbon]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.ribbon === 'plain') === plain)));
      app.querySelectorAll<HTMLElement>('.wribbon').forEach(r => r.classList.toggle('plain', plain));
    }
  });
}
