import { state, controller, refresh, onRefresh, type Workspace } from './state';
import { esc, $, readFiles } from './dom';
import { icons } from '../ui/icons';
import { openFiles, switchDoc, closeDoc, saveActive, restoreRecovered, discardRecovered } from './actions';
import { mountHome, updateHome } from '../workspaces/home';
import { mountToolbox, updateToolbox } from '../workspaces/toolbox';
import { mountSettings } from '../workspaces/settings';
import { mountPlaceholder } from '../workspaces/placeholder';
import { mountEdit, unmountEdit } from '../workspaces/edit';
import { mountInspect } from '../workspaces/inspect';
import { mountDraw, unmountDraw } from '../workspaces/draw';
import { drawings } from '../draw/store';
import { runSearch, stepHit } from '../search/search';

const TABS: { id: Workspace; label: string }[] = [
  { id: 'home', label: 'Home' }, { id: 'edit', label: 'Edit' }, { id: 'draw', label: 'Draw' },
  { id: 'tools', label: 'Tools' }, { id: 'inspect', label: 'Inspect' },
];

let mounted: Workspace | null = null;

export function mountShell(app: HTMLElement) {
  app.innerHTML = `<div class="app">
    <header class="titlebar">
      <div class="brand">${icons.logo}PDFBrick</div>
      <div class="filetabs" role="tablist" aria-label="Open files"></div>
      <button class="iconbtn press" data-act="newmenu" aria-label="New or open" title="New or open (Ctrl+O opens)" style="align-self:center">${icons.plus}</button>
      <div class="spacer"></div>
      <button class="iconbtn press" data-act="settings" aria-label="Settings" title="Settings" style="align-self:center;margin-right:10px">${icons.settings}</button>
    </header>
    <div class="banner-slot"></div>
    <div class="ribbon">
      <div role="tablist" aria-label="Workspaces" style="display:flex;gap:4px">${TABS.map(t => `<button class="tab" role="tab" data-ws="${t.id}">${t.label}</button>`).join('')}</div>
      <div class="spacer"></div>
      <label class="search">${icons.search.replace('class="ico"', 'class="ico sm"')}
        <input id="q" placeholder="Search all open files" aria-label="Search all open files" autocomplete="off" spellcheck="false">
        <span class="count">Ctrl+F</span></label>
    </div>
    <div class="ws"></div>
    <footer class="status" aria-live="polite"></footer>
  </div>`;

  app.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    const ws = el.closest<HTMLElement>('[data-ws]');
    if (ws) { void goTo(ws.dataset.ws as Workspace); return; }
    const close = el.closest<HTMLElement>('[data-close-doc]');
    if (close) { e.stopPropagation(); void closeDoc(close.dataset.closeDoc!); return; }
    const ft = el.closest<HTMLElement>('[data-doc]');
    if (ft) { switchDoc(ft.dataset.doc!); return; }
    const act = el.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'new') void openFiles();
    if (act === 'newmenu') void import('../office/newfile').then(m => m.newMenu(e.target instanceof Element ? (e.target.closest('button') as HTMLElement) : document.body));
    if (act === 'settings') { state.workspace = 'settings'; refresh('chrome', 'workspace'); }
    if (act === 'restore') void restoreRecovered();
    if (act === 'discard') void discardRecovered();
  });

  const q = $<HTMLInputElement>('#q', app)!;
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (q.value === state.search.query && state.search.hits.length) stepHit(e.shiftKey ? -1 : 1);
      else { state.search.query = q.value; if (state.workspace !== 'home') { state.workspace = 'home'; refresh('chrome', 'workspace', 'doc'); } void runSearch(); }
    }
    if (e.key === 'Escape') { state.search.open = false; state.search.hits = []; q.blur(); refresh('search', 'pages'); }
  });

  // Drop PDFs anywhere in the window to open them.
  app.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  app.addEventListener('drop', async e => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    const pdfs = [...e.dataTransfer.files].filter(f => /\.(pdf|docx|pptx|xlsx|xlsm|csv|tsv)$/i.test(f.name) || f.type === 'application/pdf');
    if (pdfs.length) await openFiles(await readFiles(pdfs));
  });

  // Keyboard shortcuts act instantly; none of them animate.
  window.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    const typing = (e.target as HTMLElement).matches('input, textarea, select');
    if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); q.focus(); q.select(); }
    else if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); void openFiles(); }
    else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); void saveActive(); }
    else if (mod && !typing && e.key.toLowerCase() === 'z' && state.activeDoc) { e.preventDefault(); e.shiftKey ? controller.redo(state.activeDoc) : controller.undo(state.activeDoc); }
    else if (mod && !typing && e.key.toLowerCase() === 'y' && state.activeDoc) { e.preventDefault(); controller.redo(state.activeDoc); }
  });

  window.addEventListener('beforeunload', e => {
    if (controller.list().some(d => controller.isDirty(d.id) || drawings.isDirty(d.id))) e.preventDefault();
  });

  onRefresh(parts => {
    if (parts.has('chrome')) renderChrome(app);
    if (parts.has('workspace') || mounted !== state.workspace) mountWorkspace(app);
    if (state.workspace === 'home') void updateHome(parts);
    if ((state.workspace === 'draw' || state.workspace === 'edit' || state.workspace === 'inspect') && parts.has('doc') && !parts.has('workspace')) mountWorkspace(app);
    if (state.workspace === 'tools' && parts.has('workspace')) updateToolbox();
    if (parts.has('status') || parts.has('chrome')) renderStatus(app);
  });
  refresh('chrome', 'workspace', 'status');
}

function renderChrome(app: HTMLElement) {
  $('.filetabs', app)!.innerHTML = controller.list().map(d =>
    `<div class="filetab" role="tab" data-doc="${d.id}" aria-selected="${d.id === state.activeDoc}" title="${esc(d.name)}">
      ${controller.isDirty(d.id) || drawings.isDirty(d.id) ? '<span class="dot" aria-label="Unsaved changes"></span>' : ''}<span>${esc(d.name)}</span>
      <button class="iconbtn" data-close-doc="${d.id}" aria-label="Close ${esc(d.name)}">${icons.close.replace('class="ico"', 'class="ico sm"')}</button></div>`).join('');
  app.querySelectorAll<HTMLElement>('[data-ws]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.ws === state.workspace)));
  const slot = $('.banner-slot', app)!;
  slot.innerHTML = state.recoveryOffer.length
    ? `<div class="banner" role="alert">PDFBrick closed before ${state.recoveryOffer.map(r => esc(r.name)).join(', ')} ${state.recoveryOffer.length === 1 ? 'was' : 'were'} saved.
        <div class="spacer"></div><button class="secondary press" data-act="discard">Discard</button><button class="primary press" data-act="restore">Restore</button></div>` : '';
}

function mountWorkspace(app: HTMLElement) {
  const old = $('.ws', app)!;
  const el = document.createElement('div');
  el.className = 'ws';
  old.replaceWith(el);
  if (mounted === 'draw') unmountDraw();
  if (mounted === 'edit') unmountEdit();
  mounted = state.workspace;
  const hasDocs = controller.list().length > 0;
  if (state.workspace === 'home') {
    if (!hasDocs) return mountEmpty(el);
    mountHome(el);
    void updateHome(new Set(['doc', 'search']));
  } else if (state.workspace === 'tools') { mountToolbox(el); updateToolbox(); }
  else if (state.workspace === 'settings') mountSettings(el);
  else if (state.workspace === 'draw') mountDraw(el);
  else if (state.workspace === 'edit') mountEdit(el);
  else if (state.workspace === 'inspect') mountInspect(el);
  else mountPlaceholder(el, state.workspace);
}

function mountEmpty(el: HTMLElement) {
  el.innerHTML = `<div class="empty"><div class="drop">
    ${icons.open.replace('class="ico"', 'class="ico" style="width:32px;height:32px;color:var(--accent)"')}
    <h1>Open a file to start</h1><p>Drop PDFs, Word, PowerPoint or Excel files here, or start something new. Nothing leaves this PC.</p>
    <div class="startrow"><button class="primary press" data-act="new">Choose files</button>
    <button class="secondary press" data-start="doc">Blank document</button><button class="secondary press" data-start="ppt">Blank presentation</button><button class="secondary press" data-start="xls">Blank spreadsheet</button></div></div></div>`;
  el.querySelector('.startrow')!.addEventListener('click', async e => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-start]')?.dataset.start; if (!k) return;
    const m = await import('../office/newfile');
    if (k === 'doc') void m.newDocument(); if (k === 'ppt') void m.newPresentation(); if (k === 'xls') void m.newSpreadsheet();
  });
  const drop = $('.drop', el)!;
  el.addEventListener('dragenter', () => drop.classList.add('over'));
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget as Node)) drop.classList.remove('over'); });
  el.addEventListener('drop', () => drop.classList.remove('over'));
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

/** Leaving Edit or Draw on a Word-style document lays its text onto the pages first, so Home,
 *  Tools and Inspect show what was typed instead of a blank page. */
async function goTo(next: Workspace) {
  const id = state.activeDoc, from = state.workspace;
  if (id && next !== from && (from === 'edit' || from === 'draw') && drawings.isDirty(id)) {
    const [{ flowFrame }, { commitDrawings }] = await Promise.all([import('../office/flow'), import('../draw/commit')]);
    if (flowFrame(drawings.allPages(id).get(0))) await commitDrawings(id, 'editable', true);
  }
  state.workspace = next; refresh('chrome', 'workspace', 'doc', 'search');
}
