// PDFBrick on a phone: its own screens, not the PC window made smaller. A phone gets a home screen (open a PDF,
// what is open now, the everyday tools, make something new) and a viewer where the PDF fills the screen with five
// actions along the bottom. Everything underneath (opening, the tools, saving) is the same code the PC app runs.
// The deeper parts (Draw, Write, Sheets, Slides, Story, Scan) keep their own phone layouts; this layer steps aside
// while one of them is open and comes back when it closes.
import { state, controller, renderer, onRefresh, type SearchHit } from '../app/state';
import { esc, toast } from '../app/dom';
import { icons } from '../ui/icons';
import { saveOffer, saveNow, putAwayOffer } from './install';
import { toolIcon } from '../ui/tool-icons';
import { toolById, TOOLS, visible } from '../tools/registry';
import { GROUPS } from '../tools/types';
import { keptList, onKept, openedAs, removeKept } from '../app/kept';
import { type RecoveryMeta } from '../core/recovery';
import { scanName } from '../scan/facts';
import { lead } from '../ui/rows';
import { THEME_ICON } from '../app/solo';
import { drawings } from '../draw/store';
import { flowFrame } from '../draw/model';
import { refresh, decks, writes, shownName } from '../app/state';
import { t, tn, LANGS, currentLang, dateTime } from '../i18n/i18n';
import { may, refused, rightsOf } from '../core/rights';
import { offered } from '../tools/allowed';

/** A phone held either way: narrow, or short with a finger for a pointer (a phone on its side). */
export const PHONE = '(max-width: 720px), (max-height: 500px) and (pointer: coarse)';

/** The phone screens are used on a narrow screen in the browser, unless someone chose the PC version in this tab. */
export const wantsMobile = () => !('__TAURI_INTERNALS__' in window) && matchMedia(PHONE).matches
  && (() => { try { return sessionStorage.getItem('pdfbrick.pcview') !== '1'; } catch { return true; } })();

const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  back: svg('<path d="m15 18-6-6 6-6"/>'),
  next: '<svg class="ico mb-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  more: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
  folder: svg('<path d="M3 6h6l2 2h10v11H3z"/>'),
  open: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M12 11v6M9 14l3-3 3 3"/>'),
  sign: svg('<path d="M3 18c3-1 4-6 6-6s0 5 2 5 3-3 4-3 1 2 2 2"/><path d="m14 4 5 5-6 6h-5v-5z"/>'),
  mark: svg('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/><path d="m14 7 3 3"/>'),
  pages: svg('<rect x="4" y="3" width="7" height="9" rx="1"/><rect x="13" y="3" width="7" height="9" rx="1"/><rect x="4" y="14" width="7" height="7" rx="1"/><rect x="13" y="14" width="7" height="7" rx="1"/>'),
  tools: svg('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>'),
  copy: svg('<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/>'),
  save: svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>'),
  share: svg('<path d="M12 15V3M8 7l4-4 4 4"/><path d="M5 12v8h14v-8"/>'),
  pc: svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  undo: '<svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
  rotate: svg('<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  up: svg('<path d="m6 15 6-6 6 6"/>'), down: svg('<path d="m6 9 6 6 6-6"/>'),
  eye: svg('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  doc: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>'),
  find: svg('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>'),
};

/** Make something new: each opens that part's own phone layout. A function, so the names are in the language chosen
 *  at start (this file is loaded before it is). */
const MAKE = (): [id: string, label: string, icon: string][] => [
  ['scan', t('Scan'), svg('<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M4 12h16"/>')],
  ['draw', t('Draw'), I.mark],
  ['write', t('Write'), svg('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>')],
  ['sheets', t('Sheets'), svg('<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 10h16M4 15h16M10 4v16"/>')],
  ['slides', t('Slides'), svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v3M8 21l4-2 4 2"/>')],
  ['notes', t('Notes'), svg('<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z"/><path d="M6 3v18M4 7h4M4 12h4M4 17h4M11 8h5M11 12h5"/>')],
];

/** The everyday tools on the home screen: each opens its own one-file page. */
const EVERYDAY = ['merge', 'split', 'compress', 'pdf-to-word', 'images-to-pdf', 'pdf-to-images', 'rotate', 'ocr', 'protect', 'unlock', 'page-numbers', 'watermark'];

/** Tools in the viewer's Tools sheet: each runs on the PDF on screen and asks its questions in a sheet. */
const ON_THIS = ['fill-form', 'compress', 'rotate', 'ocr', 'protect', 'unlock', 'page-numbers', 'watermark', 'remove-pages', 'extract-pages', 'split', 'merge', 'pdf-to-word', 'pdf-to-images', 'remove-blank', 'reverse'];

let root: HTMLElement;
let shownRev = '', lastHome = '';
/** What the viewer shows: the file, its version and what may be done with it (its buttons follow that). */
const viewKey = (id: string, rev: number) => `${id}@${rev}${JSON.stringify(rightsOf(id))}`;
/** The viewer's page loader: let go when the viewer is drawn again, so old pages are not kept alive. */
let pageSeen: IntersectionObserver | null = null;

/** A start page of its own for an edition of PDFBrick that is only some of its parts (pi/): the page, given Recent's rows,
 *  and the kinds of file listed there. It has no viewer: a PDF opens in Draw. */
export interface OwnHome { home: (rows: string) => string; kinds: string[] }
let own: OwnHome | null = null;

export function mountMobile(home: OwnHome | null = null) {
  own = home;
  document.body.classList.add('mobile');
  document.querySelector('.welcome')?.remove();
  try { localStorage.setItem('pdfbrick.welcomed', '1'); } catch { /* not fatal */ }
  root = document.createElement('div');
  root.className = 'mob';
  document.body.append(root);
  root.addEventListener('click', onClick);
  onRefresh(() => sync());
  controller.on(() => queueMicrotask(sync));
  // the parts with their own screens are added to and removed from the page: this layer follows them
  new MutationObserver(() => sync()).observe(document.body, { childList: true });
  document.addEventListener('pdfbrick:home', goHome);
  document.addEventListener('pdfbrick:tools', () => { tab = 'tools'; state.atStart = true; goHome(); });
  onKept(() => void readKept()); void readKept();
  sync();
  backButton();
  refitOnTurn();
}

/** The viewer's pages are drawn again for the new width when the phone is turned or the window resized, so they stay
 *  sharp; the page in view stays in view. */
function refitOnTurn() {
  let wait = 0;
  const refit = () => {
    clearTimeout(wait);
    wait = window.setTimeout(() => {
      const id = root.dataset.viewing, list = root.querySelector<HTMLElement>('.mb-pages');
      if (root.hidden || root.dataset.screen !== 'viewer' || !id || !list || Math.abs(list.clientWidth - drawnWidth) < 2) return;
      if (!controller.list().some(d => d.id === id)) return;
      /* the same place on the page in view, not its top: how far down it the view's top line was */
      const box = list.querySelector<HTMLElement>(`.mb-page[data-i="${state.currentPage}"]`);
      const r = box?.getBoundingClientRect(), within = r && r.height ? Math.max(0, Math.min(1, (viewTop(list) - r.top) / r.height)) : 0;
      shownRev = ''; showViewer(id, state.currentPage, within);
    }, 200);
  };
  addEventListener('resize', refit);
  addEventListener('orientationchange', refit);
}

/** The width the viewer's pages were last drawn for. */
let drawnWidth = 0;
/** The page just jumped to (Go to page, a search match, Show): it stays the current page until the person scrolls,
 *  even when a short page leaves the next one in view under it. */
let pinned: number | null = null;
/** The viewer's page sizes (PDF points), for placing a search match on its page. */
let pageSizes: { width: number; height: number }[] = [];
/** The viewer's page loader stops when the viewer goes, so the pages it holds can be let go. */
const stopPages = () => { pageSeen?.disconnect(); pageSeen = null; };

/* What a phone's Back closes first, top one first: a sheet or dialog, the page editor, Scan, Sheets, Story, Redact */
const LAYERS = '.mb-sheetwrap, .present, .dialog-wrap, .mb-ed, .scanapp, .sheetapp, .noteapp, .storyapp, .studio, .webview, .webstudio, .redact';
const layers = () => [...document.body.children].filter(e => e.matches(LAYERS) && !(e as HTMLElement).hidden) as HTMLElement[];
/** Off the home screen: a PDF in the viewer, or a part (Write, Draw) open under this layer. */
const away = () => root.dataset.screen === 'viewer' || state.workspace !== 'home';

/** Android's Back (and the browser's) steps back inside PDFBrick before it leaves it: one history entry stands in
 *  front while anything is open, and Back closes the top thing, or returns to the home screen. */
function backButton() {
  let skip = false, tidy = 0;
  const depth = () => layers().length + (away() ? 1 : 0);
  const follow = () => {
    if (depth() && !history.state?.pbBack) history.pushState({ pbBack: true }, '');
    clearTimeout(tidy);
    /* closed by its own button: the entry left in front is taken back, unless the next thing opens straight after
       (Sign's sheet closes, then its editor opens) */
    if (!depth() && history.state?.pbBack) tidy = window.setTimeout(() => { if (!depth() && history.state?.pbBack) { skip = true; history.back(); } }, 400);
  };
  const later = () => setTimeout(follow, 0);
  new MutationObserver(later).observe(document.body, { childList: true });
  new MutationObserver(later).observe(root, { attributes: true, attributeFilter: ['data-screen', 'hidden'] });
  controller.on(later);
  addEventListener('popstate', () => {
    if (skip) { skip = false; return; }
    const top = layers().pop();
    if (top) closeLayer(top);
    /* (a slide open in Slides goes back to the list of slides first: writer.ts) */
    else if (away() && document.dispatchEvent(new Event('pdfbrick:phone-back', { cancelable: true }))) goHome();
    later();
  });
}

function closeLayer(el: HTMLElement) {
  if (el.matches('.mb-sheetwrap')) { el.click(); return; }
  /* the part's own Cancel or Close, so it asks about unsaved work as it would on a tap */
  /* the same close buttons the PC's Back presses (nav.ts: Workflow Studio's is data-close), and the editor's Cancel */
  const own = el.querySelector<HTMLElement>('[data-x], [data-e="cancel"], [data-c="close"], [data-a="close"], [data-close]');
  if (own) { own.click(); return; }
  /* cancelable, so the part that takes it (Scan) marks it taken and the newest toast is not closed as well */
  (el.querySelector<HTMLElement>('[role="dialog"]') ?? el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

/** While a part is starting (Write making its blank page) or closing, this layer stays in front, so the PC window
 *  underneath never shows for the moment in between. */
let hold: '' | 'launch' | 'return' = '', holdTimer = 0;
const holdFor = (h: typeof hold) => { hold = h; clearTimeout(holdTimer); holdTimer = window.setTimeout(() => { hold = ''; sync(); }, 15000); };

/** Documents made here in Write, Slides or Draw open in that part again, not as a plain PDF. */
const madeIn = new Map<string, 'edit' | 'draw'>();
let launching: 'edit' | 'draw' | null = null;
/** A Make tile is starting its part: a second tap meanwhile (a double tap) does not make a second document. */
let making = false;

/** Which screen shows: away while another part is open, else the viewer for an open PDF, else home. */
function sync() {
  const other = document.body.classList.contains('solo') || !!document.querySelector(':is(.sheetapp, .noteapp, .storyapp, .scanapp, .studio, .redact):not([hidden])')
    || state.workspace !== 'home';
  if (hold === 'launch') {
    if (!other) return;
    hold = ''; if (launching && state.activeDoc && state.workspace === launching) madeIn.set(state.activeDoc, launching);
    launching = null;
  }
  if (hold === 'return') { if (other) { root.hidden = false; return; } hold = ''; }
  root.hidden = other;
  if (other) { stopPages(); return; }
  const id = state.activeDoc, open = id && !state.atStart && controller.list().some(d => d.id === id);
  if (open && own && !decks.has(id!) && !isWritten(id!)) { madeIn.set(id!, 'draw'); state.workspace = 'draw'; refresh('chrome', 'workspace', 'status'); return; }
  if (open) showViewer(id!); else showHome();
}

/** Back from a part with its own phone layout: home shows at once, then the part closes behind it. */
function goHome() {
  holdFor('return'); root.hidden = false;
  showHome();
  document.querySelector<HTMLElement>('.hometab')?.click();
}

/** Which tab of the home screen is shown (UI redesign 1.1): Home or Tools; Create and Notes open from the tab bar. */
let tab: 'home' | 'tools' | 'files' = 'home';
/** The files kept on this phone (app/kept.ts), newest first; read again whenever a copy is written. */
let kept: RecoveryMeta[] = [];
async function readKept() { const was = JSON.stringify(kept); kept = await keptList(); if (JSON.stringify(kept) !== was && root.dataset.screen === 'home' && !root.hidden) showHome(); }

interface Row { key?: string; doc?: string; name: string; at: number; kind: string; face?: string; words?: string }
/** Recent: what is open and what is kept, one row a file. */
function recentRows(): Row[] {
  const docs = controller.list();
  const kindOf = (id: string) => decks.has(id) ? 'ppt' : isWritten(id) || writes.has(id) ? 'doc' : 'pdf';
  const rows: Row[] = kept.map(m => { const id = openedAs(m.key); return { key: m.key, doc: id, name: id ? shownName(controller.get(id)) : m.name, at: m.at, face: m.face, words: m.words, kind: id ? kindOf(id) : m.kind ?? (/\.(xlsx?|csv)$/i.test(m.name) ? 'xls' : /\.pptx?$/i.test(m.name) ? 'ppt' : /\.docx?$/i.test(m.name) ? 'doc' : 'pdf') }; });
  const listed = new Set(rows.map(r => r.doc));
  return [...docs.filter(d => !listed.has(d.id)).map(d => ({ doc: d.id, name: shownName(d), at: 0, kind: kindOf(d.id) })), ...rows];
}
/** Where the words looked for stand in a file: '' in its name, a few words round them in its text, null nowhere. */
function hit(r: Row, q: string): string | null {
  if (!q || r.name.toLowerCase().includes(q)) return '';
  const at = q.length > 1 ? (r.words ?? '').toLowerCase().indexOf(q) : -1; if (at < 0) return null;
  const from = r.words!.lastIndexOf(' ', Math.max(0, at - 14)) + 1;
  return `${from ? '…' : ''}${r.words!.slice(from, at + q.length + 40)}…`;
}
const asked = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const when = (at: number) => !at ? t('Open now') : new Date(at).toDateString() === new Date().toDateString() ? t('Today, {time}', { time: dateTime(at, { timeStyle: 'short' }) }) : dateTime(at, { dateStyle: 'medium' });
const atOf = (r: Row, p = '') => `${r.key ? ` data-${p}kept="${esc(r.key)}"` : ''}${r.doc ? ` data-${p}doc="${esc(r.doc)}"` : ''}`;
const plainName = (r: Row) => r.name.replace(/\.(pdf|docx|pptx|xlsx)$/i, '');
const faceOf = (r: Row) => r.face ? `<img class="mb-face" alt="" src="${r.face}">` : `<span class="mb-kind">${r.kind.toUpperCase()}</span>`;
const recentHtml = (rows: (Row & { found?: string })[]) => rows.map(r =>
  `<div class="mb-docrow"><button class="mb-doc press"${atOf(r)}>${faceOf(r)}<span><b dir="auto">${esc(plainName(r))}</b><small>${esc(r.found || when(r.at))}</small></span></button><button class="mb-docx press" data-file${atOf(r, 'of-')} aria-label="${esc(t('More for {name}', { name: plainName(r) }))}">${I.more}</button></div>`).join('');
/** Files and Recent: a card for each file, its first page large enough to know it by, and what is done most on it. */
const cardsHtml = (rows: Row[]) => rows.map(r => {
  const name = plainName(r), of = atOf(r, 'of-'), b = (k: string, ic: string, l: string) => `<button class="press" data-act="${k}"${of} aria-label="${esc(`${l}: ${name}`)}">${ic}</button>`;
  return `<article class="mb-card"><button class="mb-doc press"${atOf(r)}>${faceOf(r)}<span><b dir="auto">${esc(name)}</b><small>${esc(when(r.at))}</small></span></button>
    <div class="mb-acts"><button class="mb-send press" data-act="share"${of} aria-label="${esc(t('Share {name}', { name }))}">${I.share}${esc(t('Share'))}</button>${b('edit', I.mark, t('Edit'))}${r.kind === 'xls' ? '' : b('copy', I.copy, t('Copy text'))}${b('more', I.more, t('More'))}</div></article>`;
}).join('');

/** A tap on a row of Recent (on the home screen, in See all, in Search): opened in the part it was made in. */
async function openRow(el: HTMLElement) {
  try { sessionStorage.removeItem('pdfbrick.fromsite'); } catch { /* not fatal */ }
  let doc = el.dataset.doc ?? null;
  const m = kept.find(k => k.key === el.dataset.kept);
  if (!doc && m) {
    el.classList.add('mb-busy');
    if (m.kind === 'doc' || m.kind === 'ppt') { holdFor('launch'); launching = 'edit'; }
    try { doc = await (await import('../app/actions')).openKept(m); } finally { el.classList.remove('mb-busy'); }
    if (!doc) { hold = ''; launching = null; sync(); return; }
  }
  if (!doc) return;
  const part = madeIn.get(doc) ?? (isWritten(doc) || decks.has(doc) ? 'edit' : own ? 'draw' : null);
  if (part) { state.activeDoc = doc; state.atStart = false; state.currentPage = 0; state.workspace = part; refresh('chrome', 'doc', 'workspace', 'status'); return; }
  hold = ''; launching = null;
  (await import('../app/actions')).switchDoc(doc);
}
const rowAt = (b: HTMLElement) => { const { ofKept: key, ofDoc: doc } = b.dataset; return recentRows().find(x => key ? x.key === key : x.doc === doc); };
/** A file of the list, for sharing. One with work not in its PDF yet is opened behind the home screen first. */
const sharedOf = (r: Row) => ({ name: r.name, kind: r.kind, key: r.key, doc: r.doc, open: async () => {
  const m = kept.find(k => k.key === r.key); if (!m) return null;
  holdFor('launch'); launching = null;
  try { return await (await import('../app/actions')).openKept(m); } finally { state.atStart = true; hold = ''; sync(); }
} });
const phoneShare = () => import('../phone/share');
/** Share, Edit, Copy text and ⋯ on a file's card. */
async function cardAct(b: HTMLElement) {
  const k = b.dataset.act, r = rowAt(b); if (!r) return;
  if (k === 'more') { fileSheet(b); return; }
  if (k === 'share') { (await phoneShare()).shareFile(sharedOf(r)); return; }
  if (k === 'copy') { b.classList.add('mb-busy'); try { await (await phoneShare()).copyWords(sharedOf(r)); } finally { b.classList.remove('mb-busy'); } return; }
  const row = document.createElement('button'); if (r.key) row.dataset.kept = r.key; if (r.doc) row.dataset.doc = r.doc;
  await openRow(row);
  /* (a PDF opens to be read: Edit goes on to its pens; the others open in the part they are typed in) */
  if (r.kind !== 'pdf') return;
  for (let i = 0; i < 80 && (root.hidden || root.dataset.screen !== 'viewer'); i++) await new Promise(f => setTimeout(f, 50));
  if (root.dataset.screen === 'viewer' && !root.hidden) await markPages();
}
/** The pens over the page, for a file that may be marked. */
async function markPages() {
  const id = state.activeDoc; if (id && !may(id, 'annotate')) { toast(refused('annotate', rightsOf(id)), 'bad'); return; }
  (await import('./pageedit')).openPageEdit('mark');
}
/** ⋯ on a file: share it, open it, or take it off the phone. */
function fileSheet(b: HTMLElement) {
  const r = rowAt(b); if (!r) return;
  sheet(plainName(r), choice('share', I.share, t('Share'), t('Mail, messages, Files, Drive')) + choice('open', I.open, t('Open')) + choice('drop', I.trash, t('Remove from this phone')), (s, close) => s.addEventListener('click', async e => {
    const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return; close();
    if (k === 'drop') { await dropRow(b); return; }
    if (k === 'share') { (await phoneShare()).shareFile(sharedOf(r)); return; }
    const row = document.createElement('button'); if (r.key) row.dataset.kept = r.key; if (r.doc) row.dataset.doc = r.doc;
    await openRow(row);
  }));
}
/** Takes a file off the phone, after asking: its copy, and the open document. */
async function dropRow(b: HTMLElement) {
  const { ofKept: key, ofDoc: doc } = b.dataset, r = recentRows().find(x => key ? x.key === key : x.doc === doc); if (!r) return;
  const { ask } = await import('../app/form');
  if (!await ask(t('Remove {name} from this phone? A copy you saved or sent stays.', { name: r.name }), t('Remove'), { cancelFirst: true })) return;
  if (r.doc) { await (await import('../app/actions')).closeDoc(r.doc, true); madeIn.delete(r.doc); }
  if (r.key) await removeKept(r.key);
  state.atStart = true; await readKept(); sync();
}
/** A tap inside a sheet that lists files or tools. */
const wireRows = (s: HTMLElement, close: () => void) => s.addEventListener('click', e => {
  const x = (e.target as Element).closest<HTMLElement>('[data-file]'), r = (e.target as Element).closest<HTMLElement>('.mb-doc');
  if (x) { close(); fileSheet(x); } else if (r) { close(); void openRow(r); } else if ((e.target as Element).closest('a')) close();
});
/** What is typed in the Files tab's box; the rows without it are hidden, so typing never redraws the list. */
let fileQuery = '';
function sieve() {
  const q = asked(fileQuery), rows = recentRows(); let n = 0;
  root.querySelectorAll<HTMLElement>('.mb-files .mb-card').forEach((el, i) => { const r = rows[i], at = r ? hit(r, q) : null; el.hidden = at === null; if (at === null) return; n++; el.querySelector('small')!.textContent = at || when(r.at); });
  const none = root.querySelector<HTMLElement>('.mb-nofile'); if (none) none.hidden = n > 0;
}
/** Search on the home screen: the files on this phone and the tools, by name. */
function searchSheet() {
  sheet(t('Search'), `<input class="mb-find" type="search" enterkeyhint="search" autocomplete="off" aria-label="${esc(t('Search'))}" placeholder="${esc(t('A file or a tool'))}"><div class="mb-scroll mb-found"></div>`, (s, close) => {
    const input = s.querySelector('input')!, out = s.querySelector('.mb-found')!;
    const show = () => {
      const q = asked(input.value), allFiles = recentRows().map(r => ({ ...r, found: hit(r, q) })).filter((r): r is Row & { found: string } => r.found !== null), files = allFiles.slice(0, 12);
      const allTools = q ? TOOLS.filter(x => visible(x) && `${x.label} ${x.id}`.toLowerCase().includes(q)) : [], tools = allTools.slice(0, 12);
      /* (not all of them: said, or one further down looks as if it were not there) */
      const part = (n: number, all: number) => (n < all ? `<p class="mb-note">${esc(t('The first {n} of {all} are shown. Type more to find fewer.', { n, all }))}</p>` : '');
      out.innerHTML = `${files.length ? `<div class="mb-list">${recentHtml(files)}</div>${part(files.length, allFiles.length)}` : ''}${tools.length ? `<div class="mb-tools">${tools.map(x => toolRow(x.id)).join('')}</div>${part(tools.length, allTools.length)}` : ''}${q && !files.length && !tools.length ? `<p class="mb-note">${esc(t('Nothing found.'))}</p>` : ''}`;
    };
    input.addEventListener('input', show); show(); wireRows(s, close); input.focus();
  });
}
// the tools as a grouped list: a neutral icon, the name, a chevron
const toolRow = (id: string) => { const tool = toolById(id); return tool ? `<a class="mb-tool" href="#tool=${tool.id}"><span class="mb-ti">${toolIcon(tool.icon)}</span><span class="mb-tn">${esc(tool.label)}</span>${I.next}</a>` : ''; };

function showHome() {
  shownRev = ''; stopPages();
  const offer = saveOffer(), rows = recentRows(), make = MAKE(), of = (id: string) => make.find(m => m[0] === id)!;
  const big = (at: string, ic: string, l: string, on = false) => `<button class="mb-big press${on ? ' on' : ''}" ${at}>${ic}<span>${esc(l)}</span></button>`;
  const tabBtn = (k: string, ic: string, l: string, on = false) => `<button class="mb-tab press" data-m="${k}"${on ? ' aria-current="page"' : ''}>${ic}<span>${esc(l)}</span></button>`;
  const body = tab === 'files'
    ? `<h1 class="mb-title">${esc(t('Files'))}</h1>${rows.length ? `<input class="mb-find mb-filefind" type="search" enterkeyhint="search" autocomplete="off" aria-label="${esc(t('Find a file'))}" placeholder="${esc(t('Find a file'))}"><div class="mb-files mb-cards">${cardsHtml(rows)}</div><p class="mb-none mb-nofile" hidden>${esc(t('Nothing found.'))}</p>` : `<p class="mb-none">${esc(t('What you make or open is kept here, on this phone only.'))}</p>`}`
    : tab === 'tools'
    ? `<h1 class="mb-title">${esc(t('Tools'))}</h1><div class="mb-tools">${EVERYDAY.map(toolRow).join('')}</div>${GROUPS.map(g => ({ g, list: TOOLS.filter(x => x.group === g.id && visible(x) && !EVERYDAY.includes(x.id)) })).filter(x => x.list.length).map(x => `<h2>${esc(x.g.label)}</h2><div class="mb-tools">${x.list.map(y => toolRow(y.id)).join('')}</div>`).join('')}`
    : `<div class="mb-bigs">${big('data-m="open"', I.folder, t('Open file'), true)}${big('data-make="scan"', of('scan')[2], t('Scan paper'))}</div>
      ${offer ? `<div class="mb-saveapp"><button class="press" data-m="saveapp">${I.save}<span><b>${esc(offer)}</b><small>${esc(t('Opens like an app, works offline'))}</small></span></button><button class="mb-icon press" data-m="nosave" aria-label="${esc(t('Hide this'))}">${I.close}</button></div>` : ''}
      <h2>${esc(t('New'))}</h2>
      <div class="mb-new">${([['write', t('Write')], ['sheets', t('Sheet')], ['slides', t('Slides')], ['draw', t('Draw')], ['notes', t('Note')]] as const).map(([id, l]) => `<button class="mb-mk press" data-make="${id}"><span>${of(id)[2]}</span>${esc(l)}</button>`).join('')}</div>
      <div class="mb-h"><h2>${esc(t('Recent'))}</h2>${rows.length > 5 ? `<button class="press" data-m="seeall">${esc(t('See all'))}</button>` : ''}</div>
      ${rows.length ? `<div class="mb-cards">${cardsHtml(rows.slice(0, 5))}</div>` : `<p class="mb-none">${esc(t('What you make or open is kept here, on this phone only.'))}</p>`}`;
  /* More lives in the tab bar now, so the top keeps only Light or dark */
  const html = own ? own.home(recentHtml(rows.filter(r => own!.kinds.includes(r.kind)))) : `<header class="mb-top"><b class="mb-brand">${icons.logo}PDFBrick</b><span><button class="mb-icon press" data-m="search" aria-label="${esc(t('Search'))}">${I.find}</button><button class="mb-icon mb-theme press" data-m="theme" aria-label="${esc(t('Light or dark'))}">${THEME_ICON}</button></span></header>
    <main class="mb-home">${body}</main>
    <nav class="mb-tabs" aria-label="${esc(t('Main'))}">${tabBtn('tab-home', svg('<path d="m3 11 9-7 9 7v9h-6v-6H9v6H3z"/>'), t('Home'), tab === 'home')}${tabBtn('tab-tools', svg('<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>'), t('Tools'), tab === 'tools')}
      ${tabBtn('tab-files', I.folder, t('Files'), tab === 'files')}${tabBtn('menu', I.more, t('More'))}</nav>`;
  /* drawn again only when something on it changed (a document opened, a Write file recognised, a copy to restore) */
  if (root.dataset.screen === 'home' && html === lastHome) return;
  root.dataset.screen = 'home'; {
    /* (a copy written while a file is looked for: the box keeps its words and the keyboard) */
    const typing = document.activeElement?.matches('.mb-filefind');
    root.innerHTML = html; lastHome = html;
    const find = root.querySelector<HTMLInputElement>('.mb-filefind');
    if (find) { find.value = fileQuery; find.addEventListener('input', () => { fileQuery = find.value; sieve(); }); sieve(); if (typing) find.focus({ preventScroll: true }); }
  }
}

/** A document made in Write (a flowing page), which opens in Write again rather than as a PDF. */
const isWritten = (id: string) => { try { return !!flowFrame(drawings.page(id, 0)); } catch { return false; } };


function showViewer(id: string, atPage?: number, within = 0) {
  const d = controller.get(id), rev = d.revisions[d.cursor], key = viewKey(id, rev.id);
  if (root.dataset.screen === 'viewer' && shownRev === key) return;
  const keepTop = atPage != null ? -1 - atPage : root.dataset.screen === 'viewer' && root.dataset.viewing === id ? root.querySelector('.mb-pages')?.scrollTop ?? 0 : 0;
  root.dataset.screen = 'viewer'; root.dataset.viewing = id; shownRev = key;
  const bar = (k: string, ic: string, l: string) => `<button class="mb-act press" data-m="${k}">${ic}<span>${esc(l)}</span></button>`;
  root.innerHTML = `<header class="mb-vtop"><button class="mb-icon press" data-m="home" aria-label="${esc(t('Home'))}">${I.back}</button><b class="mb-name" dir="auto">${esc(d.name)}</b><button class="mb-icon press" data-m="find" aria-label="${esc(t('Search'))}">${I.find}</button>${d.cursor > 0 ? `<button class="mb-icon press" data-m="undo" aria-label="${esc(t('Undo: {action}', { action: rev.label }))}">${I.undo}</button>` : ''}<button class="mb-icon press" data-m="share" aria-label="${esc(t('Share'))}">${I.share}</button><button class="mb-icon press" data-m="menu" aria-label="${esc(t('More'))}">${I.more}</button></header>
    <main class="mb-pages" aria-label="${esc(t('Pages'))}">${Array.from({ length: rev.pageCount }, (_, i) => `<div class="mb-page" data-i="${i}"><img alt="${esc(t('Page {n}', { n: i + 1 }))}"></div>`).join('')}</main>
    <button class="mb-count press" data-m="goto" aria-label="${esc(t('Go to page'))}"><span aria-live="polite" dir="ltr">1 / ${rev.pageCount}</span></button>
    <nav class="mb-bar">${may(id, 'fill') ? bar('sign', I.sign, t('Sign')) : ''}${may(id, 'annotate') ? bar('mark', I.mark, t('Mark')) : ''}${bar('pages', I.pages, t('Pages'))}${bar('tools', I.tools, t('Tools'))}${bar('save', I.save, t('Save'))}</nav>`;
  void renderPages(id, rev.id, rev.bytes, keepTop, within);
  paintReading();
}

/** Over a new scan: that its text is being read, then the name and the facts it gave (phone/read-scan.ts). */
let reader: typeof import('../phone/read-scan') | null = null;
export async function watchReading() { if (reader) return; reader = await import('../phone/read-scan'); reader.onReading(() => paintReading()); }
function paintReading() {
  const id = root.dataset.viewing, r = id && root.dataset.screen === 'viewer' ? reader?.readingOf(id) : undefined, was = root.querySelector('.mb-read');
  if (!r || r.done || !id) { was?.remove(); return; }
  const el = document.createElement('section'); el.className = `mb-read ${r.state}`; el.setAttribute('role', 'status');
  if (r.state === 'reading') el.innerHTML = `<i></i><span>${esc(t('Reading the text…'))}</span>`;
  else {
    const f = r.facts, today = reader!.localDay(), name = scanName(f, today, kindOne);
    const day = (d: string) => dateTime(new Date(`${d}T12:00:00`), { dateStyle: 'medium' }), left = f.due ? Math.round((Date.parse(`${f.due}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5) : 0;
    const fact = (l: string, v: string) => `<div><dt>${esc(l)}</dt><dd dir="auto">${esc(v)}</dd></div>`;
    const facts = [f.from && fact(t('From'), f.from), f.due && fact(t('Due or ends'), `${day(f.due)} · ${left ? tn(left, 'in {n} day', 'in {n} days') : t('today')}`), f.amount !== undefined && fact(t('Total'), `${f.currency}${/\w$/.test(f.currency ?? '') ? ' ' : ''}${f.amount.toLocaleString(currentLang(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`), f.date && fact(t('Date'), day(f.date))].filter(Boolean).join('');
    el.innerHTML = `<header><b>${esc(t('Text read: you can search this scan'))}</b><button class="mb-icon press" data-r="close" aria-label="${esc(t('Close'))}">${I.close}</button></header>${facts ? `<dl>${facts}</dl>` : ''}
      ${name ? `<label>${esc(t('Name it'))}<input value="${esc(name)}" enterkeyhint="done" autocomplete="off" spellcheck="false"></label>` : ''}<div class="mb-readgo"><button class="press" data-r="copy">${esc(t('Copy text'))}</button>${name ? `<button class="press on" data-r="name">${esc(t('Use this name'))}</button>` : ''}</div>`;
  }
  const use = () => { const v = el.querySelector('input')?.value.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim(); if (!v || !controller.list().some(d => d.id === id)) return; reader!.closeReading(id); controller.rename(id, /\.pdf$/i.test(v) ? v : `${v}.pdf`); shownRev = ''; showViewer(id); };
  el.addEventListener('click', async e => {
    const k = (e.target as Element).closest<HTMLElement>('[data-r]')?.dataset.r;
    if (k === 'close') reader!.closeReading(id); else if (k === 'name') use();
    else if (k === 'copy') try { await navigator.clipboard.writeText(r.text); toast(t('Copied.')); } catch { toast(t('The text could not be copied.'), 'bad'); }
  });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as Element).matches('input')) { e.preventDefault(); use(); } });
  if (was) was.replaceWith(el); else root.append(el);
  /* (the text went in without a step to undo) */
  if (!controller.canUndo(id)) root.querySelector('.mb-vtop [data-m="undo"]')?.remove();
}
/** What one paper of a kind is called. */
const kindOne = (k: string): string => (({ invoice: t('Bill'), receipt: t('Receipt'), statement: t('Statement'), contract: t('Contract'), paper: t('Paper'), report: t('Report'), letter: t('Letter'), form: t('Form'), resume: t('Résumé'), manual: t('Manual') } as Record<string, string>)[k] ?? '');

/** keepTop: where the list was scrolled to, or (below zero, -1 - page) the page to show at the top, `within` (0 to 1)
 *  of the way down it. */
async function renderPages(id: string, revId: number, bytes: Uint8Array, keepTop: number, within = 0) {
  const l = await renderer.sync(id, revId, bytes);
  const list = root.querySelector<HTMLElement>('.mb-pages'); if (!list || shownRev !== viewKey(id, revId)) return;
  drawnWidth = list.clientWidth; pageSizes = l.doc.pages.map(p => p.size);
  const width = list.clientWidth - 24;
  // each page is sized before its picture arrives, so the list does not jump while it fills in
  for (const box of list.querySelectorAll<HTMLElement>('.mb-page')) {
    const p = l.doc.pages[+box.dataset.i!].size; box.style.aspectRatio = `${p.width} / ${p.height}`;
  }
  if (keepTop >= 0) list.scrollTop = keepTop;
  else {
    const box = list.querySelector<HTMLElement>(`.mb-page[data-i="${Math.min(-1 - keepTop, l.doc.pages.length - 1)}"]`);
    if (box) bringIn(list, box);
    if (box && within > 0) list.scrollTop += within * box.offsetHeight;
    if (box && !within) pinned = +box.dataset.i!;
  }
  const scale = (i: number) => width * Math.min(2, devicePixelRatio || 1) / l.doc.pages[i].size.width;
  pageSeen?.disconnect();
  const seen = pageSeen = new IntersectionObserver(es => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      const box = e.target as HTMLElement, i = +box.dataset.i!; seen.unobserve(box);
      void renderer.page(id, i, scale(i)).then(u => { if (shownRev === viewKey(id, revId)) box.querySelector('img')!.src = u; }).catch(() => {});
    }
  }, { root: list, rootMargin: '100% 0px' });
  list.querySelectorAll('.mb-page').forEach(b => seen.observe(b));
  const count = root.querySelector('.mb-count span')!;
  /* the person's own scrolling lets go of a page jumped to */
  for (const ev of ['touchstart', 'wheel', 'pointerdown', 'keydown']) list.addEventListener(ev, () => { pinned = null; }, { passive: true });
  list.addEventListener('scroll', () => {
    const boxes = [...list.querySelectorAll<HTMLElement>('.mb-page')];
    /* the current page is the last one whose top has reached the top of the view (several short pages can be in
       view at once); at the very end, the last page */
    const top = list.scrollTop + 16, end = list.scrollTop + list.clientHeight >= list.scrollHeight - 2;
    const at = pinned ?? (end ? boxes.length - 1 : boxes.reduce((k, b, i) => b.offsetTop <= top ? i : k, 0));
    state.currentPage = Math.max(0, Math.min(boxes.length - 1, at));
    count.textContent = `${state.currentPage + 1} / ${l.doc.pages.length}`;
  }, { passive: true });
}

/** The button last tapped: a tap on iPhone and iPad does not focus a button, so the focus is still on the page when a
 *  sheet opens from it. */
/* (held weakly: a button of a window that has closed must not keep that window in memory) */
let tapped: WeakRef<HTMLElement> | null = null;
if (typeof addEventListener === 'function') addEventListener('pointerdown', e => { const b = (e.target as Element | null)?.closest?.<HTMLElement>('button, [role="button"], a[href]'); tapped = b ? new WeakRef(b) : null; }, true);

/** A sheet that slides up from the bottom, closed by a tap outside it or the back of a choice. */
/** A sheet is pulled down to close, by its top or, when its list is at its start, from anywhere on it. */
function pullDown(wrap: HTMLElement, close: () => void) {
  const s = wrap.querySelector<HTMLElement>('.mb-sheet')!; let from: { x: number; y: number; at: number } | null = null, by = 0, on = false;
  const end = () => {
    if (on && (by > 90 || (by > 30 && by / Math.max(1, performance.now() - from!.at) > 0.5))) close(); else s.style.translate = '';
    from = null; on = false; by = 0;
  };
  s.addEventListener('touchstart', e => {
    const el = e.target as Element; from = null;
    if (e.touches.length !== 1 || el.closest('input, textarea, select, canvas, [contenteditable="true"]')) return;
    /* (a list scrolled down is scrolled back up first) */
    if (!el.closest('.mb-shead')) for (let x: Element | null = el; x && x !== wrap; x = x.parentElement) if (x.scrollTop > 0) return;
    from = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: performance.now() };
  }, { passive: true });
  s.addEventListener('touchmove', e => {
    if (!from) return;
    const dy = e.touches[0].clientY - from.y, dx = Math.abs(e.touches[0].clientX - from.x);
    /* (Safari gives the finger to its own scrolling unless the very first move is kept from it) */
    if (e.cancelable && (on || dy > dx)) e.preventDefault();
    if (!on) { if (Math.abs(dy) < 6 && dx < 6) return; if (dy <= dx) { from = null; return; } on = true; }
    by = Math.max(0, dy); s.style.translate = `0 ${by}px`;
  }, { passive: false });
  s.addEventListener('touchend', end); s.addEventListener('touchcancel', end);
}

export function sheet(title: string, body: string, wire: (s: HTMLElement, close: () => void) => void) {
  const wrap = document.createElement('div');
  wrap.className = 'mb-sheetwrap';
  wrap.innerHTML = `<div class="mb-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header class="mb-shead"><div class="mb-grip" aria-hidden="true"></div><h2>${esc(title)}</h2><button class="mb-icon press" data-sheetx aria-label="${esc(t('Close'))}">${I.close}</button></header>${body}</div>`;
  /* what opened it gets the focus back when it closes, unless something else took the focus meanwhile */
  const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : tapped?.deref()?.isConnected ? tapped.deref()! : null;
  document.body.append(wrap);
  const close = () => {
    if (!wrap.isConnected) return;
    const inside = wrap.contains(document.activeElement);
    wrap.remove();
    if (opener?.isConnected && (inside || !document.activeElement || document.activeElement === document.body)) opener.focus({ preventScroll: true });
  };
  wrap.addEventListener('click', e => { if (e.target === wrap || (e.target as Element).closest('[data-sheetx]')) { e.stopPropagation(); close(); } });
  pullDown(wrap, close);
  /* a keyboard (or a phone's Escape) closes it too, and focus starts inside it rather than on the screen behind;
     one Escape closes only this sheet, not a toast as well */
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
  /* Tab stays in the sheet while it is open */
  wrap.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const all = [...wrap.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')].filter(x => !x.closest('[hidden]')), i = all.indexOf(document.activeElement as HTMLElement);
    if (!all.length) { e.preventDefault(); return; }
    if (e.shiftKey ? i <= 0 : i === all.length - 1) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
  });
  const s = wrap.querySelector<HTMLElement>('.mb-sheet')!;
  s.tabIndex = -1; s.focus({ preventScroll: true });
  wire(s, close);
}

const choice = (k: string, ic: string, label: string, hint = '') => `<button class="mb-row press" data-k="${k}">${ic}<span><b>${esc(label)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</span></button>`;

/** Opens a part to make something (Scan, Draw, Write...) in its own phone layout. */
/** Scan: the live camera, then the page as it will be (phone/scan.ts). It holds up no other button while it is open. */
async function startScan(from?: Element | null) {
  from?.classList.add('mb-busy');
  try { const scan = await import('../phone/scan'); root.querySelectorAll('.mb-busy').forEach(b => b.classList.remove('mb-busy')); await watchReading(); await scan.openPhoneScan(); }
  catch (err) { toast(t('That did not work: {reason}', { reason: String((err as Error)?.message ?? err) }), 'bad'); }
  finally { root.querySelectorAll('.mb-busy').forEach(b => b.classList.remove('mb-busy')); }
}
export async function startMake(make: string, from?: Element | null) {
  if (make === 'scan') { await startScan(from); return; }
  if (making) return;
  making = true;
  holdFor('launch'); launching = make === 'draw' ? 'draw' : make === 'write' || make === 'slides' ? 'edit' : null;
  from?.classList.add('mb-busy');
  try { await (await import('../app/start')).runTile(make); } catch (err) {
    toast(t('That did not work: {reason}', { reason: String((err as Error)?.message ?? err) }), 'bad');
    hold = ''; launching = null; making = false; root.querySelector('.mb-busy')?.classList.remove('mb-busy'); sync(); return;
  }
  /* a part that opened nothing (Scan closed at once, a cancelled pick) leaves home as it was */
  setTimeout(() => { making = false; root.querySelector('.mb-busy')?.classList.remove('mb-busy'); if (hold === 'launch' && state.workspace === 'home' && !document.querySelector('.sheetapp, .storyapp, .scanapp')) { hold = ''; sync(); } }, 1500);
}

async function onClick(e: MouseEvent) {
  const el = e.target as Element;
  // what opens from here returns here, not to the website this tab may have started on
  if (el.closest('[data-make], [data-doc], .mb-tool')) try { sessionStorage.removeItem('pdfbrick.fromsite'); } catch { /* not fatal */ }
  const act = el.closest<HTMLElement>('[data-act]'); if (act) { await cardAct(act); return; }
  const file = el.closest<HTMLElement>('[data-file]'); if (file) { fileSheet(file); return; }
  const row = el.closest<HTMLElement>('.mb-doc'); if (row) { await openRow(row); return; }
  const make = el.closest<HTMLElement>('[data-make]')?.dataset.make;
  if (make) { await startMake(make, el.closest('[data-make]')); return; }
  const m = el.closest<HTMLElement>('[data-m]')?.dataset.m;
  if (!m) return;
  const a = await import('../app/actions');
  if (m === 'open') await a.openFiles();
  else if (m === 'home') document.querySelector<HTMLElement>('.hometab')?.click();
  else if (m === 'sign') signSheet();
  else if (m === 'mark') await markPages();
  else if (m === 'undo' && state.activeDoc) controller.undo(state.activeDoc);
  else if (m === 'theme') (await import('../ui/settings')).flipTheme();
  else if (m === 'share') await share();
  else if (m === 'save') saveSheet();
  else if (m === 'pages') pagesSheet();
  else if (m === 'tools') toolsSheet();
  else if (m === 'menu') menuSheet();
  else if (m === 'tab-home' || m === 'tab-tools' || m === 'tab-files' || m === 'seeall') { tab = m === 'tab-home' ? 'home' : m === 'tab-tools' ? 'tools' : 'files'; fileQuery = ''; lastHome = ''; showHome(); root.querySelector<HTMLElement>('.mb-home')?.scrollTo(0, 0); }
  else if (m === 'saveapp') saveNow();
  else if (m === 'nosave') { putAwayOffer(); lastHome = ''; showHome(); }
  else if (m === 'search') searchSheet();
  else if (m === 'goto') await gotoPage();
  else if (m === 'find') findSheet();
}

/** Where the pages can be seen: below the top bar and above the bottom bar, which float over the list. */
function viewTop(list: HTMLElement) {
  return root.querySelector('.mb-vtop')?.getBoundingClientRect().bottom ?? list.getBoundingClientRect().top;
}
function viewBottom(list: HTMLElement) {
  return root.querySelector('.mb-bar')?.getBoundingClientRect().top ?? list.getBoundingClientRect().bottom;
}

/** Scrolls the list so the page's top sits just below the top bar, or, given `at` (0 to 1 down the page), so that
 *  point is in the middle of what can be seen. */
function bringIn(list: HTMLElement, box: HTMLElement, at?: number) {
  const r = box.getBoundingClientRect(), top = viewTop(list);
  const delta = at == null ? r.top - (top + 8) : r.top + at * r.height - (top + viewBottom(list)) / 2;
  list.scrollTop += delta;
}

/** Shows page i (from 0) at the top of the viewer; a search match on it is marked. */
function showPage(i: number, rects: { x: number; y: number; w: number; h: number }[] = []) {
  const box = root.querySelector<HTMLElement>(`.mb-page[data-i="${i}"]`); if (!box) return;
  root.querySelectorAll('.mb-hl').forEach(h => h.remove());
  const size = pageSizes[i];
  if (size) for (const r of rects) {
    const h = document.createElement('i'); h.className = 'mb-hl';
    Object.assign(h.style, { left: `${(r.x / size.width) * 100}%`, top: `${(r.y / size.height) * 100}%`, width: `${(r.w / size.width) * 100}%`, height: `${(r.h / size.height) * 100}%` });
    box.append(h);
  }
  const list = root.querySelector<HTMLElement>('.mb-pages');
  if (list) bringIn(list, box, rects.length && size ? (rects[0].y + rects[0].h / 2) / size.height : undefined);
  pinned = i; state.currentPage = i;
  const count = root.querySelector('.mb-count span');
  if (count) count.textContent = `${i + 1} / ${root.querySelectorAll('.mb-page').length}`;
}

/** The page counter: tap it to type a page number. */
async function gotoPage() {
  const id = state.activeDoc; if (!id) return;
  const n = controller.current(id).pageCount;
  const v = await (await import('../app/form')).askForm('Go to page', [{ k: 'number', id: 'p', label: 'Page number', value: state.currentPage + 1, min: 1, max: n }], 'Show');
  if (v) showPage(Math.min(n, Math.max(1, Math.round(Number(v.p)))) - 1);
}

/** Search the PDF on screen (the same search as the big layout's, for this file only); tap a match to go to it. */
function findSheet() {
  const id = state.activeDoc; if (!id) return;
  const q0 = state.search.scope === id ? state.search.query : '';
  sheet(t('Search'), `<form class="mb-find"><input type="search" enterkeyhint="search" autocomplete="off" aria-label="${esc(t('Search'))}" value="${esc(q0)}"><button class="primary press" aria-label="${esc(t('Search'))}">${I.find}</button></form><p class="mb-note mb-said" aria-live="polite"></p><div class="mb-scroll mb-hits"></div>`, (s, close) => {
    const input = s.querySelector('input')!, said = s.querySelector('.mb-said')!, list = s.querySelector<HTMLElement>('.mb-hits')!;
    let mine: SearchHit[] = [], shown = 0;
    const row = (h: SearchHit, k: number) => `<button class="mb-row press" data-h="${k}"><span><b>${esc(t('Page {n}', { n: h.page + 1 }))}</b><small>${esc(h.before)} <mark>${esc(h.match)}</mark> ${esc(h.after)}</small></span></button>`;
    /* 300 rows at a time; Show more adds the next 300, and the note says when not all are listed (the search itself
       stops at 2000) */
    const more = () => {
      list.querySelector('[data-more]')?.remove();
      const next = mine.slice(shown, shown + 300);
      list.insertAdjacentHTML('beforeend', next.map((h, i) => row(h, shown + i)).join(''));
      shown += next.length;
      if (shown < mine.length) list.insertAdjacentHTML('beforeend', `<button class="mb-row press" data-more><span><b>${esc(t('Show more'))}</b></span></button>`);
      if (!state.search.error && (shown < mine.length || state.search.more)) said.textContent = t('First {n} matches shown', { n: shown });
    };
    s.querySelector('form')!.addEventListener('submit', async e => {
      e.preventDefault();
      const q = input.value.trim(); if (!q) return;
      said.textContent = t('Searching…'); list.innerHTML = '';
      Object.assign(state.search, { query: q, scope: id, regex: false });
      await (await import('../search/search')).runSearch();
      if (!s.isConnected) return;
      mine = state.search.hits.filter(h => h.docId === id);
      said.textContent = state.search.error || (mine.length ? '' : `${t('No matches in this file.')}${state.search.bare ? ` ${tn(state.search.bare, '{n} page here is a picture or empty: it has no text to search.', '{n} pages here are pictures or empty: they have no text to search.')}` : ''}`);
      shown = 0; more();
      input.blur();
    });
    list.addEventListener('click', e => {
      if ((e.target as Element).closest('[data-more]')) { more(); return; }
      const k = (e.target as Element).closest<HTMLElement>('[data-h]')?.dataset.h; if (k == null) return;
      const h = mine[+k]; close(); showPage(h.page, h.rects);
    });
    if (q0) s.querySelector('form')!.requestSubmit(); else input.focus();
  });
}

async function share() {
  const id = state.activeDoc; if (id) (await phoneShare()).shareOpen(id, 'pdf');
}

function saveSheet() {
  sheet(t('Save'), choice('pdf', I.save, t('Download the PDF'), t('To this phone\'s Downloads')) + choice('share', I.share, t('Share'), t('Mail, messages, Files, Drive')), (s, close) => s.addEventListener('click', async e => {
    const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return; close();
    if (k === 'pdf') await (await import('../app/actions')).saveActive(true); else await share();
  }));
}

function toolsSheet() {
  const rows = ON_THIS.map(id => toolById(id)).filter(x => x && offered(x, state.activeDoc)).map(tool => `<button class="mb-row press" data-k="${tool!.id}">${toolIcon(tool!.icon)}<span><b>${esc(tool!.label)}</b></span></button>`).join('');
  sheet(t('Tools for this PDF'), `<div class="mb-scroll">${rows}</div>`, (s, close) => s.addEventListener('click', async e => {
    const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return; close();
    await (await import('../app/actions')).runTool(k);
  }));
}

/** A tool the phone does on a screen of its own (the PC's is made for a mouse and a wide window): true when it was
 *  shown here. The viewer comes first, so the screen opens over the file it works on. */
export async function phoneScreen(id: string): Promise<boolean> {
  if (!document.body.classList.contains('mobile') || !state.activeDoc) return false;
  const go = id === 'organize' ? pagesSheet : id === 'sign' ? signSheet : id === 'annotate' ? markPages : null;
  if (!go) return false;
  if (root.dataset.screen !== 'viewer' || root.dataset.viewing !== state.activeDoc) showViewer(state.activeDoc);
  await go();
  return true;
}

/** Pages: tap pages to pick them, then turn, move or remove them; one picked page can also be shown. */
function pagesSheet() {
  const id = state.activeDoc; if (!id) return;
  let picked = new Set<number>();
  sheet(t('Pages'), `<p class="mb-note">${esc(t('Tap pages to pick them.'))}</p><div class="mb-thumbs"></div><div class="mb-pgacts">
      <button class="press" data-k="show">${I.eye}<span>${esc(t('Show'))}</span></button><button class="press" data-k="rotate">${I.rotate}<span>${esc(t('Turn'))}</span></button>
      <button class="press" data-k="up">${I.up}<span>${esc(t('Earlier'))}</span></button><button class="press" data-k="down">${I.down}<span>${esc(t('Later'))}</span></button>
      <button class="press" data-k="delete">${I.trash}<span>${esc(t('Remove'))}</span></button></div>`, (s, close) => {
    const grid = s.querySelector<HTMLElement>('.mb-thumbs')!;
    if (!may(id, 'assemble')) s.querySelectorAll<HTMLElement>('.mb-pgacts [data-k]:not([data-k="show"])').forEach(b => { b.hidden = true; });
    const acts = () => {
      const n = controller.current(id).pageCount;
      s.querySelector<HTMLButtonElement>('[data-k="show"]')!.disabled = picked.size !== 1;
      s.querySelectorAll<HTMLButtonElement>('.mb-pgacts [data-k]:not([data-k="show"])').forEach(b => { b.disabled = !picked.size; });
      s.querySelector<HTMLButtonElement>('[data-k="delete"]')!.disabled = !picked.size || picked.size >= n;
      s.querySelector('.mb-note')!.textContent = picked.size ? tn(picked.size, '{n} picked', '{n} picked') : t('Tap pages to pick them.');
    };
    const fill = async () => {
      const rev = controller.current(id), l = await renderer.sync(id, rev.id, rev.bytes);
      grid.innerHTML = Array.from({ length: rev.pageCount }, (_, i) => `<button class="mb-thumb press" data-p="${i}" aria-pressed="${picked.has(i)}"><img alt="${esc(t('Page {n}', { n: i + 1 }))}"><span>${i + 1}</span></button>`).join('');
      grid.querySelectorAll<HTMLElement>('.mb-thumb').forEach(b => {
        const i = +b.dataset.p!; void renderer.page(id, i, 200 / l.doc.pages[i].size.width).then(u => { b.querySelector('img')!.src = u; }).catch(() => {});
      });
      acts();
    };
    s.addEventListener('click', async e => {
      const el = e.target as Element, p = el.closest<HTMLElement>('[data-p]')?.dataset.p;
      if (p != null) { const i = +p; if (picked.has(i)) picked.delete(i); else picked.add(i); el.closest('[data-p]')!.setAttribute('aria-pressed', String(picked.has(i))); acts(); return; }
      const k = el.closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return;
      const ops = await import('../core/ops'), list = [...picked].sort((a, b) => a - b), n = controller.current(id).pageCount;
      if (k === 'show') { close(); showPage(list[0]); return; }
      /* a change refused (a second tap while the first still runs, a damaged page) is said, not lost */
      try {
        if (k === 'rotate') await controller.apply(id, ops.rotate(list, 90));
        /* drawings and text boxes move with their pages */
        const { movePages } = await import('../draw/commit');
        const moving = async (op: import('../core/controller').Operation) => movePages(id, op, op.pageMap!);
        if (k === 'delete') { await moving(ops.deletePages(list)); picked = new Set(); }
        if (k === 'up' || k === 'down') {
          // the picked pages move one place together, keeping their order
          const order = Array.from({ length: n }, (_, i) => i), step = k === 'up' ? -1 : 1;
          const seq = k === 'up' ? list : [...list].reverse();
          for (const i of seq) { const at = order.indexOf(i), to = at + step; if (to < 0 || to >= n || picked.has(order[to])) continue; [order[at], order[to]] = [order[to], order[at]]; }
          await moving(ops.reorder(order, t('Moved pages')));
          picked = new Set(list.map(i => order.indexOf(i)));
        }
      } catch (err) { (await import('../app/dom')).toast(t('Not done: {reason}', { reason: String((err as Error)?.message ?? err) }), 'bad'); }
      await fill();
    });
    void fill();
  });
}

/** Sign: draw with a finger (or reuse the saved signature), then place it on the page. */
async function signSheet() {
  if (state.activeDoc && !may(state.activeDoc, 'fill')) { toast(refused('fill', rightsOf(state.activeDoc)), 'bad'); return; }
  const { KEY, trimmed } = await import('../app/sign');
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') as { src: string; w: number; h: number } | null; } catch { return null; } })();
  sheet(t('Sign'), `${saved ? `<button class="mb-row press" data-k="saved"><img class="mb-sigprev" src="${saved.src}" alt="${esc(t('Your saved signature'))}"><span><b>${esc(t('Use my signature'))}</b><small>${esc(t('Saved on this phone'))}</small></span></button><h3 class="mb-sub">${esc(t('Or sign again'))}</h3>` : ''}
    <canvas class="mb-pad" width="1000" height="420" aria-label="${esc(t('Sign here with your finger'))}"></canvas>
    <label class="mb-keep"><input type="checkbox" data-keepsig checked> ${esc(t('Keep it on this phone for next time'))}</label>
    <div class="mb-btns"><button class="secondary press" data-k="clear">${esc(t('Clear'))}</button><button class="primary press" data-k="place">${esc(t('Place on page'))}</button></div>`, (s, close) => {
    const c = s.querySelector('canvas')!, g = c.getContext('2d')!;
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1B2A6B'; g.lineWidth = 6;
    let last: { x: number; y: number } | null = null;
    const at = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * c.width / r.width, y: (e.clientY - r.top) * c.height / r.height }; };
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); last = at(e); });
    c.addEventListener('pointermove', e => { if (!last) return; const p = at(e); g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x, p.y); g.stroke(); last = p; });
    c.addEventListener('pointerup', () => { last = null; });
    c.addEventListener('pointercancel', () => { last = null; });
    s.addEventListener('click', async e => {
      const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return;
      if (k === 'clear') { g.clearRect(0, 0, c.width, c.height); return; }
      let sig = k === 'saved' ? saved : null;
      if (k === 'place') {
        sig = trimmed(c);
        if (!sig) { (await import('../app/dom')).toast(t('Sign in the box first.')); return; }
        if (s.querySelector<HTMLInputElement>('[data-keepsig]')!.checked) try { localStorage.setItem(KEY, JSON.stringify(sig)); } catch { /* not fatal */ }
      }
      if (!sig) return;
      close(); (await import('./pageedit')).openPageEdit('sign', sig);
    });
  });
}

function menuSheet() {
  const viewing = root.dataset.screen === 'viewer';
  const globe = svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3"/>');
  sheet(t('More'), (viewing ? choice('close', I.close, t('Close this PDF')) : '') + choice('lang', globe, t('Language'), LANGS.find(([c]) => c === currentLang())?.[1] ?? '') + choice('install', I.save, t('Save as an app'), t('On your home screen, works offline')) + choice('getpc', I.pc, t('PDFBrick for PC'), t('Send the Windows app to your computer')) + choice('pc', I.pc, t('Full layout'), t('Every tool and studio, as on a big screen')) + `<a class="mb-row press" href="../privacy.html">${lead('shield')}<span><b>${esc(t('Your files stay on this phone'))}</b><small>${esc(t('How PDFBrick handles them'))}</small></span></a>`, (s, close) => s.addEventListener('click', async e => {
    const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return; close();
    if (k === 'close' && state.activeDoc) await (await import('../app/actions')).closeDoc(state.activeDoc);
    if (k === 'lang') langSheet();
    if (k === 'install') (await import('./install')).showInstall();
    if (k === 'getpc') sendToPc();
    if (k === 'pc') await fullLayout();
  }));
}

/** Full layout loads the page again, without the open files: unsaved changes are asked about first (Cancel first). */
async function fullLayout() {
  const a = await import('../app/actions');
  const unsaved = controller.list().filter(d => controller.isDirty(d.id) || drawings.isDirty(d.id));
  if (unsaved.length) {
    const go = await (await import('../app/form')).askForm('Unsaved changes', [], 'Full layout',
      t('Full layout opens without {names}. Save first to keep your changes.', { names: unsaved.map(d => d.name).join(', ') }), { cancelFirst: true });
    if (!go) return;
    /* the person chose to leave them: no copy is offered later as if PDFBrick had closed by itself */
    await a.dropCopies(unsaved.map(d => d.id));
  }
  try { sessionStorage.setItem('pdfbrick.pcview', '1'); } catch { /* not fatal */ }
  location.reload();
}

/** The full layout chosen on a phone-sized screen in this tab: it offers the way back to the phone layout. */
export const chosePc = () => !('__TAURI_INTERNALS__' in window) && matchMedia(PHONE).matches
  && (() => { try { return sessionStorage.getItem('pdfbrick.pcview') === '1'; } catch { return false; } })();

/** Back to the phone layout: the page loads again without the open files, so unsaved changes are asked about first. */
export async function phoneLayout() {
  const unsaved = controller.list().filter(d => controller.isDirty(d.id) || drawings.isDirty(d.id));
  if (unsaved.length) {
    const go = await (await import('../app/form')).askForm('Unsaved changes', [], 'Phone layout',
      t('Phone layout opens without {names}. Save first to keep your changes.', { names: unsaved.map(d => d.name).join(', ') }), { cancelFirst: true });
    if (!go) return;
    await (await import('../app/actions')).dropCopies(unsaved.map(d => d.id));
  }
  try { sessionStorage.removeItem('pdfbrick.pcview'); } catch { /* not fatal */ }
  location.reload();
}

/** The language, as the language menu at the top of the big layout sets it (the same setting as Settings ▸ Language):
 *  Automatic, then each language in its own name. The phone screen is drawn again in it; open files stay. */
function langSheet() {
  const pref = state.prefs.lang ?? 'auto';
  const row = (v: string, label: string, lang?: string) => `<button class="mb-row press" data-k="${v}" aria-pressed="${v === pref}"><span><b${lang ? ` lang="${lang}" dir="auto"` : ''}>${esc(label)}</b></span>${v === pref ? icons.check.replace('class="ico"', 'class="ico" style="margin-inline-start:auto"') : ''}</button>`;
  sheet(t('Language'), row('auto', t('Automatic')) + LANGS.map(([c, n]) => row(c, n, c)).join(''), (s, close) => s.addEventListener('click', async e => {
    const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return; close();
    await (await import('../app/langmenu')).chooseLangFromMenu(document.body, k);
    shownRev = ''; lastHome = ''; sync();
  }));
}

/** PDFBrick for PC from a phone: the short link goes to the computer (share sheet, mail, a calendar reminder or a copy);
 *  typed on the PC, pdfbrick.com/get starts the download. The same four ways as the website's. */
const GET = 'https://pdfbrick.com/get';
/** A sentence with the link in it, for a mail or a calendar note: the link goes in as it is. Filled as a {url} value,
 *  a right-to-left language wrapped it in invisible isolates, and a mail app or calendar that turns addresses into
 *  links took the closing one as part of the address (pdfbrick.com/get%E2%81%A9, a page that is not there). */
export const withLink = (sentence: string) => sentence.replace('{url}', GET);
export const mailToPc = () => `mailto:?subject=${encodeURIComponent(t('PDFBrick for my PC'))}&body=${encodeURIComponent(withLink(t('Download PDFBrick for Windows: {url}')))}`;

function sendToPc() {
  const mail = mailToPc();
  const cal = svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'), mailI = svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'), copyI = svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>');
  sheet(t('PDFBrick for PC'), `<p class="mb-note">${esc(t('It\'s a Windows app. Type this on your PC, or send it there:'))}</p><p class="mb-url">pdfbrick.com/get</p>
    ${choice('share', I.share, t('Send it to my PC'), t('Nearby sharing, a chat to yourself'))}<a class="mb-row press" href="${mail}">${mailI}<span><b>${esc(t('Email it to me'))}</b><small>${esc(t('Open the mail on your PC'))}</small></span></a>
    ${choice('remind', cal, t('Remind me tonight'), t('A calendar note for 7 pm, with the link'))}${choice('copy', copyI, t('Copy the link'), t('Paste it wherever you like'))}<p class="mb-note mb-said" aria-live="polite"></p>`, (s) => {
    const said = (msg: string) => { s.querySelector('.mb-said')!.textContent = msg; };
    s.addEventListener('click', async e => {
      const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return;
      if (k === 'share' && navigator.share) { try { await navigator.share({ title: t('PDFBrick for Windows'), text: t('Download PDFBrick on my PC'), url: GET }); said(t('Sent. Open it on your PC.')); } catch { /* closed */ } return; }
      if (k === 'share' || k === 'copy') { try { await navigator.clipboard.writeText(GET); said(t('Link copied.')); } catch { said(t('Type pdfbrick.com/get on your PC.')); } return; }
      if (k === 'remind') {
        // tonight at 7 (tomorrow if it is already past 6): a calendar file the phone offers to add
        const at = new Date(); if (at.getHours() >= 18) at.setDate(at.getDate() + 1); at.setHours(19, 0, 0, 0);
        /* calendar text: a comma, semicolon or backslash in a translated line is escaped as the format asks */
        const txt = (s: string) => s.replace(/[\\;,]/g, c => `\\${c}`);
        const f = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
        const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PDFBrick//EN', 'BEGIN:VEVENT', `UID:${Date.now()}@pdfbrick.com`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(at)}`, `DTEND:${f(new Date(at.getTime() + 15 * 60000))}`, `SUMMARY:${txt(t('Install PDFBrick on my PC'))}`, `DESCRIPTION:${txt(withLink(t('Download: {url}')))}`, `URL:${GET}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
        (await import('../app/dom')).download('PDFBrick-reminder.ics', new TextEncoder().encode(ics), 'text/calendar');
        said(t('Add it to your calendar.'));
      }
    });
  });
}
