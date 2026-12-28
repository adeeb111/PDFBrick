// Links from pdfbrick.com straight into a tool (app/#tool=merge). The website's tool grid points here. Browsers only
// let a page ask for files after a click on that page, so the tool waits on a small card: one click picks the files
// (or starts it), and the tool runs on them. Files can also be dropped on the card.
import { esc, readFiles } from './dom';
import { state } from './state';
import { t } from '../i18n/i18n';

/** The website's feature cards (app/#open=draw): straight into that part of PDFBrick. Ones that need a file (PDF,
 *  Inspect) open on the start screen, whose drop area asks for it. */
const OPENS = new Set(['pdf', 'write', 'sheets', 'slides', 'notes', 'templates', 'draw', 'story', 'scan', 'flow', 'ask', 'inspect', 'library', 'research', 'publish', 'database']);
async function openPart(id: string) {
  history.replaceState(null, '', location.pathname + location.search);
  try { sessionStorage.setItem('pdfbrick.fromsite', '1'); } catch { /* not fatal */ }
  try { localStorage.setItem('pdfbrick.welcomed', '1'); } catch { /* not fatal */ }
  document.querySelector('.welcome')?.remove();
  if (id === 'pdf' || id === 'inspect') return;
  if (id === 'library') return (await import('../reader/shelf')).showLibrary();
  if (id === 'research') return (await import('../workspaces/research')).openResearch();
  if (id === 'publish') return (await import('../workspaces/publish')).openPublish();
  if (id === 'database') return (await import('../workspaces/database')).openDatabase();
  await (await import('./start')).runTile(id);
}

export async function openFromLink() {
  // the website's Save as an app button (app/#install): how to put PDFBrick Web on this device
  if (location.hash === '#install') {
    history.replaceState(null, '', location.pathname + location.search);
    try { localStorage.setItem('pdfbrick.welcomed', '1'); } catch { /* not fatal */ }
    document.querySelector('.welcome')?.remove();
    return (await import('../mobile/install')).showInstall();
  }
  /* a PC's "From my phone" code, read with the phone's own camera (src/pair) */
  if (location.hash.startsWith('#pair=')) {
    const L = await import('../pair/link'), code = L.readCode(location.hash, '');
    history.replaceState(null, '', location.pathname + location.search);
    try { localStorage.setItem('pdfbrick.welcomed', '1'); } catch { /* not fatal */ }
    document.querySelector('.welcome')?.remove();
    if (code && L.pairReady()) await (await import('../pair/phone')).toPc(undefined, code);
    return;
  }
  const o = /^#open=([\w-]+)$/.exec(location.hash);
  if (o && OPENS.has(o[1])) return openPart(o[1]);
  const m = /^#tool=([\w-]+)$/.exec(location.hash);
  if (!m) return;
  // the link is used once: Back, or a reload, does not open the card again
  history.replaceState(null, '', location.pathname + location.search);
  try { sessionStorage.setItem('pdfbrick.fromsite', '1'); } catch { /* not fatal */ }
  // someone who came for one tool is not asked the first-run question, now or later
  try { localStorage.setItem('pdfbrick.welcomed', '1'); } catch { /* not fatal */ }
  document.querySelector('.welcome')?.remove();
  const [{ toolById }, { ABOUT }, A, { toolIcon }] = await Promise.all([import('../tools/registry'), import('../tools/about'), import('./actions'), import('../ui/tool-icons')]);
  const tool = toolById(m[1]);
  if (!tool?.load) { const { toast } = await import('./dom'); toast(tool ? t('{tool} is not in this version of PDFBrick yet.', { tool: tool.label }) : t('That link points at a tool this version of PDFBrick does not have.'), 'bad'); return; }
  /* on the website a tool is a page of its own, not a card over the app */
  if (!('__TAURI_INTERNALS__' in window)) { (await import('./solo')).openSolo(tool, ABOUT[tool.id] ?? '', toolIcon(tool.icon)); return; }
  document.title = `${tool.label} · PDFBrick`;
  const pdf = tool.needsDocument;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap toolstart-wrap';
  wrap.innerHTML = `<div class="dialog toolstart" role="dialog" aria-modal="true" aria-labelledby="ts-h">
    <header class="ts-head"><span class="ts-ic">${toolIcon(tool.icon)}</span><div><h2 id="ts-h">${esc(tool.label)}</h2>${ABOUT[tool.id] ? `<p>${esc(ABOUT[tool.id])}</p>` : ''}<button class="linkbtn" data-learn>${esc(t('Learn how this tool works'))}</button></div></header>
    <div class="ts-drop">${pdf ? `<svg class="ico ts-up" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/></svg><span>${esc(tool.id === 'merge' ? t('Drop your PDFs here') : t('Drop a PDF here'))}</span><span class="ts-or">${esc(t('or'))}</span>` : ''}
      <button class="primary press" data-go>${esc(pdf ? (tool.id === 'merge' ? t('Choose PDFs…') : t('Choose PDF…')) : t('Start {tool}', { tool: tool.label }))}</button></div>
    <p class="hint">${esc(t('On your own computer. Nothing leaves it.'))} <button class="linkbtn" data-how>${esc(t('How?'))}</button></p>
    <div class="row">${pdf && state.activeDoc ? `<button class="secondary press" data-open>${esc(t('Use the open file'))}</button>` : ''}<button class="secondary press" data-x>${esc(t('All of PDFBrick'))}</button></div>
  </div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); removeEventListener('keydown', key, true); document.title = 'PDFBrick'; };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', key, true);
  const go = async (files?: { name: string; bytes: Uint8Array }[]) => {
    // the tool works on PDFs: other files dropped here are named, not turned into something else first
    if (pdf && files) {
      /* (a PDF by its name or its contents) */
      const isPdf = (f: { name: string; bytes: Uint8Array }) => /\.pdf$/i.test(f.name) || String.fromCharCode(...f.bytes.subarray(0, 1024)).includes('%PDF-');
      const other = files.filter(f => !isPdf(f));
      if (other.length) { const { toast } = await import('./dom'); toast(t('{names}: {tool} works on PDF files.', { names: other.map(f => f.name).slice(0, 3).join(', '), tool: tool.label }), 'bad'); }
      files = files.filter(isPdf);
      if (!files.length) return;
    }
    // Merge: the PDFs given here are the ones combined (the first opens, the others are added to it)
    if (tool.id === 'merge') {
      const list = files ?? await (await import('./dom')).pickPdfs(true);
      if (!list.length) return;
      const shown: string[] = [];
      await A.openFiles([list[0]], false, shown);
      if (!state.activeDoc || !shown.length) return;
      close();
      if (list.length > 1) { const { merge } = await import('../core/ops'); const { controller } = await import('./state'); try { const op = merge(list.slice(1)); await controller.apply(state.activeDoc, op); if (op.left.length) (await import('./dom')).toast(op.left.join(' ')); } catch (e) { (await import('./dom')).toast((e as Error).message, 'bad'); } }
      else await A.runTool('merge');
      return;
    }
    if (pdf) {
      const shown: string[] = [];
      await A.openFiles(files, false, shown);
      if (!state.activeDoc || !shown.length) return;   /* nothing opened: the card stays */
    }
    close();
    await A.runTool(tool.id);
  };
  wrap.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    if (el.closest('[data-how]')) { void import('../onboard/privacy').then(m => m.showPrivacy()); return; }
    if (el.closest('[data-learn]')) { void import('../onboard/learn-tool').then(m => m.showLearn(tool.id)); return; }
    if (el.closest('[data-go]')) void go();
    if (el.closest('[data-open]')) { close(); void A.runTool(tool.id); }
  });
  const drop = wrap.querySelector<HTMLElement>('.ts-drop')!;
  if (pdf) {
    wrap.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
    wrap.addEventListener('dragleave', e => { if (!wrap.contains(e.relatedTarget as Node)) drop.classList.remove('over'); });
    wrap.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); void readFiles([...(e.dataTransfer?.files ?? [])]).then(f => { if (f.length) void go(f); }); });
  }
  wrap.querySelector<HTMLElement>('[data-go]')!.focus();
}
