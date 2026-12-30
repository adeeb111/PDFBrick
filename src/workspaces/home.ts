// Home workspace: toolbar, page thumbnails, page viewer and the search results panel.
import { linesOf, type Box } from '../reader/mark-boxes';
import { hookSelection, pageWordsSelected } from '../reader/select-end';
import type { Item } from '../app/contextmenu';
import { state, controller, renderer, refresh } from '../app/state';
import { esc, $, toast, replaceMenu } from '../app/dom';
import { icons } from '../ui/icons';
import { openSign, shareActive, canShareFiles } from '../app/sign';
import { runTool, openFiles, saveActive } from '../app/actions';
import { reorder } from '../core/ops';
import { may, refused, rightsOf, type What } from '../core/rights';
import { runSearch, gotoHit, closeSearch, hitCount, MOST_HITS } from '../search/search';
import { row } from '../ui/rows';
import { ask } from '../app/form';
import { turnedLink } from '../reader/links';
import { t, tn } from '../i18n/i18n';
import { keyMenu, closeMenu, type KeyMenu } from '../app/menu';

const PT = 96 / 72; /* CSS px per PDF point at 100% */

let root: HTMLElement;
let observer: IntersectionObserver | null = null;
let thumbObserver: IntersectionObserver | null = null;
/* pages far from what is seen let go of their picture and text (a long file read to its end kept every page's
   decoded picture, 7-8 MB each, and thousands of text pieces): drawn again, from the renderer's cache, on the way back */
let farObserver: IntersectionObserver | null = null;
let zoomTimer: ReturnType<typeof setTimeout> | undefined;
const fitDone = new Set<string>();
const resumed = new Set<string>();
type Side = 'pages' | 'contents' | 'none';
type Layout = 'scroll' | 'single' | 'spread';
const stored = <T extends string>(k: string, ok: readonly T[], d: T): T => { try { const v = localStorage.getItem(k) as T; return ok.includes(v) ? v : d; } catch { return d; } };
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* not kept */ } };
let side: Side = stored('pdfbrick.side', ['pages', 'contents', 'none'] as const, 'pages');
let layout: Layout = stored('pdfbrick.layout', ['scroll', 'single', 'spread'] as const, 'scroll');
const reading = () => document.documentElement.hasAttribute('data-reading');
let shownKey = '';
let dragFrom = -1;

const ICO = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const BOOK = ICO('<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2z"/><path d="M12 6v14"/>');
/** The reading view's bar (app/reader.ts): shown instead of the toolbar, the ribbon and the Next strip. Zoom, fit,
 *  layout and tint live in one View menu, so the bar stays short. */
const CARET = '<svg class="ico caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
/** The reading bar's find box searches every open file while its All open files button is on (WEBSPACES-3, round 2). */
let findAll = false;
const READBAR = () => `<div class="readbar" role="toolbar" aria-label="${t('Reading')}">
  <button class="rbtn press" data-r="side" aria-haspopup="menu" title="${t('Pages, contents or nothing at the side')}">${ICO('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>')}<span class="rside">${t('Pages')}</span>${CARET}</button>
  <label class="readpage">${t('Page')} <input data-r="page" inputmode="numeric" aria-label="${t('Page number')}" size="3"> <span class="rcount"></span></label>
  <label class="rsearch">${ICO('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>')}<input placeholder="${findAll ? t('Find in all open files') : t('Find in this file')}" aria-label="${findAll ? t('Find in all open files') : t('Find in this file')}" spellcheck="false"><button type="button" class="rall press" aria-pressed="${findAll}" aria-label="${t('All open files')}" title="${t('All open files')}">${ICO('<rect x="8" y="3" width="12" height="15" rx="1.5"/><path d="M5 7v12.5A1.5 1.5 0 0 0 6.5 21H16"/>')}</button></label>
  <div class="spacer"></div>
  <span class="rzoom" role="group" aria-label="${t('Zoom')}"><button class="rbtn press" data-r="zout" aria-label="${t('Zoom out')}" title="${t('Zoom out ({key})', { key: 'Ctrl+−' })}">${ICO('<path d="M5 12h14"/>')}</button><button class="rbtn press rz" data-r="zfit" title="${t('Fit the page to the window')}">100%</button><button class="rbtn press" data-r="zin" aria-label="${t('Zoom in')}" title="${t('Zoom in ({key})', { key: 'Ctrl++' })}">${ICO('<path d="M12 5v14M5 12h14"/>')}</button></span>
  <button class="rbtn press" data-r="hand" aria-pressed="false" aria-label="${t('Hand tool')}" title="${t('Hand tool: drag the pages to move around (hold Space for a moment)')}">${ICO('<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V5.5a1.5 1.5 0 0 1 3 0V13M17 9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.6-2.2L4.6 15.4a1.5 1.5 0 0 1 2.2-2L8 14.6"/>')}</button>
  <button class="rbtn press" data-r="view" aria-haspopup="menu" title="${t('Zoom, fit, one or two pages, page tint')}">${ICO('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>')}<span>${t('View')}</span>${CARET}</button>
  <span class="aloud"><button class="rbtn press" data-r="aloud" aria-pressed="false" title="${t("Read the pages out loud with this computer's voices")}">${ICO('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>')}<span>${t('Read aloud')}</span></button></span>
  <button class="rbtn press" data-r="annot" aria-pressed="false" title="${t('Annotate: with this on, text you select is highlighted at once. Without it, selecting text offers highlight colours, Note and more')}">${ICO('<path d="m9 15 6-6 3 3-6 6H9z"/><path d="m15 9 2-2 3 3-2 2"/><path d="M4 20h7"/>')}<span>${t('Annotate')}</span></button>
  <button class="rbtn press" data-r="print" aria-label="${t('Print')}" title="${t('Print ({key})', { key: 'Ctrl+P' })}">${ICO('<path d="M7 8V3h10v5"/><rect x="3" y="8" width="18" height="9" rx="2"/><path d="M7 14h10v7H7z"/>')}</button>
  <button class="rbtn press" data-r="full" aria-label="${t('Full screen')}" title="${t('Full screen ({key})', { key: 'F11' })}">${ICO('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')}</button>
  <button class="rbtn press" data-r="ask" aria-label="${t('Ask PDFBrick')}" title="${t('Ask PDFBrick: questions, summaries and suggestions for what you are doing ({key})', { key: 'Ctrl+.' })}">${ICO('<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4 3v-3H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13h5"/>')}<span>${t('Ask')}</span></button>
  <button class="primary press" data-r="fill" hidden>${t('Fill in the form')}</button>
  <button class="primary press redit" data-r="edit" title="${t('Bring out the tools: edit, sign, fill, organise, convert')}">${ICO('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}${t('Edit')}</button>
</div>`;

const toolBtn = (id: string, icon: string, label: string, extra = '') =>
  `<button class="tool press" data-act="${id}" ${extra}>${icon}${label}</button>`;

/** Leaving Home: its page watchers let go of the pages (they would keep them in memory until Home comes back). */
export function unmountHome() { hand = spaceHeld = marking = false; clearTimeout(zoomTimer); observer?.disconnect(); thumbObserver?.disconnect(); farObserver?.disconnect(); observer = thumbObserver = farObserver = null; if (copyHooked) { copyHooked = false; document.removeEventListener('copy', copyText); } runCache.clear(); }
/** Forgets what Home kept for a closed document (the phone fit, its page text). */
export function forgetHomeDoc(docId: string) { fitDone.delete(docId); resumed.delete(docId); for (const k of runCache.keys()) if (k.startsWith(`${docId}@`)) runCache.delete(k); }

export function mountHome(el: HTMLElement) {
  root = el;
  shownKey = ''; /* a fresh view has no pages drawn yet */
  root.innerHTML = `
    <div class="toolbar" role="toolbar" aria-label="${t('Home tools')}">
      ${toolBtn('open', icons.open, t('Open'))}
      ${toolBtn('save', icons.save, t('Save'))}
      ${toolBtn('saveas', icons.save, t('Save as'), `title="${t('Save as PDF, Word, PowerPoint or Excel')}" aria-haspopup="menu"`)}
      ${toolBtn('print', icons.print, t('Print'), 'title="Ctrl+P"')}
      ${toolBtn('undo', icons.undo, t('Undo'), 'title="Ctrl+Z"')}
      ${toolBtn('redo', icons.redo, t('Redo'), 'title="Ctrl+Y"')}
      <div class="sep"></div>
      ${toolBtn('tool:merge', icons.merge, t('Merge'))}
      ${toolBtn('tool:split', icons.split, t('Split'))}
      ${toolBtn('tool:rotate', icons.rotate, t('Rotate'))}
      ${toolBtn('tool:remove-pages', icons.trash, t('Remove'))}
      ${toolBtn('tool:reverse', icons.reverse, t('Reverse'))}
      <div class="sep"></div>
      ${toolBtn('read', BOOK, t('Read'), `title="${t('The reading view: just the pages, and Edit to come back')}"`)}
      ${toolBtn('zoom-out', icons.zoomOut, t('Zoom out'), 'title="Ctrl+−"')}
      ${toolBtn('zoom-in', icons.zoomIn, t('Zoom in'), 'title="Ctrl+="')}
      <div class="sep"></div>
      ${toolBtn('sign', icons.sign, t('Sign'), `title="${t('Sign with your finger, a pen or the mouse')}"`)}
      ${canShareFiles() ? toolBtn('share', icons.share, t('Share'), `title="${t('Send with nearby sharing, email…')}"`) : ''}
    </div>
    ${READBAR()}
    <div class="body">
      <nav class="thumbs" aria-label="${t('Pages')}" tabindex="0"></nav>
      <nav class="marks" aria-label="${t('Contents')}" hidden></nav>
      <main class="viewer" tabindex="0" aria-label="${t('Document')}"></main>
      <aside class="panel" aria-label="${t('Search results')}" hidden></aside>
    </div>`;

  root.querySelector('.toolbar')!.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
    if (!b || b.disabled) return;
    const a = b.dataset.act!;
    if (a.startsWith('tool:')) return void runTool(a.slice(5));
    if (a === 'open') return void openFiles();
    if (a === 'save') return void saveActive();
    if (a === 'saveas') return void saveAsMenu(b);
    if (a === 'print') return void import('../app/print').then(m => m.printActive());
    if (a === 'sign') return openSign();
    if (a === 'share') return void shareActive();
    if (a === 'undo' && state.activeDoc) controller.undo(state.activeDoc);
    if (a === 'redo' && state.activeDoc) controller.redo(state.activeDoc);
    if (a === 'zoom-in') setZoom(state.zoom * 1.25);
    if (a === 'read') void import('../app/reader').then(m => m.readDoc());
    if (a === 'zoom-out') setZoom(state.zoom / 1.25);
  });

  wireReadbar();
  root.querySelector('.body')!.addEventListener('pb-menu', e => pageMenu(e.target as HTMLElement, (e as CustomEvent<Item[]>).detail));
  const thumbs = $('.thumbs', root)!;
  thumbs.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('.thumb');
    if (!t) return;
    const i = Number(t.dataset.i);
    const me = e as MouseEvent;
    if (me.ctrlKey || me.metaKey) state.selection = state.selection.includes(i) ? state.selection.filter(x => x !== i) : [...state.selection, i];
    else if (me.shiftKey && state.selection.length) { const a = state.selection.at(-1)!; state.selection = range(Math.min(a, i), Math.max(a, i)); }
    else state.selection = [i];
    scrollToPage(i);
    refresh('pages', 'status');
  });
  thumbs.addEventListener('dragstart', e => { if (!allows('assemble')) { e.preventDefault(); return; } const t = (e.target as HTMLElement).closest<HTMLElement>('.thumb'); if (t) dragFrom = Number(t.dataset.i); });
  thumbs.addEventListener('dragover', e => {
    e.preventDefault();
    thumbs.querySelectorAll('.drop-before').forEach(x => x.classList.remove('drop-before'));
    (e.target as HTMLElement).closest('.thumb')?.classList.add('drop-before');
  });
  thumbs.addEventListener('drop', e => {
    e.preventDefault();
    const th = (e.target as HTMLElement).closest<HTMLElement>('.thumb');
    thumbs.querySelectorAll('.drop-before').forEach(x => x.classList.remove('drop-before'));
    if (!th || dragFrom < 0 || !state.activeDoc) return;
    const to = Number(th.dataset.i);
    const n = controller.current(state.activeDoc).pageCount;
    const order = dropOrder(n, dragFrom, to);
    const moved = dragFrom; dragFrom = -1;
    if (order.every((v, k) => v === k)) return;
    void runTool('', reorder(order, t('Moved page {n}', { n: moved + 1 })));
  });
  thumbs.addEventListener('keydown', e => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.selection.length && allows('assemble')) void runTool('remove-pages');
    // arrows (and Home/End) move between page pictures and show that page
    const all = [...thumbs.querySelectorAll<HTMLButtonElement>('.thumb')], at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined || !all.length) return;
    e.preventDefault();
    // from the list itself (no picture focused) an arrow starts at the page shown; Home and End still go to the ends
    const b = all[Math.max(0, Math.min(all.length - 1, at < 0 && e.key.startsWith('Arrow') ? state.currentPage : to))];
    b.focus(); scrollToPage(Number(b.dataset.i));
  });

  const viewer = $('.viewer', root)!;
  viewer.addEventListener('scroll', () => trackPage(viewer), { passive: true });
  viewer.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setZoom(state.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }, { passive: false });

  // Touch: pinch with two fingers to zoom; a quick sideways swipe turns the page.
  const span = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  let pinch: { d: number; r: number } | null = null, swipe: { x: number; y: number; t: number } | null = null;
  viewer.addEventListener('touchstart', e => {
    if (e.touches.length === 2) { pinch = { d: span(e.touches), r: 1 }; swipe = null; }
    else if (e.touches.length === 1) swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp };
  }, { passive: true });
  viewer.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length !== 2) return;
    pinch.r = Math.min(4 / state.zoom, Math.max(0.25 / state.zoom, span(e.touches) / pinch.d));
    viewer.style.scale = String(pinch.r);
  }, { passive: true });
  viewer.addEventListener('touchend', e => {
    if (pinch && e.touches.length < 2) { const r = pinch.r; pinch = null; viewer.style.scale = ''; if (Math.abs(r - 1) > 0.02) setZoom(state.zoom * r); return; }
    if (!swipe || e.touches.length) return;
    const t = e.changedTouches[0], dx = t.clientX - swipe.x, dy = t.clientY - swipe.y, quick = e.timeStamp - swipe.t < 400;
    swipe = null;
    if (quick && Math.abs(dx) > 80 && Math.abs(dy) < 50 && state.activeDoc) {
      const n = controller.current(state.activeDoc).pageCount;
      scrollToPage(Math.max(0, Math.min(n - 1, state.currentPage + (dx < 0 ? 1 : -1))));
    }
  });

  $('.panel', root)!.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    const hit = el.closest<HTMLElement>('.hit');
    if (hit) return void gotoHit(Number(hit.dataset.k));
    const chip = el.closest<HTMLElement>('[data-opt]');
    if (chip) {
      const k = chip.dataset.opt as 'matchCase' | 'wholeWord' | 'regex';
      state.search[k] = !state.search[k];
      void runSearch();
      return;
    }
    if (el.closest('[data-ocr]')) return void runTool('ocr');
    if (el.closest('[data-close]')) closeSearch();
  });
}

/** What a right-click adds on a page being read (its marks, for the words selected) and on a page's picture at the side
 *  (what the page tools do, for that page or the pages selected). */
function pageMenu(target: HTMLElement, out: Item[]) {
  const thumb = target.closest<HTMLElement>('.thumb');
  if (!thumb) {
    const boxes = target.closest('.page') ? selectionBoxes() : null; if (!boxes) return;
    const text = (selectedText() ?? '').trim(), then = (run: () => void) => () => { selPop?.close(); getSelection()?.removeAllRanges(); run(); };
    if (allows('annotate')) out.push({ label: t('Highlight'), rule: true, run: then(() => void highlight(boxes, HL[0][0])) }, { label: t('Note…'), run: then(() => void addNote(boxes, text)) });
    out.push({ label: t('Read the selection aloud'), run: then(() => void import('../app/aloud').then(m => m.say(text))) });
    return;
  }
  const i = Number(thumb.dataset.i);
  /* (the page is not gone to: the scrolling would close the menu) */
  if (!state.selection.includes(i)) { state.selection = [i]; refresh('pages', 'status'); }
  const tool = (id: string, label: string, rule = false): Item => ({ label, rule, run: () => void runTool(id) });
  if (!allows('assemble')) return;
  out.push(tool('rotate', t('Rotate…')), ...(allows('copy') ? [tool('extract-pages', t('Save as a new PDF…'))] : []), tool('add-blank', t('Add a blank page…')), { ...tool('remove-pages', t('Remove…'), true), keys: 'Delete' });
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a + k);

/** Ctrl+0: the pages back at 100%, the size a file opens at. */
export function resetZoom() { setZoom(1); }

function setZoom(z: number) {
  state.zoom = Math.min(4, Math.max(0.25, Math.round(z * 100) / 100));
  refresh('pages', 'status');
  updateReadbar();
}

export function scrollToPage(i: number) {
  const el = root?.querySelector<HTMLElement>(`.page[data-i="${i}"]`);
  const viewer = root?.querySelector<HTMLElement>('.viewer');
  // Instant jump (never animated), and only the viewer scrolls, never the window.
  if (el && viewer) viewer.scrollTop = el.offsetTop - 20;
}

let trackFrame = 0;
function trackPage(viewer: HTMLElement) {
  // once a frame at most, and found by halving (pages are in order down the view) rather than measuring every page
  if (trackFrame) return;
  trackFrame = requestAnimationFrame(() => { trackFrame = 0; trackNow(viewer); });
}
export function trackNow(viewer: HTMLElement) {
  // a view just left (Edit opened in the same frame as a scroll) has no size, and every page in it would seem to be
  // above the line: the last page was taken as the current one, and Edit showed one page under another's number
  if (state.workspace !== 'home' || !viewer.isConnected || !viewer.clientHeight) return;
  // The current page is the one crossing the upper third of the view.
  const line = viewer.scrollTop + viewer.clientHeight / 3, pages = viewer.querySelectorAll<HTMLElement>('.page');
  let cur = state.currentPage;
  if (pages.length) {
    let lo = 0, hi = pages.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; const p = pages[mid]; if (p.offsetTop + p.offsetHeight > line) hi = mid; else lo = mid + 1; }
    cur = Number(pages[lo].dataset.i);
  }
  if (cur !== state.currentPage) {
    state.currentPage = cur; refresh('status'); markThumbs(); updateReadbar(); markCurrentSection();
    if (state.activeDoc) void import('../app/reader').then(m => m.rememberPage(state.activeDoc!, cur));
  }
}

// What the page list shows as selected and current. A change writes only the thumbnails whose state differs, found by
// place, not by going through every thumbnail: on each page turn or update in a long file that touched 200+ elements.
// The page list is a list of thumbnails in page order; `list` is the one these marks were written to, and a new or
// rebuilt list starts again from a full pass.
let shown: { list: Element | null; sel: Set<number>; cur: number } = { list: null, sel: new Set(), cur: -1 };
function markThumbs() {
  const list = root?.querySelector('.thumbs');
  if (!list) return;
  const at = (i: number) => list.children[i] as HTMLElement | undefined;
  const want = new Set(state.selection);
  if (shown.list !== list) {
    [...list.children].forEach((t, i) => { t.setAttribute('aria-selected', String(want.has(i))); t.setAttribute('aria-current', String(i === state.currentPage)); });
    shown = { list, sel: want, cur: state.currentPage };
    return;
  }
  for (const i of shown.sel) if (!want.has(i)) at(i)?.setAttribute('aria-selected', 'false');
  for (const i of want) if (!shown.sel.has(i)) at(i)?.setAttribute('aria-selected', 'true');
  shown.sel = want;
  if (shown.cur !== state.currentPage) {
    at(shown.cur)?.setAttribute('aria-current', 'false');
    const now = at(state.currentPage);
    now?.setAttribute('aria-current', 'true');
    /* the list follows the page shown, so a jump to page 250 shows its thumbnail (round 1, WEBSPACES-7) */
    now?.scrollIntoView({ block: 'nearest' });
    shown.cur = state.currentPage;
  }
}

/** Rebuilds page lists when the document, revision or zoom changes; otherwise updates marks only. */
export async function updateHome(parts: Set<string>) {
  if (parts.has('search')) renderPanel();
  if (!parts.has('doc') && !parts.has('pages') && !parts.has('search')) return;
  const docId = state.activeDoc;
  const thumbs = $('.thumbs', root), viewer = $('.viewer', root);
  // the start screen (no file open) has no page list: nothing to update (going back from Settings came here)
  if (!thumbs || !viewer) { shownKey = ''; return; }
  if (!docId) { thumbs.innerHTML = ''; viewer.innerHTML = ''; shownKey = ''; shown.list = null; return; }
  const rev = controller.current(docId);
  let loaded;
  try { loaded = await renderer.sync(docId, rev.id, rev.bytes); }
  catch {
    // pdf-lib accepted this version but the page renderer could not read it: say so instead of showing old pages
    if (state.activeDoc !== docId) return;
    shownKey = '';
    viewer.innerHTML = `<p class="viewer-error">${t('These pages could not be drawn. Undo the last change ({key}) to get back to the version that showed.', { key: 'Ctrl+Z' })}</p>`;
    thumbs.innerHTML = ''; shown.list = null;
    return;
  }
  if (state.activeDoc !== docId) return; /* user switched while loading */
  if (controller.current(docId).id !== rev.id) return; /* edited while loading: the refresh for that edit draws it */
  // A page wider than the view (a phone, a tablet held upright, a narrow window) starts at the view's width instead of
  // its printed size.
  if (!fitDone.has(docId) && loaded.doc.pages[0] && loaded.doc.pages[0].size.width * PT * state.zoom > viewer.clientWidth - 16) {
    fitDone.add(docId);
    state.zoom = Math.min(1, Math.max(0.25, Math.floor(((viewer.clientWidth - 16) / (loaded.doc.pages[0].size.width * PT)) * 100) / 100));
    queueMicrotask(() => refresh('status'));
  }
  const key = `${docId}@${rev.id}x${state.zoom}`;
  // only the zoom changed: the pages are resized where they are (no new markup for every page, the page list stays),
  // the pictures in view are drawn again at the new size, and the reader stays on the same spot of the same page
  const zoomOnly = key !== shownKey && shownKey.startsWith(`${docId}@${rev.id}x`) && viewer.querySelectorAll('.page').length === loaded.doc.pages.length;
  if (zoomOnly) {
    const pages = viewer.querySelectorAll<HTMLElement>('.page'), at = state.currentPage, el = pages[at];
    const within = el ? (viewer.scrollTop - el.offsetTop) / Math.max(1, el.offsetHeight) : 0;
    shownKey = key;
    pages.forEach((pg, i) => {
      const d = loaded.doc.pages[i].size;
      pg.style.width = `${Math.round(d.width * PT * state.zoom)}px`; pg.style.height = `${Math.round(d.height * PT * state.zoom)}px`;
      // the text and link layers were laid out for the old size; they come back with the new picture
      pg.querySelectorAll('.tlayer, .llayer').forEach(x => x.remove());
    });
    const target = pages[at];
    if (target) viewer.scrollTop = target.offsetTop + within * target.offsetHeight;
    /* the pictures are drawn once the zoom rests (Ctrl+wheel steps through several sizes): meanwhile the old ones
       show stretched */
    clearTimeout(zoomTimer);
    const rid = rev.id;
    zoomTimer = setTimeout(() => { if (controller.current(docId).id === rid && shownKey === key) observeLazy(docId, rid, true); }, 150);
  }
  else if (key !== shownKey) {
    // a new revision of the same file at the same zoom (a highlight, an edit) keeps the reader where they were
    const sameView = shownKey.startsWith(`${docId}@`) && shownKey.endsWith(`x${state.zoom}`), keepTop = viewer.scrollTop;
    /* the version on screen until now: a change's touched pages hold only against the version just before it */
    const wasRev = Number(/@(\d+)x/.exec(shownKey)?.[1] ?? -1), list = controller.get(docId).revisions, at = list.findIndex(r => r.id === rev.id);
    const fromPrev = at > 0 && list[at - 1].id === wasRev;
    shownKey = key;
    state.selection = state.selection.filter(i => i < rev.pageCount);
    if (state.currentPage >= rev.pageCount) state.currentPage = rev.pageCount - 1;
    const pages = loaded.doc.pages;
    // PDFium reports the page size with /Rotate already applied.
    const dims = pages.map(p => ({ w: p.size.width, h: p.size.height }));
    /* the same pages at the same sizes (a highlight, a note, a form answer): the pages and thumbnails stay as they are,
       each keeps showing its picture until the new one is drawn (no blank flash), and only those in view are drawn
       again; their text and link layers come back with the new picture. Every page was built again before. */
    const boxes = viewer.querySelectorAll<HTMLElement>('.page');
    const sameShape = sameView && boxes.length === pages.length && thumbs.querySelectorAll('.thumb').length === pages.length
      && [...boxes].every((pg, i) => pg.style.width === `${Math.round(dims[i].w * PT * state.zoom)}px` && pg.style.height === `${Math.round(dims[i].h * PT * state.zoom)}px`);
    if (sameShape) {
      /* a change that says which pages it touched (a highlight saved into its page) draws only those again: the
         other pages keep their picture and their text, so the page being read does not flash or lose a selection */
      const only = fromPrev && rev.touched ? new Set(rev.touched) : null;
      const onlyMarks = !!inked && inked.onlyMarks(docId, wasRev);
      if (!onlyMarks) boxes.forEach((pg, i) => { if (!only || only.has(i)) pg.querySelectorAll('.tlayer, .llayer').forEach(x => x.remove()); });
      observeLazy(docId, rev.id, false, only);
      viewer.scrollTop = keepTop;
    } else {
      shown.list = null;
      thumbs.innerHTML = pages.map((_, i) => {
        const r = dims[i].h / dims[i].w;
        return `<button class="thumb" draggable="true" data-i="${i}" aria-label="${t('Page {n}', { n: i + 1 })}"><div class="pic" style="height:${Math.round(92 * r)}px"></div>${i + 1}</button>`;
      }).join('');
      viewer.innerHTML = pages.map((_, i) =>
        `<div class="page" data-i="${i}" data-w="${dims[i].w}" data-h="${dims[i].h}" style="width:${Math.round(dims[i].w * PT * state.zoom)}px;height:${Math.round(dims[i].h * PT * state.zoom)}px"><img alt="${t('Page {n}', { n: i + 1 })}" hidden></div>`).join('');
      observeLazy(docId, rev.id);
      // back where this file was left last time (once per opening)
      if (!resumed.has(docId)) {
        resumed.add(docId);
        const { lastPage } = await import('../app/reader');
        const at = await lastPage(docId);
        if (at > 0 && at < rev.pageCount && state.currentPage === 0) { state.currentPage = at; refresh('status'); toast(t('Back on page {n}, where you left off.', { n: at + 1 }), 'ok', { label: t('Go to page 1'), run: () => scrollToPage(0) }); }
      }
      if (sameView) viewer.scrollTop = keepTop; else scrollToPage(state.currentPage);
    }
    void showSide();
    applyLayout();
  }
  markThumbs();
  drawHighlights();
  void showSide();
  applyLayout();
}

/** Pages being drawn in the viewer now, and the thumbnails' one-at-a-time line, which waits for them. */
let pagesDrawing = 0;
let thumbsDone: Promise<void> = Promise.resolve();

function observeLazy(docId: string, revId: number, pagesOnly = false, only: Set<number> | null = null) {
  /* (with `only`, a page or thumbnail already showing its picture is drawn again only when it is one of those) */
  const due = (el: Element) => !only || only.has(Number((el as HTMLElement).dataset.i)) || !el.querySelector('img')?.getAttribute('src');
  clearTimeout(zoomTimer);
  observer?.disconnect(); farObserver?.disconnect(); if (!pagesOnly) thumbObserver?.disconnect();
  const dpr = window.devicePixelRatio || 1;
  const load = async (img: HTMLImageElement, i: number, scale: number, page = false) => {
    try {
      const url = await renderer.page(docId, i, scale);
      if (controller.current(docId).id !== revId) return;
      /* (a page drawn for a zoom since left is not shown: the one for the zoom now is on its way) */
      if (page && scale !== state.zoom * PT * dpr) return;
      if (page && img.getAttribute('src') && inked?.outdated(docId, revId, i)) {
        /* (the picture stays; its words, taken off for the new one, come back, or nothing can be selected there) */
        const pg = img.parentElement!; if (!pg.querySelector('.tlayer')) { void textLayer(pg, docId, revId, i); void linkLayer(pg, docId, revId, i); }
        return;
      }
      img.src = url; img.hidden = false;
      const pg = img.parentElement;
      if (inked && pg?.classList.contains('page')) { await img.decode().catch(() => {}); if (img.src === url) inked.drawn(pg, docId, revId); }
      if (img.parentElement?.classList.contains('page')) { void textLayer(img.parentElement, docId, revId, i); void linkLayer(img.parentElement, docId, revId, i); }
    } catch { /* page skipped; it shows blank rather than breaking the view */ }
  };
  observer = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const pg = e.target as HTMLElement; observer!.unobserve(pg);
    pagesDrawing++;
    void load(pg.querySelector('img')!, Number(pg.dataset.i), state.zoom * PT * dpr, true).finally(() => { pagesDrawing--; });
  }), { root: $('.viewer', root), rootMargin: '600px 0px' });
  root.querySelectorAll('.page').forEach(p => { if (due(p)) observer!.observe(p); });
  const near = observer;
  farObserver = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) return;
    const pg = e.target as HTMLElement, img = pg.querySelector('img');
    if (!img?.getAttribute('src')) return;
    /* (not a page holding the selection: what was selected stays selected) */
    const sel = document.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed && sel.containsNode(pg, true)) return;
    img.removeAttribute('src'); img.hidden = true; pg.querySelector('.inkcopy')?.remove();
    pg.querySelectorAll('.tlayer, .llayer').forEach(x => x.remove());
    near.observe(pg);
  }), { root: $('.viewer', root), rootMargin: '4000px 0px' });
  root.querySelectorAll('.page').forEach(p => farObserver!.observe(p));
  if (pagesOnly) return;
  thumbObserver = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const t = e.target as HTMLElement; thumbObserver!.unobserve(t);
    const pic = t.querySelector('.pic')!;
    /* (a thumbnail kept from the revision before keeps its picture until the new one is drawn) */
    let img = pic.querySelector('img');
    if (!img) { img = document.createElement('img'); img.alt = ''; img.hidden = true; pic.append(img); }
    /* one thumbnail at a time, and only while no page is being drawn: a page jumped to in a big file never waits behind a
       strip of thumbnails that each decode a whole page */
    thumbsDone = thumbsDone.then(async () => {
      while (pagesDrawing > 0) await new Promise(r => setTimeout(r, 100));
      if (img.isConnected && controller.current(docId).id === revId) await load(img, Number(t.dataset.i), 0.2 * dpr);
    }).catch(() => { /* a closed document: the line carries on for the next one */ });
  }), { root: $('.thumbs', root), rootMargin: '400px 0px' });
  root.querySelectorAll('.thumb').forEach(t => { if (due(t)) thumbObserver!.observe(t); });
}


/** Scrolls the viewer so the active search hit is in view, horizontally too. */
export function revealActiveHit() {
  const viewer = root?.querySelector<HTMLElement>('.viewer');
  const hl = viewer?.querySelector<HTMLElement>('.hl.active');
  if (!viewer || !hl) return;
  const page = hl.parentElement as HTMLElement;
  viewer.scrollTop = page.offsetTop + hl.offsetTop - viewer.clientHeight / 3;
  viewer.scrollLeft = page.offsetLeft + hl.offsetLeft - viewer.clientWidth / 2;
}

// the boxes are drawn once per set of hits, document and zoom; moving to the next hit only moves the 'active' mark
let hlHits: unknown = null, hlKey = '';
function drawHighlights() {
  const s = state.search, key = `${state.activeDoc}|${state.zoom}`;
  const marks = root.querySelectorAll<HTMLElement>('.page .hl');
  if (s.open && hlHits === s.hits && hlKey === key && marks.length) { marks.forEach(m => m.classList.toggle('active', Number(m.dataset.k) === s.active)); return; }
  marks.forEach(h => h.remove());
  hlHits = s.open ? s.hits : null; hlKey = key;
  if (!s.open) return;
  s.hits.forEach((h, k) => {
    if (h.docId !== state.activeDoc) return;
    const page = root.querySelector<HTMLElement>(`.page[data-i="${h.page}"]`);
    if (!page) return;
    const f = PT * state.zoom;
    // PDFium gives search boxes in displayed (already rotated) page space.
    for (const r of h.rects) {
      const d = document.createElement('div');
      d.className = `hl${k === s.active ? ' active' : ''}`; d.dataset.k = String(k);
      Object.assign(d.style, { left: `${r.x * f}px`, top: `${r.y * f}px`, width: `${r.w * f}px`, height: `${r.h * f}px` });
      page.append(d);
    }
  });
}

function renderPanel() {
  const panel = $('.panel', root);
  if (!panel) return;
  const s = state.search;
  panel.hidden = !s.open;
  if (!s.open) { drawHighlights(); return; }
  const chip = (k: string, label: string, on: boolean) => `<button class="chip press" data-opt="${k}" aria-pressed="${on}">${label}</button>`;
  const groups = new Map<string, number[]>();
  s.hits.forEach((h, k) => { const g = groups.get(h.docId) ?? []; g.push(k); groups.set(h.docId, g); });
  const body = s.running ? `<p class="hint" style="padding:8px">${s.at ? esc(t('Searching {name}…', { name: s.at })) : t('Searching…')}</p>`
    : s.error ? `<p class="hint" style="padding:8px;color:var(--bad)">${esc(s.error)}</p>`
    : !s.query ? `<p class="hint" style="padding:8px">${t('Type in the search box and press Enter. All open files are searched.')}</p>`
    : !s.hits.length ? `<p class="hint" style="padding:8px">${s.scope ? t('No matches in this file.') : tn(controller.list().length, 'No matches in {n} open file.', 'No matches in {n} open files.')}</p>${s.bare ? `<p class="hint" style="padding:8px">${tn(s.bare, '{n} page here is a picture or empty: it has no text to search.', '{n} pages here are pictures or empty: they have no text to search.')}</p><button class="secondary press" style="margin:0 8px" data-ocr>${t('Make searchable (OCR)')}</button>` : ''}`
    : [...groups].map(([docId, ks]) => {
        const d = controller.list().find(x => x.id === docId);
        return `<div class="group">${esc(d?.name ?? '')} <span>· ${tn(ks.length, '{n} hit', '{n} hits', { n: hitCount(ks.length, s.more && docId === s.hits.at(-1)?.docId) })}</span></div>` +
          ks.map(k => { const h = s.hits[k]; return `<button class="hit" data-k="${k}" aria-current="${k === s.active}"><span class="where">${h.drawing ? t('p. {n} · drawing', { n: h.page + 1 }) : t('p. {n}', { n: h.page + 1 })} ·</span> …${esc(h.before)} <mark>${esc(h.match)}</mark> ${esc(h.after)}…</button>`; }).join('');
      }).join('');
  panel.innerHTML = `<header><h2>${t('Search results')}</h2><button class="iconbtn" data-close aria-label="${t('Close search results')}">${icons.close}</button></header>
    <div class="chips">${chip('matchCase', t('Match case'), s.matchCase)}${chip('wholeWord', t('Whole word'), s.wholeWord)}${chip('regex', t('Regex'), s.regex)}</div>
    <div class="results">${s.more && !s.running ? `<p class="hint" style="padding:8px">${t('Only the first {n} matches are listed. Search for something more exact to see the rest.', { n: hitCount(MOST_HITS, false) })}</p>` : ''}${body}</div>
    <footer>${t('{next} next hit · {previous} previous · {close} close', { next: 'Enter', previous: 'Shift+Enter', close: 'Esc' })}</footer>`;
  drawHighlights();
}

/** Save as: the formats to choose from (also the Write suggestion "Save as Word or PDF", OFFICE-3). */
export function saveAsMenu(anchor: HTMLElement) {
  const m = document.createElement('div');
  m.className = 'menu newmenu'; m.setAttribute('role', 'menu');
  const r = anchor.getBoundingClientRect();
  Object.assign(m.style, { position: 'fixed', left: `${r.left}px`, top: `${r.bottom + 4}px` });
  m.innerHTML = [['pdf', 'pdf', 'PDF', '.pdf'], ['word', 'doc', 'Word', '.docx'], ['ppt', 'slides', 'PowerPoint', '.pptx'], ['excel', 'sheet', 'Excel', '.xlsx'], ['project', 'project', t('PDFBrick project'), t('.brick: all open files and the story')], ['projectpdf', 'packed', t('Project inside a PDF'), t('One PDF anyone can read')]].map(([k, i, l, e]) => `<button role="menuitem" data-k="${k}">${row(i, l, e)}</button>`).join('');
  document.body.append(m);
  /* the arrows, Home and End go through the formats; Esc closes it, back to Save as */
  replaceMenu('.newmenu', m, () => km.close());
  const km = keyMenu(m, { anchor, close: () => m.remove() });
  m.addEventListener('click', e => { const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return; km.close(); if (k === 'project') { void import('../project/project').then(x => x.saveProject()); return; } if (k === 'projectpdf') { void import('../project/project').then(x => x.saveProjectPdf()); return; } void import('../office/saveas').then(x => x.saveAs(k as 'pdf')); });
}

/** Invisible text over a page picture, so the PDF's text can be selected and copied like in any reader. */
let measure: CanvasRenderingContext2D | null = null;
async function textLayer(pg: HTMLElement, docId: string, revId: number, i: number) {
  const l = await renderer.sync(docId, revId, controller.current(docId).bytes).catch(() => null);
  const p = l?.doc.pages[i];
  if (!p || p.rotation || pg.querySelector('.tlayer') || controller.current(docId).id !== revId) return;   /* turned pages keep the picture only */
  // a page's text is read once per version: scrolling back to it, or a zoom change, reuses it
  const ck = `${docId}@${revId}:${i}`;
  let runs = runCache.get(ck);
  if (!runs) {
    runs = (await renderer.textRuns(docId, i).catch(() => [])).filter(r => r.text.trim() && r.rect.size.width > 0 && r.rect.size.height > 0);
    /* in the Indic scripts, Burmese and Khmer the engine's pieces can repeat parts of words: whole lines read letter
       by letter instead, so a selection copies the words as they read */
    const P = await import('../text/page-text');
    if (runs.some(r => P.CAREFUL.test(r.text))) {
      const lines = await P.carefulLines(docId, i);
      if (lines) runs = lines.filter(l => l.text.trim() && l.w > 0 && l.h > 0).map(l => ({ ...runs![0], text: l.text, rect: { origin: { x: l.x, y: l.y }, size: { width: l.w, height: l.h } }, fontSize: l.size }));
    }
    runCache.set(ck, runs);
    if (runCache.size > 80) runCache.delete(runCache.keys().next().value!);
  }
  if (!runs.length || !pg.isConnected) return;
  measure ??= document.createElement('canvas').getContext('2d');
  const k = PT * state.zoom;
  const layer = document.createElement('div');
  layer.className = 'tlayer';
  layer.style.width = `${p.size.width}px`; layer.style.height = `${p.size.height}px`; layer.style.transform = `scale(${k})`;
  let lastY = -1;
  layer.innerHTML = runs.map(r => {
    const h = r.rect.size.height, w = r.rect.size.width;
    measure!.font = `${h}px sans-serif`;
    const natural = measure!.measureText(r.text).width || w;
    // a new line in the copied text wherever the run starts a new line on the page
    const nl = lastY >= 0 && Math.abs(r.rect.origin.y - lastY) > h * 0.5;
    lastY = r.rect.origin.y;
    return `<span data-nl="${nl ? 1 : 0}" style="left:${r.rect.origin.x}px;top:${r.rect.origin.y}px;font-size:${h}px;line-height:${h}px;transform:scaleX(${(w / natural).toFixed(4)})">${esc(r.text.replace(/[\r\n]+$/, ''))}</span>`;
  }).join('');
  pg.append(layer);
  if (!copyHooked) { copyHooked = true; document.addEventListener('copy', copyText); document.addEventListener('dragstart', e => { if (!allows('copy') && (e.target as Node | null)?.parentElement?.closest('.tlayer')) e.preventDefault(); }); }
}
let copyHooked = false;
/** What the file in front allows (core/rights.ts). */
const allows = (what: What) => !state.activeDoc || may(state.activeDoc, what);

const runCache = new Map<string, Awaited<ReturnType<typeof renderer.textRuns>>>();
/** Copies selected page text with its line breaks and word spaces (the runs sit apart on the page, not in a sentence). */
function copyText(e: ClipboardEvent) {
  const t = selectedText();
  if (t === null && (allows('copy') || !pageWordsSelected())) return;
  if (!allows('copy')) { e.clipboardData?.setData('text/plain', ''); e.preventDefault(); toast(refused('copy', rightsOf(state.activeDoc!)), 'bad'); return; }
  e.clipboardData?.setData('text/plain', t!);
  e.preventDefault();
}

/** The selected words as they read: a line break between lines and pages, a space between words (the page's text
 *  pieces sit side by side with nothing between them). null when the selection is not in a page's text. */
function selectedText(): string | null {
  const sel = getSelection();
  if (!sel || sel.isCollapsed || !sel.anchorNode?.parentElement?.closest('.tlayer')) return null;
  const r = sel.getRangeAt(0), out: string[] = [];
  let lastPage: Element | null = null;
  // only the text layers from the selection's first page to its last are looked at, not every page's spans
  const node = (n: Node) => (n.nodeType === 1 ? n as Element : n.parentElement)?.closest('.tlayer');
  const layers = [...document.querySelectorAll<HTMLElement>('.tlayer')], a = layers.indexOf(node(r.startContainer) as HTMLElement), b = layers.indexOf(node(r.endContainer) as HTMLElement);
  const span = a >= 0 && b >= a ? layers.slice(a, b + 1) : layers;
  for (const sp of span.flatMap(l => [...l.querySelectorAll<HTMLElement>('span')])) {
    if (!r.intersectsNode(sp)) continue;
    let t = sp.textContent ?? '';
    const start = sp.contains(r.startContainer) ? r.startOffset : 0;
    if (sp.contains(r.endContainer)) t = t.slice(0, r.endOffset);
    t = t.slice(start);
    const pg = sp.closest('.page');
    if (out.length) out.push(sp.dataset.nl === '1' || pg !== lastPage ? '\n' : /\s$/.test(out[out.length - 1]) || /^\s/.test(t) ? '' : ' ');
    lastPage = pg;
    out.push(t);
  }
  return out.join('');
}


// ---------------------------------------------------------------- reading: bar, contents, links, keys, fit
function wireReadbar() {
  const bar = $('.readbar', root)!;
  bar.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    const r = el.closest<HTMLElement>('[data-r]')?.dataset.r;
    const b = el.closest<HTMLElement>('[data-r]')!;
    if (r === 'side') sideMenu(b);
    if (r === 'view') viewMenu(b);
    if (r === 'ask') { void import('../agent/chat-ui').then(m => m.toggleChat()); return; }
    if (r === 'aloud') void import('../app/aloud').then(m => m.toggle(bar.querySelector<HTMLElement>('.aloud')!, scrollToPage));
    if (r === 'full') void import('../app/reader').then(m => m.toggleFullscreen());
    if (r === 'print') void import('../app/print').then(m => m.printActive());
    if (r === 'zin' || r === 'zout') setZoom(state.zoom * (r === 'zin' ? 1.2 : 1 / 1.2));
    if (r === 'zfit') fit('page');
    if (r === 'hand') setHand(!hand);
    if (r === 'annot') setMarking(!marking);
    if (r === 'fill') void runTool('fill-form');
    if (r === 'edit') void import('../app/aloud').then(m => { m.stop(); void import('../app/reader').then(x => x.stopReading('edit')); });
  });
  const page = bar.querySelector<HTMLInputElement>('[data-r="page"]')!;
  page.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !state.activeDoc) return;
    const n = controller.current(state.activeDoc).pageCount, v = /^\s*\d+\s*$/.test(page.value) ? Number(page.value) : NaN; /* whole numbers only: 1.5 and 1e2 are refused (WEBSPACES-7) */
    if (v >= 1 && v <= n) { scrollToPage(v - 1); page.blur(); } else { page.value = String(state.currentPage + 1); page.select(); toast(t('This file has pages 1 to {n}.', { n })); } /* the page on screen again, selected for the next try (PDFCORE-2) */
  });
  /* a number that was not a page goes when the box is left: it shows the page on screen again (round 1, WEBSPACES-8) */
  page.addEventListener('blur', () => { if (state.activeDoc) page.value = String(state.currentPage + 1); });
  const find = bar.querySelector<HTMLInputElement>('.rsearch input')!;
  find.addEventListener('keydown', e => {
    if (e.key === 'Escape') { find.value = ''; closeSearch(); find.blur(); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const s = state.search;
    const scope = findAll ? null : state.activeDoc;
    if (find.value === s.query && s.hits.length && s.scope === scope) gotoHit((s.active + (e.shiftKey ? s.hits.length - 1 : 1)) % s.hits.length);
    // Find in this file searches this file only; the box at the top searches every open file (PB-R1-005), and so does
    // this one with its All open files button on
    else { s.query = find.value; s.scope = scope; void runSearch().then(() => { if (state.search.hits.length) gotoHit(0); }); }
  });
  const all = bar.querySelector<HTMLButtonElement>('.rall')!;
  all.addEventListener('click', e => {
    e.preventDefault();
    findAll = !findAll; all.setAttribute('aria-pressed', String(findAll));
    const say = findAll ? t('Find in all open files') : t('Find in this file');
    find.placeholder = say; find.setAttribute('aria-label', say); find.focus();
    /* a search shown now is run again over the new choice */
    if (find.value.trim()) { state.search.query = find.value; state.search.scope = findAll ? null : state.activeDoc; void runSearch().then(() => { if (state.search.hits.length) gotoHit(0); }); }
  });
  if (!keysHooked) { keysHooked = true; addEventListener('keydown', pageKeys); addEventListener('keydown', spaceHand); addEventListener('keyup', spaceHand); }
  const viewer = $('.viewer', root)!;
  // the hand tool: drag the pages to move around them, as in other PDF readers
  viewer.addEventListener('pointerdown', e => {
    if (!(hand || spaceHeld) || e.button !== 0) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY, l = viewer.scrollLeft, t = viewer.scrollTop;
    viewer.setPointerCapture(e.pointerId); viewer.classList.add('grabbing');
    const move = (m: PointerEvent) => { viewer.scrollLeft = l - (m.clientX - x); viewer.scrollTop = t - (m.clientY - y); };
    const up = () => { viewer.classList.remove('grabbing'); viewer.removeEventListener('pointermove', move); viewer.removeEventListener('pointerup', up); viewer.removeEventListener('pointercancel', up); };
    viewer.addEventListener('pointermove', move); viewer.addEventListener('pointerup', up); viewer.addEventListener('pointercancel', up);
  });
  hookSelection(viewer);
  /* (the button may be let go outside the pages: the words are selected all the same) */
  viewer.addEventListener('mousedown', e => { if (e.button === 0) addEventListener('mouseup', () => setTimeout(selectionPop, 0), { once: true }); });
  viewer.addEventListener('keyup', e => { if (e.key === 'Shift') focusSelPop(); else if (e.shiftKey) selectionPop(); });
  viewer.addEventListener('keydown', e => { if (e.key === 'Tab' && !e.shiftKey && focusSelPop()) e.preventDefault(); });
}
let keysHooked = false;
let hand = false, spaceHeld = false;
/** Annotate is on: a selection is highlighted at once (yellow), as a highlighter pen. */
let marking = false;
function setMarking(on: boolean) {
  marking = on;
  if (on) void import('../reader/marks').then(m => { inked = m; });
  root.querySelector('[data-r="annot"]')?.setAttribute('aria-pressed', String(on));
  if (on) { if (hand) setHand(false); toast(t('Select text to highlight it. Turn Annotate off to get the menu with Note and other colours.')); }
}
function setHand(on: boolean) {
  hand = on;
  root?.querySelector('.readbar [data-r="hand"]')?.setAttribute('aria-pressed', String(on));
  root?.querySelector('.viewer')?.classList.toggle('handtool', hand || spaceHeld);
}
/** Holding Space turns the hand on for as long as it is held, as in other readers. */
function spaceHand(e: KeyboardEvent) {
  if (e.key !== ' ' || state.workspace !== 'home' || !reading()) return;
  if ((e.target as HTMLElement).closest('input, textarea, select, button, [contenteditable="true"]')) return;
  e.preventDefault();
  const on = e.type === 'keydown';
  if (on === spaceHeld) return;
  spaceHeld = on; setHand(hand);
}

/** Page Down, Page Up, Home and End turn pages; the arrows too when the page fits across. */
function pageKeys(e: KeyboardEvent) {
  if (state.workspace !== 'home' || !state.activeDoc || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target as HTMLElement;
  if (t.closest('input, textarea, select, [contenteditable="true"], .dialog, .menu, .thumbs')) return;
  const viewer = root?.querySelector<HTMLElement>('.viewer');
  if (!viewer) return;
  const n = controller.current(state.activeDoc).pageCount, at = state.currentPage;
  const across = viewer.scrollWidth <= viewer.clientWidth + 2;
  const to = { PageDown: at + 1, PageUp: at - 1, Home: 0, End: n - 1, ...(across ? { ArrowRight: at + 1, ArrowLeft: at - 1 } : {}) }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  // the page is taken as turned at once, so a quick run of presses counts every one
  const page = Math.max(0, Math.min(n - 1, to));
  scrollToPage(page);
  if (page !== state.currentPage) { state.currentPage = page; markThumbs(); updateReadbar(); markCurrentSection(); refresh('status'); void import('../app/reader').then(m => m.rememberPage(state.activeDoc!, page)); }
}

function fit(kind: 'width' | 'page') {
  const viewer = root?.querySelector<HTMLElement>('.viewer'), id = state.activeDoc;
  const p = id ? renderer.get(id)?.doc.pages[state.currentPage] : undefined;
  if (!viewer || !p) return;
  const across = reading() && layout === 'spread' ? 2 : 1;
  const zw = (viewer.clientWidth - 40 - (across - 1) * 16) / (across * p.size.width * PT), zh = (viewer.clientHeight - 40) / (p.size.height * PT);
  setZoom(kind === 'width' ? zw : Math.min(zw, zh));
  requestAnimationFrame(() => scrollToPage(state.currentPage));
}

function updateReadbar() {
  const bar = root?.querySelector<HTMLElement>('.readbar');
  if (!bar || !state.activeDoc) return;
  const n = controller.current(state.activeDoc).pageCount;
  const page = bar.querySelector<HTMLInputElement>('[data-r="page"]')!;
  if (document.activeElement !== page) page.value = String(state.currentPage + 1);
  bar.querySelector('.rcount')!.textContent = t('of {n}', { n });
  bar.querySelector('.rz')!.textContent = `${Math.round(state.zoom * 100)}%`;
  // the zoom buttons stop at the limits (25% and 400%)
  for (const [sel, off] of [['[data-r="zout"]', state.zoom <= 0.25], ['[data-r="zin"]', state.zoom >= 4]] as const) { const b = bar.querySelector<HTMLButtonElement>(sel); if (b) b.disabled = off; }
  for (const [sel, off] of [['[data-act="zoom-out"]', state.zoom <= 0.25], ['[data-act="zoom-in"]', state.zoom >= 4]] as const) { const b = root?.querySelector<HTMLButtonElement>(sel); if (b) b.disabled = off; }
  bar.querySelector('.rside')!.textContent = { pages: t('Pages'), contents: t('Contents'), none: t('No sidebar') }[side];
  /* what the file does not allow is not shown. Its form can still be filled in when Edit is not there */
  const show = (r: string, on: boolean) => { const b = bar.querySelector<HTMLElement>(`[data-r="${r}"]`); if (b) b.hidden = !on; };
  show('edit', allows('edit')); show('annot', allows('annotate')); show('print', allows('print'));
  if (marking && !allows('annotate')) { marking = false; bar.querySelector('[data-r="annot"]')?.setAttribute('aria-pressed', 'false'); }
  if (allows('edit') || !allows('fill')) show('fill', false);
  else { const id = state.activeDoc; void hasForm(id).then(yes => { if (state.activeDoc === id) show('fill', yes && !allows('edit') && allows('fill')); }); }
  markCurrentSection();
}
/** Whether a file has a form to fill in (asked only for one that may not be edited). */
const forms = new WeakMap<object, Promise<boolean>>();
function hasForm(id: string): Promise<boolean> {
  const rev = controller.current(id);
  let p = forms.get(rev);
  if (!p) forms.set(rev, p = import('../core/pages-tools').then(async m => (await m.formFields(rev.bytes)).length > 0).catch(() => false));
  return p;
}

/** The PDF's bookmarks in place of the page pictures; the section being read is marked. */
let marks: { rev: number; list: { title: string; page: number; level: number }[] | null } | null = null;
async function showSide() {
  const nav = root?.querySelector<HTMLElement>('.marks'), thumbs = root?.querySelector<HTMLElement>('.thumbs'), id = state.activeDoc;
  if (!nav || !thumbs) return;
  // the sidebar choice is the reading view's; with the tools out the page pictures are always there
  const s = reading() ? side : 'pages';
  nav.hidden = s !== 'contents'; thumbs.hidden = s !== 'pages';
  updateReadbar();
  if (s !== 'contents' || !id) return;
  const rev = controller.current(id);
  if (marks?.rev !== rev.id) {
    const { readMarks } = await import('../tools/_bookmarks');
    // a contents list that could not be read is not the same as none: null says so below
    marks = { rev: rev.id, list: await readMarks(renderer, rev.bytes).catch(() => null) };
  }
  if (!marks.list) { nav.innerHTML = `<p class="hint" style="padding:10px">${t('The contents list (bookmarks) of this PDF could not be read.')}</p>`; nav.onclick = null; return; }
  /* adding or changing them is here, where people look for them (it was only in Tools) */
  nav.innerHTML = marks.list.length
    ? marks.list.map((m, k) => `<button class="mark" data-k="${k}" ${m.page < 0 ? 'disabled' : ''} style="padding-inline-start:${10 + m.level * 14}px" title="${esc(m.title)}"><span>${esc(m.title)}</span>${m.page >= 0 ? `<small>${m.page + 1}</small>` : ''}</button>`).join('') + `<button class="secondary press marksedit" data-editmarks>${esc(t('Edit bookmarks'))}</button>`
    : `<div class="marksnone"><p class="hint">${esc(t('This PDF has no bookmarks.'))}</p><button class="primary press" data-editmarks>${esc(t('Add bookmarks'))}</button></div>`;
  nav.onclick = e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-editmarks]')) { void import('../app/actions').then(a => a.runTool('bookmarks')); return; }
    const b = el.closest<HTMLElement>('.mark'); const m = b && marks?.list?.[Number(b.dataset.k)]; if (m && m.page >= 0) scrollToPage(m.page);
  };
  markCurrentSection();
}
function markCurrentSection() {
  const nav = root?.querySelector<HTMLElement>('.marks');
  const list = marks?.list;
  if (!nav || nav.hidden || !list) return;
  let cur = -1;
  list.forEach((m, k) => { if (m.page >= 0 && m.page <= state.currentPage && (cur < 0 || m.page >= list[cur].page)) cur = k; });
  nav.querySelectorAll('.mark').forEach(b => b.setAttribute('aria-current', String(Number((b as HTMLElement).dataset.k) === cur)));
}

/** The PDF's own links, clickable: a page of this file jumps there, a web or mail address asks first; and its form
 *  fields. */
async function linkLayer(pg: HTMLElement, docId: string, revId: number, i: number) {
  const l = await renderer.sync(docId, revId, controller.current(docId).bytes).catch(() => null);
  const p = l?.doc.pages[i];
  if (!p || pg.querySelector('.llayer') || controller.current(docId).id !== revId) return;
  const links = (await renderer.links(docId, i).catch(() => [])).map(a => turnedLink(a, p.rotation));
  if (!links.length || !pg.isConnected || pg.querySelector('.llayer')) return;
  const k = PT * state.zoom;
  const layer = document.createElement('div');
  layer.className = 'llayer';
  /* (a form field: a click opens Fill in a form at it, or nothing said how to fill the blue boxes) */
  const says = (a: typeof links[number]) => (a.field !== undefined ? t('Fill in: {field}', { field: a.field }) : a.page !== undefined ? t('Go to page {n}', { n: a.page + 1 }) : '');
  layer.innerHTML = links.map((a, n) => `<a href="#" class="plink" data-n="${n}" style="left:${a.x * k}px;top:${a.y * k}px;width:${a.w * k}px;height:${a.h * k}px" title="${esc(says(a) || (a.uri ?? ''))}" aria-label="${esc(says(a) || t('Link: {address}', { address: a.uri ?? '' }))}"></a>`).join('');
  layer.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('.plink'); if (!a) return;
    e.preventDefault();
    const link = links[Number(a.dataset.n)];
    if (link.field !== undefined) { const name = link.field; void import('../tools/edit/fill-form').then(m => m.fillAt(name)); return; }
    if (link.page !== undefined) { scrollToPage(link.page); return; }
    const uri = link.uri ?? '';
    if (!/^(https?:|mailto:)/i.test(uri)) { toast(t('This link opens something other than a web page or email, so PDFBrick does not open it.'), 'bad'); return; }
    void ask(`${t('Open this link in your browser?')}\n\n${uri}`).then(yes => { if (yes) void import('../app/native').then(m => m.openPdfLink(uri)); });
  });
  pg.append(layer);
}

/** Keeps a menu under its button and inside the window, for the width it has now. */
function placeMenu(m: HTMLElement, anchor: HTMLElement) {
  const r = anchor.getBoundingClientRect();
  Object.assign(m.style, { position: 'fixed', top: `${r.bottom + 4}px`, left: `${Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))}px` });
}

/** A small menu under a bar button; it stays open while its own controls are used. */
export function popMenu(anchor: HTMLElement, html: string, onClick: (el: HTMLElement, close: () => void) => void, cls = '') {
  const had = document.querySelector('.readmenu');
  if (had && !closeMenu(had)) had.remove();
  if (had && (had as HTMLElement).dataset.for === anchor.dataset.r) return;   /* a second click closes it */
  const m = document.createElement('div');
  m.className = `menu readmenu ${cls}`; m.setAttribute('role', 'menu'); m.dataset.for = anchor.dataset.r ?? '';
  m.innerHTML = html;
  document.body.append(m);
  placeMenu(m, anchor);
  anchor.setAttribute('aria-expanded', 'true');
  /* the arrows, Home and End go through its choices; Esc closes it, back to its button */
  const km = keyMenu(m, { anchor, close: () => { m.remove(); anchor.setAttribute('aria-expanded', 'false'); } });
  const close = () => km.close();
  m.addEventListener('click', e => { const el = (e.target as HTMLElement).closest<HTMLElement>('button'); if (el) onClick(el, close); });
  return { m, km };
}

function sideMenu(anchor: HTMLElement) {
  const opt = (v: Side, icon: string, label: string, hint: string) => `<button role="menuitemradio" aria-checked="${side === v}" data-side="${v}">${row(icon, label, hint)}</button>`;
  popMenu(anchor, opt('pages', 'pages', t('Pages'), t('Small pictures of every page')) + opt('contents', 'contents', t('Contents'), t('Bookmarks, with where you are')) + opt('none', 'page', t('No sidebar'), t('Just the page'))
    + `<hr><button role="menuitem" data-go="library">${row('book', t('Library'), t('Your books and how far you got'))}</button><button role="menuitem" data-go="study">${row('cards', t('Study cards'), t('Review what you made while reading'))}</button><button role="menuitem" data-go="clips">${row('quote', t('Collected passages'), t('For a Research Board'))}</button>`, (el, close) => {
    if (el.dataset.go) { close(); const g = el.dataset.go; if (g === 'library') void import('../reader/shelf').then(m => m.showLibrary()); if (g === 'study') void import('../reader/study').then(m => m.review()); if (g === 'clips') void import('../reader/board').then(m => m.showClips()); return; }
    side = el.dataset.side as Side; keep('pdfbrick.side', side); close(); void showSide();
  });
}

export function viewMenu(anchor: HTMLElement) {
  const draw = (m: HTMLElement, km: { focus: () => void }, first: boolean) => void Promise.all([import('../app/reader'), import('../reader/aids')]).then(([R, A]) => {
    if (!m.isConnected) return;
    /* drawn again after each choice: the focus stays on the same control */
    const was = [...m.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    const seg = (name: string, items: [string, string][], cur: string, key: string) => `<p class="rmlbl">${name}</p><div class="seg rmseg" role="radiogroup" aria-label="${name}">${items.map(([v, l]) => `<button role="radio" data-${key}="${v}" aria-checked="${v === cur}">${l}</button>`).join('')}</div>`;
    m.innerHTML = `<p class="rmlbl">${t('Zoom')}</p><div class="rmzoom"><button data-z="out" aria-label="${t('Zoom out')}">${ICO('<path d="M6 12h12"/>')}</button><span>${Math.round(state.zoom * 100)}%</span><button data-z="in" aria-label="${t('Zoom in')}">${ICO('<path d="M12 6v12M6 12h12"/>')}</button><button data-z="fitw">${t('Fit width')}</button><button data-z="fitp">${t('Fit page')}</button></div>
      ${seg(t('Pages'), [['scroll', t('Scroll')], ['single', t('One at a time')], ['spread', t('Two side by side')]], layout, 'lay')}
      ${seg(t('Page tint'), [['normal', t('Normal')], ['sepia', t('Sepia')], ['night', t('Night')]], R.tint(), 'tint')}
      <p class="rmlbl">${t('Reading aids')}</p><div class="seg rmseg rmaids" role="group" aria-label="${t('Reading aids')}">${([['ruler', t('Ruler')], ['spotlight', t('Spotlight')], ['lens', t('Magnifier')], ['scroll', t('Auto-scroll')]] as const).map(([v, l]) => `<button data-aid="${v}" aria-pressed="${A.isOn(v)}">${l}</button>`).join('')}</div>`;
    // filled after it opened, so placed again now that it has its width
    placeMenu(m, anchor);
    /* its controls come only now, so the focus goes in now */
    if (first) km.focus(); else if (was >= 0) m.querySelectorAll('button')[was]?.focus({ preventScroll: true });
  });
  const pm = popMenu(anchor, '', (el, close) => {
    const z = el.dataset.z, lay = el.dataset.lay, t = el.dataset.tint, aid = el.dataset.aid;
    if (aid) void import('../reader/aids').then(A => { A.attach(root.querySelector<HTMLElement>('.viewer')!); A.toggle(aid as 'ruler'); if (aid === 'scroll' || aid === 'lens') close(); });
    if (z === 'out') setZoom(state.zoom / 1.25);
    if (z === 'in') setZoom(state.zoom * 1.25);
    if (z === 'fitw' || z === 'fitp') fit(z === 'fitw' ? 'width' : 'page');
    if (lay) { layout = lay as Layout; keep('pdfbrick.layout', layout); applyLayout(); if (layout !== 'scroll') fit(layout === 'single' ? 'page' : 'width'); }
    if (t) void import('../app/reader').then(R => R.setTint(t as 'normal'));
    setTimeout(() => { if (pm?.m.isConnected) draw(pm.m, pm.km, false); }, 60);
  }, 'viewmenu-r');
  if (pm) draw(pm.m, pm.km, true);
}

/** Scroll (one long column), one page at a time (each page snaps into view) or two pages side by side. */
function applyLayout() {
  const viewer = root?.querySelector<HTMLElement>('.viewer');
  if (!viewer) return;
  const l = reading() ? layout : 'scroll';
  if (viewer.classList.contains('single') === (l === 'single') && viewer.classList.contains('spread') === (l === 'spread')) return;
  /* the reader stays on the same spot of the same page: the pages lie elsewhere in the other layout */
  const el = viewer.querySelector<HTMLElement>(`.page[data-i="${state.currentPage}"]`), within = el ? (viewer.scrollTop - el.offsetTop) / Math.max(1, el.offsetHeight) : 0;
  viewer.classList.toggle('single', l === 'single');
  viewer.classList.toggle('spread', l === 'spread');
  if (el) viewer.scrollTop = el.offsetTop + within * el.offsetHeight;
}
/* as the reading view comes on or goes, not at the next change of the file: the layout switched, and the page jumped,
   on the first highlight */
if (typeof window !== 'undefined') addEventListener('pb-reading', applyLayout);

// ---------------------------------------------------------------- highlight and note while reading
const HL = [['#F7D046', 'Yellow'], ['#9BE39B', 'Green'], ['#9CC8F5', 'Blue']] as const;
/** Each highlight colour's button name and tip, as whole phrases (a colour name cannot be put into another language's sentence). */
const hlNames = (n: (typeof HL)[number][1]) => ({ Yellow: [t('Highlight yellow'), t('Highlight (yellow)')], Green: [t('Highlight green'), t('Highlight (green)')], Blue: [t('Highlight blue'), t('Highlight (blue)')] })[n];

/** The selected words' lines, per page, in page points. Only the words are measured: the selection's own list also has
 *  the box of any page wholly inside it, which became one highlight as tall as the page. */
function selectionBoxes(): Map<number, Box[]> | null {
  const sel = getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const all = sel.getRangeAt(0), k = PT * state.zoom, out = new Map<number, Box[]>(), r = document.createRange();
  for (const layer of root.querySelectorAll<HTMLElement>('.page .tlayer')) {
    if (!all.intersectsNode(layer)) continue;
    const pg = layer.closest<HTMLElement>('.page')!, b = pg.getBoundingClientRect(), words: Box[] = [];
    for (const span of layer.querySelectorAll('span')) {
      const n = span.firstChild; if (!n || !all.intersectsNode(n)) continue;
      r.setStart(n, n === all.startContainer ? all.startOffset : 0); r.setEnd(n, n === all.endContainer ? all.endOffset : (n.textContent ?? '').length);
      if (!r.toString().trim()) continue;
      for (const q of r.getClientRects()) words.push({ x: (q.left - b.left) / k, y: (q.top - b.top) / k, w: q.width / k, h: q.height / k });
    }
    const lines = linesOf(words); if (lines.length) out.set(Number(pg.dataset.i), lines);
  }
  return out.size ? out : null;
}

/** Moves the focus into the selected text's pop-up, if one is open (false when none is). */
function focusSelPop(): boolean {
  const pop = document.querySelector<HTMLElement>('.selpop');
  if (!pop || pop.contains(document.activeElement)) return false;
  selPop?.focus();
  return true;
}
let selPop: KeyMenu | null = null;
function selectionPop() {
  const had = document.querySelector('.selpop');
  if (had && !closeMenu(had)) had.remove();
  if (!reading() || !state.activeDoc) return;
  const boxes = selectionBoxes(); if (!boxes) return;
  if (marking && allows('annotate')) { getSelection()?.removeAllRanges(); void highlight(boxes, HL[0][0]); return; }
  const end = [...getSelection()!.getRangeAt(0).getClientRects()].filter(r => r.width > 0).pop(); if (!end) return;
  const pop = document.createElement('div');
  pop.className = 'selpop'; pop.setAttribute('role', 'toolbar'); pop.setAttribute('aria-label', t('Selected text'));
  const mark = allows('annotate'), copy = allows('copy');
  pop.innerHTML = `${!mark ? '' : `${HL.map(([c, n]) => `<button class="hlbtn press" data-hl="${c}" aria-label="${hlNames(n)[0]}" title="${hlNames(n)[1]}"><i style="background:${c}"></i></button>`).join('')}
    <button class="press" data-note>${ICO('<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4"/>')}${t('Note')}</button>`}
    ${!copy ? '' : `<button class="press" data-copy>${ICO('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>')}${t('Copy')}</button>`}
    <button class="press" data-say title="${t('Read the selection aloud')}">${ICO('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/>')}${t('Listen')}</button>
    ${!copy ? '' : `<button class="press" data-card title="${t('Make a study card from it')}">${ICO('<rect x="3" y="6" width="14" height="12" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v10"/>')}${t('Card')}</button>
    <button class="press" data-clip title="${t('Collect it for a Research Board, with where it came from')}">${ICO('<path d="M6 3h12v18l-6-4-6 4z"/>')}${t('Collect')}</button>`}
    <button class="press" data-more aria-haspopup="menu" aria-label="${t('More')}">${ICO('<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>')}</button>`;
  document.body.append(pop);
  Object.assign(pop.style, { left: `${Math.max(8, Math.min(end.right - pop.offsetWidth / 2, innerWidth - pop.offsetWidth - 8))}px`, top: `${end.bottom + 8 + pop.offsetHeight > innerHeight ? end.top - pop.offsetHeight - 8 : end.bottom + 8}px` });
  /* the focus stays in the text, so Shift and the arrows can still make the selection bigger; Esc closes it, and once
     Shift is let go (or Tab is pressed) the focus goes into it, where Left, Right, Home and End go through its buttons */
  const km = selPop = keyMenu(pop, { across: true, focus: false, close: () => { pop.remove(); if (selPop === km) selPop = null; } });
  const close = () => km.close();
  pop.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.copy !== undefined) { document.execCommand('copy'); close(); toast(t('Copied.')); return; }
    if (b.dataset.more !== undefined) { moreMenu(pop, b, close); return; }
    const text = (selectedText() ?? getSelection()?.toString() ?? '').trim();
    close(); getSelection()?.removeAllRanges();
    if (b.dataset.hl) void highlight(boxes, b.dataset.hl);
    if (b.dataset.note !== undefined) void addNote(boxes, text);
    if (b.dataset.say !== undefined) void import('../app/aloud').then(m => m.say(text));
    if (b.dataset.card !== undefined) void sourceOf(boxes).then(src => import('../reader/study').then(m => m.cardFrom(text, src)));
    if (b.dataset.clip !== undefined) void sourceOf(boxes).then(src => import('../reader/board').then(m => m.collect(text, src, [...boxes][0]?.[1])));
  });
}

/** The book and page a selection came from, for cards and collected passages. */
async function sourceOf(boxes: Map<number, Box[]>) {
  const id = state.activeDoc!, page = [...boxes.keys()][0] ?? state.currentPage;
  const L = await import('../reader/library'), b = await L.session(id).catch(() => null);
  return { name: controller.get(id).name, page, fid: b?.fid, path: b?.path };
}

/** More for a selection: into a new document with where it came from, or its numbers into a spreadsheet. */
function moreMenu(pop: HTMLElement, anchor: HTMLElement, closePop: () => void) {
  const text = selectedText() ?? getSelection()?.toString() ?? '';
  const boxes = selectionBoxes();
  const had = pop.querySelector('.selmore');
  if (had) { if (!closeMenu(had)) had.remove(); return; }
  const m = document.createElement('div');
  m.className = 'menu selmore'; m.setAttribute('role', 'menu');
  m.innerHTML = `${!allows('copy') ? '' : `<button role="menuitem" data-m="write">${row('doc', t('Quote in a new document'), t('With the book and page'))}</button><button role="menuitem" data-m="sheet">${row('sheet', t('Into a spreadsheet'), t('Each line a row'))}</button>`}<button role="menuitem" data-m="find">${row('search', t('Find in this file'), t('Every place it appears'))}</button>`;
  pop.append(m);
  Object.assign(m.style, { position: 'absolute', top: `${anchor.offsetTop + anchor.offsetHeight + 4}px`, right: '0' });
  /* the arrows go through it; Esc closes it, back to More */
  anchor.setAttribute('aria-expanded', 'true');
  keyMenu(m, { anchor, close: () => { m.remove(); anchor.setAttribute('aria-expanded', 'false'); } });
  m.addEventListener('click', async e => {
    const it = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m; if (!it) return;
    closePop(); getSelection()?.removeAllRanges();
    const id = state.activeDoc!, name = controller.get(id).name, page = boxes ? [...boxes.keys()][0] : state.currentPage;
    if (it === 'write') {
      const { newDocument } = await import('../office/newfile');
      await newDocument(undefined, `<blockquote>${esc(text.replace(/\s+/g, ' ').trim())}</blockquote><p>— ${esc(t('{name}, page {n}', { name: name.replace(/\.pdf$/i, ''), n: page + 1 }))}</p><p></p>`, 'Notes.pdf');
    }
    if (it === 'sheet') {
      // lines become rows; two or more spaces, or a tab, start a new column (as tables copy out of most PDFs)
      const rows = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => l.split(/\t| {2,}/).map(c => c.trim()));
      const csv = rows.map(r => r.map(c => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
      const { newSpreadsheet } = await import('../office/newfile');
      await newSpreadsheet({ name: `From ${name.replace(/\.pdf$/i, '')} p${page + 1}.csv`, bytes: new TextEncoder().encode(csv) });
    }
    if (it === 'find') {
      const f = root?.querySelector<HTMLInputElement>('.rsearch input');
      if (f) { f.value = text.trim().slice(0, 100); state.search.query = f.value; state.search.scope = state.activeDoc; await runSearch(); if (state.search.hits.length) gotoHit(0); toast(tn(state.search.hits.length, '{n} place in this file.', '{n} places in this file.', { n: hitCount(state.search.hits.length) })); }
    }
  });
}

/** The marks made while reading (reader/marks.ts), once the first one is made. */
let inked: typeof import('../reader/marks') | null = null, saidMark = false;
async function highlight(boxes: Map<number, Box[]>, color: string) {
  const id = state.activeDoc; if (!id) return;
  inked ??= await import('../reader/marks');
  if (!inked.mark(id, boxes, color)) { toast(t('Already highlighted.')); return; }
  /* (said once: with Annotate on, a line after every highlight is in the way) */
  if (!saidMark) { saidMark = true; toast(t('Highlighted. Ctrl+Z takes it back; Save keeps it in the file.')); }
}

async function addNote(boxes: Map<number, Box[]>, quote: string) {
  const id = state.activeDoc; if (!id) return;
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Note'), [{ k: 'area', id: 'text', label: quote ? t('About: “{quote}”', { quote: quote.length > 60 ? `${quote.slice(0, 60)}…` : quote }) : t('Note'), value: '', rows: 4 }], t('Add note'));
  const text = String(v?.text ?? '').trim(); if (!text) return;
  const [i, list] = [...boxes][0], q = list[0];
  const w = renderer.get(id)?.doc.pages[i]?.size.width ?? 595;
  const { drawings } = await import('../draw/store');
  drawings.change(id, i, p => {
    const c = Math.min(q.h / 2, q.w / 2);
    p.ink.push({ id: `K:hl${Date.now().toString(36)}n`, col: '#F7D046', kind: 'hl', straight: true, pts: [[q.x + c, q.y + q.h / 2, q.h], [q.x + q.w - c, q.y + q.h / 2, q.h]], layer: 'notes' });
    p.notes.push({ id: `DN:${Date.now().toString(36)}`, text, x: Math.max(8, Math.min(w - 178, q.x + q.w + 10)), y: Math.max(8, q.y - 4) });
  });
  await keepInPdf(id, t('Note added. Draw moves or removes it.'));
}

/** Highlights and notes go into the PDF straight away, so they show while reading and save with the file. */
async function keepInPdf(id: string, said: string) {
  const { commitDrawings } = await import('../draw/commit');
  if (await commitDrawings(id, 'editable', true)) toast(said);
}

/** The pages' new order when page `from` is dropped before page `to` (dropped on itself: no change). */
export function dropOrder(n: number, from: number, to: number): number[] {
  const order = range(0, n - 1).filter(x => x !== from);
  order.splice(to > from ? to - 1 : to, 0, from);
  return order;
}
