// What's new: shown once after PDFBrick is updated to a version with notes here (never on a first install, which gets
// the welcome instead). A few lines, each with a button that shows it, and the lessons.
import { esc } from '../core/esc';
import { t } from '../i18n/i18n';

/** The words are getters, read in the chosen language each time the notes are shown. */
interface Item { title: string; text: string; try?: string; run?: () => Promise<unknown> }
const tile = (id: string) => async () => (await import('../app/start')).runTile(id);
const tab = (to: 'files' | 'sources') => async () => (await import('../workspaces/inspect')).openTab(to as never);

export const NEWS: Record<string, Item[]> = {
  '1.4.0': [
    { get title() { return t('More kinds of photos'); }, get text() { return t('iPhone photos (HEIC), AVIF, TIFF, Photoshop and camera RAW open directly, and go into PDFs, notes and drawings.'); } },
    { get title() { return t('Workspaces'); }, get text() { return t('Every version of a document is kept in a folder, and changed copies are brought together.'); } },
    { get title() { return t('Phone to PC'); }, get text() { return t('Scan a code and send any file from the phone. The PC asks before it takes it.'); } },
    { get title() { return t('Anything to Markdown'); }, get text() { return t('A document, a mail or a page becomes Markdown, with its pictures and videos. Find it in Tools.'); } },
    { get title() { return t('Protect'); }, get text() { return t('A tab of its own for passwords, certificates, signing and redacting. A PDF locked for your certificate opens with your certificate file.'); } },
  ],
  '1.3.0': [
    { get title() { return t('Your files'); }, get text() { return t('Gather files on a Shelf, preview one with Space, and rename many at once with Undo. History shows a document\'s versions and what changed.'); } },
    { get title() { return t('Safer saving'); }, get text() { return t('Before Save writes over a file, the version there is kept on this PC. Put it back from History.'); } },
    { get title() { return t('AI apps, when you turn them on'); }, get text() { return t('An AI app you connect can search a folder you choose, fill in a form and redact. It makes new files only, and PDFBrick asks you before it runs a workflow.'); } },
    { get title() { return t('Long jobs can be stopped'); }, get text() { return t('Cancel works for Compress, PDF to Word, PDF to images and about 20 more long tools.'); } },
  ],
  '0.8.0': [
    { get title() { return t('Your language'); }, get text() { return t('PDFBrick in French, Spanish, Arabic, Bengali and Simplified Chinese. Choose it from the language menu at the top of the window; Arabic reads right to left everywhere.'); } },
    { get title() { return t('Safer by default'); }, get text() { return t('PDFBrick reads only the files you choose. Redact also cleans bookmarks, comments, form fields, document properties and alternate text, and Secure Export removes hidden layers and media.'); } },
    { get title() { return t('Big files open fast'); }, get text() { return t('A file of 100 MB opens in seconds, and the Font menu opens at once.'); } },
  ],
  '0.7.0': [
    { get title() { return t('Print Studio'); }, get text() { return t('Eight ways to print, Print Doctor, an ink estimate, and marks that go on the printout only.'); } },
    { get title() { return t('A reading library'); }, get text() { return t('Your page is kept per book; read aloud by chapter; study cards and a Research Board.'); } },
    { get title() { return t('Forms, scans and screenshots'); }, get text() { return t('Form Studio, Scan Studio and Screenshot Studio. Find them under Studios on the start screen.'); } },
    { get title() { return t('Tools from the Terminal'); }, get text() { return t('Every tool by name, folders you grant, and pdfbrick on the command line for scripts.'); } },
    { get title() { return t('Posters and flyers'); }, get text() { return t('Eight new templates, every part editable.'); }, get try() { return t('Templates'); }, run: tile('templates') },
    { get title() { return t('Home and pinned tabs'); }, get text() { return t('The house tab is the start screen. Right-click a tab to pin it: it opens each time PDFBrick starts.'); } },
  ],
  '0.6.0': [
    { get title() { return t('Compare anything'); }, get text() { return t('Two versions of a workbook, a drawing, a statement or a config: only what changed, and a report to send.'); }, get try() { return t('Compare files'); }, run: tab('files') },
    { get title() { return t('Where numbers come from'); }, get text() { return t('In Sheets, Used in lists every page that shows the workbook; Inspect ▸ Sources follows them back.'); }, get try() { return t('Sources'); }, run: tab('sources') },
    { get title() { return t('Check what a scan said'); }, get text() { return t('Paper to Data shows each unsure value beside the scan, to confirm or fix.'); } },
    { get title() { return t('Next steps'); }, get text() { return t('After a file opens, the most useful next actions for it, under the toolbar.'); } },
    { get title() { return t('Workflows take any file'); }, get text() { return t('Pictures, workbooks, Office and text files become PDFs first. New ready-made ones: merge with bookmarks, configs into one PDF.'); }, get try() { return t('Workflow Studio'); }, run: tile('flow') },
    { get title() { return t('5G core captures'); }, get text() { return t('PFCP and the HTTP/2 service-based interface in Inspect ▸ Packets.'); } },
  ],
};

const KEY = 'pdfbrick.seenVersion';
/** On start: the notes for this version, once, if this is an update. */
export function maybeShowNews() {
  // the list is about the PC app's parts; the phone screens do not interrupt with it
  if (document.body.classList.contains('mobile')) return;
  /* nor the full layout chosen on a phone: it is not an update, and the notes are kept for a big screen */
  try { if (sessionStorage.getItem('pdfbrick.pcview') === '1') return; } catch { /* no storage: shown as usual */ }
  let seen: string | null = null;
  try { seen = localStorage.getItem(KEY); } catch { return; }
  const { welcomed } = { welcomed: () => { try { return localStorage.getItem('pdfbrick.welcomed') === '1'; } catch { return false; } } };
  /* (no version kept: this browser or PC has not run PDFBrick before, so nothing was updated. A visit to one tool's
     page from the website marks itself welcomed, and was taken for an update) */
  const news = seen !== null && seen !== __APP_VERSION__ && !!NEWS[__APP_VERSION__];
  /* nor over a tool's own page (someone came for one tool), nor before the welcome: the notes are kept for later */
  if (news && (!welcomed() || document.body.classList.contains('solo'))) return;
  try { localStorage.setItem(KEY, __APP_VERSION__); } catch { return; }
  if (!news) return;
  openNews(__APP_VERSION__);
}

export function openNews(version = Object.keys(NEWS).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)!) {
  const items = NEWS[version]; if (!items) return;
  document.querySelector('.news-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap news-wrap';
  wrap.innerHTML = `<div class="dialog lessons" role="dialog" aria-modal="true" aria-labelledby="nw-h">
    <div class="lessons-head"><h2 id="nw-h">${esc(t('What\'s new in {version}', { version }))}</h2><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <ol class="lesson-list">${items.map((it, i) => `<li><div><h3>${esc(it.title)}</h3><p>${esc(it.text)}</p></div>${it.try ? `<button class="secondary press" data-try="${i}">${esc(it.try)}</button>` : ''}</li>`).join('')}</ol>
    <div class="news-foot"><button class="lnk" data-learn>${esc(t('Learn PDFBrick'))}</button></div>
  </div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    if (el.closest('[data-learn]')) { close(); void import('./lessons').then(m => m.openLessons()); return; }
    const i = el.closest<HTMLElement>('[data-try]')?.dataset.try;
    if (i !== undefined) { close(); void items[Number(i)].run?.(); }
  });
}
