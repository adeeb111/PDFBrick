// Links from pdfbrick.com straight into a tool (app/#tool=merge). The website's tool grid points here. Browsers only
// let a page ask for files after a click on that page, so the tool waits on a small card: one click picks the files
// (or starts it), and the tool runs on them. Files can also be dropped on the card.
import { esc, readFiles } from './dom';
import { state } from './state';

export async function openFromLink() {
  const m = /^#tool=([\w-]+)$/.exec(location.hash);
  if (!m) return;
  // the link is used once: Back, or a reload, does not open the card again
  history.replaceState(null, '', location.pathname + location.search);
  const [{ toolById }, { ABOUT }, A, { toolIcon }] = await Promise.all([import('../tools/registry'), import('../tools/about'), import('./actions'), import('../ui/tool-icons')]);
  const t = toolById(m[1]);
  if (!t?.load) { const { toast } = await import('./dom'); toast(t ? `${t.label} is not in this version of PDFBrick yet.` : 'That link points at a tool this version of PDFBrick does not have.', 'bad'); return; }
  document.title = `${t.label} · PDFBrick`;
  const pdf = t.needsDocument;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap toolstart-wrap';
  wrap.innerHTML = `<div class="dialog toolstart" role="dialog" aria-modal="true" aria-labelledby="ts-h">
    <header class="ts-head"><span class="ts-ic">${toolIcon(t.icon)}</span><div><h2 id="ts-h">${esc(t.label)}</h2>${ABOUT[t.id] ? `<p>${esc(ABOUT[t.id])}</p>` : ''}</div></header>
    <div class="ts-drop">${pdf ? `<svg class="ico ts-up" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/></svg><span>${t.id === 'merge' ? 'Drop your PDFs here' : 'Drop a PDF here'}</span><span class="ts-or">or</span>` : ''}
      <button class="primary press" data-go>${pdf ? (t.id === 'merge' ? 'Choose PDFs…' : 'Choose PDF…') : `Start ${esc(t.label)}`}</button></div>
    <p class="hint">It runs in this browser. Your files are not uploaded.</p>
    <div class="row"><button class="secondary press" data-x>All of PDFBrick</button></div>
  </div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); removeEventListener('keydown', key, true); document.title = 'PDFBrick'; };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', key, true);
  const go = async (files?: { name: string; bytes: Uint8Array }[]) => {
    if (pdf) {
      const before = state.activeDoc;
      await A.openFiles(files);
      if (!state.activeDoc || state.activeDoc === before) return;   // nothing opened: the card stays
    }
    close();
    await A.runTool(t.id);
  };
  wrap.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    if (el.closest('[data-go]')) void go();
  });
  const drop = wrap.querySelector<HTMLElement>('.ts-drop')!;
  if (pdf) {
    wrap.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); drop.classList.add('over'); });
    wrap.addEventListener('dragleave', e => { if (!wrap.contains(e.relatedTarget as Node)) drop.classList.remove('over'); });
    wrap.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); void readFiles([...(e.dataTransfer?.files ?? [])]).then(f => { if (f.length) void go(f); }); });
  }
  wrap.querySelector<HTMLElement>('[data-go]')!.focus();
}
