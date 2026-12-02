// Links from pdfbrick.com straight into a tool (app/#tool=merge). The website's tool grid points here. Browsers only
// let a page ask for files after a click on that page, so the tool waits on a small card: one click picks the files
// (or starts it), and the tool runs on them. Files can also be dropped on the card.
import { esc, readFiles } from './dom';
import { state } from './state';

/** Tools that need the desktop app. */
const DESKTOP_ONLY = new Set(['office-to-pdf', 'html-to-pdf']);

/** The website's feature cards (app/#open=draw): straight into that part of PDFBrick. Ones that need a file (PDF,
 *  Inspect) open on the start screen, whose drop area asks for it. */
const OPENS = new Set(['pdf', 'write', 'sheets', 'slides', 'templates', 'draw', 'story', 'scan', 'flow', 'inspect', 'library']);
async function openPart(id: string) {
  history.replaceState(null, '', location.pathname + location.search);
  try { sessionStorage.setItem('pdfbrick.fromsite', '1'); } catch { /* not fatal */ }
  try { localStorage.setItem('pdfbrick.welcomed', '1'); } catch { /* not fatal */ }
  document.querySelector('.welcome')?.remove();
  if (id === 'pdf' || id === 'inspect') return;
  if (id === 'library') return (await import('../reader/shelf')).showLibrary();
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
  const t = toolById(m[1]);
  if (!t?.load) { const { toast } = await import('./dom'); toast(t ? `${t.label} is not in this version of PDFBrick yet.` : 'That link points at a tool this version of PDFBrick does not have.', 'bad'); return; }
  /* on the website a tool is a page of its own, not a card over the app */
  if (!('__TAURI_INTERNALS__' in window)) { (await import('./solo')).openSolo(t, ABOUT[t.id] ?? '', toolIcon(t.icon)); return; }
  document.title = `${t.label} · PDFBrick`;
  const pdf = t.needsDocument;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap toolstart-wrap';
  wrap.innerHTML = `<div class="dialog toolstart" role="dialog" aria-modal="true" aria-labelledby="ts-h">
    <header class="ts-head"><span class="ts-ic">${toolIcon(t.icon)}</span><div><h2 id="ts-h">${esc(t.label)}</h2>${ABOUT[t.id] ? `<p>${esc(ABOUT[t.id])}</p>` : ''}<button class="linkbtn" data-learn>Learn how this tool works</button></div></header>
    <div class="ts-drop">${pdf ? `<svg class="ico ts-up" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/></svg><span>${t.id === 'merge' ? 'Drop your PDFs here' : 'Drop a PDF here'}</span><span class="ts-or">or</span>` : ''}
      <button class="primary press" data-go>${pdf ? (t.id === 'merge' ? 'Choose PDFs…' : 'Choose PDF…') : `Start ${esc(t.label)}`}</button></div>
    <p class="hint">${DESKTOP_ONLY.has(t.id) && !('__TAURI_INTERNALS__' in window) ? 'This tool needs the PDFBrick Windows app, which uses the Office or LibreOffice on your PC.' : 'It runs in this browser. Your files are not uploaded. <button class="linkbtn" data-how>How?</button>'}</p>
    <div class="row">${pdf && state.activeDoc ? '<button class="secondary press" data-open>Use the open file</button>' : ''}${'__TAURI_INTERNALS__' in window ? '' : '<button class="secondary press" data-tools>All tools</button>'}<button class="secondary press" data-x>All of PDFBrick</button></div>
  </div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); removeEventListener('keydown', key, true); document.title = 'PDFBrick'; };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', key, true);
  const go = async (files?: { name: string; bytes: Uint8Array }[]) => {
    // the tool works on PDFs: other files dropped here are named, not turned into something else first
    if (pdf && files) {
      const other = files.filter(f => !/\.pdf$/i.test(f.name));
      if (other.length) { const { toast } = await import('./dom'); toast(`${other.map(f => f.name).slice(0, 3).join(', ')}: ${t.label} works on PDF files.`, 'bad'); }
      files = files.filter(f => /\.pdf$/i.test(f.name));
      if (!files.length) return;
    }
    // Merge: the PDFs given here are the ones combined (the first opens, the others are added to it)
    if (t.id === 'merge') {
      const list = files ?? await (await import('./dom')).pickPdfs(true);
      if (!list.length) return;
      const before = state.activeDoc;
      await A.openFiles([list[0]]);
      if (!state.activeDoc || state.activeDoc === before) return;
      close();
      if (list.length > 1) { const { merge } = await import('../core/ops'); const { controller } = await import('./state'); await controller.apply(state.activeDoc, merge(list.slice(1))); }
      else await A.runTool('merge');
      return;
    }
    if (pdf) {
      const before = state.activeDoc;
      await A.openFiles(files);
      if (!state.activeDoc || state.activeDoc === before) return;   /* nothing opened: the card stays */
    }
    close();
    await A.runTool(t.id);
  };
  wrap.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    /* PDFBrick Web lives under the website: back to its list of tools */
    if (el.closest('[data-how]')) { void import('../onboard/privacy').then(m => m.showPrivacy()); return; }
    if (el.closest('[data-learn]')) { void import('../onboard/learn-tool').then(m => m.showLearn(t.id)); return; }
    if (el.closest('[data-tools]')) { location.href = new URL('../#tools', location.href).href; return; }
    if (el.closest('[data-go]')) void go();
    if (el.closest('[data-open]')) { close(); void A.runTool(t.id); }
  });
  const drop = wrap.querySelector<HTMLElement>('.ts-drop')!;
  if (pdf) {
    wrap.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
    wrap.addEventListener('dragleave', e => { if (!wrap.contains(e.relatedTarget as Node)) drop.classList.remove('over'); });
    wrap.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); void readFiles([...(e.dataTransfer?.files ?? [])]).then(f => { if (f.length) void go(f); }); });
  }
  wrap.querySelector<HTMLElement>('[data-go]')!.focus();
}
