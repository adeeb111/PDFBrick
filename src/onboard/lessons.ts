// Learn PDFBrick: short lessons, one or two lines each with a button that does the thing, so people learn by doing
// rather than reading. Shown from the start screen ("Learn PDFBrick") and offered once on the first run.
// The words are getters, read each time they are shown, so they are in the language chosen at start (or later).
import { onLinux } from '../core/system';
import { esc } from '../core/esc';
import { TOOLS } from '../tools/registry';
import { t, tn } from '../i18n/i18n';
import { isTauri } from '../app/native';

export interface Lesson { id: string; title: string; text: string; try: string; run: () => Promise<unknown>; /** what it shows works in the desktop app only */ desktop?: boolean }

const tile = (id: string) => async () => (await import('../app/start')).runTile(id);
const tool = (id: string) => async () => (await import('../app/actions')).runTool(id);
const go = (ws: 'inspect' | 'tools') => async () => { const { state, refresh } = await import('../app/state'); state.workspace = ws as never; refresh('chrome', 'workspace'); };

export const LESSONS: Lesson[] = [
  { id: 'open', get title() { return t('Open anything'); }, get text() { return t('PDFs, Word, Excel and PowerPoint, and files from other programs: bank statements, mail, CAD drawings, notebooks. Each opens as something you can edit.'); }, get try() { return t('Open a file'); }, run: tile('pdf') },
  { id: 'make', get title() { return t('Make a document, sheet or slides'); }, get text() { return t('Start blank or from a template, then save as PDF or as a Word, Excel or PowerPoint file.'); }, get try() { return t('New document'); }, run: tile('write') },
  { id: 'edit', get title() { return t('Change a PDF'); }, get text() { return t('Open a PDF, then Edit: click any text to change it, add text, pictures and signatures.'); }, get try() { return t('Open a PDF'); }, run: tile('pdf') },
  { id: 'read', get title() { return t('Just read'); }, get text() { return t('A PDF opens in the reading view: contents, links, highlight and note, read aloud, and it remembers your page. Edit and Tools are one click away when you need them.'); }, get try() { return t('Open a PDF'); }, run: tile('pdf') },
  { id: 'tools', get title() { return t('Merge, split, compress, convert'); }, get text() { return tn(TOOLS.length, 'Tools holds {n} of them. Type what you want in its search box, or ask it a question.', 'Tools holds {n} of them. Type what you want in its search box, or ask it a question.'); }, get try() { return t('See the tools'); }, run: go('tools') },
  { id: 'redact', get title() { return t('Share without the hidden parts'); }, get text() { return t('Redact removes text for real, and checks it is gone. Secure Export strips hidden data before you send.'); }, get try() { return t('Redact a PDF'); }, run: tool('redact') },
  { id: 'draw', get title() { return t('Draw a diagram'); }, get text() { return t('Boxes, routers and links that stay connected when you move them. Any page can be saved as a picture in a hand-drawn look.'); }, get try() { return t('New drawing'); }, run: tile('draw') },
  { id: 'paper', get title() { return t('Turn paper into a sheet'); }, get text() { return t('Scan or photograph a receipt or a printed table, then Tools ▸ Paper to Data. Unsure values are marked for you to check.'); }, get try() { return t('Paper to Data'); }, run: tool('paper-to-data') },
  { id: 'notes', get title() { return t('Notes that keep themselves'); }, get text() { return t('Notes keeps notebooks of pages on this computer as you type: checklists, tables, pictures, drawing, and files kept with a page. Save as a file moves a notebook to another PC.'); }, get try() { return t('Open Notes'); }, run: tile('notes') },
  { id: 'live', get title() { return t('Numbers that follow a sheet'); }, get text() { return t('In Sheets, Live puts a value or chart on a page. When the sheet changes, PDFBrick asks before updating it. Inspect ▸ Sources shows where everything came from.'); }, get try() { return t('New sheet'); }, run: tile('sheets') },
  { id: 'project', get title() { return t('Keep a piece of work together'); }, get text() { return t('A project holds your documents, workbooks and story in one file, or inside one PDF that still reads anywhere. Inspect ▸ Sources shows how it stands: saved or not, and which live items wait for an update.'); }, get try() { return t('Project status'); }, run: async () => (await import('../workspaces/inspect')).showSources() },
  { id: 'packets', get title() { return t('Read a packet capture'); }, get text() { return t('Open a .pcap or .pcapng: filter it like Wireshark, then draw a Network map (who talked to whom, over what) or a Call flow of the packets you pick, and put either in a document.'); }, get try() { return t('Open a capture'); }, run: async () => (await import('../workspaces/packets')).choose() },
  /* 1.1: Word, Excel and PowerPoint files worked on in place */
  { id: 'office-back', get title() { return t('Change a Word, Excel or PowerPoint file'); }, get text() { return t('Open it, change it and press Ctrl+S: it is saved back into the same file. What PDFBrick does not edit (comments, charts, animations, macros) stays as it was.'); }, get try() { return t('Open a file'); }, run: tile('pdf') },
  { id: 'review', get title() { return t('Review a document'); }, get text() { return t('In Write, Review tracks changes and holds comments; accept or reject each change, as in Word.'); }, get try() { return t('New document'); }, run: tile('write') },
  { id: 'data', get title() { return t('Sort, filter and sum up a table'); }, get text() { return t('In Sheets, Data sorts and filters, highlights cells by their value, limits what can be typed, makes a table and refreshes pivot tables.'); }, get try() { return t('New sheet'); }, run: tile('sheets') },
  { id: 'present', get title() { return t('Present your slides'); }, get text() { return t('Slides from PowerPoint keep their transitions and click-by-click builds when you Present.'); }, get try() { return t('Slides'); }, run: tile('slides') },
  { id: 'cloud', desktop: true, get title() { return t('Work on a file in a shared folder'); }, get text() { return onLinux() ? t('PDFBrick says who else has the file open and when it changed. If two saves cross, both are kept.') : t('In OneDrive, Dropbox or Google Drive: PDFBrick says who else has the file open and when it changed. If two saves cross, both are kept.'); }, get try() { return t('Open a file'); }, run: tile('pdf') },
  { id: 'compare', get title() { return t('What changed?'); }, get text() { return t('Inspect ▸ Compare files shows the difference between two to six files of any kind: PDFs, configs, sheets, drawings.'); }, get try() { return t('Compare files'); }, run: async () => (await import('../workspaces/inspect')).openTab('files') },
];

/** The lessons for where PDFBrick runs now: in a browser, not those about what only the desktop app does. */
export const lessonsHere = () => LESSONS.filter(l => !l.desktop || isTauri());

/** The lessons as a dialog. */
export function openLessons() {
  document.querySelector('.lessons-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap lessons-wrap';
  wrap.innerHTML = `<div class="dialog lessons" role="dialog" aria-modal="true" aria-labelledby="ls-h">
    <div class="lessons-head"><h2 id="ls-h">${esc(t('Learn PDFBrick'))}</h2><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <ol class="lesson-list">${lessonsHere().map(l => `<li><div><h3>${esc(l.title)}</h3><p>${esc(l.text)}</p></div><button class="secondary press" data-try="${l.id}">${esc(l.try)}</button></li>`).join('')}</ol>
    <div class="news-foot"><button class="lnk" data-news>${esc(t('What\'s new'))}</button><button class="lnk" data-report>${esc(t('Report a problem'))}</button></div>
  </div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    if (el.closest('[data-news]')) { close(); void import('./whatsnew').then(m => m.openNews()); return; }
    if (el.closest('[data-report]')) { close(); void import('./report').then(m => m.reportProblem()); return; }
    const id = el.closest<HTMLElement>('[data-try]')?.dataset.try;
    const l = lessonsHere().find(x => x.id === id);
    if (l) { close(); void l.run(); }
  });
  wrap.querySelector<HTMLElement>('[data-try]')?.focus();
}
