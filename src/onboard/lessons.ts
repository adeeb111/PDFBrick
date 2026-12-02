// Learn PDFBrick: short lessons, one or two lines each with a button that does the thing, so people learn by doing
// rather than reading. Shown from the start screen ("Learn PDFBrick") and offered once on the first run.
import { esc } from '../app/dom';
import { TOOLS } from '../tools/registry';

export interface Lesson { id: string; title: string; text: string; try: string; run: () => Promise<unknown> }

const tile = (id: string) => async () => (await import('../app/start')).runTile(id);
const tool = (id: string) => async () => (await import('../app/actions')).runTool(id);
const go = (ws: 'inspect' | 'tools') => async () => { const { state, refresh } = await import('../app/state'); state.workspace = ws as never; refresh('chrome', 'workspace'); };

export const LESSONS: Lesson[] = [
  { id: 'open', title: 'Open anything', text: 'PDFs, Word, Excel and PowerPoint, and files from other programs: bank statements, mail, CAD drawings, notebooks. Each opens as something you can edit.', try: 'Open a file', run: tile('pdf') },
  { id: 'make', title: 'Make a document, sheet or slides', text: 'Start blank or from a template, then save as PDF or as a Word, Excel or PowerPoint file.', try: 'New document', run: tile('write') },
  { id: 'edit', title: 'Change a PDF', text: 'Open a PDF, then Edit: click any text to change it, add text, pictures and signatures.', try: 'Open a PDF', run: tile('pdf') },
  { id: 'read', title: 'Just read', text: 'A PDF opens in the reading view: contents, links, highlight and note, read aloud, and it remembers your page. Edit and Tools are one click away when you need them.', try: 'Open a PDF', run: tile('pdf') },
  { id: 'tools', title: 'Merge, split, compress, convert', text: `Tools holds ${TOOLS.length} of them. Type what you want in its search box, or ask it a question.`, try: 'See the tools', run: go('tools') },
  { id: 'redact', title: 'Share without the hidden parts', text: 'Redact removes text for real, and checks it is gone. Secure Export strips hidden data before you send.', try: 'Redact a PDF', run: tool('redact') },
  { id: 'draw', title: 'Draw a diagram', text: 'Boxes, routers and links that stay connected when you move them. Any page can be saved as a picture in a hand-drawn look.', try: 'New drawing', run: tile('draw') },
  { id: 'paper', title: 'Turn paper into a sheet', text: 'Scan or photograph a receipt or a printed table, then Tools ▸ Paper to Data. Unsure values are marked for you to check.', try: 'Paper to Data', run: tool('paper-to-data') },
  { id: 'live', title: 'Numbers that follow a sheet', text: 'In Sheets, Live puts a value or chart on a page. When the sheet changes, PDFBrick asks before updating it. Inspect ▸ Sources shows where everything came from.', try: 'New sheet', run: tile('sheets') },
  { id: 'project', title: 'Keep a piece of work together', text: 'A project holds your documents, workbooks and story in one file, or inside one PDF that still reads anywhere. Inspect ▸ Sources shows how it stands: saved or not, and which live items wait for an update.', try: 'Project status', run: async () => (await import('../workspaces/inspect')).showSources() },
  { id: 'packets', title: 'Read a packet capture', text: 'Open a .pcap or .pcapng: filter it like Wireshark, then draw a Network map (who talked to whom, over what) or a Call flow of the packets you pick, and put either in a document.', try: 'Open a capture', run: async () => (await import('../workspaces/packets')).choose() },
  { id: 'compare', title: 'What changed?', text: 'Inspect ▸ Compare files shows the difference between two to six files of any kind: PDFs, configs, sheets, drawings.', try: 'Compare files', run: async () => (await import('../workspaces/inspect')).openTab('files') },
];

/** The lessons as a dialog. */
export function openLessons() {
  document.querySelector('.lessons-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap lessons-wrap';
  wrap.innerHTML = `<div class="dialog lessons" role="dialog" aria-modal="true" aria-labelledby="ls-h">
    <div class="lessons-head"><h2 id="ls-h">Learn PDFBrick</h2><button class="iconbtn press" data-x aria-label="Close"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <ol class="lesson-list">${LESSONS.map(l => `<li><div><h3>${esc(l.title)}</h3><p>${esc(l.text)}</p></div><button class="secondary press" data-try="${l.id}">${esc(l.try)}</button></li>`).join('')}</ol>
    <div class="news-foot"><button class="lnk" data-news>What's new</button><button class="lnk" data-report>Report a problem</button></div>
  </div>`;
  document.body.append(wrap);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    if (t === wrap || t.closest('[data-x]')) { close(); return; }
    if (t.closest('[data-news]')) { close(); void import('./whatsnew').then(m => m.openNews()); return; }
    if (t.closest('[data-report]')) { close(); void import('./report').then(m => m.reportProblem()); return; }
    const id = t.closest<HTMLElement>('[data-try]')?.dataset.try;
    const l = LESSONS.find(x => x.id === id);
    if (l) { close(); void l.run(); }
  });
  wrap.querySelector<HTMLElement>('[data-try]')?.focus();
}
