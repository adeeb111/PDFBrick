// The start screen: what PDFBrick shows when no file is open. One quiet row of what the chosen view makes most (the rest
// under More), recent files beside Your files, and the whole window as a drop zone. It is seen many times a day, so nothing on it
// animates except the press feedback on a tile.
import { esc, $ } from './dom';
import { icons } from '../ui/icons';
import { HEART, openDonate } from '../onboard/donate';
import { isTauri, recentFiles, readPaths, clearRecent, type RecentFile } from './native';
import { state } from './state';
import { viewOf, ordered } from '../ui/views';
import { welcomeHtml, wireWelcome } from '../onboard/welcome';
import { t, tn, locale } from '../i18n/i18n';

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const DOC = '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>';

export const TILES: { id: string; label: string; hint: string; icon: string }[] = [
  { id: 'pdf', label: 'PDF', hint: 'Open a PDF, or a Word, PowerPoint, Excel or other file, to read, edit, sign and convert it.', icon: svg(`${DOC}<path d="M9 13h6M9 17h4"/>`) },
  { id: 'write', label: 'Write', hint: 'A blank document with styles, tables and page numbers. Saves as Word or PDF.', icon: svg(`${DOC}<path d="M9 12h6M12 12v6"/>`) },
  { id: 'sheets', label: 'Sheets', hint: 'A blank spreadsheet with formulas and charts. Saves as Excel, CSV or PDF.', icon: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>') },
  { id: 'slides', label: 'Slides', hint: 'A blank presentation of text boxes, shapes and pictures. Saves as PowerPoint or PDF.', icon: svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v3M8 21l4-2 4 2"/>') },
  { id: 'notes', label: 'Notes', hint: 'Notebooks for everyday notes: checklists, tables, pictures, drawing and files kept with each page. Kept on this computer.', icon: svg('<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z"/><path d="M6 3v18M4 7h4M4 12h4M4 17h4M11 8h5M11 12h5"/>') },
  { id: 'templates', label: 'Templates', hint: 'Ready-made letters, invoices, reports, tests and more, for Word, Excel and PowerPoint.', icon: svg('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M13 16.5h7M16.5 13v7"/>') },
  { id: 'draw', label: 'Draw', hint: 'A blank drawing for diagrams, network maps and sketches, with ready shapes and connectors.', icon: svg('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/><path d="m14 7 3 3"/>') },
  { id: 'story', label: 'Story', hint: 'Pictures, pages and text as a video, a scrolling story or a photo book', icon: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>') },
  { id: 'scan', label: 'Scan', hint: 'Scan paper from a scanner on this PC, with a phone camera, or from pictures, straightened and cleaned', icon: svg('<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M4 12h16"/>') },
  { id: 'flow', label: 'Flow', hint: 'Run the same steps on many files (Workflow Studio)', icon: svg('<rect x="3" y="4" width="7" height="6" rx="1.5"/><rect x="14" y="14" width="7" height="6" rx="1.5"/><path d="M6.5 10v4a3 3 0 0 0 3 3H14"/>') },
  { id: 'web', label: 'Website', hint: 'Web pages, and web apps (calculators and forms like a quotation) that work offline in one file', icon: svg('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/>') },
  { id: 'vnotes', label: 'Visual notes', hint: 'Cheat sheets and explainers that look hand-written on notebook paper: pictures for posts, a PDF or slides', icon: svg('<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z"/><path d="M6 3v18M3 7h3M3 12h3M3 17h3"/><path d="m10 13 1.5 1.5L15 11"/>') },
  { id: 'data', label: 'Data', hint: 'Tables of records you can link, sort, filter and total without SQL, with their charts and dashboards; gather values from many files into one table. Opens SQLite files.', icon: svg('<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>') },
  { id: 'inspect', label: 'Inspect', hint: 'See what a PDF hides: scripts, hidden text, signatures', icon: svg('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5M9 11h4"/>') },
  { id: 'ask', label: 'Ask', hint: 'Ask about your files, or say what to do with them. Answers say which file and page they came from.', icon: svg('<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13h5"/>') },
];

export async function runTile(id: string) {
  const a = await import('./actions');
  const nf = await import('../office/newfile');
  const { state, refresh } = await import('./state');
  if (id === 'pdf') return a.openFiles();
  if (id === 'write') return nf.newDocument();
  if (id === 'sheets') return nf.newSpreadsheet();
  if (id === 'slides') return nf.newPresentation();
  if (id === 'notes') return (await import('../notes/notebook')).openNotes();
  // the start screen's own page only while that screen is in the window; from anywhere else (What's new, Learn) the
  // picker opens as a window, since the last start screen may have been taken out of the page
  if (id === 'templates') return startHost?.isConnected && startHost.querySelector('.start') ? showTemplates(startHost) : (await import('../office/templates')).pickTemplate();
  if (id === 'draw') return (await import('../workspaces/draw')).newBlankDrawing();
  if (id === 'story') return (await import('../story/editor')).openStory();
  if (id === 'scan') return (await import('../phone/scan')).openScanStudio();
  if (id === 'ask') return (await import('../agent/chat-ui')).openChat();
  if (id === 'flow') return (await import('../workflow/studio')).openStudio();
  if (id === 'web') { const B = await import('../apps/builder'), k = await B.pickWebKind(); if (k === 'app') return void B.openAppBuilder(); if (k === 'page') return (await import('../web/studio')).openStudio(); return; }
  if (id === 'collect') return (await import('../workspaces/inspect')).showCollect();
  if (id === 'vnotes') return void (await import('../vnotes/studio')).openVisualNotes();
  if (id === 'charts') return void (await import('../viz/studio')).openViz();
  if (id === 'database' || id === 'data') return (await import('../workspaces/database')).openDatabase();
  if (id === 'inspect') {
    const shown: string[] = [];
    await a.openFiles(undefined, false, shown);
    if (shown.length) { state.workspace = 'inspect'; refresh('chrome', 'workspace'); }
  }
}

const ago = (at: number) => {
  // calendar days, not whole 24-hour periods: a file opened late last night was opened Yesterday
  const day = (ms: number) => { const x = new Date(ms); return Math.round(Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / 86400000); };
  const d = day(Date.now()) - day(at);
  // a date in the future (a clock that was wrong, a restored file) is shown as the date, not as today
  if (at > Date.now() + 60_000) return new Date(at).toLocaleDateString(locale());
  return d <= 0 ? t('Today') : d === 1 ? t('Yesterday') : d < 7 ? tn(d, '{n} day ago', '{n} days ago') : new Date(at).toLocaleDateString(locale());
};
/** The start screen's tiles: the view's own few in one row, the rest under More (one click away, never hidden for good). */
function tilesFor(view: { first: string[]; tiles: string[] }) {
  const all = ordered(TILES, view.tiles);
  const first = view.first.map(id => TILES.find(x => x.id === id)).filter((x): x is typeof TILES[number] => !!x);
  return { first, rest: all.filter(x => !view.first.includes(x.id)) };
}
const MORE = svg('<path d="M5 12h.01M12 12h.01M19 12h.01"/>');
const kindIcon = (name: string) => /\.(xlsx|xlsm|csv|tsv)$/i.test(name) ? TILES[2].icon : /\.pptx$/i.test(name) ? TILES[3].icon : /\.docx$/i.test(name) ? TILES[1].icon : TILES[0].icon;

let newsChecked = false;

let startHost: HTMLElement | null = null;

/** The start screen's Templates page: the gallery in place of the tiles, with a way back. */
async function showTemplates(el: HTMLElement) {
  el.innerHTML = `<div class="start"><div class="startin tplpage"></div></div>`;
  const page = el.querySelector<HTMLElement>('.tplpage')!;
  const back = () => { mountStart(el); el.querySelector<HTMLElement>('[data-tile="templates"]')?.focus(); };
  page.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-back]')) back(); });
  page.addEventListener('keydown', e => { if (e.key === 'Escape') back(); });
  await (await import('../office/templates')).templateGallery(page, { title: t('Templates'), lead: `<button class="lnk tplback" data-back>${svg('<path d="M15 6l-6 6 6 6"/>')}<span>${esc(t('Back'))}</span></button>` });
}

/* Your files asked for from elsewhere (a suggestion beside an open file): shown as the start screen mounts */
let wantFiles: { cat?: string; q?: string } | null = null;
/** Opens Your files (at a category, with words to find). */
export async function openYourFiles(opts: { cat?: string; q?: string } = {}) {
  wantFiles = opts;
  const { state: st, refresh } = await import('./state');
  st.atStart = true; st.workspace = 'home'; refresh('chrome', 'workspace', 'status');
}

export function mountStart(el: HTMLElement) {
  startHost = el;
  if (wantFiles) { const o = wantFiles; wantFiles = null; void import('../library/files').then(m => m.showFiles(el, () => mountStart(el), o)); return; }
  const recent = isTauri() ? recentFiles().slice(0, 5) : [];
  const { first, rest } = tilesFor(viewOf(state.prefs.view));
  const tileHtml = (x: typeof TILES[number]) => `<button class="stile press" data-tile="${x.id}"><span class="tic">${x.icon}</span><span>${esc(t(x.label))}</span></button>`;
  el.innerHTML = `<div class="start"><div class="startin">
    ${welcomeHtml()}
    <section class="stnew" aria-labelledby="st-h">
      <div class="sthead"><h1 id="st-h">${esc(t('Start something'))}</h1>
        <button class="lnk sthelp" data-hints aria-expanded="false">${svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6M12 17h.01"/>')}<span>${esc(t('What each one does'))}</span></button></div>
      <p class="stwords" hidden></p>
      <div class="tiles" role="group" aria-label="${esc(t('Start something'))}">
        <div class="strow">${first.map(tileHtml).join('')}<button class="stile press" data-more aria-expanded="false"><span class="tic">${MORE}</span><span>${esc(t('More'))}</span></button></div>
        <div class="strow strest" hidden>${rest.map(tileHtml).join('')}<button class="stile press" data-studios><span class="tic">${icons.open}</span><span>${esc(t('Studios'))}</span></button><button class="stile press" data-library><span class="tic">${svg('<path d="M4 19V5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2zM8 7h6"/>')}</span><span>${esc(t('Library'))}</span></button></div>
      </div>
      <dl class="sthints" hidden>${[...first, ...rest].map(x => `<div><dt>${esc(t(x.label))}</dt><dd>${esc(t(x.hint))}</dd></div>`).join('')}</dl>
    </section>
    <div class="stcols">
      <div class="stleft">
        <section class="recent creading" aria-label="${esc(t('Continue reading'))}" hidden></section>
        <section class="recent cnotes" aria-label="${esc(t('Notes'))}" hidden></section>
        ${recent.length ? `<section class="recent" aria-label="${esc(t('Recent files'))}"><div class="rhead"><h2>${esc(t('Recent'))}</h2><button class="lnk" data-clear>${esc(t('Clear'))}</button></div>
          ${recent.map((r: RecentFile) => `<button class="ritem" data-path="${esc(r.path)}" title="${esc(r.path)}">${kindIcon(r.name).replace('class="ico"', 'class="ico sm"')}<span class="rname">${esc(r.name)}</span><span class="rwhen">${ago(r.at)}</span></button>`).join('')}</section>` : ''}
      </div>
      <section class="stright" aria-labelledby="yf-h">
        <h2 id="yf-h">${esc(t('Your files'))}</h2>
        <div class="stcats"></div>
        <button class="secondary press stfiles" data-files>${svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>')}<span>${esc(t('Open Your files'))}</span><small class="stfn"></small></button>
      </section>
    </div>
    <footer class="stfoot dropzone"><span>${esc(t('Drop files anywhere to open them. Nothing leaves this computer.'))}</span>
      <button class="lnk tpl-link" data-learn>${esc(t('Learn PDFBrick'))}</button><button class="lnk tpl-link" data-privacy>${esc(t('Privacy'))}</button><button class="lnk tpl-link donate-link" data-donate>${HEART}${esc(t('Donate'))}</button></footer>
  </div></div>`;
  /* Ask's words for today (a date you gave it, your birthday, the time of day): the same line as in Ask, all day */
  void Promise.all([import('../agent/talk'), import('../agent/voice')]).then(([T, V]) => {
    const w = V.talkOn() ? T.opener() : null, p = el.querySelector<HTMLElement>('.stwords');
    if (w && p) { p.textContent = w; p.hidden = false; }
  });

  const moreBtn = el.querySelector<HTMLElement>('[data-more]'), restRow = el.querySelector<HTMLElement>('.strest');
  moreBtn?.addEventListener('click', () => { const open = restRow!.hidden; restRow!.hidden = !open; moreBtn.setAttribute('aria-expanded', String(open)); if (open) restRow!.querySelector<HTMLElement>('.stile')?.focus(); });
  const hintsBtn = el.querySelector<HTMLElement>('[data-hints]')!, hints = el.querySelector<HTMLElement>('.sthints')!;
  hintsBtn.addEventListener('click', () => { hints.hidden = !hints.hidden; hintsBtn.setAttribute('aria-expanded', String(!hints.hidden)); });
  /* Your files by kind: a bar for each of the five biggest groups (only when the index has files) */
  if (isTauri()) void import('../library/files').then(async Y => {
    const files = await Y.sortedFiles(), box = el.querySelector<HTMLElement>('.stcats');
    if (!box || !files.length) return;
    const n = new Map<string, number>();
    for (const f of files) n.set(f.s.cat, (n.get(f.s.cat) ?? 0) + 1);
    const top = [...n].sort((a, b) => b[1] - a[1]).slice(0, 5), max = top[0][1];
    box.innerHTML = top.map(([c, k]) => `<button class="stcat" data-cat="${esc(c)}"><span class="stcatn"><span>${esc(Y.catName(c as Parameters<typeof Y.catName>[0]))}</span><span>${k.toLocaleString(locale())}</span></span><span class="bar"><span style="width:${Math.max(4, Math.round(k / max * 100))}%"></span></span></button>`).join('');
    box.addEventListener('click', e => { const c = (e.target as HTMLElement).closest<HTMLElement>('[data-cat]')?.dataset.cat; if (c) void openYourFiles({ cat: c }); });
  }).catch(() => undefined);

  el.querySelector('[data-donate]')!.addEventListener('click', () => openDonate());
  el.querySelector('[data-privacy]')!.addEventListener('click', () => void import('../onboard/privacy').then(m => m.showPrivacy()));
  el.querySelector('[data-studios]')?.addEventListener('click', () => void import('./studios').then(m => m.openStudios()));
  el.querySelector('[data-library]')?.addEventListener('click', () => void import('../reader/shelf').then(m => m.showLibrary()));
  el.querySelector('[data-files]')!.addEventListener('click', () => void import('../library/files').then(m => m.showFiles(el, () => { mountStart(el); el.querySelector<HTMLElement>('[data-files]')?.focus(); })));
  /* how many files are sorted, once the index is read (quietly: nothing shown until then) */
  if (isTauri()) void import('../search/folders').then(F => F.indexed()).then(l => { const n = el.querySelector('.stfn'); if (n && l.length) n.textContent = l.length.toLocaleString(locale()); }).catch(() => undefined);
  /* a date coming up (due, ending, expiring): a small dot on the button, the dates said in its tooltip */
  if (isTauri()) void import('../library/files').then(Y => Y.upcoming()).then(l => { const b = el.querySelector<HTMLElement>('[data-files]'); if (b && l.length) { b.classList.add('stdot'); b.title = tn(l.length, '{n} date coming up', '{n} dates coming up'); } }).catch(() => undefined);
  void import('../reader/shelf').then(m => m.continueRow(el.querySelector<HTMLElement>('.creading')!));
  void import('../notes/notebook').then(m => m.notesRow(el.querySelector<HTMLElement>('.cnotes')!));
  el.querySelector('[data-learn]')!.addEventListener('click', () => void import('../onboard/lessons').then(m => m.openLessons()));
  wireWelcome(el, () => mountStart(el));
  if (!newsChecked) { newsChecked = true; void import('../onboard/whatsnew').then(m => m.maybeShowNews()); }
  el.querySelector('.tiles')!.addEventListener('click', e => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-tile]')?.dataset.tile;
    if (id) void runTile(id);
  });
  // Arrow keys move between tiles, like a grid of icons on the desktop.
  el.querySelector('.tiles')!.addEventListener('keydown', e => {
    /* the tiles on show now: the More row only while it is open */
    const tiles = [...el.querySelectorAll<HTMLElement>('.strow:not([hidden]) .stile')];
    const k = (e as KeyboardEvent).key, i = tiles.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    /* up and down: the tile in the same place of the row above or below (rows differ in length) */
    const rows = [...el.querySelectorAll('.strow:not([hidden])')].map(r => [...r.querySelectorAll<HTMLElement>('.stile')]);
    const r = rows.findIndex(x => x.includes(tiles[i])), c = rows[r].indexOf(tiles[i]);
    const at = (rr: number) => rows[rr] ? tiles.indexOf(rows[rr][Math.min(c, rows[rr].length - 1)]) : i;
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: at(r + 1), ArrowUp: at(r - 1), Home: 0, End: tiles.length - 1 }[k];
    if (next == null) return;
    e.preventDefault();
    tiles[Math.max(0, Math.min(tiles.length - 1, next))].focus();
  });
  // .recent:not(.creading): the hidden "Continue reading" row also has the class recent and comes first.
  el.querySelector('.recent:not(.creading):not(.cnotes)')?.addEventListener('click', async e => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-clear]')) { clearRecent(); mountStart(el); return; }
    const path = t.closest<HTMLElement>('[data-path]')?.dataset.path;
    if (!path) return;
    const files = await readPaths([path]);
    if (files.length) (await import('./actions')).openFiles(files);
    else mountStart(el);
  });
  const drop = $('.dropzone', el)!;
  el.addEventListener('dragenter', () => drop.classList.add('over'));
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget as Node)) drop.classList.remove('over'); });
  el.addEventListener('drop', () => drop.classList.remove('over'));
}
