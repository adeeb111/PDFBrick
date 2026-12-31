import { pathCase } from '../core/paths';
import { keepTyping } from './typing';
import { namesTests } from './names-tests';
import { state, controller, refresh, onRefresh, unsavedElsewhere, lastSaves, studioUnsaved, shownName, decks, writes, fresh, type Workspace } from './state';
import { esc, $, readFiles, toast, redrawStrip } from './dom';
import { icons } from '../ui/icons';
import { saveShortcut } from './save-keys';
import { openFiles, switchDoc, closeDoc, saveActive, restoreRecovered, discardRecovered, dropCopies } from './actions';
import { mountHome, unmountHome, updateHome, resetZoom } from '../workspaces/home';
import { mountToolbox, updateToolbox } from '../workspaces/toolbox';
import { mountPlaceholder } from '../workspaces/placeholder';
import { drawings } from '../draw/store';
import { runSearch, stepHit, followFile, closeSearch, hitCount } from '../search/search';
import { mountStart } from './start';
import { ask, askUnsaved } from './form';
import { pins } from './pins';
import { pathOf } from './actions';
import { applyPrefs, savePrefs, isDark, PACKS } from '../ui/settings';
import { VIEWS, VIEW_ICON, viewOf, switchView } from '../ui/views';
import { listenForFiles } from './native';
import { fromExplorer } from './actions';
import { row } from '../ui/rows';
import { readOnly } from './reader';
import { refused, rightsOf } from '../core/rights';
import { topLayer, wireLayers } from './layers';
import { frontSheet, parkSheet, sheetTabs, showSheet } from './sheet-tabs';
import { slideshowFrom, guardReload } from './reload';
import { isDeck } from '../office/hidden-slides';
import { t, tn, dateTime } from '../i18n/i18n';
import { langChip, toggleLangMenu, closeLangMenu, chooseLangFromMenu } from './langmenu';

const TABS: Workspace[] = ['home', 'edit', 'research', 'publish', 'database', 'draw', 'tools', 'inspect'];
/** The tabs' names, read each time so a change of language shows at once. */
const tabName = (id: Workspace) => ({ home: t('File'), edit: t('Edit'), research: t('Research'), publish: t('Publish'), database: t('Database'), draw: t('Draw'), tools: t('Tools'), inspect: t('Inspect') } as Partial<Record<Workspace, string>>)[id] ?? id;

/** Suggestions and everything that offers them (loaded on first use). */
const suggestions = () => Promise.all([import('../onboard/suggest'), import('../onboard/next'), import('../onboard/suggest-sources')]);

let mounted: Workspace | null = null;
let homeMounted = false;

/* Edit, Draw, Inspect and Settings (with Present, the AI settings and the PDF detective under them: about 600 KB of
 * source) are not read at startup, so the start screen shows sooner. They load in the background once the window is
 * up, and are then mounted at once as before; one opened before that waits for its code, as Research does. */
const SCREENS = {
  edit: () => import('../workspaces/edit'),
  draw: () => import('../workspaces/draw'),
  inspect: () => import('../workspaces/inspect'),
  settings: () => import('../workspaces/settings'),
};
type Screens = { [K in keyof typeof SCREENS]?: Awaited<ReturnType<(typeof SCREENS)[K]>> };
const screens: Screens = {};
function loadScreen<K extends keyof typeof SCREENS>(k: K): Promise<NonNullable<Screens[K]>> {
  return SCREENS[k]().then(m => (screens[k] = m as Screens[K], m as NonNullable<Screens[K]>));
}
/** Mounts a screen now when its code is here, otherwise as soon as it is (unless the screen was left meanwhile). */
function mountScreen<K extends keyof typeof SCREENS>(k: K, el: HTMLElement, mount: (m: NonNullable<Screens[K]>) => void) {
  const m = screens[k];
  if (m) mount(m as NonNullable<Screens[K]>);
  else void loadScreen(k).then(x => { if (el.isConnected && mounted === k) mount(x); });
}
/** Loads the four screens in a quiet moment after startup. */
function preloadScreens() {
  const go = () => { for (const k of Object.keys(SCREENS) as (keyof typeof SCREENS)[]) if (!screens[k]) void loadScreen(k).catch(() => {}); };
  if ('requestIdleCallback' in window) (window as unknown as { requestIdleCallback(f: () => void, o: object): void }).requestIdleCallback(go, { timeout: 2000 });
  else setTimeout(go, 300);
}

// ---------------------------------------------------------------- view selection (ui/views.ts)
function viewChip(app: HTMLElement) {
  const v = viewOf(state.prefs.view), chip = app.querySelector<HTMLElement>('.viewchip');
  if (chip) chip.innerHTML = `<span class="vlbl">${esc(t('View'))}</span><b>${esc(v.name)}</b><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
  // the workspace tabs in the view's order
  const list = app.querySelector<HTMLElement>('.wstabs');
  if (list) for (const id of v.tabs) { const b = list.querySelector(`[data-ws="${id}"]`); if (b) list.append(b); }
}
/** Closes the View menu, if open: its listeners go, and focus goes back to the View button when asked. */
let closeViewMenu: ((refocus?: boolean) => void) | null = null;
function toggleViewMenu(app: HTMLElement) {
  const menu = app.querySelector<HTMLElement>('.viewmenu')!, chip = app.querySelector<HTMLElement>('.viewchip')!;
  if (closeViewMenu) { closeViewMenu(); return; }
  menu.innerHTML = VIEWS.map(v => `<button role="menuitemradio" aria-checked="${v.id === state.prefs.view}" data-view="${v.id}">${row(VIEW_ICON[v.id] ?? 'everyday', v.name, v.hint)}</button>`).join('')
    + `<p class="viewnote">${esc(t('Each view keeps your own pack changes. Settings ▸ Packs for your work fine-tunes this one.'))}</p>`;
  menu.hidden = false; chip.setAttribute('aria-expanded', 'true');
  const off = (e: Event) => { if (!(e.target as HTMLElement).closest('.viewwrap')) closeViewMenu?.(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeViewMenu?.(true); return; }
    // up and down move between the views, as in any menu
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...menu.querySelectorAll<HTMLElement>('[data-view]')], at = items.indexOf(document.activeElement as HTMLElement);
      e.preventDefault(); items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
  };
  document.addEventListener('pointerdown', off, true);
  menu.addEventListener('keydown', key);
  closeViewMenu = (refocus = false) => {
    menu.hidden = true; chip.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', off, true); menu.removeEventListener('keydown', key);
    closeViewMenu = null;
    if (refocus) chip.focus();
  };
  (menu.querySelector('[aria-checked="true"]') as HTMLElement | null)?.focus();
}
function chooseView(app: HTMLElement, id: string) {
  closeViewMenu?.(true);
  if (id === state.prefs.view) return;
  state.prefs = switchView(state.prefs, id);
  applyPrefs(state.prefs); savePrefs(state.prefs);
  viewChip(app);
  refresh('chrome', 'workspace');
  const v = viewOf(id), on = PACKS.filter(k => state.prefs[k.key] === 'on').map(k => t(k.label));
  toast(on.length ? tn(on.length, '{view} view: {packs} pack is on.', '{view} view: {packs} packs are on.', { view: v.name, packs: on.join(', ') }) : t('{view} view: the core, no packs.', { view: v.name }));
}

/** The shell's fixed words (titles, labels, tab names), set at start and again when the language changes. */
function labelShell(app: HTMLElement) {
  const set = (sel: string, attrs: Record<string, string>) => {
    for (const el of app.querySelectorAll<HTMLElement>(sel)) for (const [k, v] of Object.entries(attrs)) { if (k === 'text') el.textContent = v; else el.setAttribute(k, v); }
  };
  set('.sitehome', { title: t('Back to pdfbrick.com: all tools') });
  set('.sitehome > span', { text: t('All tools') });
  set('.filetabs', { 'aria-label': t('Open files') });
  set('[data-act="newmenu"]', { 'aria-label': t('New or open'), title: t('New or open ({key} opens)', { key: 'Ctrl+O' }) });
  set('.viewchip', { title: t('View: what PDFBrick puts first for your work') });
  set('[data-act="settings"]', { 'aria-label': t('Settings'), title: t('Settings') });
  const back = t('Back ({key})', { key: 'Alt+Left' }), fwd = t('Forward ({key})', { key: 'Alt+Right' });
  set('[data-nav="back"]', { 'aria-label': back, title: back });
  set('[data-nav="forward"]', { 'aria-label': fwd, title: fwd });
  set('.wstabs', { 'aria-label': t('Workspaces') });
  for (const id of TABS) set(`.wstabs [data-ws="${id}"]`, { text: tabName(id) });
  set('[data-act="readmode"]', { title: t('Back to the reading view: just the pages. Edits are put into the PDF first.') });
  set('[data-act="readmode"] .rmlabel', { text: t('Read') });
  set('[data-act="suggest"] .sglabel', { text: t('Ask') });
  set('[data-act="suggest"]', { title: t('Ask PDFBrick: questions, summaries and suggestions for what you are doing ({key})', { key: 'Ctrl+.' }) });
  set('#q', { placeholder: t('Search tools, files and text'), 'aria-label': t('Search tools, files and the text of open files'), title: t('Search tools, files and the text of open files') });
  const folders = t('Search folders on this PC ({key})', { key: 'Ctrl+Shift+F' }), term = t('Terminal ({key})', { key: 'Ctrl+`' });
  set('[data-act="folders"]', { 'aria-label': folders, title: folders });
  set('[data-act="terminal"]', { 'aria-label': term, title: term });
  syncDayNight(app);
}

export function mountShell(app: HTMLElement) {
  app.innerHTML = `<div class="app">
    <header class="titlebar">
      ${'__TAURI_INTERNALS__' in window ? `<div class="brand">${icons.logo}PDFBrick</div>` : `<button class="brand sitehome press" data-act="sitehome">${icons.logo}<span></span></button>`}
      <div class="filetabs" role="tablist"></div>
      <button class="iconbtn press" data-act="newmenu" style="align-self:center">${icons.plus}</button>
      <div class="spacer"></div>
      <div class="menuwrap projwrap" hidden><button class="projchip press" data-act="projmenu" aria-haspopup="menu" aria-expanded="false"></button><div class="menu projmenu" role="menu" hidden></div></div>
      <div class="menuwrap langwrap"><button class="langchip press" data-act="langmenu" aria-haspopup="menu" aria-expanded="false"></button><div class="menu langmenu" role="menu" hidden></div></div>
      <div class="menuwrap viewwrap"><button class="viewchip press" data-act="viewmenu" aria-haspopup="menu" aria-expanded="false"></button><div class="menu viewmenu" role="menu" hidden></div></div>
      <button class="iconbtn press daynight" data-act="daynight" style="align-self:center"><span class="dn-moon">${icons.moon}</span><span class="dn-sun">${icons.sun}</span></button>
      <button class="iconbtn press" data-act="phoneview" style="align-self:center" hidden><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg></button>
      <button class="iconbtn press" data-act="settings" style="align-self:center;margin-inline-end:10px">${icons.settings}</button>
    </header>
    <div class="banner-slot"></div>
    <div class="live-slot"></div>
    <div class="next-slot"></div>
    <div class="ribbon">
      <div class="navarrows"><button class="iconbtn press" data-nav="back" disabled><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button><button class="iconbtn press" data-nav="forward" disabled><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
      <div role="tablist" class="wstabs" style="display:flex;gap:4px">${TABS.map(id => `<button class="tab" role="tab" data-ws="${id}"${id === 'research' ? ' data-pack="research"' : id === 'publish' ? ' data-pack="publish"' : id === 'database' ? ' data-pack="database"' : ''}></button>`).join('')}</div>
 <div class="spacer"></div>
      <button class="suggestbtn press" data-act="suggest" aria-pressed="false" hidden><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13h5"/></svg><span class="sglabel"></span><i class="sgdot" aria-hidden="true"></i></button>
      <button class="readmode press" data-act="readmode" hidden><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2z"/><path d="M12 6v14"/></svg><span class="rmlabel"></span></button>
      <button class="foldtools press" data-act="foldtools" aria-pressed="false"></button>
      <label class="search">${icons.search.replace('class="ico"', 'class="ico sm"')}
        <input id="q" autocomplete="off" spellcheck="false">
        <span class="count">Ctrl+F</span></label>
      <!-- (searching a folder is Ask's now: "find the March invoices"; Ctrl+Shift+F still opens it) -->
      <button class="iconbtn press" data-act="terminal" aria-pressed="false" style="align-self:center">${icons.terminal}</button>
    </div>
    <div class="wsrow"><div class="ws"></div></div>
    <div class="statussaid" role="status" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap"></div>
    <footer class="status"></footer>
  </div>`;

  labelShell(app);
  viewChip(app);
  langChip(app);
  wireLayers(app);
  void import('./toolfold').then(m => m.wireToolFold(app.querySelector<HTMLElement>('.app')!));
  void import('./onerow').then(m => m.wireOneRow(app));
  // the start screen is a place of its own in Back and Forward, beside the workspaces
  void import('./nav').then(m => m.wireNav(p => p === 'start' ? showStart() : goTo(p), () => state.atStart && state.workspace === 'home' ? 'start' : state.workspace, fn => onRefresh(fn)));
  /* a sheet in front is a tab like the files: going home, to a file, to Settings or to + puts it behind (still open) */
  const shutSheet = (id: string) => { const was = frontSheet(); showSheet(id); const x = sheetTabs().find(s => s.id === id); if (!x) return; x.el.querySelector<HTMLElement>('[data-c="close"], [data-a="close"], [data-w="close"], [data-v="close"], :scope > header [data-close]')?.click();
    if (was && was.id !== id && !x.el.isConnected) { showSheet(was.id); return; }
    if (was && was.id !== id) { const seen = new MutationObserver(() => { if (!x.el.isConnected) { seen.disconnect(); showSheet(was.id); } }); seen.observe(document.body, { childList: true }); } };
  app.querySelector<HTMLElement>('.titlebar')!.addEventListener('click', e => {
    const el = e.target as HTMLElement, shut = el.closest<HTMLElement>('[data-close-sheet]'), own = el.closest<HTMLElement>('[data-sheet-tab]');
    if (shut || own) { e.stopPropagation(); if (shut) shutSheet(shut.dataset.closeSheet!); else showSheet(own!.dataset.sheetTab!); return; }
    if (!el.closest('[data-close-doc]') && el.closest('[data-start], [data-doc], [data-act="settings"], [data-act="newmenu"], [data-act="projmenu"]')) parkSheet();
  }, true);
  addEventListener('pb-layers', () => renderChrome(app));
  addEventListener('pb-tabs', () => windowTitle());
  app.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    const ws = el.closest<HTMLElement>('[data-ws]');
    if (ws) { if (state.atStart) { state.atStart = false; if (ws.dataset.ws === 'home') { refresh('chrome', 'workspace', 'doc', 'status'); return; } } void goTo(ws.dataset.ws as Workspace); return; }
    if (el.closest('[data-start]')) { showStart(); return; }
    const close = el.closest<HTMLElement>('[data-close-doc]');
    if (close) { e.stopPropagation(); void closeDoc(close.dataset.closeDoc!); return; }
    const ft = el.closest<HTMLElement>('[data-doc]');
    if (ft) { switchDoc(ft.dataset.doc!); return; }
    const act = el.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'new') void openFiles();
    if (act === 'readmode') { void readMode(); return; }
    if (act === 'suggest') { void import('../agent/chat-ui').then(m => m.toggleChat()); return; }
    if (act === 'sitehome') {
      /* PDFBrick Web lives under the website: its home page is the list of tools. Unsaved work is kept for recovery. */
      const open = controller.list().length;
      const go = () => { location.href = new URL('../', location.href).href; };
      if (!open) { go(); return; }
      void import('./form').then(async f => { if (await f.ask(tn(open, 'Go back to the list of tools? {n} open file closes here; unsaved changes are kept and offered next time you open PDFBrick Web.', 'Go back to the list of tools? {n} open files close here; unsaved changes are kept and offered next time you open PDFBrick Web.'), 'Go back')) go(); });
      return;
    }
    if (act === 'newmenu') void import('../office/newfile').then(m => m.newMenu(e.target instanceof Element ? (e.target.closest('button') as HTMLElement) : document.body));
    if (act === 'settings') { state.workspace = 'settings'; refresh('chrome', 'workspace'); }
    if (act === 'phoneview') void import('../mobile/shell').then(m => m.phoneLayout());
    if (act === 'daynight') toggleDayNight(app);
    if (act === 'viewmenu') toggleViewMenu(app);
    if (act === 'langmenu') toggleLangMenu(app);
    const lpick = el.closest<HTMLElement>('.langmenu [data-lang-pick]')?.dataset.langPick;
    if (lpick) void chooseLangFromMenu(app, lpick);
    // only the View menu's items; the Tools screen's tiles/list/question switch also uses data-view
    const vid = el.closest<HTMLElement>('.viewmenu [data-view]')?.dataset.view;
    if (vid) chooseView(app, vid);
    if (act === 'projmenu') void toggleProjectMenu(app);
    if (act === 'folders') void import('../search/folders').then(m => m.openFolderSearch());
    if (act === 'terminal') void import('../terminal/terminal').then(m => m.toggleTerminal());
    if (act === 'restore') void restoreRecovered();
    if (act === 'discard') void discardRecovered();
    if (act === 'restore-pick') void pickRecovered();
  });

  const q = $<HTMLInputElement>('#q', app)!;
  // the box also finds tools, open and recent files and lessons as you type (omni.ts); Enter with nothing picked
  // searches the text of the open files, as before
  void import('../search/omni').then(m => m.attachOmni(q, () => { state.search.query = q.value; state.search.scope = null; if (state.workspace !== 'home' || state.atStart) { state.workspace = 'home'; state.atStart = false; refresh('chrome', 'workspace', 'doc'); } void runSearch(); }));
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (q.value === state.search.query && state.search.hits.length && state.search.scope === null) stepHit(e.shiftKey ? -1 : 1);
      else { state.search.query = q.value; state.search.scope = null; if (state.workspace !== 'home' || state.atStart) { state.workspace = 'home'; state.atStart = false; refresh('chrome', 'workspace', 'doc'); } void runSearch(); }
    }
    if (e.key === 'Escape') { closeSearch(); q.blur(); }
  });

  app.addEventListener('contextmenu', e => {
    const ft = (e.target as HTMLElement).closest<HTMLElement>('.filetabs [data-doc]'); if (!ft) return;
    e.preventDefault(); const r = ft.getBoundingClientRect();
    void import('./pins').then(m => m.tabMenu(ft.dataset.doc!, e.clientX || r.left, e.clientY || r.bottom));
  });

  // The file tabs as a tab list: arrows, Home and End move between tabs, Enter or Space shows one, Delete closes it.
  // Shift+F10 on a focused tab opens its Pin menu (the contextmenu event above).
  app.querySelector<HTMLElement>('.filetabs')!.addEventListener('keydown', e => {
    const tabs = [...app.querySelectorAll<HTMLElement>('.filetabs [role="tab"]')], at = tabs.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const rtl = document.documentElement.dir === 'rtl';
    const to = { ArrowRight: at + (rtl ? -1 : 1), ArrowLeft: at + (rtl ? 1 : -1), Home: 0, End: tabs.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); tabs[(to + tabs.length) % tabs.length].focus(); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tabs[at].click(); return; }
    if (e.key === 'Delete' && tabs[at].dataset.sheetTab) { e.preventDefault(); shutSheet(tabs[at].dataset.sheetTab); return; }
    if (e.key === 'Delete' && tabs[at].dataset.doc) { e.preventDefault(); void closeDoc(tabs[at].dataset.doc); }
  });

  // Drop PDFs anywhere in the window to open them. While files are over the window, every drop box lights up.
  // A page picture dragged to a new place in Organize is not a file dropped (it once opened as a picture in a new tab).
  void import('../ui/drop').then(d => { d.wireDropBoxes(); d.watchInsideDrags(); });
  const over = (on: boolean) => void import('../ui/drop').then(d => d.filesOver(on && !d.insideDrag()));
  app.addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) over(true); });
  app.addEventListener('dragleave', e => { if (!e.relatedTarget) over(false); });
  app.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  /* a full window (Sheets, Story, a dialog) lies outside the app's own element: a file let go on it is said, not left to
     the browser, which opened it in a tab of its own; Notes opens it over itself, as Open does */
  document.addEventListener('dragover', e => { if (!e.defaultPrevented && !app.contains(e.target as Node) && e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', e => {
    if (e.defaultPrevented || app.contains(e.target as Node) || !e.dataTransfer?.files.length) return;
    const on = topLayer(); if (!on || on.matches('.noteapp, .tabbed')) { void takeDrop(e); return; }
    e.preventDefault(); sayCloseFirst();
  });
  app.addEventListener('drop', e => void takeDrop(e));
  const takeDrop = async (e: DragEvent) => {
    over(false);
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    // taken now: the browser empties the drop's data once this handler has returned (at the first await)
    const all = [...e.dataTransfer.files];
    const entries = [...e.dataTransfer.items ?? []].filter(i => i.kind === 'file').map(i => i.webkitGetAsEntry?.() ?? null);
    if ((await import('../ui/drop')).insideDrag()) return;
    /* without the entries (an older web view), a folder shows as a file with no type, no extension and size 0 or 4096 */
    const folders = all.filter((f, i) => entries.length ? entries[i]?.isDirectory : !f.type && !/\.[^.]+$/.test(f.name) && (f.size === 0 || f.size === 4096));
    const dropped = all.filter(f => !folders.includes(f));
    // every kind of file PDFBrick opens (the registry), and the general ones it opens by contents; a file with no
    // extension, or one PDFBrick does not know, is judged by its contents, as the opener does
    const R = await import('../formats/registry');
    const exts = new Set([...R.ALL_EXTS, ...R.BY_CONTENT]);
    const typedPdf = new Set(dropped.filter(f => f.type === 'application/pdf').map(f => f.name));
    const known = (name: string) => exts.has(name.toLowerCase().split('.').pop() ?? '') || typedPdf.has(name);
    const read = await readFiles(dropped);
    /* pictures let go on a text box in Edit or Write go into the text there */
    if (read.length && !folders.length && await (await import('../workspaces/edit')).dropPictures(read, e.clientX, e.clientY)) return;
    const { kit } = await import('../core/kit'), told = await Promise.all(read.map(async f => { if (known(f.name)) return true; const is = await kit.identify(f.name, f.bytes, { quick: true }); return is.ok && !!is.opensAs; }));
    const opens = read.filter((_, i) => told[i]);
    if (opens.length) await openFiles(opens);
    const left = read.filter(f => !opens.includes(f));
    if (left.length) {
      const names = left.slice(0, 3).map(f => f.name).join(', '), files = left.length > 3 ? t('{names} and {n} more', { names, n: left.length - 3 }) : names;
      toast(tn(left.length, '{files}: PDFBrick does not open this kind of file.', '{files}: PDFBrick does not open these kinds of files.', { files }), 'bad');
    }
    if (folders.length) toast(tn(folders.length, '{names}: a folder cannot be opened. Drop the files inside it instead.', '{names}: folders cannot be opened. Drop the files inside them instead.', { names: folders.slice(0, 3).map(f => f.name).join(', ') }), 'bad');
  };
  // The desktop app: Windows hands a drop from Explorer to the app itself (the page never sees it), with the files'
  // paths, so they open as if chosen in Open: Recent remembers them and Save writes back to them.
  void listenForDrops(app);

  /* Ctrl+Tab: the next file or sheet along the tabs */
  const stepTab = (back: boolean) => {
    const all = [...app.querySelectorAll<HTMLElement>('.filetabs [data-doc], .filetabs [data-sheet-tab]')]; if (!all.length) return;
    const at = all.findIndex(x => x.getAttribute('aria-selected') === 'true'), to = all[((at < 0 ? (back ? 0 : -1) : at) + (back ? -1 : 1) + all.length) % all.length];
    if (to.dataset.sheetTab) showSheet(to.dataset.sheetTab); else { parkSheet(); switchDoc(to.dataset.doc!); }
  };
  // Keyboard shortcuts act instantly; none of them animate. A key already handled where it was pressed (Undo in Sheets,
  // Save in the Terminal's editor) is not handled again here, and none of them act on the document behind an open dialog
  // or full-window view (Sheets, Story, Workflow Studio, Redact, Scan, Present): those keep their keys to themselves.
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented) return;
    /* a sheet in a tab: the keys that change or close tabs, and Open, work from it as from a file */
    const sheetOn = topLayer()?.matches('.tabbed') ? frontSheet() : null;
    if (sheetOn && e.ctrlKey && e.key === 'Tab') { e.preventDefault(); stepTab(e.shiftKey); return; }
    if (sheetOn && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'w') { e.preventDefault(); shutSheet(sheetOn.id); return; }
    if (sheetOn && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o') { e.preventDefault(); void openFiles(); return; }
    if (topLayer()) return;
    const mod = e.ctrlKey || e.metaKey;
    /* (the search box with nothing typed in it has nothing of its own to undo: a tool was just run from it) */
    const on = e.target as HTMLElement, typing = on.matches('input, textarea, select') && !(on.matches('.search > input') && !(on as HTMLInputElement).value && /^[zy]$/i.test(e.key));
    // Undo and Redo act only where the document is on screen, not on the start screen or in Settings
    const docShown = !!state.activeDoc && !state.atStart && state.workspace !== 'settings';
    if (mod && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); void import('../search/folders').then(m => m.openFolderSearch()); }
    else if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); const rq = document.documentElement.hasAttribute('data-reading') ? document.querySelector<HTMLInputElement>('.readbar .rsearch input') : null; (rq ?? q).focus(); (rq ?? q).select(); }
    else if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); void openFiles(); }
    // Ctrl+Shift+S is Save as, as everywhere on Windows: it once saved over the original (PB-R1-003)
    /* in the browser a save is a download, so Save as is its menu (PDF, Word, PowerPoint, Excel), as the button gives
       (round 1, WEBSPACES-6) */
    else if (saveShortcut(e, { desktop: true, menuShown: false })) {
      e.preventDefault();
      /* Write's ribbon has its own Save as menu (WEBSPACES-4) */
      const desktop = '__TAURI_INTERNALS__' in window;
      const menu = e.shiftKey && !desktop ? [...document.querySelectorAll<HTMLElement>('[data-act="saveas"], [data-pop="saveas"]')].find(b => b.offsetParent) ?? null : null;
      const act = saveShortcut(e, { desktop, menuShown: !!menu?.offsetParent });
      if (act === 'saveas-menu') menu!.click(); else void saveActive(act === 'saveas-dialog');
    }
    else if (mod && !e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); void import('./print').then(m => m.printActive()); }
    else if (mod && !typing && e.key.toLowerCase() === 'z' && docShown) { e.preventDefault(); const id = state.activeDoc!, redo = e.shiftKey, plain = () => { if (redo) controller.redo(id); else controller.undo(id); }; if (document.documentElement.hasAttribute('data-reading')) void import('../reader/marks').then(m => { if (!m.step(id, redo)) plain(); }); else plain(); }
    else if (mod && !typing && e.key.toLowerCase() === 'y' && docShown) { e.preventDefault(); controller.redo(state.activeDoc!); }
    else if (mod && !typing && (e.key === '=' || e.key === '+' || e.key === '-') && state.workspace === 'home') { e.preventDefault(); document.querySelector<HTMLElement>(e.key === '-' ? '[data-act="zoom-out"]' : '[data-act="zoom-in"]')?.click(); }
    /* Ctrl+0 puts the pages back at 100%, as in other apps (the number on the zoom buttons) */
    else if (mod && !e.shiftKey && !e.altKey && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') && state.workspace === 'home' && docShown) { e.preventDefault(); resetZoom(); }
    /* the search results close with Escape wherever the focus is (the page, the list of hits), as the panel says */
    else if (e.key === 'Escape' && state.search.open && state.workspace === 'home' && !state.atStart) closeSearch();
    else if (e.ctrlKey && e.code === 'Backquote') { e.preventDefault(); void import('../terminal/terminal').then(m => m.toggleTerminal()); }
    // F5 in a deck is PowerPoint's slideshow (from the first slide; Shift+F5 from this one), not a reload; Esc ends it
    else if (docShown && slideshowFrom(e, 0) !== null && isDeck(state.activeDoc!)) {
      e.preventDefault();
      const docId = state.activeDoc!, page = slideshowFrom(e, state.currentPage)!;
      void import('../workspaces/present').then(m => m.present({ docId, page, notes: false }));
    }
    // F11: the same full screen as the reading view's button (title and status bars hidden); Escape or F11 leaves it
    else if (e.key === 'F11' && !mod && !e.altKey) { e.preventDefault(); void import('./reader').then(m => m.toggleFullscreen()); }
    // Ctrl+Tab and Ctrl+Shift+Tab go to the next and previous file, Ctrl+W closes the file shown, as in other tabbed apps
    else if (e.ctrlKey && e.key === 'Tab') {
      if (!app.querySelector('.filetabs [data-doc], .filetabs [data-sheet-tab]')) return;
      e.preventDefault(); stepTab(e.shiftKey);
    }
    else if (mod && !e.shiftKey && e.key.toLowerCase() === 'w' && state.activeDoc && !state.atStart) { e.preventDefault(); void closeDoc(state.activeDoc); }
  });

  // Unsaved work. In a browser, the browser's own "Leave site?" warning. In the desktop app that warning cannot show, and a
  // reload (F5) then waited for it forever with the page frozen; closing the window did not ask at all. There, closing
  // asks in PDFBrick's own window, and so does a reload key while anything is unsaved: crash copies bring open files and
  // Sheets workbooks back, but Web Studio pages have none (reload.ts, R5C-02).
  // The open files with changes, and work kept elsewhere: a project's workbooks not yet in a project file, and sheet
  // windows with changes (both are lost when the window goes)
  /* (typing of the last moment is kept first, so it counts) */
  const unsaved = () => { keepTyping(); return controller.list().filter(d => controller.isDirty(d.id) || drawings.isDirty(d.id)); };
  const elsewhere = () => [...unsavedElsewhere].flatMap(f => f());
  void import('./native').then(n => {
    if (!n.isTauri()) { window.addEventListener('beforeunload', e => { if (unsaved().length || elsewhere().length) e.preventDefault(); }); return; }
    guardReload(() => [...unsaved().map(shownName), ...elsewhere()]);
    void Promise.all([import('@tauri-apps/api/window'), import('@tauri-apps/api/core'), import('@tauri-apps/api/event')]).then(([{ getCurrentWindow }, { invoke }, { listen }]) => {
      const w = getCurrentWindow();
      let asking = false;
      /** True when PDFBrick may close: unsaved files were saved or let go, and no workflow is running. */
      const mayClose = async (): Promise<boolean> => {
        const { running, stopAll } = await import('../workflow/active');
        if (running().length) {
          if (!await ask(t('The workflow “{name}” is still running. Stop it and close PDFBrick? Files not done stay as they were.', { name: running()[0] }), 'Stop and close', { cancelFirst: true })) return false;
          await stopAll();
        }
        /* the open files can be saved from here: Save, Don't save or Cancel (PDFCORE-1); Save goes on when every one of
           them was saved. Then sheet windows and project workbooks, which are saved in their own windows */
        const list = unsaved();
        if (list.length) {
          const how = await askUnsaved(list.length === 1 ? t('{name} has unsaved changes. Save before closing?', { name: shownName(list[0]) }) : tn(list.length, '{n} file has unsaved changes. Save before closing?', '{n} files have unsaved changes. Save before closing?'));
          if (!how) return false;
          if (how === 'save') {
            for (const d of list) {
              if (!controller.list().some(x => x.id === d.id)) continue;
              switchDoc(d.id);
              if (!await saveActive() || controller.isDirty(d.id) || drawings.isDirty(d.id)) return false;
            }
            if (unsaved().length) return false;
          }
        }
        await Promise.all([...lastSaves].map(f => f().catch(() => undefined)));
        const rest = elsewhere();
        if (rest.length && !await ask(rest.length === 1 ? t('{name} has unsaved changes. Close PDFBrick anyway?', { name: rest[0] }) : tn(rest.length, '{n} file has unsaved changes. Close PDFBrick anyway?', '{n} files have unsaved changes. Close PDFBrick anyway?'), 'Close without saving', { cancelFirst: true })) return false;
        // the files let go are not offered back at the next start (as when a tab is closed without saving)
        await dropCopies(list.map(d => d.id), true);
        /* (and the files they held out of the index and Ask go back to them, as when each is closed) */
        await import('../secure/redact-hold').then(h => h.leaving()).catch(() => undefined);
        return true;
      };
      const leave = async () => {
        /* (a second press of the close button while the question is open adds nothing) */
        if (asking) return;
        asking = true;
        try {
          if (await mayClose()) {
            /* (a save still writing its file is waited for, also when what is open was let go: ended half way, it can leave the
               file damaged on Linux) */
            const said = setTimeout(() => toast(t('PDFBrick closes as soon as the save that is running has ended.')), 600);
            await invoke('saves_done').catch(() => undefined);
            clearTimeout(said);
            await w.destroy();
          } else await invoke('tray_stay');
        } finally { asking = false; }
      };
      void w.onCloseRequested(async e => {
        e.preventDefault();
        // with the tray runner on, the window only hides (tray.rs does that): the folders keep running
        if (!await invoke<boolean>('tray_hides').catch(() => false)) await leave();
      });
      void listen('tray-quit', () => void leave());
    });
  });

  onRefresh(parts => {
    /* a file that may not be edited is read, whatever led to Edit or Draw (another tab picked there, a lesson, the Terminal) */
    if (inEditor(state.workspace) && readOnly(state.activeDoc)) { state.workspace = 'home'; for (const p of ['chrome', 'workspace', 'doc'] as const) parts.add(p); }
    if (parts.has('chrome')) { renderChrome(app); viewChip(app); langChip(app); }
    if (parts.has('chrome') || parts.has('workspace') || parts.has('doc')) void import('./reader').then(m => m.apply());
    if (parts.has('workspace') || mounted !== state.workspace) mountWorkspace(app);
    if (state.workspace !== 'home') state.atStart = false;
    if (state.workspace === 'home' && homeMounted) void updateHome(parts);
    if ((state.workspace === 'draw' || state.workspace === 'edit' || state.workspace === 'inspect') && parts.has('doc') && !parts.has('workspace') && !(mounted === state.workspace && (state.workspace === 'edit' || state.workspace === 'draw') && screens[state.workspace]?.keepsUp())) mountWorkspace(app);
    if (state.workspace === 'tools' && parts.has('workspace')) updateToolbox();
    if (parts.has('chrome') || parts.has('doc')) followFile();
    if (parts.has('status') || parts.has('chrome')) renderStatus(app);
    if (parts.has('chrome') || parts.has('doc') || parts.has('workspace')) {
      const slot = app.querySelector<HTMLElement>('.next-slot'), btn = app.querySelector<HTMLElement>('[data-act="suggest"]');
      void suggestions().then(([m, next]) => { if (slot) void next.renderNext(slot); if (btn) void m.updateDot(btn); });
    }
  });
  refresh('chrome', 'workspace', 'status');
  preloadScreens();
  syncDayNight(app);
  /* the system changed its light or dark look while PDFBrick follows it (ui/settings.ts) */
  document.addEventListener('pdfbrick-theme', () => syncDayNight(app));
  document.addEventListener('pdfbrick-project', () => void syncProject(app));
  // A new language (the menu at the top, or Settings ▸ Language): the shell's fixed words are set again in place (open files, the Terminal and the search box
  // keep their state), then the rest redraws through refresh
  document.addEventListener('pdfbrick-lang', () => { closeViewMenu?.(); closeLangMenu?.(); labelShell(app); refresh('chrome', 'status'); });
  void listenForFiles((mode, paths) => void fromExplorer(mode, paths).finally(() => void import('./opening').then(m => m.hideOpening())));
  void import('../ui/settings').then(m => { if (m.loadPrefs().explorerMenu !== 'off') void import('./native').then(n => n.setContextMenu(true)); });
  // listed in Windows' Open with and Default apps as a PDF reader (the person still chooses it there)
  void import('./native').then(n => n.pdfReader(false));
  void import('./native').then(n => { if (n.isTauri()) void import('./pins').then(m => m.openPinned()); });
}

/** Files dropped on the desktop app's window. Tauri takes the drop from Windows (HTML drop events do not carry files
 *  there) and grants the paths to the page as it passes the drop on; a read that comes too soon is tried once more. */
async function listenForDrops(app: HTMLElement) {
  const n = await import('./native');
  if (!n.isTauri()) return;
  const { getCurrentWebview } = await import('@tauri-apps/api/webview');
  const { filesOver, insideDrag } = await import('../ui/drop');
  const zone = (on: boolean) => { app.querySelector('.dropzone')?.classList.toggle('over', on); filesOver(on); };
  await getCurrentWebview().onDragDropEvent(async e => {
    const p = e.payload;
    /* (a drag that began in the window, such as a page picture moved in Organize, opens nothing) */
    if (insideDrag()) { zone(false); return; }
    if (p.type === 'enter' || p.type === 'over') { zone(true); return; }
    zone(false);
    /* (a file dropped on Notes opens over it, as one chosen in Open does) */
    const on = topLayer(); if (p.type !== 'drop' || !p.paths.length || (on && !on.matches('.noteapp, .tabbed'))) { if (p.type === 'drop' && p.paths.length) sayCloseFirst(); return; }
    const files = await n.readPaths(p.paths, true);
    /* (pictures let go on a text box go into the text there: the drop's place is in the window's own pixels) */
    const k = window.devicePixelRatio || 1;
    if (files.length === p.paths.length && await (await import('../workspaces/edit')).dropPictures(files, p.position.x / k, p.position.y / k)) return;
    const missing = p.paths.filter(x => !files.some(f => f.path === x));
    if (missing.length) { await new Promise(r => setTimeout(r, 250)); files.push(...await n.readPaths(missing)); }
    if (files.length) await openFiles(files);
  });
}

const sayCloseFirst = () => toast(t('Not opened: close the window in front first, then drop the file again.'), 'bad');

/** The house tab: the start screen, with the open files left in their tabs. Drawings go into the PDF first, as
 *  when leaving Edit or Draw any other way. */
function showStart() {
  /* (Your files and Templates are pages of the start screen: from them Home goes back to it) */
  if (state.atStart && state.workspace === 'home') { void import('./start').then(m => m.backToStart()); return; }
  state.atStart = true; state.workspace = 'home';
  refresh('chrome', 'workspace', 'status');
}

/** The project menu in the title bar (shown while a project is open). */
async function syncProject(app: HTMLElement) {
  const { currentProject } = await import('../project/project');
  const p = currentProject(), wrap = $('.projwrap', app)!;
  wrap.hidden = !p;
  if (p) $('.projchip', app)!.innerHTML = `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="8" height="6" rx="1"/><rect x="13" y="5" width="8" height="6" rx="1"/><rect x="7" y="13" width="10" height="6" rx="1"/></svg>${esc(p.name)}`;
}
async function toggleProjectMenu(app: HTMLElement) {
  const m = $('.projmenu', app)!, btn = $('.projchip', app)!;
  if (!m.hidden) { m.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
  const pr = await import('../project/project'), p = pr.currentProject(); if (!p) return;
  m.innerHTML = `${p.books.map(b => `<button role="menuitem" data-book="${esc(b.id)}">${row('sheet', b.name, t('Workbook in this project'))}</button>`).join('')}
    <button role="menuitem" data-p="story">${row('story', t('Story'), t("The project's story"))}</button>
    <button role="menuitem" data-p="save">${row('save', t('Save project'), t('.brick: files, workbooks, story'))}</button>
    <button role="menuitem" data-p="savepdf">${row('packed', t('Save project inside a PDF'), t('One PDF anyone can read'))}</button>
    <button role="menuitem" data-p="close">${row('close', t('Close project'), t('Open files stay open'))}</button>`;
  m.hidden = false; btn.setAttribute('aria-expanded', 'true');
  (m.querySelector('button') as HTMLElement).focus();
  const done = () => { m.hidden = true; btn.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', out, true); };
  const out = (e: Event) => { if (!m.parentElement!.contains(e.target as Node)) done(); };
  addEventListener('pointerdown', out, true);
  m.onkeydown = e => { if (e.key === 'Escape') { done(); btn.focus(); } };
  m.onclick = async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    done();
    if (b.dataset.book) { const wb = pr.currentProject()?.books.find(x => x.id === b.dataset.book); if (wb) (await import('../office/sheet')).openSheet(undefined, wb); }
    if (b.dataset.p === 'story') (await import('../story/editor')).openStory();
    if (b.dataset.p === 'save') await pr.saveProject();
    if (b.dataset.p === 'savepdf') await pr.saveProjectPdf();
    if (b.dataset.p === 'close') pr.closeProject();
  };
}

/** The day/night button: swaps light and dark at once. Only the sun and moon cross-fade;
 *  colours change instantly, because fading every colour on screen reads as flicker. */
/** The theme was "Match Windows" when the day/night button was first pressed: only then does it go back to following. */
let wasFollowing = false, lastSet: string | null = null;
function toggleDayNight(app: HTMLElement) {
  // from "Match Windows", one press goes to the other look; pressing again when that matches Windows goes back to
  // following it. From a Light or Dark chosen in Settings it only swaps the two, so Windows' evening switch is not taken on.
  const next = isDark() ? 'light' : 'dark', sysDark = matchMedia('(prefers-color-scheme: dark)').matches;
  /* a theme set elsewhere (Settings) since the last press starts afresh */
  if (state.prefs.theme !== lastSet) wasFollowing = state.prefs.theme === 'system';
  const theme = wasFollowing && (next === 'dark') === sysDark ? 'system' : next;
  lastSet = theme;
  state.prefs = { ...state.prefs, theme };
  applyPrefs(state.prefs); savePrefs(state.prefs); syncDayNight(app);
  // Settings on screen shows the stored theme
  if (state.workspace === 'settings') refresh('workspace');
}
function syncDayNight(app: HTMLElement) {
  const b = $('.daynight', app); if (!b) return;
  const dark = isDark(), label = dark ? t('Switch to day') : t('Switch to night');
  b.classList.toggle('night', dark); b.setAttribute('aria-label', label); b.title = label;
}

const HOME_ICON = '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/></svg>';
const PIN_ICON = () => `<svg class="ico sm pinmark" viewBox="0 0 24 24" aria-label="${esc(t('Pinned'))}"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/></svg>`;
let pinnedNow = new Set<string>();
/* the sheets as the tabs were last drawn with, and the file shown when the one in front came there */
let drawnSheets = '', stripOf: HTMLElement | null = null, overDoc: string | null | undefined, overSheet = '';
const sheetSig = () => sheetTabs().map(x => `${x.id}|${x.name()}|${x.dirty()}|${x.el.hidden}`).join('\n');
function renderChrome(app: HTMLElement) {
  stripOf = app;
  /* another file opened or made while a sheet was in front is what was asked for: the sheet goes behind it */
  const front = frontSheet();
  if (front && overSheet === front.id && state.activeDoc && !state.atStart && state.activeDoc !== overDoc && (!overDoc || controller.list().some(d => d.id === overDoc))) { overDoc = state.activeDoc; overSheet = ''; parkSheet(); return; }
  overDoc = state.atStart ? null : state.activeDoc; overSheet = front?.id ?? ''; drawnSheets = sheetSig();
  pinnedNow = new Set(pins().map(p => pathCase(p.path)));
  const atStart = (state.atStart || !controller.list().length) && !front, shown = (id: string) => !atStart && !front && id === state.activeDoc;
  const pinned = (id: string) => pinnedNow.has(pathCase(pathOf(id) ?? ''));
  const docs = [...controller.list()].sort((a, b) => Number(pinned(b.id)) - Number(pinned(a.id)));
  const start = esc(t('Start screen'));
  // the strip is drawn again on every refresh: the control that had the focus (a tab, its Close) gets it back after
  const strip = $('.filetabs', app)!, had = strip.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
  const again = had ? (had.dataset.closeDoc ? `[data-close-doc="${had.dataset.closeDoc}"]` : had.dataset.doc ? `[data-doc="${had.dataset.doc}"]` : had.dataset.sheetTab ? `[data-sheet-tab="${had.dataset.sheetTab}"]` : '[data-start]') : '';
  // a tab list: the selected tab takes the focus with Tab, the arrows move between tabs (filetabKeys)
  redrawStrip(strip, `<div class="filetab hometab" role="tab" data-start tabindex="${atStart ? 0 : -1}" aria-selected="${atStart}" title="${start}" aria-label="${start}">${HOME_ICON}</div>` + docs.map(d =>
    `<div class="filetab" role="tab" data-doc="${d.id}" tabindex="${shown(d.id) ? 0 : -1}" aria-selected="${shown(d.id)}" title="${esc(pinned(d.id) ? t('{name} (pinned: opens each time PDFBrick starts; right-click to unpin)', { name: shownName(d) }) : t('{name} (right-click to pin)', { name: shownName(d) }))}">
      ${pinned(d.id) ? PIN_ICON() : ''}${controller.isDirty(d.id) || drawings.isDirty(d.id) ? `<span class="dot" aria-label="${esc(t('Unsaved changes'))}"></span>` : ''}<span>${esc(shownName(d))}</span>
      <button class="iconbtn" data-close-doc="${d.id}" tabindex="-1" aria-label="${esc(t('Close {name}', { name: shownName(d) }))}">${icons.close.replace('class="ico"', 'class="ico sm"')}</button></div>`).join('') + sheetTabs().map(x =>
    `<div class="filetab" role="tab" data-sheet-tab="${x.id}" tabindex="${x === front ? 0 : -1}" aria-selected="${x === front}" title="${esc(x.name())}"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${x.icon}</svg>${x.dirty() ? `<span class="dot" aria-label="${esc(t('Unsaved changes'))}"></span>` : ''}<span>${esc(x.name())}</span>
      <button class="iconbtn" data-close-sheet="${x.id}" tabindex="-1" aria-label="${esc(t('Close {name}', { name: x.name() }))}">${icons.close.replace('class="ico"', 'class="ico sm"')}</button></div>`).join(''));
  if (again) strip.querySelector<HTMLElement>(again)?.focus();
  windowTitle();
  const only = !atStart && readOnly(state.activeDoc);
  app.querySelectorAll<HTMLElement>('[data-ws]').forEach(t => { t.setAttribute('aria-selected', String(t.dataset.ws === state.workspace)); if (inEditor(t.dataset.ws as Workspace)) t.hidden = only; });
  const rm = app.querySelector<HTMLButtonElement>('[data-act="readmode"]');
  /* on every tab while a PDF is open, File too: File's own Read is in its tool row, which folding hides */
  if (rm) rm.hidden = !state.activeDoc;
  const slot = $('.banner-slot', app)!;
  // a short line whatever the number of files (three names at most); Choose lists each with its time, size and folder
  const offer = state.recoveryOffer, n = offer.length;
  // drawn once per offer and left in place: drawn again, the alert was read out at every tab change and the focus on
  // Restore or Discard was lost
  const sig = `${n}|${offer.map(r => r.key).join(',')}|${t('Restore')}`;
  if (slot.dataset.sig === sig) return;
  slot.dataset.sig = sig;
  const files = n === 1 ? t('{name} ({time})', { name: offer[0].name, time: when(offer[0].at) }) : n <= 3 ? offer.map(r => r.name).join(', ') : t('{names} and {n} more', { names: offer.slice(0, 2).map(r => r.name).join(', '), n: n - 2 });
  slot.innerHTML = n
    ? `<div class="banner" role="alert">${esc(tn(n, 'PDFBrick closed before {files} was saved.', 'PDFBrick closed before {files} were saved.', { files }))}
        <div class="spacer"></div><button class="secondary press" data-act="discard">${esc(n === 1 ? t('Discard') : t('Discard all'))}</button>${n > 1 ? `<button class="secondary press" data-act="restore-pick">${esc(t('Choose…'))}</button>` : ''}<button class="primary press" data-act="restore">${esc(n === 1 ? t('Restore') : t('Restore all'))}</button></div>` : '';
}

/* a studio opening or closing (they are placed straight in the body), or its name being typed, changes the title */
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  new MutationObserver(() => windowTitle()).observe(document.body, { childList: true });
  document.addEventListener('input', e => { if ((e.target as Element | null)?.matches?.('.sheetapp .sname, .storyapp .sname, .tabbed .sname, .tabbed [data-name]')) windowTitle(); });
  /* a change in a sheet or another window with a tab (typed, pasted, a button) or its saving: the dot follows once it is done */
  for (const ev of ['keyup', 'pointerup', 'change']) document.addEventListener(ev, e => { if ((e.target as Element | null)?.closest?.('.sheetapp, .tabbed')) setTimeout(windowTitle, 0); }, true);
}

/** The window's title names the file shown, with a dot while it has unsaved changes, so the taskbar, Alt+Tab and the
 *  browser tab say which file is open ("• contract.pdf - PDFBrick"). A web tool page keeps its own title. */
function windowTitle() {
  if (document.body.classList.contains('solo') || document.querySelector('.toolstart')) return;
  /* Sheets and Story open over the file shown: while one is open, the title names what is being worked on */
  /* (the one in front: the last in the page, when several sheets are open) */
  const studio = [...document.querySelectorAll<HTMLInputElement>('body > .sheetapp:not([hidden]) .sname, body > .storyapp:not([hidden]) .sname')].at(-1);
  const d = state.atStart ? null : controller.list().find(x => x.id === state.activeDoc);
  /* a sheet with unsaved changes gets the dot too (Sheets lists them for the close warning; Story keeps no such state) */
  const studioDirty = !!studio?.closest('.sheetapp') && studioUnsaved.of(studio);
  const front = studio ? null : frontSheet();
  taskIcon(studio ? (studio.closest('.sheetapp') ? 'xls' : 'app') : front ? 'app' : state.workspace === 'database' && !state.atStart ? 'db' : d ? kindOf(d) : 'app');
  const title = front ? `${front.dirty() ? '• ' : ''}${front.name()} - PDFBrick` : studio ? `${studioDirty ? '• ' : ''}${studio.value.trim() || studio.closest('[aria-label]')?.getAttribute('aria-label') || ''} - PDFBrick` : d ? `${controller.isDirty(d.id) || drawings.isDirty(d.id) ? '• ' : ''}${shownName(d)} - PDFBrick` : 'PDFBrick';
  /* a sheet's tab says its name and whether it has unsaved changes too */
  const sig = sheetSig(); if (sig !== drawnSheets && stripOf) { renderChrome(stripOf); return; }
  if (document.title === title) return;
  document.title = title;
  if ('__TAURI_INTERNALS__' in window) void import('@tauri-apps/api/window').then(w => w.getCurrentWindow().setTitle(title)).catch(() => { /* an older app without the permission */ });
}

/** The kind of file a tab holds, for the window's icon: what it was made as here, else its name's ending. */
export function kindOf(d: { id: string; name: string }): string {
  const n = shownName(d).toLowerCase();
  if (writes.has(d.id) || /\.(docx?|odt|rtf)$/.test(n)) return 'doc';
  if (decks.has(d.id) || /\.(pptx?|odp)$/.test(n)) return 'ppt';
  if (/\.(xlsx|xlsm|xls|ods)$/.test(n)) return 'xls';
  if (/\.(csv|tsv)$/.test(n)) return 'csv';
  if (/\.(md|markdown)$/.test(n)) return 'md';
  if (/\.(html?|mhtml?)$/.test(n)) return 'html';
  if (/\.brick$/.test(n)) return 'brick';
  if (/\.(db3?|sqlite3?)$/.test(n)) return 'db';
  /* (a picture, code or text has no icon of its own: the logo, not the PDF icon) */
  return /\.(?!pdf$)[a-z][a-z0-9]{0,5}$/.test(n) ? 'app' : 'pdf';
}
/** The taskbar shows the kind of file this window holds (the logo on the start screen); asked of the app only when
 *  it changes. */
let shownIcon = '';
function taskIcon(kind: string) {
  if (kind === shownIcon || !('__TAURI_INTERNALS__' in window)) return;
  shownIcon = kind;
  void import('@tauri-apps/api/core').then(c => c.invoke('set_task_icon', { kind })).catch(() => { /* an older app: the logo stays */ });
}

const when = (at: number) => dateTime(at);
const sizeOf = (b?: number) => (b === undefined ? '' : b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);

/** The crash copies one by one (name, time, size, folder), to bring back only some; the others stay offered. */
async function pickRecovered() {
  const offer = state.recoveryOffer;
  if (!offer.length) return;
  const { askForm } = await import('./form');
  const v = await askForm(t('Unsaved work from last time'), [
    { k: 'note', text: t('Tick the files to open again. The others stay offered here until you discard them.') },
    ...offer.map((r, i) => ({ k: 'check' as const, id: `f${i}`, value: true, label: [r.name, when(r.at), sizeOf(r.size), r.path ? r.path.replace(/[\\/][^\\/]*$/, '') : ''].filter(Boolean).join(' · ') })),
  ], t('Restore'));
  if (!v) return;
  const keys = offer.filter((_, i) => v[`f${i}`]).map(r => r.key);
  if (keys.length) await restoreRecovered(keys);
}

function mountWorkspace(app: HTMLElement) {
  const old = $('.ws', app)!;
  const el = document.createElement('div');
  el.className = 'ws';
  /* Edit drawn again for the same file (a save or Undo changed the PDF): the last view stays on top until the new one
   *  has its page, so the document never flashes blank */
  if (mounted === 'edit' && state.workspace === 'edit' && old.isConnected && old.querySelector('.editpage')) keepOver(old, el);
  else old.replaceWith(el);
  if (mounted === 'draw') screens.draw?.unmountDraw();
  if (mounted === 'edit') screens.edit?.unmountEdit();
  const startNow = state.workspace === 'home' && (state.atStart || !controller.list().length);
  if (homeMounted && (state.workspace !== 'home' || startNow)) { unmountHome(); homeMounted = false; }
  // leaving Edit or Draw by any way (Settings, a link, a lesson): what was drawn goes into the PDF, as with the tabs
  const leaving = mounted === 'edit' || mounted === 'draw', id = state.activeDoc;
  if (leaving && state.workspace !== mounted && id && drawings.isDirty(id)) void import('../draw/commit').then(m => m.commitDrawings(id, 'editable', true));
  mounted = state.workspace;
  if (state.workspace === 'home') {
    if (startNow) return mountStart(el);
    mountHome(el); homeMounted = true;
    void updateHome(new Set(['doc', 'search']));
  } else if (state.workspace === 'tools') { mountToolbox(el); updateToolbox(); }
  else if (state.workspace === 'settings') mountScreen('settings', el, m => m.mountSettings(el));
  else if (state.workspace === 'draw') mountScreen('draw', el, m => m.mountDraw(el));
  else if (state.workspace === 'edit') mountScreen('edit', el, m => m.mountEdit(el));
  else if (state.workspace === 'inspect') mountScreen('inspect', el, m => m.mountInspect(el));
  else if (state.workspace === 'research') void import('../workspaces/research').then(m => { if (el.isConnected) m.mountResearch(el); });
  else if (state.workspace === 'publish') void import('../workspaces/publish').then(m => { if (el.isConnected) m.mountPublish(el); });
  else if (state.workspace === 'database') void import('../workspaces/database').then(m => { if (el.isConnected) void m.mountDatabase(el); });
  else mountPlaceholder(el, state.workspace);
}

/** The old workspace is laid over the new one (fixed where it is, not clickable) until the new one says it is drawn. */
function keepOver(old: HTMLElement, el: HTMLElement) {
  document.querySelectorAll('.ws-leaving').forEach(x => x.remove());
  const r = old.getBoundingClientRect(), scrolls = [...old.querySelectorAll<HTMLElement>('.viewer')].map(v => v.scrollTop);
  old.after(el);
  old.classList.remove('ws'); old.classList.add('ws-leaving');
  old.inert = true; old.setAttribute('aria-hidden', 'true');
  Object.assign(old.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, zIndex: '5', pointerEvents: 'none' });
  old.querySelectorAll<HTMLElement>('.viewer').forEach((v, i) => { v.scrollTop = scrolls[i]; });
  let done = false;
  const go = () => {
    if (done) return; done = true;
    el.querySelectorAll<HTMLElement>('.viewer').forEach((v, i) => { if (scrolls[i]) v.scrollTop = scrolls[i]; });
    old.remove();
  };
  el.addEventListener('ws-ready', () => requestAnimationFrame(go), { once: true });
  setTimeout(go, 4000);
}

/** What of the status bar is new since it was last told: only that is read out, not the whole bar at every page turn. */
let toldStatus: string[] = [];
export function newInStatus(now: string[]): string { const was = toldStatus; toldStatus = now; return now.filter((x, i) => x && x !== was[i]).join(', '); }
function tellStatus(app: HTMLElement, now: string[]) { const s = newInStatus(now), el = $('.statussaid', app); if (s && el) el.textContent = s; }

function renderStatus(app: HTMLElement) {
  const s = $('.status', app)!;
  const id = state.activeDoc;
  if (!id) { s.innerHTML = `<span>${esc(t('No file open'))}</span>`; tellStatus(app, ['', '', '', '', t('No file open')]); return; }
  /* the start screen is not a file: another tab's page, zoom and unsaved changes are not shown under it */
  if (state.atStart && state.workspace === 'home') { s.innerHTML = ''; return; }
  const rev = controller.current(id);
  /* the file as it was opened is named in the language chosen now, not the one it was opened in */
  const label = rev.id === controller.get(id).openedRevisionId ? t('Opened') : rev.label;
  const dirty = controller.isDirty(id) || drawings.isDirty(id);
  const span = (x: string) => (x ? `<span>${esc(x)}</span>` : '');
  const page = t('Page {page} of {pages}', { page: state.currentPage + 1, pages: rev.pageCount }), zoom = `${Math.round(state.zoom * 100)}%`;
  const sel = state.selection.length > 1 ? tn(state.selection.length, '{n} page selected', '{n} pages selected') : '';
  const hits = state.search.open && state.search.running ? t('Searching…') : state.search.open && state.search.hits.length ? tn(state.search.hits.length, '{at} of {n} hit', '{at} of {n} hits', { at: state.search.active + 1, n: hitCount(state.search.hits.length) }) : '';
  tellStatus(app, [page, zoom, sel, hits, dirty ? t('Unsaved changes') : fresh.has(id) ? t('Not saved yet') : t('Saved')]);
  s.innerHTML = `${span(page)}${span(zoom)}${span(sel)}${span(hits)}
    <div class="spacer"></div><button class="tbadge press" data-tbadge hidden></button><span>${esc(label)}</span>
    ${dirty ? `<span>${esc(t('Unsaved changes'))}</span>` : fresh.has(id) ? `<span>${esc(t('Not saved yet'))}</span>` : `<span class="ok">${icons.check.replace('class="ico"', 'class="ico sm"')}${esc(t('Saved'))}</span>`}`;
  /* the file's own tests, when it has some: how many pass, a click away from Before sending (read only for a file that
     names them, so most files cost nothing here) */
  if (namesTests(rev.bytes)) {
    void import('./doc-tests').then(m => m.testsBadge()).then(b => {
      const el = s.querySelector<HTMLButtonElement>('[data-tbadge]'); if (!el || !b || state.activeDoc !== id) return;
      el.hidden = false; el.classList.toggle('bad', b.ok < b.all);
      el.innerHTML = `${b.ok < b.all ? '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17h.01"/></svg>' : icons.check.replace('class="ico"', 'class="ico sm"')}${esc(t('Tests {ok}/{all}', b))}`;
      el.title = b.ok < b.all ? tn(b.all - b.ok, '{n} test fails', '{n} tests fail') : t('Every test passes');
      el.onclick = () => void import('../workspaces/inspect').then(m => m.showCheck());
    });
  }
}

/** Leaving Edit or Draw puts what was typed and drawn onto the pages (kept editable), so Home,
 *  Tools and Inspect show it instead of blank pages. */
/** Read (any workspace): what was edited is put into the PDF, then the file shows in the reading view. */
async function readMode() {
  keepTyping();
  const id = state.activeDoc;
  if (!id) return;
  if (drawings.isDirty(id)) { const { commitDrawings } = await import('../draw/commit'); if (!(await commitDrawings(id, 'editable', true))) return; }
  const { readDoc } = await import('./reader');
  readDoc(id);
}

const inEditor = (ws: Workspace) => ws === 'edit' || ws === 'draw';
async function goTo(next: Workspace) {
  keepTyping();
  const id = state.activeDoc, from = state.workspace;
  if (id && next !== from && (from === 'edit' || from === 'draw') && drawings.isDirty(id)) {
    const { commitDrawings } = await import('../draw/commit');
    await commitDrawings(id, 'editable', true);
  }
  /* (pressed on the start screen, where both tabs show) */
  if (id && inEditor(next) && readOnly(id)) { toast(refused('edit', rightsOf(id))); next = 'home'; }
  state.workspace = next; state.atStart = false; refresh('chrome', 'workspace', 'doc', 'search');
}
