// What's new: shown once after PDFBrick is updated to a version with notes here (never on a first install, which gets
// the welcome instead). A few lines, each with a button that shows it, and the lessons.
import { esc } from '../app/dom';

interface Item { title: string; text: string; try?: string; run?: () => Promise<unknown> }
const tile = (id: string) => async () => (await import('../app/start')).runTile(id);
const tab = (t: 'files' | 'sources') => async () => (await import('../workspaces/inspect')).openTab(t as never);

export const NEWS: Record<string, Item[]> = {
  '0.7.0': [
    { title: 'Print Studio', text: 'Eight ways to print, Print Doctor, an ink estimate, and marks that go on the printout only.' },
    { title: 'A reading library', text: 'Your page is kept per book; read aloud by chapter; study cards and a Research Board.' },
    { title: 'Forms, scans and screenshots', text: 'Form Studio, Scan Studio and Screenshot Studio. Find them under Studios on the start screen.' },
    { title: 'Tools from the Terminal', text: 'Every tool by name, folders you grant, and pdfbrick on the command line for scripts.' },
    { title: 'Posters and flyers', text: 'Eight new templates, every part editable.', try: 'Templates', run: tile('templates') },
    { title: 'Home and pinned tabs', text: 'The house tab is the start screen. Right-click a tab to pin it: it opens each time PDFBrick starts.' },
  ],
  '0.6.0': [
    { title: 'Compare anything', text: 'Two versions of a workbook, a drawing, a statement or a config: only what changed, and a report to send.', try: 'Compare files', run: tab('files') },
    { title: 'Where numbers come from', text: 'In Sheets, Used in lists every page that shows the workbook; Inspect ▸ Sources follows them back.', try: 'Sources', run: tab('sources') },
    { title: 'Check what a scan said', text: 'Paper to Data shows each unsure value beside the scan, to confirm or fix.' },
    { title: 'Next steps', text: 'After a file opens, the most useful next actions for it, under the toolbar.' },
    { title: 'Workflows take any file', text: 'Pictures, workbooks, Office and text files become PDFs first. New ready-made ones: merge with bookmarks, configs into one PDF.', try: 'Workflow Studio', run: tile('flow') },
    { title: '5G core captures', text: 'PFCP and the HTTP/2 service-based interface in Inspect ▸ Packets.' },
  ],
};

const KEY = 'pdfbrick.seenVersion';
/** On start: the notes for this version, once, if this is an update. */
export function maybeShowNews() {
  // the list is about the PC app's parts; the phone screens do not interrupt with it
  if (document.body.classList.contains('mobile')) return;
  let seen: string | null = null;
  try { seen = localStorage.getItem(KEY); localStorage.setItem(KEY, __APP_VERSION__); } catch { return; }
  const { welcomed } = { welcomed: () => { try { return localStorage.getItem('pdfbrick.welcomed') === '1'; } catch { return false; } } };
  if (seen === __APP_VERSION__ || !welcomed() || !NEWS[__APP_VERSION__]) return;
  openNews(__APP_VERSION__);
}

export function openNews(version = Object.keys(NEWS).sort().at(-1)!) {
  const items = NEWS[version]; if (!items) return;
  document.querySelector('.news-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap news-wrap';
  wrap.innerHTML = `<div class="dialog lessons" role="dialog" aria-modal="true" aria-labelledby="nw-h">
    <div class="lessons-head"><h2 id="nw-h">What's new in ${esc(version)}</h2><button class="iconbtn press" data-x aria-label="Close"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <ol class="lesson-list">${items.map((it, i) => `<li><div><h3>${esc(it.title)}</h3><p>${esc(it.text)}</p></div>${it.try ? `<button class="secondary press" data-try="${i}">${esc(it.try)}</button>` : ''}</li>`).join('')}</ol>
    <div class="news-foot"><button class="lnk" data-learn>Learn PDFBrick</button></div>
  </div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    if (t === wrap || t.closest('[data-x]')) { close(); return; }
    if (t.closest('[data-learn]')) { close(); void import('./lessons').then(m => m.openLessons()); return; }
    const i = t.closest<HTMLElement>('[data-try]')?.dataset.try;
    if (i !== undefined) { close(); void items[Number(i)].run?.(); }
  });
}
