// Back and forward, as in Windows Explorer: arrows at the left of the tab row, Alt+Left / Alt+Right, and the mouse's
// back and forward side buttons. Back first closes a full-screen view (Sheets, Story, Scan, Workflow Studio, Redact),
// the way its own Close would; with none open it returns to the screen before. Full-screen views also get a back
// arrow and a path at their top left ("PDFBrick › Sheets"), so the way out is always in the same place.
// No imports from the app's state: full-screen views import backCrumb, and must stay light to load.
import type { Workspace } from './state';
import { t } from '../i18n/i18n';
import { topLayer } from './layers';
import { parkSheet } from './sheet-tabs';

/** A place in the history: a workspace, or the start screen (the house tab), which is a screen of its own. */
export type Place = Workspace | 'start';

/** Their own close buttons, which Back presses (so unsaved-work questions still come first). */
const CLOSE = '[data-c="close"], [data-a="close"], [data-close], [data-x]';
const MAX = 50;

const back: Place[] = [], fwd: Place[] = [];
let last: Place | null = null, moving = false, go: (w: Place) => void | Promise<void> = () => undefined;

/** The places' names as the tabs show them (the document's tab is File; the house tab is the start screen). */
const name = (p: Place) => ({ start: t('Start screen'), home: t('File'), edit: t('Edit'), research: t('Research'), publish: t('Publish'), database: t('Database'), draw: t('Draw'), tools: t('Tools'), inspect: t('Inspect'), settings: t('Settings') }[p]);

/** Text made safe for HTML (dom.ts's esc, without loading dom.ts). */
const q = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** The back arrow, Home and the path for a full-screen view's header. Home closes the view, as Back does, and goes to the start screen. */
export const backCrumb = (...path: string[]) =>
  `<button class="iconbtn press navback" data-nav="back" aria-label="${q(t('Back'))}" title="${q(t('Back ({key})', { key: 'Alt+Left' }))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5"/><path d="m11 18-6-6 6-6"/></svg></button><span class="crumbs" aria-label="${q(t('Where you are'))}">${[`<button class="crumbhome press" data-nav="home"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/></svg>${q(t('Home'))}</button>`, ...path.map(p => `<span>${q(p)}</span>`)].join('<svg class="ico crumb-sep dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>')}</span>`;

/** Night and Settings at the end of a full-screen view's header, as at the end of the title bar it covers: the title
 *  bar's own two buttons, so they look and read the same. (None on a phone's screens, which have no title bar.) */
export const barEnd = () => ['daynight', 'settings'].map(k => {
  const b = document.querySelector<HTMLElement>(`.titlebar [data-act="${k}"]`); if (!b) return '';
  const label = b.getAttribute('aria-label') || b.title;
  return `<button class="${b.className}" data-bar="${k}" aria-label="${q(label)}" title="${q(b.title || label)}">${b.innerHTML}</button>`;
}).join('');
function pressBar(kind: string) {
  const own = document.querySelector<HTMLElement>(`.titlebar [data-act="${kind}"]`); if (!own) return;
  if (kind !== 'daynight') { leaveViews(() => own.click()); return; }
  own.click();
  document.querySelectorAll<HTMLElement>('[data-bar="daynight"]').forEach(b => { b.className = own.className; b.title = own.title; b.setAttribute('aria-label', own.getAttribute('aria-label') ?? own.title); });
}
/** Closes the full-screen views the way Back does, each asking about its unsaved work, then goes on; a view that stays
 *  open (Cancel) ends it. */
function leaveViews(then: () => void) {
  const layer = topLayer(); if (!layer) { then(); return; }
  /* (a sheet with a tab stays open in it) */
  if (layer.matches('.tabbed') && parkSheet()) { leaveViews(then); return; }
  const seen = new MutationObserver(() => { if (!layer.isConnected) { stop(); leaveViews(then); } });
  const stop = () => { seen.disconnect(); layer.removeEventListener('pointerdown', stop); layer.removeEventListener('keydown', stop); };
  seen.observe(document.body, { childList: true });
  layer.addEventListener('pointerdown', stop); layer.addEventListener('keydown', stop);
  goBack();
}

/* the full-screen views and open dialogs (layers.ts, the one list the window's keys use too): Back closes (cancels) the
   top one first. Its own list here once left out Present, so the mouse's back button changed the screen behind a talk */
export const canGoBack = () => !!topLayer() || back.length > 0;
export const canGoForward = () => !topLayer() && fwd.length > 0;

export function goBack() {
  const layer = topLayer();
  if (layer?.matches('.tabbed') && parkSheet()) { paint(); return; }
  if (layer) { [...layer.querySelectorAll<HTMLElement>(CLOSE)].find(b => !(b as HTMLButtonElement).disabled)?.click(); paint(); return; }
  const to = back.pop(); if (!to) return;
  if (last) fwd.push(last);
  moving = true; void go(to);
}
export function goForward() {
  if (topLayer()) return;
  const to = fwd.pop(); if (!to) return;
  if (last) back.push(last);
  moving = true; void go(to);
}

/** Keeps the arrows in step with what is open. */
export function paint() {
  const b = document.querySelector<HTMLButtonElement>('.ribbon [data-nav="back"]'), f = document.querySelector<HTMLButtonElement>('.ribbon [data-nav="forward"]');
  // the title and the spoken name say the same, naming the place as its tab does
  const label = (el: HTMLElement, text: string) => { el.title = text; el.setAttribute('aria-label', text); };
  if (b) { b.disabled = !canGoBack(); label(b, back.length && !topLayer() ? t('Back to {place} ({key})', { place: name(back[back.length - 1]), key: 'Alt+Left' }) : t('Back ({key})', { key: 'Alt+Left' })); }
  if (f) { f.disabled = !canGoForward(); label(f, fwd.length && !topLayer() ? t('Forward to {place} ({key})', { place: name(fwd[fwd.length - 1]), key: 'Alt+Right' }) : t('Forward ({key})', { key: 'Alt+Right' })); }
}

/** Starts keeping the history. `to` moves to a screen the way the tabs do (Edit and Draw put their work down first). */
export function wireNav(to: (w: Place) => void | Promise<void>, now: () => Place, onRefresh: (fn: (parts: Set<string>) => void) => void) {
  go = to; last = now();
  onRefresh(parts => {
    if (!parts.has('workspace') && !parts.has('chrome')) return;
    const ws = now();
    if (ws !== last) {
      if (!moving && last) { back.push(last); fwd.length = 0; if (back.length > MAX) back.shift(); }
      last = ws;
    }
    moving = false;
    paint();
  });
  document.addEventListener('click', e => {
    const n = (e.target as HTMLElement).closest<HTMLElement>('[data-nav]')?.dataset.nav;
    const bar = (e.target as HTMLElement).closest<HTMLElement>('[data-bar]')?.dataset.bar;
    if (bar) { pressBar(bar); return; }
    if (n === 'home') { e.preventDefault(); leaveViews(() => void go('start')); return; }
    if (n === 'back') { e.preventDefault(); goBack(); } else if (n === 'forward') { e.preventDefault(); goForward(); }
  });
  addEventListener('keydown', e => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); goBack(); } else if (e.key === 'ArrowRight') { e.preventDefault(); goForward(); }
  });
  // the mouse's side buttons (3 back, 4 forward), as in Explorer and browsers
  addEventListener('mouseup', e => { if (e.button === 3) { e.preventDefault(); goBack(); } else if (e.button === 4) { e.preventDefault(); goForward(); } });
  // a full-screen view opening or closing changes what Back does
  new MutationObserver(() => paint()).observe(document.body, { childList: true });
  addEventListener('pb-layers', () => paint());
}
