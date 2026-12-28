// A tool's own page on the website (pdfbrick.com/app/#tool=merge): the app itself stays out of sight. The page shows
// the tool, one big button to pick the file, the tool's own questions, and at the end the result with a Download
// button, like any web tool page. Tools that need the editor itself (sign, organize, mark up...) open it once the
// file is chosen, because placing things on a page needs the page on screen.
import { esc, readFiles, downloads, download, toast } from './dom';
import { state, controller, onRefresh } from './state';
import type { ToolDef } from '../tools/types';
import { t, tn } from '../i18n/i18n';
import { icons } from '../ui/icons';

/* the full logo (bricks and the leaf), as the app and the website show it; favicon.svg is its small version, for a tab */
const MARK = icons.logo.replace('width="18" height="18"', 'width="28" height="28"');

type Result = { id: string; name: string; bytes: Uint8Array };
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Tools done by hand on the page: the editor opens for them. */
const IN_EDITOR = new Set(['annotate', 'organize', 'sign', 'fill-form', 'make-fillable', 'form-studio', 'redact', 'add-picture', 'crop', 'compare', 'stamp', 'factory', 'workflow', 'screenshots', 'compare-forms', 'fill-many', 'form-data']);
const DESKTOP_ONLY = new Set(['html-to-pdf']);

const SHIELD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/></svg>';
const UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/></svg>';
const OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>';
const size = (n: number) => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

/** Light or dark: the half-filled circle every part of PDFBrick uses for the switch. */
export const THEME_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>';

/** The big button's words where "Start …" would read oddly: these tools ask for their own files. */
const START = (): Record<string, string> => ({ 'images-to-pdf': t('Select pictures'), unlock: t('Select PDF file'), 'collate': t('Select PDF files') });

export function openSolo(tool: ToolDef, about: string, icon: string) {
  document.body.classList.add('solo');
  document.title = `${tool.label} · PDFBrick`;
  const page = document.createElement('div');
  page.className = 'solopage';
  document.body.append(page);
  // the app is still underneath: out of reach of Tab and screen readers while the page shows (dialogs and messages the
  // tool opens later are added after it, so they stay reachable)
  const behind = [...document.body.children].filter((el): el is HTMLElement => el !== page && el instanceof HTMLElement && !el.inert && !el.classList.contains('toasts'));
  for (const el of behind) el.inert = true;
  // Bates numbering works on the files open in the app; here it asks for them, like Merge
  const many = tool.id === 'merge' || tool.id === 'bates', pdf = tool.needsDocument || tool.id === 'bates';
  const site = new URL('../', location.href).href;
  // on a phone the page belongs to the app: its name and All tools lead back into the app, never out to the website
  const phone = document.body.classList.contains('mobile'), appHome = phone;
  const allTools = (c: string) => phone ? `<button class="${c}" data-apptools>${esc(t('All tools'))}</button>` : `<a class="${c}" href="${site}#tools">${esc(t('All tools'))}</a>`;
  const head = `<header class="sp-top">${appHome ? `<button class="sp-mark" data-apphome>${MARK}PDFBrick</button>` : `<a class="sp-mark" href="${site}">${MARK}PDFBrick</a>`}<span class="sp-tr"><button class="sp-theme" data-theme-flip aria-label="${esc(t('Light or dark'))}">${THEME_ICON}</button>${allTools('sp-all')}</span></header>`;
  const foot = `<p class="sp-safe"><span>${SHIELD} ${esc(t('Done on your device. Your files are not uploaded.'))} <button class="sp-link" data-how>${esc(t('How?'))}</button></span></p>
    ${phone ? `<p class="sp-pc">${esc(t('Works offline as an app:'))} <button class="sp-link" data-install>${esc(t('Save PDFBrick as an app'))}</button></p>` : `<p class="sp-pc">${esc(t('Use it offline, without a browser:'))} <a href="${site}#pc">${esc(t('PDFBrick for PC'))}</a></p>`}`;

  const pick = () => {
    page.innerHTML = `${head}<main class="sp-main"><span class="sp-ic">${icon}</span><h1>${esc(tool.label)}</h1>${about ? `<p class="sp-lede">${esc(about)}</p>` : ''}<p class="sp-learn"><button class="sp-link" data-learn>${esc(t('Learn how this tool works'))}</button></p>
      ${DESKTOP_ONLY.has(tool.id) ? `<p class="sp-note">${esc(t('This one needs the PDFBrick Windows app, which uses Word or LibreOffice on your PC.'))}</p><a class="sp-big" href="${site}#pc">${esc(t('Get PDFBrick for PC'))}</a>`
        : `<button class="sp-big" data-go>${esc(pdf ? (many ? t('Select PDF files') : t('Select PDF file')) : (START()[tool.id] ?? t('Start {tool}', { tool: tool.label })))}</button>${pdf ? `<p class="sp-drop">${UP}<span>${esc(many ? t('or drop them here') : t('or drop it here'))}</span></p>` : ''}`}
      ${foot}</main>`;
  };
  // the results: one Download, or one per file when the tool made several (Repair, Remove password and Bates numbering
  // take several files); null when the tool downloaded its files itself
  const done = (list: Result[] | null, was?: number) => {
    const one = list?.length === 1 ? list[0] : null;
    page.innerHTML = `${head}<main class="sp-main"><span class="sp-ic sp-ok">${OK}</span><h1>${esc(t('Done'))}</h1>
      ${one ? `<p class="sp-lede">${esc(one.name)} · ${size(one.bytes.length)}${was ? ` <span class="sp-was">${esc(t('(was {size})', { size: size(was) }))}</span>` : ''}</p>
      ${was ? `<div class="sp-bars" aria-hidden="true"><i style="width:100%"></i><i class="now" style="width:${Math.max(2, Math.min(100, one.bytes.length / was * 100)).toFixed(0)}%"></i></div>` : ''}
      <button class="sp-big" data-save="0">${esc(t('Download'))}</button>`
      : list ? `<p class="sp-lede">${esc(tn(list.length, '{n} file is ready.', '{n} files are ready.'))}</p><ul class="sp-files">${list.map((r, i) => `<li><span>${esc(r.name)} · ${size(r.bytes.length)}</span><button class="sp-btn" data-save="${i}" aria-label="${esc(t('Download {name}', { name: r.name }))}">${esc(t('Download'))}</button></li>`).join('')}</ul>`
      : `<p class="sp-lede">${esc(t('Your file is in your Downloads.'))}</p>`}
      <div class="sp-row"><button class="sp-btn" data-again>${esc(t('Another file'))}</button>${list ? `<button class="sp-btn" data-editor>${esc(t('Keep working on it'))}</button>` : ''}${allTools('sp-btn')}</div>
      ${foot}</main>`;
  };

  const leave = () => {
    page.remove(); document.body.classList.remove('solo'); document.title = 'PDFBrick';
    for (const el of behind) el.inert = false;
  };
  // documents this page opened (and the tool made from them) are closed for the next file; others open in the app stay
  const mine = new Set<string>();
  /* closed as a tab is, with everything kept for it; without asking: the file itself is untouched, and its result was on offer */
  const clear = async () => { const ids = [...mine].filter(id => controller.list().some(d => d.id === id)); mine.clear(); if (!ids.length) return; const A = await import('./actions'); for (const id of ids) await A.closeDoc(id, true); };
  let results: Result[] = [];

  const run = async (files?: { name: string; bytes: Uint8Array }[]) => {
    const A = await import('./actions');
    if (pdf) {
      files = files ?? await (await import('./dom')).pickPdfs(many);
      // the picker also offers pictures and Office files (the app opens them); this page works on PDFs, and says so
      const other = files.filter(f => !/\.pdf$/i.test(f.name));
      if (other.length) { const first = other.slice(0, 3).map(f => f.name).join(', '); toast(t('{names}: {tool} works on PDF files.', { names: other.length > 3 ? t('{names} and {n} more', { names: first, n: other.length - 3 }) : first, tool: tool.label }), 'bad'); }
      files = files.filter(f => /\.pdf$/i.test(f.name));
      if (!files.length) return;
      await clear();
      const shown: string[] = [], open = new Set(controller.list().map(d => d.id));
      await A.openFiles(tool.id === 'bates' ? files : [files[0]], false, shown);
      for (const d of controller.list()) if (!open.has(d.id)) mine.add(d.id);
      /* (a file open in the app already is the one worked on) */
      if (!state.activeDoc || !shown.length) return;
    }
    // a tool worked by hand on the page: the editor is the tool page from here
    if (IN_EDITOR.has(tool.id)) { leave(); await A.runTool(tool.id); return; }
    const id = state.activeDoc, saved = downloads, size0 = files?.reduce((n, f) => n + f.bytes.length, 0);
    const revs = new Map(controller.list().map(d => [d.id, controller.current(d.id).id]));
    // Rotate pages turns every page unless told otherwise: there is no page to pick on this page
    if (tool.id === 'rotate' && id) state.selection = Array.from({ length: controller.current(id).pageCount }, (_, i) => i);
    /* a tool that opens a part of the app (Collect opens Inspect): that part is shown, not left behind this page */
    const ws = state.workspace, watch = (_: unknown) => { if (state.workspace !== ws && page.isConnected) leave(); };
    const listeners = onRefresh(watch);
    try {
      if (tool.id === 'merge' && files && files.length > 1) {
        const { merge } = await import('../core/ops');
        try { const op = merge(files.slice(1)); await controller.apply(id!, op); if (op.left.length) toast(op.left.join(' ')); } catch (e) { toast((e as Error).message, 'bad'); return; }
      } else await A.runTool(tool.id);
    } finally { listeners.delete(watch); watch(null); }
    if (!page.isConnected) return;
    if (tool.id === 'rotate') state.selection = [];
    for (const d of controller.list()) if (!revs.has(d.id)) mine.add(d.id);
    // every file the tool changed or made, in tab order
    const made = controller.list().filter(d => (mine.has(d.id) || d.id === id) && controller.current(d.id).id !== revs.get(d.id));
    if (made.length) {
      results = made.map(d => ({ id: d.id, name: /\.pdf$/i.test(d.name) ? d.name : `${d.name}.pdf`, bytes: controller.current(d.id).bytes }));
      // a result that is the file as it came (Compress on a file already compact) has nothing unsaved to warn about
      if (results.length === 1 && files?.length === 1 && same(results[0].bytes, files[0].bytes)) await A.savedOnToolPage(results[0].id);
      done(results, tool.id === 'compress' && results.length === 1 ? size0 : undefined);
    } else if (downloads > saved) done(null);
    /* nothing happened (the tool was cancelled): the page stays as it is */
  };

  page.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-go]')) { void run(); return; }
    if (el.closest('[data-theme-flip]')) { void import('../ui/settings').then(m => m.flipTheme()); return; }
    if (el.closest('[data-apphome], [data-apptools]')) {
      leave();
      /* (the same tool can be opened again: its address is no longer the page's) */
      if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
      document.dispatchEvent(new Event(el.closest('[data-apptools]') ? 'pdfbrick:tools' : 'pdfbrick:home')); return;
    }
    if (el.closest('[data-install]')) { void import('../mobile/install').then(m => m.showInstall()); return; }
    if (el.closest('[data-how]')) { void import('../onboard/privacy').then(m => m.showPrivacy()); return; }
    if (el.closest('[data-learn]')) { void import('../onboard/learn-tool').then(m => m.showLearn(tool.id)); return; }
    const save = el.closest<HTMLElement>('[data-save]'), r = save ? results[Number(save.dataset.save)] : undefined;
    // downloaded is saved: leaving the page afterwards does not ask about unsaved changes
    if (r) { void import('./actions').then(A => A.savedOnToolPage(r.id, b => download(r.name, b))); return; }
    if (el.closest('[data-again]')) { void clear(); results = []; pick(); return; }
    if (el.closest('[data-editor]')) { leave(); return; }
    /* the app stops links inside documents from leaving it; this page's own links go where they say */
    const a = el.closest<HTMLAnchorElement>('a[href]');
    if (a) { e.stopPropagation(); location.href = a.href; }
  }, true);
  if (pdf) {
    page.addEventListener('dragover', e => { e.preventDefault(); page.classList.add('over'); });
    page.addEventListener('dragleave', e => { if (e.target === page) page.classList.remove('over'); });
    page.addEventListener('drop', async e => { e.preventDefault(); page.classList.remove('over'); if (!results.length) await run(await readFiles([...(e.dataTransfer?.files ?? [])])); });
  }
  pick();
}
