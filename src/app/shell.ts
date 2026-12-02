import { state, controller, refresh, onRefresh, type Workspace } from './state';
import { esc, $, readFiles, toast } from './dom';
import { icons } from '../ui/icons';
import { openFiles, switchDoc, closeDoc, saveActive, restoreRecovered, discardRecovered } from './actions';
import { mountHome, unmountHome, updateHome } from '../workspaces/home';
import { mountToolbox, updateToolbox } from '../workspaces/toolbox';
import { mountSettings } from '../workspaces/settings';
import { mountPlaceholder } from '../workspaces/placeholder';
import { mountEdit, unmountEdit } from '../workspaces/edit';
import { mountInspect } from '../workspaces/inspect';
import { mountDraw, unmountDraw } from '../workspaces/draw';
import { drawings } from '../draw/store';
import { runSearch, stepHit } from '../search/search';
import { mountStart } from './start';
import { ask } from './form';
import { pins } from './pins';
import { pathOf } from './actions';
import { applyPrefs, savePrefs, isDark, PACKS } from '../ui/settings';
import { VIEWS, VIEW_ICON, viewOf, switchView } from '../ui/views';
import { listenForFiles } from './native';
import { fromExplorer } from './actions';
import { row } from '../ui/rows';

const TABS: { id: Workspace; label: string }[] = [
  { id: 'home', label: 'File' }, { id: 'edit', label: 'Edit' }, { id: 'draw', label: 'Draw' },
  { id: 'tools', label: 'Tools' }, { id: 'inspect', label: 'Inspect' },
];

let mounted: Workspace | null = null;
let homeMounted = false;

// ---------------------------------------------------------------- view selection (ui/views.ts)
function viewChip(app: HTMLElement) {
  const v = viewOf(state.prefs.view), chip = app.querySelector<HTMLElement>('.viewchip');
  if (chip) chip.innerHTML = `<span class="vlbl">View</span><b>${esc(v.name)}</b><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
  // the workspace tabs in the view's order
  const list = app.querySelector<HTMLElement>('[aria-label="Workspaces"]');
  if (list) for (const id of v.tabs) { const b = list.querySelector(`[data-ws="${id}"]`); if (b) list.append(b); }
}
/** Closes the View menu, if open: its listeners go, and focus goes back to the View button when asked. */
let closeViewMenu: ((refocus?: boolean) => void) | null = null;
function toggleViewMenu(app: HTMLElement) {
  const menu = app.querySelector<HTMLElement>('.viewmenu')!, chip = app.querySelector<HTMLElement>('.viewchip')!;
  if (closeViewMenu) { closeViewMenu(); return; }
  menu.innerHTML = VIEWS.map(v => `<button role="menuitemradio" aria-checked="${v.id === state.prefs.view}" data-view="${v.id}">${row(VIEW_ICON[v.id] ?? 'everyday', v.name, v.hint)}</button>`).join('')
    + `<p class="viewnote">Each view keeps your own pack changes. Settings ▸ Packs for your work fine-tunes this one.</p>`;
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
  const v = viewOf(id), on = PACKS.filter(k => state.prefs[k.key] === 'on').map(k => k.label);
  toast(`${v.name} view${on.length ? `: ${on.join(', ')} ${on.length === 1 ? 'pack is' : 'packs are'} on` : ': the core, no packs'}.`);
}

export function mountShell(app: HTMLElement) {
  app.innerHTML = `<div class="app">
    <header class="titlebar">
      ${'__TAURI_INTERNALS__' in window ? `<div class="brand">${icons.logo}PDFBrick</div>` : `<button class="brand sitehome press" data-act="sitehome" title="Back to pdfbrick.com: all tools">${icons.logo}<span>All tools</span></button>`}
      <div class="filetabs" role="tablist" aria-label="Open files"></div>
      <button class="iconbtn press" data-act="newmenu" aria-label="New or open" title="New or open (Ctrl+O opens)" style="align-self:center">${icons.plus}</button>
      <div class="spacer"></div>
      <div class="menuwrap projwrap" hidden><button class="projchip press" data-act="projmenu" aria-haspopup="menu" aria-expanded="false"></button><div class="menu projmenu" role="menu" hidden></div></div>
      <div class="menuwrap viewwrap"><button class="viewchip press" data-act="viewmenu" aria-haspopup="menu" aria-expanded="false" title="View: what PDFBrick puts first for your work"></button><div class="menu viewmenu" role="menu" hidden></div></div>
      <button class="iconbtn press daynight" data-act="daynight" style="align-self:center"><span class="dn-moon">${icons.moon}</span><span class="dn-sun">${icons.sun}</span></button>
      <button class="iconbtn press" data-act="settings" aria-label="Settings" title="Settings" style="align-self:center;margin-right:10px">${icons.settings}</button>
    </header>
    <div class="banner-slot"></div>
    <div class="live-slot"></div>
    <div class="next-slot"></div>
    <div class="ribbon">
      <div class="navarrows"><button class="iconbtn press" data-nav="back" aria-label="Back (Alt+Left)" title="Back (Alt+Left)" disabled><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg></button><button class="iconbtn press" data-nav="forward" aria-label="Forward (Alt+Right)" title="Forward (Alt+Right)" disabled><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
      <div role="tablist" aria-label="Workspaces" style="display:flex;gap:4px">${TABS.map(t => `<button class="tab" role="tab" data-ws="${t.id}">${t.label}</button>`).join('')}</div>
 <div class="spacer"></div>
      <button class="readmode press" data-act="readmode" hidden title="Back to the reading view: just the pages. Edits are put into the PDF first."><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2z"/><path d="M12 6v14"/></svg>Read</button>
      <button class="foldtools press" data-act="foldtools" aria-pressed="false"></button>
      <label class="search">${icons.search.replace('class="ico"', 'class="ico sm"')}
        <input id="q" placeholder="Search tools, files and text" aria-label="Search tools, files and the text of open files" autocomplete="off" spellcheck="false">
        <span class="count">Ctrl+F</span></label>
      <button class="iconbtn press desktop-only" data-act="folders" aria-label="Search folders on this PC (Ctrl+Shift+F)" title="Search folders on this PC (Ctrl+Shift+F)" style="align-self:center"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v3"/><path d="M3 7v10a2 2 0 0 0 2 2h6"/><circle cx="17" cy="17" r="3"/><path d="m21 21-1.8-1.8"/></svg></button>
      <button class="iconbtn press" data-act="terminal" aria-pressed="false" aria-label="Terminal (Ctrl+\`)" title="Terminal (Ctrl+\`)" style="align-self:center">${icons.terminal}</button>
    </div>
    <div class="wsrow"><div class="ws"></div></div>
    <footer class="status" aria-live="polite"></footer>
  </div>`;

  viewChip(app);
  void import('./toolfold').then(m => m.wireToolFold(app.querySelector<HTMLElement>('.app')!));
  void import('./nav').then(m => m.wireNav(goTo, () => state.workspace, fn => onRefresh(fn)));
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
    if (act === 'sitehome') {
      /* PDFBrick Web lives under the website: its home page is the list of tools. Unsaved work is kept for recovery. */
      const open = controller.list().length;
      const go = () => { location.href = new URL('../', location.href).href; };
      if (!open) { go(); return; }
      void import('./form').then(async f => { if (await f.ask(`Go back to the list of tools? ${open} open file${open === 1 ? '' : 's'} close here; unsaved changes are kept and offered next time you open PDFBrick Web.`, 'Go back')) go(); });
      return;
    }
    if (act === 'newmenu') void import('../office/newfile').then(m => m.newMenu(e.target instanceof Element ? (e.target.closest('button') as HTMLElement) : document.body));
    if (act === 'settings') { state.workspace = 'settings'; refresh('chrome', 'workspace'); }
    if (act === 'daynight') toggleDayNight(app);
    if (act === 'viewmenu') toggleViewMenu(app);
    // only the View menu's items; the Tools screen's tiles/list/question switch also uses data-view
    const vid = el.closest<HTMLElement>('.viewmenu [data-view]')?.dataset.view;
    if (vid) chooseView(app, vid);
    if (act === 'projmenu') void toggleProjectMenu(app);
    if (act === 'folders') void import('../search/folders').then(m => m.openFolderSearch());
    if (act === 'terminal') void import('../terminal/terminal').then(m => m.toggleTerminal());
    if (act === 'restore') void restoreRecovered();
    if (act === 'discard') void discardRecovered();
  });

  const q = $<HTMLInputElement>('#q', app)!;
  // the box also finds tools, open and recent files and lessons as you type (omni.ts); Enter with nothing picked
  // searches the text of the open files, as before
  void import('../search/omni').then(m => m.attachOmni(q, () => { state.search.query = q.value; if (state.workspace !== 'home' || state.atStart) { state.workspace = 'home'; state.atStart = false; refresh('chrome', 'workspace', 'doc'); } void runSearch(); }));
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (q.value === state.search.query && state.search.hits.length) stepHit(e.shiftKey ? -1 : 1);
      else { state.search.query = q.value; if (state.workspace !== 'home' || state.atStart) { state.workspace = 'home'; state.atStart = false; refresh('chrome', 'workspace', 'doc'); } void runSearch(); }
    }
    if (e.key === 'Escape') { state.search.open = false; state.search.hits = []; q.blur(); refresh('search', 'pages'); }
  });

  app.addEventListener('contextmenu', e => {
    const ft = (e.target as HTMLElement).closest<HTMLElement>('.filetabs [data-doc]'); if (!ft) return;
    e.preventDefault(); const r = ft.getBoundingClientRect();
    void import('./pins').then(m => m.tabMenu(ft.dataset.doc!, e.clientX || r.left, e.clientY || r.bottom));
  });

  // Drop PDFs anywhere in the window to open them.
  app.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  app.addEventListener('drop', async e => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    // every kind of file PDFBrick opens (the registry), and the general ones it opens by contents
    const { ALL_EXTS, BY_CONTENT } = await import('../formats/registry');
    const exts = new Set([...ALL_EXTS, ...BY_CONTENT]);
    const pdfs = [...e.dataTransfer.files].filter(f => exts.has(f.name.toLowerCase().split('.').pop() ?? '') || f.type === 'application/pdf');
    if (pdfs.length) await openFiles(await readFiles(pdfs));
    const left = [...e.dataTransfer.files].filter(f => !pdfs.includes(f));
    if (left.length) toast(`${left.slice(0, 3).map(f => f.name).join(', ')}${left.length > 3 ? ` and ${left.length - 3} more` : ''}: PDFBrick does not open ${left.length === 1 ? 'this kind of file' : 'these kinds of files'}.`, 'bad');
  });

  // Keyboard shortcuts act instantly; none of them animate.
  window.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    const typing = (e.target as HTMLElement).matches('input, textarea, select');
    if (mod && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); void import('../search/folders').then(m => m.openFolderSearch()); }
    else if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); const rq = document.documentElement.hasAttribute('data-reading') ? document.querySelector<HTMLInputElement>('.readbar .rsearch input') : null; (rq ?? q).focus(); (rq ?? q).select(); }
    else if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); void openFiles(); }
    else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); void saveActive(); }
    else if (mod && !e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); void import('./print').then(m => m.printActive()); }
    else if (mod && !typing && e.key.toLowerCase() === 'z' && state.activeDoc) { e.preventDefault(); e.shiftKey ? controller.redo(state.activeDoc) : controller.undo(state.activeDoc); }
    else if (mod && !typing && e.key.toLowerCase() === 'y' && state.activeDoc) { e.preventDefault(); controller.redo(state.activeDoc); }
    else if (mod && !typing && (e.key === '=' || e.key === '+' || e.key === '-') && state.workspace === 'home') { e.preventDefault(); document.querySelector<HTMLElement>(e.key === '-' ? '[data-act="zoom-out"]' : '[data-act="zoom-in"]')?.click(); }
    else if (e.ctrlKey && e.code === 'Backquote') { e.preventDefault(); void import('../terminal/terminal').then(m => m.toggleTerminal()); }
  });

  // Unsaved work. In a browser, the browser's own "Leave site?" warning. In the desktop app that warning cannot show, and a
  // reload (F5) then waited for it forever with the page frozen; closing the window did not ask at all. There, closing
  // asks in PDFBrick's own window, and a reload goes ahead (crash recovery offers the unsaved files back).
  const unsaved = () => controller.list().filter(d => controller.isDirty(d.id) || drawings.isDirty(d.id));
  void import('./native').then(n => {
    if (!n.isTauri()) { window.addEventListener('beforeunload', e => { if (unsaved().length) e.preventDefault(); }); return; }
    void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
      const w = getCurrentWindow();
      void w.onCloseRequested(async e => {
        const list = unsaved(); if (!list.length) return;
        e.preventDefault();
        const what = list.length === 1 ? `${list[0].name} has` : `${list.length} files have`;
        if (await ask(`${what} unsaved changes. Close PDFBrick anyway?`, 'Close without saving')) await w.destroy();
      });
    });
  });

  onRefresh(parts => {
    if (parts.has('chrome')) { renderChrome(app); viewChip(app); }
    if (parts.has('chrome') || parts.has('workspace') || parts.has('doc')) void import('./reader').then(m => m.apply());
    if (parts.has('workspace') || mounted !== state.workspace) mountWorkspace(app);
    if (state.workspace !== 'home') state.atStart = false;
    if (state.workspace === 'home' && homeMounted) void updateHome(parts);
    if ((state.workspace === 'draw' || state.workspace === 'edit' || state.workspace === 'inspect') && parts.has('doc') && !parts.has('workspace')) mountWorkspace(app);
    if (state.workspace === 'tools' && parts.has('workspace')) updateToolbox();
    if (parts.has('status') || parts.has('chrome')) renderStatus(app);
    if (parts.has('chrome') || parts.has('doc') || parts.has('workspace')) { const slot = app.querySelector<HTMLElement>('.next-slot'); if (slot) void import('../onboard/next').then(m => m.renderNext(slot)); }
  });
  refresh('chrome', 'workspace', 'status');
  syncDayNight(app);
  document.addEventListener('pdfbrick-project', () => void syncProject(app));
  void listenForFiles((mode, paths) => void fromExplorer(mode, paths).finally(() => void import('./opening').then(m => m.hideOpening())));
  void import('../ui/settings').then(m => { if (m.loadPrefs().explorerMenu !== 'off') void import('./native').then(n => n.setContextMenu(true)); });
  // listed in Windows' Open with and Default apps as a PDF reader (the person still chooses it there)
  void import('./native').then(n => n.pdfReader(false));
  void import('./native').then(n => { if (n.isTauri()) void import('./pins').then(m => m.openPinned()); });
}

/** The house tab: the start screen, with the open files left in their tabs. Drawings go into the PDF first, as
 *  when leaving Edit or Draw any other way. */
function showStart() {
  if (state.atStart && state.workspace === 'home') return;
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
  m.innerHTML = `${p.books.map(b => `<button role="menuitem" data-book="${esc(b.id)}">${row('sheet', b.name, 'Workbook in this project')}</button>`).join('')}
    <button role="menuitem" data-p="story">${row('story', 'Story', "The project's story")}</button>
    <button role="menuitem" data-p="save">${row('save', 'Save project', '.brick: files, workbooks, story')}</button>
    <button role="menuitem" data-p="savepdf">${row('packed', 'Save project inside a PDF', 'One PDF anyone can read')}</button>
    <button role="menuitem" data-p="close">${row('close', 'Close project', 'Open files stay open')}</button>`;
  m.hidden = false; btn.setAttribute('aria-expanded', 'true');
  (m.querySelector('button') as HTMLElement).focus();
  const done = () => { m.hidden = true; btn.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', out, true); };
  const out = (e: Event) => { if (!m.parentElement!.contains(e.target as Node)) done(); };
  addEventListener('pointerdown', out, true);
  m.onkeydown = e => { if (e.key === 'Escape') { done(); btn.focus(); } };
  m.onclick = async e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!t) return;
    done();
    if (t.dataset.book) { const wb = pr.currentProject()?.books.find(b => b.id === t.dataset.book); if (wb) (await import('../office/sheet')).openSheet(undefined, wb); }
    if (t.dataset.p === 'story') (await import('../story/editor')).openStory();
    if (t.dataset.p === 'save') await pr.saveProject();
    if (t.dataset.p === 'savepdf') await pr.saveProjectPdf();
    if (t.dataset.p === 'close') pr.closeProject();
  };
}

/** The day/night button: swaps light and dark at once. Only the sun and moon cross-fade;
 *  colours change instantly, because fading every colour on screen reads as flicker. */
function toggleDayNight(app: HTMLElement) {
  // from "Match Windows", one press goes to the other look; pressing again when that matches Windows goes back to following it
  const next = isDark() ? 'light' : 'dark', sysDark = matchMedia('(prefers-color-scheme: dark)').matches;
  state.prefs = { ...state.prefs, theme: state.prefs.theme !== 'system' && (next === 'dark') === sysDark ? 'system' : next };
  applyPrefs(state.prefs); savePrefs(state.prefs); syncDayNight(app);
}
function syncDayNight(app: HTMLElement) {
  const b = $('.daynight', app); if (!b) return;
  const dark = isDark(), label = dark ? 'Switch to day' : 'Switch to night';
  b.classList.toggle('night', dark); b.setAttribute('aria-label', label); b.title = label;
}

const HOME_ICON = '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/></svg>';
const PIN_ICON = '<svg class="ico sm pinmark" viewBox="0 0 24 24" aria-label="Pinned"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/></svg>';
let pinnedNow = new Set<string>();
function renderChrome(app: HTMLElement) {
  pinnedNow = new Set(pins().map(p => p.path.toLowerCase()));
  const atStart = state.atStart || !controller.list().length;
  const pinned = (id: string) => pinnedNow.has((pathOf(id) ?? '').toLowerCase());
  const docs = [...controller.list()].sort((a, b) => Number(pinned(b.id)) - Number(pinned(a.id)));
  $('.filetabs', app)!.innerHTML = `<div class="filetab hometab" role="tab" data-start aria-selected="${atStart}" title="Start screen" aria-label="Start screen">${HOME_ICON}</div>` + docs.map(d =>
    `<div class="filetab" role="tab" data-doc="${d.id}" aria-selected="${!atStart && d.id === state.activeDoc}" title="${esc(d.name)}${pinned(d.id) ? ' (pinned: opens each time PDFBrick starts; right-click to unpin)' : ' (right-click to pin)'}">
      ${pinned(d.id) ? PIN_ICON : ''}${controller.isDirty(d.id) || drawings.isDirty(d.id) ? '<span class="dot" aria-label="Unsaved changes"></span>' : ''}<span>${esc(d.name)}</span>
      <button class="iconbtn" data-close-doc="${d.id}" aria-label="Close ${esc(d.name)}">${icons.close.replace('class="ico"', 'class="ico sm"')}</button></div>`).join('');
  app.querySelectorAll<HTMLElement>('[data-ws]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.ws === state.workspace)));
  const rm = app.querySelector<HTMLButtonElement>('[data-act="readmode"]');
  /* on every tab while a PDF is open, File too: File's own Read is in its tool row, which folding hides */
  if (rm) rm.hidden = !state.activeDoc;
  const slot = $('.banner-slot', app)!;
  slot.innerHTML = state.recoveryOffer.length
    ? `<div class="banner" role="alert">PDFBrick closed before ${state.recoveryOffer.map(r => `${esc(r.name)} (${new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })})`).join(', ')} ${state.recoveryOffer.length === 1 ? 'was' : 'were'} saved.
        <div class="spacer"></div><button class="secondary press" data-act="discard">Discard</button><button class="primary press" data-act="restore">Restore</button></div>` : '';
}

function mountWorkspace(app: HTMLElement) {
  const old = $('.ws', app)!;
  const el = document.createElement('div');
  el.className = 'ws';
  old.replaceWith(el);
  if (mounted === 'draw') unmountDraw();
  if (mounted === 'edit') unmountEdit();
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
  else if (state.workspace === 'settings') mountSettings(el);
  else if (state.workspace === 'draw') mountDraw(el);
  else if (state.workspace === 'edit') mountEdit(el);
  else if (state.workspace === 'inspect') mountInspect(el);
  else mountPlaceholder(el, state.workspace);
}

function renderStatus(app: HTMLElement) {
  const s = $('.status', app)!;
  const id = state.activeDoc;
  if (!id) { s.innerHTML = '<span>No file open</span>'; return; }
  const rev = controller.current(id);
  const dirty = controller.isDirty(id);
  const sel = state.selection.length > 1 ? `<span>${state.selection.length} pages selected</span>` : '';
  const hits = state.search.open && state.search.hits.length ? `<span>${state.search.active + 1} of ${state.search.hits.length} hits</span>` : '';
  s.innerHTML = `<span>Page ${state.currentPage + 1} of ${rev.pageCount}</span><span>${Math.round(state.zoom * 100)}%</span>${sel}${hits}
    <div class="spacer"></div><span>${esc(rev.label)}</span>
    ${dirty ? '<span>Unsaved changes</span>' : `<span class="ok">${icons.check.replace('class="ico"', 'class="ico sm"')}Saved</span>`}`;
}

/** Leaving Edit or Draw puts what was typed and drawn onto the pages (kept editable), so Home,
 *  Tools and Inspect show it instead of blank pages. */
/** Read (any workspace): what was edited is put into the PDF, then the file shows in the reading view. */
async function readMode() {
  const id = state.activeDoc;
  if (!id) return;
  if (drawings.isDirty(id)) { const { commitDrawings } = await import('../draw/commit'); if (!(await commitDrawings(id, 'editable', true))) return; }
  const { readDoc } = await import('./reader');
  readDoc(id);
}

async function goTo(next: Workspace) {
  const id = state.activeDoc, from = state.workspace;
  if (id && next !== from && (from === 'edit' || from === 'draw') && drawings.isDirty(id)) {
    const { commitDrawings } = await import('../draw/commit');
    await commitDrawings(id, 'editable', true);
  }
  state.workspace = next; refresh('chrome', 'workspace', 'doc', 'search');
}
