import { ask } from '../app/form';
import { state, refresh } from '../app/state';
import { applyPrefs, savePrefs, OPTIONS, ACCENTS, PACKS, type Prefs } from '../ui/settings';
import { icons } from '../ui/icons';
import { VIEWS, viewOf, switchView, resetView, changed, VIEW_ICON } from '../ui/views';
import { toast } from '../app/dom';
import { controller } from '../app/state';
import { SHORTCUTS } from '../app/shortcuts';
import { OCR_LANGS } from '../tools/optimize/ocr-langs';
import { row } from '../ui/rows';

let root: HTMLElement;
// one page, read top to bottom; the list on the left goes to each part
const SECTIONS: [id: string, name: string][] = [['appearance', 'Appearance'], ['view', 'View and packs'], ['opening', 'Opening and saving'], ['search', 'Search'], ['privacy', 'Privacy and data'], ['performance', 'Performance'], ['ocr', 'OCR languages'], ['keys', 'Keyboard shortcuts'], ['about', 'About and licences']];
const desktop = () => '__TAURI_INTERNALS__' in window;

/** What PDFBrick keeps on this PC, each with what clearing it does. */
const KEPT: { id: string; name: string; what: string; clear: () => Promise<void> }[] = [
  { id: 'crash', name: 'Crash copies', what: 'Copies of unsaved work, offered after a crash.', clear: async () => { (await import('../core/recovery')).recovery.clear(); state.recoveryOffer = []; } },
  { id: 'recent', name: 'Recent files', what: 'The list of files you opened lately, on the start screen.', clear: async () => (await import('../app/native')).clearRecent() },
  { id: 'index', name: 'Folder search index', what: 'The words read from files in the folders you search. The folders you chose stay.', clear: async () => (await import('../search/folders')).forgetIndex() },
  { id: 'story', name: 'Story', what: 'The story you are making (scenes and their pictures).', clear: () => new Promise<void>(res => { const r = indexedDB.deleteDatabase('pdfbrick-story'); r.onsuccess = r.onerror = r.onblocked = () => res(); }) },
  { id: 'workflows', name: 'Saved workflows', what: 'Your workflows, with the passwords of any Add password step in them.', clear: async () => { for (const k of ['pdfbrick.workflows', 'pdfbrick.workflows.offered']) localStorage.removeItem(k); } },
  { id: 'watches', name: 'Watched folders', what: 'The folders that run a workflow when files arrive, and where each file got to.', clear: async () => { (await import('../workflow/watch')).stop(); for (const k of ['pdfbrick.watches', 'pdfbrick.watch.journal']) localStorage.removeItem(k); } },
  { id: 'runlog', name: 'Workflow run log', what: 'Which files each workflow ran on, and how it went.', clear: async () => localStorage.removeItem('pdfbrick.runlog') },
  { id: 'signature', name: 'Saved signature', what: 'The signature you drew or typed, for signing again.', clear: async () => localStorage.removeItem('pdfbrick.signature') },
  { id: 'terminal', name: 'Terminal files and history', what: 'Files in ~ in the Terminal, and the commands typed there.', clear: async () => { for (const k of ['pdfbrick.terminal.history', 'pdfbrick.terminal.home']) localStorage.removeItem(k); } },
];

export function mountSettings(el: HTMLElement) {
  root = el;
  root.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-back]')) { state.workspace = 'home'; refresh('chrome', 'workspace', 'doc'); return; }
    if (el.closest('[data-report]')) { void import('../onboard/report').then(m => m.reportProblem()); return; }
    if (el.closest('[data-limits]')) { void import('../onboard/limits').then(m => m.openLimits()); return; }
    if (el.closest('[data-news]')) { void import('../onboard/whatsnew').then(m => m.openNews()); return; }
    if (el.closest('[data-privacy]')) { void import('../onboard/privacy').then(m => m.showPrivacy()); return; }
    if (el.closest('[data-reader]')) { void import('../app/native').then(m => m.pdfReader(true)); return; }
    if (el.closest('[data-learn]')) { void import('../onboard/lessons').then(m => m.openLessons()); return; }
    if (el.closest('[data-folders]')) { void import('../search/folders').then(m => m.openFolderSearch()); return; }
    const link = el.closest<HTMLElement>('[data-url]')?.dataset.url;
    if (link) { void import('../onboard/report').then(m => m.openLink(link)); return; }
    const go = el.closest<HTMLElement>('[data-go]')?.dataset.go;
    if (go) { root.querySelector(`#set-${go}`)?.scrollIntoView({ block: 'start' }); root.querySelectorAll('[data-go]').forEach(b => b.toggleAttribute('aria-current', b === el.closest('[data-go]'))); return; }
    const clear = KEPT.find(k => k.id === el.closest<HTMLElement>('[data-clear]')?.dataset.clear);
    if (clear) {
      void ask(`Clear ${clear.name.toLowerCase()}?\n\n${clear.what}\n\nThis cannot be undone.`).then(yes => { if (yes) void clear.clear().then(() => { toast(`${clear.name} cleared.`); refresh('chrome'); renderSettings(); }); });
      return;
    }
    const vw = el.closest<HTMLElement>('[data-setview]')?.dataset.setview;
    if (vw) { state.prefs = switchView(state.prefs, vw); applyPrefs(state.prefs); savePrefs(state.prefs); renderSettings(); refresh('chrome'); return; }
    if (el.closest('[data-viewreset]')) { state.prefs = resetView(state.prefs); applyPrefs(state.prefs); savePrefs(state.prefs); renderSettings(); refresh('chrome'); return; }
    const opt = el.closest<HTMLElement>('[data-key]');
    if (!opt) return;
    const key = opt.dataset.key as keyof Prefs;
    const raw = opt.dataset.v!;
    (state.prefs as unknown as Record<string, unknown>)[key] = key === 'textSize' ? Number(raw) : raw;
    applyPrefs(state.prefs); savePrefs(state.prefs); renderSettings();
    if (key === 'explorerMenu') void import('../app/native').then(n => n.setContextMenu(raw === 'on'));
  });
  renderSettings();
}

export function renderSettings() {
  // a change redraws the page: keyboard focus and scroll stay where they were
  const was = document.activeElement as HTMLElement | null, scroller = root.querySelector<HTMLElement>('.settings main, .settings');
  const top = scroller?.scrollTop ?? 0;
  const keyOf = (e: HTMLElement | null) => e && root.contains(e) ? (e.dataset.key ? `[data-key="${e.dataset.key}"][data-v="${CSS.escape(e.dataset.v ?? '')}"]` : e.dataset.setview ? `[data-setview="${CSS.escape(e.dataset.setview)}"]` : e.hasAttribute('data-viewreset') ? '[data-viewreset]' : '') : '';
  const again = keyOf(was);
  draw();
  if (again) root.querySelector<HTMLElement>(again)?.focus({ preventScroll: true });
  const sc = root.querySelector<HTMLElement>('.settings main, .settings'); if (sc) sc.scrollTop = top;
}

let drawKeys: [string, string][] = [];
void import('../workspaces/draw').then(m => { drawKeys = m.TOOLS.filter(t => t.key).map(t => [t.key.toUpperCase(), t.label]); });

function draw() {
  const p = state.prefs as unknown as Record<string, unknown>;
  const seg = (o: (typeof OPTIONS)[number]) => `<div><p class="lbl">${o.label}</p><p class="hint">${o.hint}</p>
    <div class="seg" role="radiogroup" aria-label="${o.label}">${o.opts.map(x =>
      `<button role="radio" data-key="${o.key}" data-v="${x.v}" aria-checked="${p[o.key] === x.v}">${x.label}</button>`).join('')}</div></div>`;
  const opt = (k: string) => OPTIONS.find(o => o.key === k)!;
  const mb = (n: number) => `${(n / 1048576).toFixed(n < 10 * 1048576 ? 1 : 0)} MB`;
  const keyRows = (rows: [string, string][]) => rows.map(([k, w]) => `<tr><td><kbd>${k}</kbd></td><td>${w}</td></tr>`).join('');
  root.innerHTML = `<div class="settings">
    <nav aria-label="Settings sections">
      <button class="lnk" data-back style="display:flex;align-items:center;gap:6px;color:var(--muted);margin-bottom:10px">${icons.back}Back to documents</button>
      ${SECTIONS.map(([id, name], i) => `<button class="lnk" data-go="${id}"${i === 0 ? ' aria-current="true"' : ''}>${name}</button>`).join('')}
    </nav>
    <main><div class="wrap">
      <h1 id="set-appearance">Appearance</h1>
      ${seg(OPTIONS[0])}
      <div><p class="lbl">Accent colour</p><p class="hint">Used for the active tab, selection and the main button.</p>
        <div role="radiogroup" aria-label="Accent colour" style="display:flex;gap:12px">${ACCENTS.map(a =>
          `<button class="swatch press" role="radio" data-key="accent" data-v="${a.v}" aria-checked="${state.prefs.accent === a.v}" aria-label="${a.label}" style="background:${a.hex};color:${a.hex}"></button>`).join('')}</div></div>
      <div class="grid2">${['density', 'textSize', 'motion', 'touch', 'pageBackground'].map(k => seg(opt(k))).join('')}</div>

      <h1 class="packs-h" id="set-view">View</h1>
      <p class="hint packs-hint">What PDFBrick puts first for the work you do: its packs, and the order of the start tiles and tabs. Nothing in the core is hidden. Also at the top of the window.</p>
      <div class="viewcards" role="radiogroup" aria-label="View">${VIEWS.map(v => `<button role="radio" class="viewcard" data-setview="${v.id}" aria-checked="${v.id === state.prefs.view}">${row(VIEW_ICON[v.id] ?? 'everyday', v.name, v.hint)}</button>`).join('')}</div>
      <h1 class="packs-h">Packs for your work</h1>
      <p class="hint packs-hint">Everything else in PDFBrick is the same for everyone. Packs add tools for one kind of work; turn on the ones you use. Changes here are kept with the ${viewOf(state.prefs.view).name} view.${changed(state.prefs) ? ' <button class="lnk" data-viewreset>Put them back as this view starts</button>' : ''}</p>
      <div class="packs">${PACKS.map(k => `<div class="pack"><div><p class="lbl">${k.label}</p><p class="hint">${k.hint}</p></div>
        <div class="seg" role="radiogroup" aria-label="${k.label} pack"><button role="radio" data-key="${k.key}" data-v="on" aria-checked="${p[k.key] === 'on'}">On</button><button role="radio" data-key="${k.key}" data-v="off" aria-checked="${p[k.key] !== 'on'}">Off</button></div></div>`).join('')}</div>

      <h1 class="packs-h" id="set-opening">Opening and saving</h1>
      <div class="grid2">${seg(opt('openPdf'))}${seg(opt('suggestions'))}
        ${desktop() ? `${seg(opt('explorerMenu'))}<div><p class="lbl">PDF reader</p><p class="hint">Open PDFs in PDFBrick when you double-click them. Windows asks you to choose it in Default apps.</p><button class="secondary press" data-reader>Make PDFBrick my PDF reader</button></div>` : ''}</div>

      <h1 class="packs-h" id="set-search">Search</h1>
      ${desktop() ? `<div><p class="lbl">Folders to search</p><p class="hint">Ctrl+Shift+F finds words in the PDFs, Word, Excel and text files in folders you choose. Their words are kept on this PC only. Add or remove folders and update the index there.</p><button class="secondary press" data-folders>Open folder search</button></div>`
        : '<p class="hint">Searching folders on your PC is in the PDFBrick Windows app. Here, Ctrl+F finds words in the files you have open.</p>'}

      <h1 class="packs-h" id="set-privacy">Privacy and data</h1>
      <p class="hint packs-hint">Nothing leaves this computer: no account, no uploads, no tracking. This is what PDFBrick keeps on it, and each can be cleared. <button class="linkbtn" data-privacy>Privacy policy</button></p>
      <div class="kept">${KEPT.filter(k => desktop() || !['index', 'watches'].includes(k.id)).map(k => `<div class="pack"><div><p class="lbl">${k.name}</p><p class="hint">${k.what}</p></div><button class="secondary press" data-clear="${k.id}">Clear</button></div>`).join('')}</div>

      <h1 class="packs-h" id="set-performance">Performance</h1>
      <div><p class="lbl">Undo history</p><p class="hint">How many earlier versions of each open file are kept for undo. Low memory keeps half, for a PC that slows down with large PDFs. The original and the last saved version are always kept. Open files take ${mb(controller.memoryUsed())} now.</p>
        <div class="seg" role="radiogroup" aria-label="Undo history"><button role="radio" data-key="undoMemory" data-v="normal" aria-checked="${state.prefs.undoMemory !== 'low'}">Normal</button><button role="radio" data-key="undoMemory" data-v="low" aria-checked="${state.prefs.undoMemory === 'low'}">Low memory</button></div></div>

      <h1 class="packs-h" id="set-ocr">OCR languages</h1>
      <p class="hint packs-hint">Make searchable, Paper to Data and the OCR workflow step read these ${OCR_LANGS.length} languages on this computer, two at once when a page mixes them. They come with PDFBrick, so nothing is downloaded.</p>
      <p class="langs">${OCR_LANGS.map(([, n]) => `<span class="chip">${n}</span>`).join('')}</p>

      <h1 class="packs-h" id="set-keys">Keyboard shortcuts</h1>
      ${[...SHORTCUTS, { group: 'Draw tools', keys: drawKeys }].filter(g => g.keys.length).map(g => `<p class="lbl">${g.group}</p><table class="keys">${keyRows(g.keys)}</table>`).join('')}

      <h1 class="packs-h" id="set-about">About and licences</h1>
      <p class="hint">PDFBrick ${__APP_VERSION__} (${__APP_BUILD__}). Free and open source under the Apache 2.0 licence. Mention the build when you report a problem.</p>
      <div class="about-line"><button class="lnk" data-news>What's new</button><button class="lnk" data-limits>Known limits</button><button class="lnk" data-report>Report a problem</button><button class="lnk" data-learn>Learn PDFBrick</button><button class="lnk" data-url="https://github.com/adeeb111/PDFBrick/blob/main/LICENSE">Licence</button><button class="lnk" data-url="https://github.com/adeeb111/PDFBrick/blob/main/THIRD-PARTY-NOTICES.md">Third-party notices</button></div>
    </div></main></div>`;
}
