import { onLinux } from '../core/system';
import { ask } from '../app/form';
import { state, refresh } from '../app/state';
import { applyPrefs, savePrefs, OPTIONS, ACCENTS, PACKS, DEFAULT_PREFS, type Prefs } from '../ui/settings';
import { icons } from '../ui/icons';
import { VIEWS, viewOf, switchView, resetView, changed, VIEW_ICON } from '../ui/views';
import { toast, esc } from '../app/dom';
import { t, tn, LANGS, setLang, pickLang, currentLang } from '../i18n/i18n';
import { controller } from '../app/state';
import { SHORTCUTS } from '../app/shortcuts';
import { OCR_LANGS } from '../tools/optimize/ocr-langs';
import { row } from '../ui/rows';
import { intelligenceHtml, wireIntelligence } from '../ai/settings-ui';
import { aiSwitch, setAiSwitch } from '../ai/switch';

let root: HTMLElement;
// one page, read top to bottom; the list on the left goes to each part
const sections = (): [id: string, name: string][] => [['appearance', t('Appearance')], ['view', t('View and packs')], ['opening', t('Opening and saving')], ['search', t('Search')], ['privacy', t('Privacy and data')], ['intelligence', t('Intelligence')], ['performance', t('Performance')], ['ocr', t('OCR languages')], ['keys', t('Keyboard shortcuts')], ['about', t('About and licences')]];
const desktop = () => '__TAURI_INTERNALS__' in window;
/* the Microsoft Store copy: the Store brings its updates, and its right-click menu is part of its package */
const storeCopy = () => '__PDFBRICK_STORE__' in window;

/** The OCR reader's language codes as the language tags Intl knows. */
const OCR_TAG: Record<string, string> = { eng: 'en', chi_sim: 'zh-Hans', chi_tra: 'zh-Hant', hin: 'hi', spa: 'es', ara: 'ar', fra: 'fr', ben: 'bn', por: 'pt', rus: 'ru', urd: 'ur', ind: 'id', deu: 'de', jpn: 'ja', mar: 'mr', tel: 'te', tur: 'tr', tam: 'ta', vie: 'vi', kor: 'ko', ita: 'it', pan: 'pa', fas: 'fa', tha: 'th', heb: 'he', ell: 'el', guj: 'gu', ori: 'or', mal: 'ml', kan: 'kn', sin: 'si', khm: 'km', lao: 'lo', mya: 'my', amh: 'am', kat: 'ka', hye: 'hy' };
/** An OCR language named in the chosen language (the browser knows every language's name); English keeps the list's own
 *  names, and a name the browser cannot give stays English. */
function ocrName(code: string, english: string) {
  const l = currentLang();
  if (l === 'en' || !OCR_TAG[code]) return english;
  try { const n = new Intl.DisplayNames([l], { type: 'language' }).of(OCR_TAG[code]) ?? english; return n.charAt(0).toLocaleUpperCase(l) + n.slice(1); } catch { return english; }
}
/** The key column: key names stay as they are on the keyboard, the words around them are translated. */
function keyText(k: string) {
  if (k === 'Arrow keys') return t('Arrow keys');
  let m = /^Hold (.+)$/.exec(k);
  if (m) return t('Hold {key}', { key: m[1] });
  m = /^(.+) or (.+)$/.exec(k);
  if (m) return t('{a} or {b}', { a: m[1], b: m[2] });
  m = /^(.+) and (.+)$/.exec(k);
  if (m) return t('{a} and {b}', { a: m[1], b: m[2] });
  return k;
}

/** Takes a store away; throws, with the reason to show, when it is still there. */
export const dropDatabase = (name: string) => new Promise<void>((res, no) => {
  const r = indexedDB.deleteDatabase(name);
  r.onsuccess = () => res();
  r.onerror = () => no(new Error(t('This could not be cleared. Try again.')));
  r.onblocked = () => no(new Error(t('This is still open in another PDFBrick window, so it was not cleared. Close that window, then try again.')));
});

/** What PDFBrick keeps on this PC, each with what clearing it does. The question and the note after clearing are whole
 *  sentences, one per item, so each language can make the article, gender and number agree. */
const KEPT: { id: string; ask: () => string; done: () => string; name: string; what: string; clear: () => Promise<void> }[] = [
  { id: 'crash', ask: () => t('Clear the crash copies? Those of files open now with unsaved changes are kept.'), done: () => t('Crash copies cleared.'), name: 'Crash copies', what: 'Copies of unsaved work, offered after a crash.', clear: async () => (await import('../app/actions')).clearCrashCopies() },
  { id: 'kept', ask: () => t('Clear the kept copies? Your files themselves stay as they are.'), done: () => t('Kept copies removed.'), name: 'Kept copies', what: 'Earlier versions of files you saved over, to put back from History in Your files. At most 2 GB; the oldest go first.', clear: async () => { await (await import('@tauri-apps/api/core')).invoke('kept_forget', {}); } },
  { id: 'recent', ask: () => t('Clear the recent files?'), done: () => t('Recent files cleared.'), name: 'Recent files', what: 'The list of files you opened lately, on the start screen, the note of which files PDFBrick may open again by itself, and the fonts you used lately.', clear: async () => { localStorage.removeItem('pdfbrick.recentFonts'); await (await import('../app/native')).clearRecent(); } },
  { id: 'pinned', ask: () => t('Clear the pinned tabs?'), done: () => t('Pinned tabs cleared.'), name: 'Pinned tabs', what: 'The files that open again each time PDFBrick starts (their names and places).', clear: async () => { localStorage.removeItem('pdfbrick.pinned.v1'); await (await import('../app/native')).forgetOpened(); } },
  { id: 'reader', ask: () => t('Clear the reading library?'), done: () => t('Reading library cleared.'), name: 'Reading library', what: 'The books you read, with their places, covers and progress; your study cards; the passages you collected; and the page you stopped at in each file.', clear: async () => { const s = await import('../reader/store'); for (const k of ['books', 'cards', 'clips'] as const) await s.clear(k); localStorage.removeItem('pdfbrick.lastpage'); await (await import('../app/native')).forgetOpened(); } },
  { id: 'research', ask: () => t('Clear Research?'), done: () => t('Research cleared.'), name: 'Research', what: 'Your sources, findings, review answers and the PDFs you added to Research. Documents that cite them keep their citations.', clear: async () => { await dropDatabase('pdfbrick-research'); for (const k of ['pdfbrick.research.questions', 'pdfbrick.research.topic', 'pdfbrick.research.style']) localStorage.removeItem(k); } },
  { id: 'notebooks', ask: () => t('Clear your notebooks?'), done: () => t('Notebooks cleared.'), name: 'Notebooks', what: 'Every notebook in Notes, with its pages, drawings and attached files.', clear: async () => {
    if (document.querySelector('.noteapp')) throw new Error(t('Notes is open. Close it, then try again.'));
    await dropDatabase('pdfbrick-notes'); for (const k of Object.keys(localStorage)) if (k.startsWith('pdfbrick.noteDraft.')) localStorage.removeItem(k);
  } },
  { id: 'databases', ask: () => t('Clear your databases?'), done: () => t('Databases cleared.'), name: 'Databases', what: 'The databases you made in Database, with their records.', clear: async () => { await dropDatabase('pdfbrick-db'); localStorage.removeItem('pdfbrick.db.current'); } },
  { id: 'publish', ask: () => t('Clear your books in Publish?'), done: () => t('Books in Publish cleared.'), name: 'Books in Publish', what: 'The books you put together in Publish. Files already made from them stay.', clear: async () => { await dropDatabase('pdfbrick-publish'); localStorage.removeItem('pdfbrick.publish.book'); } },
  { id: 'dashboard', ask: () => t('Clear the dashboard?'), done: () => t('Dashboard cleared.'), name: 'Dashboard', what: 'Its charts and numbers, with the data kept in them.', clear: async () => localStorage.removeItem('pdfbrick.dashboard') },
  { id: 'counter', ask: () => t('Clear the print counter? The poster you printed stops working.'), done: () => t('Print counter cleared.'), name: 'Print counter', what: 'The shop and its prices, the code on its poster, the Wi-Fi name and password, and the count of the day.', clear: async () => {
    if ((await import('../counter/shop')).counterOpen()) throw new Error(t('The print counter is open. Close it, then try again.'));
    for (const k of ['pdfbrick.counter', 'pdfbrick.counter.day']) localStorage.removeItem(k);
  } },
  { id: 'author', ask: () => t('Clear your name?'), done: () => t('Your name cleared.'), name: 'Your name', what: 'The name on your comments and on the versions you add to a workspace.', clear: async () => localStorage.removeItem('pdfbrick.author') },
  { id: 'bricks', ask: () => t('Clear your drawings, with the signatures you saved from Draw?'), done: () => t('Your drawings cleared.'), name: 'Your drawings', what: 'The signatures, logos, banners and other drawings you saved in Draw to use again.', clear: async () => (await import('../draw/bricks')).clearBricks() },
  { id: 'logo', ask: () => t('Clear the saved logo?'), done: () => t('Saved logo cleared.'), name: 'Saved logo', what: 'The logo added to documents made from Word, PowerPoint and Excel files.', clear: async () => localStorage.removeItem('pdfbrick.logo') },
  { id: 'index', ask: () => t('Clear the folder search index?'), done: () => t('Folder search index cleared.'), name: 'Folder search index', what: 'The words read from files in the folders you search. The folders you chose stay.', clear: async () => (await import('../search/folders')).forgetIndex() },
  { id: 'yourfiles', ask: () => t('Clear what Your files learned? The files themselves stay where they are.'), done: () => t('What Your files learned is cleared.'), name: 'Your files', what: 'The Shelf, saved searches, your own and starred categories, and what you corrected: categories, senders and which files are versions of one document.', clear: async () => { for (const k of ['shelf', 'saved', 'learned', 'lineage', 'custom', 'starred']) localStorage.removeItem(`pdfbrick.files.${k}`); } },
  { id: 'story', ask: () => t('Clear the story?'), done: () => t('Story cleared.'), name: 'Story', what: 'The story you are making (scenes and their pictures).', clear: () => dropDatabase('pdfbrick-story') },
  { id: 'workflows', ask: () => t('Clear the saved workflows?'), done: () => t('Saved workflows cleared.'), name: 'Saved workflows', what: 'Your workflows, and the passwords and certificates given to them since PDFBrick started. Those are never kept on disk.', clear: async () => (await import('../workflow/store')).clearFlows() },
  { id: 'watches', ask: () => t('Clear the watched folders?'), done: () => t('Watched folders cleared.'), name: 'Watched folders', what: 'The folders that run a workflow when files arrive, and where each file got to.', clear: async () => { (await import('../workflow/watch')).clearWatches(); localStorage.removeItem('pdfbrick.watch.journal'); } },
  { id: 'runlog', ask: () => t('Clear the workflow run log?'), done: () => t('Workflow run log cleared.'), name: 'Workflow run log', what: 'Which files each workflow ran on, and how it went.', clear: async () => (await import('../workflow/runlog')).clearRunLog() },
  { id: 'signature', ask: () => t('Clear the saved signature?'), done: () => t('Saved signature cleared.'), name: 'Saved signature', what: 'The signatures you drew or typed, for signing again.', clear: async () => { localStorage.removeItem('pdfbrick.signature'); await (await import('../draw/bricks')).clearSignatures(); } },
  { id: 'checkrules', ask: () => t('Clear the check rules?'), done: () => t('Check rules cleared.'), name: 'Check rules', what: 'The rules you added in Inspect ▸ Before sending, with the text they look for.', clear: async () => localStorage.removeItem('pdfbrick.check.rules') /* check.ts RULES_KEY */ },
  { id: 'collect', ask: () => t('Clear the remembered Collect columns?'), done: () => t('Collect columns cleared.'), name: 'Collect columns', what: 'The columns you chose in Inspect ▸ Collect, offered again next time.', clear: async () => { localStorage.removeItem('pdfbrick.collect.columns'); (await import('./collect')).forgetColumns(); } },
  { id: 'rights', ask: () => t('Sign out of the rights servers and forget them?'), done: () => t('Signed out of the rights servers.'), name: 'Rights servers', what: 'The servers you signed in to for protected documents. What was kept for reading offline opens again after you sign in.', clear: async () => { const C = await import('../rights/client'); for (const s of C.servers()) { await C.signOut(s); C.forgetServer(s); } } },
  { id: 'terminal', ask: () => t('Clear the Terminal files and history?'), done: () => t('Terminal files and history cleared.'), name: 'Terminal files and history', what: 'Files in ~ in the Terminal, the commands typed there, and the folders it can reach.', clear: async () => { for (const k of ['pdfbrick.terminal.history', 'pdfbrick.terminal.home', 'pdfbrick.terminal.mounts']) localStorage.removeItem(k); } },
];

export function mountSettings(el: HTMLElement) {
  root = el;
  root.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-back]')) { state.workspace = 'home'; refresh('chrome', 'workspace', 'doc'); return; }
    if (el.closest('[data-report]')) { void import('../onboard/report').then(m => m.reportProblem()); return; }
    if (el.closest('[data-limits]')) { void import('../onboard/limits').then(m => m.openLimits()); return; }
    if (el.closest('[data-update]')) { void import('../app/updates').then(m => m.checkForUpdates()); return; }
    if (el.closest('[data-news]')) { void import('../onboard/whatsnew').then(m => m.openNews()); return; }
    if (el.closest('[data-privacy]')) { void import('../onboard/privacy').then(m => m.showPrivacy()); return; }
    /* (the same Default apps page: it lists .docx, .xlsx and .pptx beside .pdf) */
    if (el.closest('[data-office-app]')) { void import('../app/native').then(m => m.pdfReader(true, true)); return; }
    if (el.closest('[data-reader]')) { void import('../app/native').then(m => m.pdfReader(true)); return; }
    if (el.closest('[data-learn]')) { void import('../onboard/lessons').then(m => m.openLessons()); return; }
    if (el.closest('[data-folders]')) { void import('../search/folders').then(m => m.openFolderSearch()); return; }
    const link = el.closest<HTMLElement>('[data-url]')?.dataset.url;
    if (link) { void import('../onboard/report').then(m => m.openLink(link)); return; }
    const go = el.closest<HTMLElement>('[data-go]')?.dataset.go;
    if (go) { choseAt = Date.now(); root.querySelector(`#set-${go}`)?.scrollIntoView({ block: 'start' }); markSection(root, go); return; }
    const clear = KEPT.find(k => k.id === el.closest<HTMLElement>('[data-clear]')?.dataset.clear);
    if (clear) {
      void ask(`${clear.ask()}\n\n${t(clear.what)}\n\n${t('This cannot be undone.')}`).then(yes => { if (yes) void clear.clear().then(() => { toast(clear.done()); refresh('chrome'); renderSettings(); }, e => toast(String((e as Error)?.message ?? e), 'bad')); });
      return;
    }
    if (el.closest('[data-resetall]')) { void resetAll(); return; }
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
  root.addEventListener('change', e => {
    const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('select[data-lang]');
    if (sel) void chooseLang(sel.value);
  });
  /* arrows move in a group of choices and choose, as in any radio group (the AI choices have their own, ai/settings-ui.ts) */
  root.addEventListener('keydown', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[role="radio"][data-key], [role="radio"][data-setview]'), group = b?.closest('[role="radiogroup"]');
    if (!b || !group || e.ctrlKey || e.altKey || e.metaKey) return;
    const rtl = document.documentElement.dir === 'rtl', step = { ArrowRight: rtl ? -1 : 1, ArrowDown: 1, ArrowLeft: rtl ? 1 : -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    const all = [...group.querySelectorAll<HTMLElement>('[role="radio"]')], next = all[(all.indexOf(b) + step + all.length) % all.length];
    e.preventDefault(); next.focus(); next.click();
  });
  renderSettings();
}

export function renderSettings() {
  // a change redraws the page: keyboard focus and scroll stay where they were
  /* the page scrolls in its main part (the whole page on a narrow window): both are kept, since a selector list finds
     the outer .settings first and the place in main was lost (choosing Intelligence ▸ Ask jumped back to the top) */
  const was = document.activeElement as HTMLElement | null, scrollers = () => [root.querySelector<HTMLElement>('.settings main'), root.querySelector<HTMLElement>('.settings')];
  const tops = scrollers().map(x => x?.scrollTop ?? 0);
  const keyOf = (e: HTMLElement | null) => e && root.contains(e) ? (e.dataset.key ? `[data-key="${e.dataset.key}"][data-v="${CSS.escape(e.dataset.v ?? '')}"]` : e.dataset.setview ? `[data-setview="${CSS.escape(e.dataset.setview)}"]` : e.hasAttribute('data-viewreset') ? '[data-viewreset]' : '') : '';
  const again = keyOf(was);
  draw();
  if (again) root.querySelector<HTMLElement>(again)?.focus({ preventScroll: true });
  scrollers().forEach((x, i) => { if (x) x.scrollTop = tops[i]; });
}

/** Every setting back to how PDFBrick starts (asked first). Files, Recent, pinned files and the other things kept on this
 *  PC stay; the language and the Explorer menu follow the reset at once. */
async function resetAll() {
  if (!await ask(t('Put every setting back as PDFBrick starts? Your files, Recent and pinned files are kept.'), t('Reset'))) return;
  const was = state.prefs;
  /* the AI switch is on this page too, but kept apart (on the desktop in a file the AI apps' server reads). When it
     cannot be turned off, that has been said, and "all settings are back" is not */
  const aiOff = aiSwitch() === 'off' || await setAiSwitch('off');
  state.prefs = { ...DEFAULT_PREFS };
  applyPrefs(state.prefs); savePrefs(state.prefs);
  if (was.explorerMenu !== state.prefs.explorerMenu) void import('../app/native').then(n => n.setContextMenu(state.prefs.explorerMenu === 'on'));
  if (was.lang !== state.prefs.lang) { await setLang(pickLang(state.prefs.lang)); document.dispatchEvent(new Event('pdfbrick-lang')); }
  refresh('chrome', 'workspace');
  if (aiOff) toast(t('Settings are back as PDFBrick starts.'));
}

/** Settings ▸ Language (the menu at the top of the window, app/langmenu.ts, sets the same setting). The new words are loaded, then the app redraws in place: the shell sets its fixed words again
 *  and refreshes, and this page is drawn again. Nothing reloads, so open files,
 *  their undo history and the Terminal stay as they were. A workspace not showing now is drawn in the new language
 *  when it is next opened. */
async function chooseLang(v: string) {
  state.prefs = { ...state.prefs, lang: v }; savePrefs(state.prefs);
  await setLang(pickLang(v));
  document.dispatchEvent(new Event('pdfbrick-lang'));
  renderSettings();
}

// Draw's tools, read when the table is drawn, so their names follow a language chosen since
let drawTools: { key: string; label: string }[] = [];
void import('../workspaces/draw').then(m => { drawTools = m.TOOLS.filter(x => x.key); });
/* (the router and the radio link are the Network pack's: without it their keys do nothing) */
const drawKeys = (): [string, string][] => drawTools.filter(x => state.prefs.packNetwork === 'on' || !/^[rk]$/.test(x.key)).map(x => [x.key.toUpperCase(), x.label]);

function draw() {
  const p = state.prefs as unknown as Record<string, unknown>;
  /* In a browser the app does not know the computer runs Windows, and the Linux app knows it does not: the system choice follows this device there. */
  const optLabel = (l: string) => desktop() && !onLinux() ? t(l) : l === 'Match Windows' ? t('Match this device') : l === 'Follow Windows' ? t('Follow this device') : t(l);
  const seg = (o: (typeof OPTIONS)[number]) => `<div><p class="lbl">${esc(t(o.label))}</p><p class="hint">${esc(t(o.hint))}</p>
    <div class="seg" role="radiogroup" aria-label="${esc(t(o.label))}">${o.opts.map(x =>
      `<button role="radio" data-key="${o.key}" data-v="${x.v}" aria-checked="${p[o.key] === x.v}">${esc(optLabel(x.label))}</button>`).join('')}</div></div>`;
  const opt = (k: string) => OPTIONS.find(o => o.key === k)!;
  /* small files in kilobytes: two small PDFs open once showed as 0.0 MB */
  const mb = (n: number) => { if (n < 1048576) return `${Math.max(n ? 1 : 0, Math.round(n / 1024)).toLocaleString(currentLang())} KB`; const d = n < 10 * 1048576 ? 1 : 0; return `${(n / 1048576).toLocaleString(currentLang(), { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false })} MB`; };
  const keyRows = (rows: [string, string][]) => rows.map(([k, w]) => `<tr><td><kbd${keyText(k) === k ? ' dir="ltr"' : ''}>${esc(keyText(k))}</kbd></td><td>${esc(t(w))}</td></tr>`).join('');
  const lang = state.prefs.lang ?? 'auto';
  root.innerHTML = `<div class="settings">
    <nav aria-label="${esc(t('Settings sections'))}">
      <button class="lnk" data-back style="display:flex;align-items:center;gap:6px;color:var(--muted);margin-bottom:10px">${icons.back}${esc(t('Back to documents'))}</button>
      ${sections().map(([id, name], i) => `<button class="lnk" data-go="${id}"${i === 0 ? ' aria-current="true"' : ''}>${esc(name)}</button>`).join('')}
    </nav>
    <main><div class="wrap">
      <h1 id="set-appearance">${esc(t('Appearance'))}</h1>
      <div><label class="lbl" for="set-lang">${esc(t('Language'))}</label>
        <p class="hint">${esc(t('The translations are new. If some wording reads wrong, please tell us.'))} <button class="linkbtn" data-report>${esc(t('Report a problem'))}</button></p>
        <select id="set-lang" data-lang><option value="auto"${lang === 'auto' ? ' selected' : ''}>${esc((onLinux() ? t('Automatic: follows this computer') : t('Automatic: follows Windows')))}</option>${LANGS.map(([c, n]) => `<option value="${c}" lang="${c}"${lang === c ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
      ${seg(OPTIONS[0])}
      <div><p class="lbl">${esc(t('Accent colour'))}</p><p class="hint">${esc(t('Used for the active tab, selection and the main button.'))}</p>
        <div role="radiogroup" aria-label="${esc(t('Accent colour'))}" style="display:flex;gap:12px">${ACCENTS.map(a =>
          `<button class="swatch press" role="radio" data-key="accent" data-v="${a.v}" aria-checked="${state.prefs.accent === a.v}" aria-label="${esc(t(a.label))}" style="background:${a.hex};color:${a.hex}"></button>`).join('')}</div></div>
      <div class="grid2">${['density', 'textSize', 'motion', 'touch', 'pageBackground'].map(k => seg(opt(k))).join('')}</div>

      <h1 class="packs-h" id="set-view">${esc(t('View'))}</h1>
      <p class="hint packs-hint">${esc(t('What PDFBrick puts first for the work you do: its packs, and the order of the start tiles and tabs. Nothing in the core is hidden. Also at the top of the window.'))}</p>
      <div class="viewcards" role="radiogroup" aria-label="${esc(t('View'))}">${VIEWS.map(v => `<button role="radio" class="viewcard" data-setview="${v.id}" aria-checked="${v.id === state.prefs.view}">${row(VIEW_ICON[v.id] ?? 'everyday', v.name, v.hint)}</button>`).join('')}</div>
      <h1 class="packs-h">${esc(t('Packs for your work'))}</h1>
      <p class="hint packs-hint">${esc(t('Everything else in PDFBrick is the same for everyone. Packs add tools for one kind of work; turn on the ones you use. Changes here are kept with the {view} view.', { view: viewOf(state.prefs.view).name }))}${changed(state.prefs) ? ` <button class="lnk" data-viewreset>${esc(t('Put them back as this view starts'))}</button>` : ''}</p>
      <div class="packs">${PACKS.map(k => `<div class="pack"><div><p class="lbl">${esc(t(k.label))}</p><p class="hint">${esc(t(k.hint))}</p></div>
        <div class="seg" role="radiogroup" aria-label="${esc(t('{pack} pack', { pack: t(k.label) }))}"><button role="radio" data-key="${k.key}" data-v="on" aria-checked="${p[k.key] === 'on'}">${esc(t('On'))}</button><button role="radio" data-key="${k.key}" data-v="off" aria-checked="${p[k.key] !== 'on'}">${esc(t('Off'))}</button></div></div>`).join('')}</div>

      <h1 class="packs-h" id="set-opening">${esc(t('Opening and saving'))}</h1>
      <div class="grid2">${seg(opt('openPdf'))}${seg(opt('suggestions'))}
        ${desktop() ? `${storeCopy() || onLinux() ? '' : seg(opt('explorerMenu'))}<div><p class="lbl">${esc(t('PDF reader'))}</p><p class="hint">${esc((onLinux() ? t('Open PDFs in PDFBrick when you double-click them.') : t('Open PDFs in PDFBrick when you double-click them. Windows asks you to choose it in Default apps.')))}</p><button class="secondary press" data-reader>${esc(t('Make PDFBrick my PDF reader'))}</button></div><div><p class="lbl">${esc(t('Documents app'))}</p><p class="hint">${esc((onLinux() ? t('Open Word, Excel and PowerPoint files in PDFBrick when you double-click them.') : t('Open Word, Excel and PowerPoint files in PDFBrick when you double-click them. Windows asks you to choose it for each type in Default apps.')))}</p><button class="secondary press" data-office-app>${esc(t('Make PDFBrick my documents app'))}</button></div>` : ''}</div>

      <h1 class="packs-h" id="set-search">${esc(t('Search'))}</h1>
      ${desktop() ? `<div><p class="lbl">${esc(t('Folders to search'))}</p><p class="hint">${esc(t('{key} finds words in the PDFs, Word, Excel and text files in folders you choose. Their words are kept on this PC only. Add or remove folders and update the index there.', { key: 'Ctrl+Shift+F' }))}</p><button class="secondary press" data-folders>${esc(t('Open folder search'))}</button></div>`
        : `<p class="hint">${esc(t('Searching folders on your PC is in the PDFBrick Windows app. Here, {key} finds words in the files you have open.', { key: 'Ctrl+F' }))}</p>`}

      <h1 class="packs-h" id="set-privacy">${esc(t('Privacy and data'))}</h1>
      <p class="hint packs-hint">${esc(state.prefs.aiMode === 'connected' ? t('No account, no uploads, no tracking. Only text you send to your AI provider leaves this computer, after you see it (Intelligence, below). This is what PDFBrick keeps on it, and each can be cleared.') : t('Nothing leaves this computer: no account, no uploads, no tracking. This is what PDFBrick keeps on it, and each can be cleared.'))} <button class="linkbtn" data-privacy>${esc(t('Privacy policy'))}</button></p>
      <div class="kept">${KEPT.filter(k => desktop() || !['index', 'watches', 'pinned', 'kept', 'yourfiles', 'counter'].includes(k.id)).map(k => `<div class="pack"><div><p class="lbl">${esc(t(k.name))}</p><p class="hint">${esc(t(k.what))}</p></div><button class="secondary press" data-clear="${k.id}">${esc(t('Clear'))}</button></div>`).join('')}
        <div class="pack"><div><p class="lbl">${esc(t('All settings'))}</p><p class="hint">${esc(t('Every choice on this page back to how PDFBrick starts. Files, Recent and pinned files are kept.'))}</p></div><button class="secondary press" data-resetall>${esc(t('Reset'))}</button></div></div>
      <p class="hint packs-hint">${esc(t('What Ask remembers is cleared in Ask, under Memory. Workspaces, apps and visual notes are removed where you made them.'))}</p>

      ${intelligenceHtml()}

      <h1 class="packs-h" id="set-performance">${esc(t('Performance'))}</h1>
      <div><p class="lbl">${esc(t('Undo history'))}</p><p class="hint">${esc(t('How many earlier versions of each open file are kept for undo. Low memory keeps half, for a PC that slows down with large PDFs. The original and the last saved version are always kept. Open files take {size} now.', { size: mb(controller.memoryUsed()) }))}</p>
        <div class="seg" role="radiogroup" aria-label="${esc(t('Undo history'))}"><button role="radio" data-key="undoMemory" data-v="normal" aria-checked="${state.prefs.undoMemory !== 'low'}">${esc(t('Normal'))}</button><button role="radio" data-key="undoMemory" data-v="low" aria-checked="${state.prefs.undoMemory === 'low'}">${esc(t('Low memory'))}</button></div></div>

      <h1 class="packs-h" id="set-ocr">${esc(t('OCR languages'))}</h1>
      <p class="hint packs-hint">${esc(tn(OCR_LANGS.length, 'Make searchable, Paper to Data and the OCR workflow step read this {n} language on this computer, two at once when a page mixes them. They come with PDFBrick, so nothing is downloaded.', 'Make searchable, Paper to Data and the OCR workflow step read these {n} languages on this computer, two at once when a page mixes them. They come with PDFBrick, so nothing is downloaded.'))}</p>
      <p class="langs">${OCR_LANGS.map(([c, n]) => `<span class="chip">${esc(ocrName(c, n))}</span>`).join('')}</p>

      <h1 class="packs-h" id="set-keys">${esc(t('Keyboard shortcuts'))}</h1>
      ${[...SHORTCUTS, { group: 'Draw tools', keys: drawKeys() }].filter(g => g.keys.length).map(g => ({ ...g, keys: g.keys.map(([k, w]): [string, string] => [k, onLinux() && w === 'Search your folders (Windows app)' ? t('Search your folders') : w]) })).map(g => `<p class="lbl">${esc(t(g.group))}</p><table class="keys">${keyRows(g.keys)}</table>`).join('')}

      <h1 class="packs-h" id="set-about">${esc(t('About and licences'))}</h1>
      <p class="hint">${esc(/^v\d/.test(__APP_BUILD__)
        ? t('PDFBrick {version} ({build}). Free and open source under the Apache 2.0 licence. Mention the build when you report a problem.', { version: __APP_VERSION__, build: __APP_BUILD__ })
        /* a build from a branch says so: a tester build is never taken for the release (PB-R1-012) */
        : t('PDFBrick {version}, tester build ({build}), not the published release. Free and open source under the Apache 2.0 licence. Mention the build when you report a problem.', { version: __APP_VERSION__, build: __APP_BUILD__ }))}</p>
      <p class="hint">${esc(t('Microsoft, Windows, Word, Excel, PowerPoint and Office are trademarks of the Microsoft group of companies. They are named here only to say which files PDFBrick opens and saves. PDFBrick is not made, endorsed or sponsored by Microsoft.'))}</p>
      <div class="about-line">${desktop() && !storeCopy() ? `<button class="lnk" data-update>${esc(t('Check for updates'))}</button>` : ''}<button class="lnk" data-news>${esc(t("What's new"))}</button><button class="lnk" data-limits>${esc(t('Known limits'))}</button><button class="lnk" data-report>${esc(t('Report a problem'))}</button><button class="lnk" data-learn>${esc(t('Learn PDFBrick'))}</button><button class="lnk" data-url="${SOURCE_AT}LICENSE">${esc(t('Licence'))}</button><button class="lnk" data-url="${SOURCE_AT}THIRD-PARTY-NOTICES.md">${esc(t('Third-party notices'))}</button></div>
    </div></main></div>`;
  /* one Tab stop a group: the choice made, or the first when none is */
  for (const g of root.querySelectorAll('[role="radiogroup"]')) {
    const all = [...g.querySelectorAll<HTMLElement>('[role="radio"]')], at = all.find(x => x.getAttribute('aria-checked') === 'true') ?? all[0];
    for (const x of all) x.tabIndex = x === at ? 0 : -1;
  }
  wireIntelligence(root, renderSettings);
  followScroll(root);
}
/** The source of this very version, for its licence and notices: what is on main can already name other parts. */
const SOURCE_AT = `https://github.com/adeeb111/PDFBrick/blob/${/^v\d/.test(__APP_BUILD__) ? `v${__APP_VERSION__}` : 'main'}/`;
/** The menu at the side marks the section being read; one just chosen there stays marked, also at the end of the page,
 *  where the last sections cannot reach the top. */
let choseAt = 0;
/** Marks one section in the menu (the value has to be "true": an empty aria-current means not current). On a narrow
 *  window the menu is a row that scrolls sideways, and the marked section is kept in sight there. */
function markSection(root: HTMLElement, id: string) {
  for (const b of root.querySelectorAll<HTMLElement>('[data-go]')) {
    if (b.dataset.go !== id) { b.removeAttribute('aria-current'); continue; }
    if (b.getAttribute('aria-current') === 'true') continue;
    b.setAttribute('aria-current', 'true');
    const nav = b.closest<HTMLElement>('nav'); if (!nav || nav.scrollWidth <= nav.clientWidth) continue;
    const n = nav.getBoundingClientRect(), r = b.getBoundingClientRect();
    if (r.left < n.left || r.right > n.right) nav.scrollLeft += r.left + r.width / 2 - n.left - n.width / 2;
  }
}
function followScroll(root: HTMLElement) {
  const mark = () => {
    if (Date.now() - choseAt < 400) return;
    const box = root.querySelector<HTMLElement>('.settings main'); if (!box) return;
    const heads = [...root.querySelectorAll<HTMLElement>('[data-go]')].map(b => ({ b, top: root.querySelector(`#set-${b.dataset.go}`)?.getBoundingClientRect().top ?? Infinity }));
    const line = Math.max(0, box.getBoundingClientRect().top) + 120, end = box.scrollHeight > box.clientHeight + 4 && box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    const now = (end ? heads.at(-1) : heads.filter(h => h.top <= line).at(-1)) ?? heads[0]; if (!now) return;
    markSection(root, now.b.dataset.go!);
  };
  root.querySelectorAll<HTMLElement>('.settings, .settings main').forEach(x => x.addEventListener('scroll', mark, { passive: true }));
  mark();
}
