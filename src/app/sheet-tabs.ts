// Spreadsheets and Notes as tabs beside the open documents. Their window stands under the title bar, so the way home, the open
// files and + stay in reach; one is in front at a time, and going to another tab leaves it open as it is (hidden).
// On a phone, and in a page made for one tool, there is no tab strip: there they cover the window as before.
// No imports from the app: Sheets, Notes, the window's shell and the layers (layers.ts) all use this.

export interface SheetTab { id: string; el: HTMLElement; name: () => string; dirty: () => boolean; /** its picture on the tab */ icon: string; /** what takes the keyboard when it comes to the front */ focus: string }
const tabs = new Map<HTMLElement, SheetTab>();
let made = 0;

const bar = () => document.querySelector<HTMLElement>('.app > .titlebar');
/** Whether the title bar and its tabs show, so that a sheet can stand under them. */
export const hasStrip = () => { const b = bar(); return !!b && innerWidth > 720 && !document.body.classList.contains('solo') && b.offsetHeight > 0; };
export const sheetTabs = (): SheetTab[] => [...tabs.values()].filter(x => x.el.isConnected && x.el.classList.contains('tabbed'));
/** The sheet in front, when it stands under the tabs. */
export const frontSheet = (): SheetTab | null => sheetTabs().find(x => !x.el.hidden) ?? null;
/** Said when a sheet comes to the front or goes behind: the layers, the tabs and the title follow. */
const tell = () => { dispatchEvent(new Event('pb-layers')); };

function place() { const b = bar(); for (const x of sheetTabs()) x.el.style.top = b ? `${Math.round(b.getBoundingClientRect().bottom)}px` : ''; }

/** A new Sheets window (already in the page) gets its tab, in front of the others. */
const SHEET = '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>';
export function addSheetTab(el: HTMLElement, name: () => string, dirty: () => boolean, icon = SHEET, focus = '.grid') {
  for (const k of tabs.keys()) if (!k.isConnected) tabs.delete(k);
  tabs.set(el, { id: `sheet${++made}`, el, name, dirty, icon, focus });
  if (!hasStrip()) return;
  el.classList.add('tabbed'); el.setAttribute('role', 'region');
  for (const x of sheetTabs()) x.el.hidden = x.el !== el;
  place(); tell();
}
export function showSheet(id: string) {
  const to = sheetTabs().find(x => x.id === id); if (!to) return;
  for (const x of sheetTabs()) x.el.hidden = x !== to;
  place(); tell(); dispatchEvent(new Event('resize'));
  to.el.querySelector<HTMLElement>(to.focus)?.focus({ preventScroll: true });
}
export const showTabOf = (el: HTMLElement) => { const x = sheetTabs().find(q => q.el === el); if (x?.el.hidden) showSheet(x.id); };
/** The sheet in front goes behind (it stays open in its tab). True when there was one. */
export function parkSheet(): boolean {
  const on = frontSheet(); if (!on) return false;
  /* what is being typed is kept in its cell first, as by any click elsewhere */
  on.el.dispatchEvent(new Event('pb-park'));
  on.el.hidden = true; tell(); return true;
}
if (typeof window !== 'undefined') addEventListener('resize', place);
