import { DocumentController } from '../core/controller';
import { Renderer } from '../engine/pdfium';
import { loadPrefs, type Prefs } from '../ui/settings';
import { t } from '../i18n/i18n';

export type Workspace = 'home' | 'edit' | 'research' | 'publish' | 'database' | 'draw' | 'tools' | 'inspect' | 'settings';

export interface SearchHit { docId: string; page: number; before: string; match: string; after: string; rects: { x: number; y: number; w: number; h: number }[]; drawing?: boolean }

export interface AppState {
  workspace: Workspace;
  activeDoc: string | null;
  /** The start screen is shown (the house tab) while files stay open in their tabs. */
  atStart: boolean;
  currentPage: number;
  selection: number[];
  zoom: number;
  /** `scope`: the one document searched (the reading bar's Find in this file), or null for every open file. */
  search: { open: boolean; query: string; matchCase: boolean; wholeWord: boolean; regex: boolean; hits: SearchHit[]; active: number; running: boolean; error: string; scope: string | null; at?: string; bare?: number; /** there are more matches than the ones listed */ more?: boolean };
  toolQuery: string;
  toolView: 'tiles' | 'list';
  /** How Tools orders its tools: by kind (the groups), by the question they answer, or A to Z. */
  toolSort: 'kind' | 'question' | 'az';
  favourites: string[];
  recentTools: string[];
  prefs: Prefs;
  recoveryOffer: { key: string; name: string; at: number; size?: number; path?: string }[];
}

export const controller = new DocumentController();
export const renderer = new Renderer(true);
/* the page engine starts once the window is shown and quiet, not before it */
if (typeof window !== 'undefined') {
  /* (a stand-in renderer in the tests may have no warm) */
  const warm = () => { try { (renderer as { warm?: () => void }).warm?.(); } catch { /* it starts on first use instead */ } };
  /* (a phone that only sends files to a PC shows no PDF: src/pair) */
  if (/^#(pair|print)=/.test(location.hash)) { /* it starts on first use */ }
  else if ('requestIdleCallback' in window) (window as unknown as { requestIdleCallback(f: () => void, o: object): void }).requestIdleCallback(warm, { timeout: 3000 });
  else setTimeout(warm, 500);
}
/* a document the PDF engine could not open again after it was started again is named, not left blank */
renderer.onLost = ids => {
  const names = ids.map(id => { try { return controller.get(id).name; } catch { return ''; } }).filter(Boolean);
  if (names.length) void import('./dom').then(({ toast }) => toast(t('The PDF engine was started again but could not open {names} again: close it and open it again.', { names: names.join(', ') }), 'bad'));
};

const KEY = 'pdfbrick.ui.v1';
function loadUi(): Pick<AppState, 'favourites' | 'recentTools' | 'toolView' | 'toolSort'> {
  // each stored value is checked: one of the wrong type (a list that is not a list) gives way to its default, as
  // unreadable JSON does, instead of a Tools screen with no tools on every start
  const ids = (x: unknown, dflt: string[]) => Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : dflt;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown> | null;
    const o = v && typeof v === 'object' ? v : {};
    return { favourites: ids(o.favourites, ['compress', 'merge']), recentTools: ids(o.recentTools, []), toolView: o.toolView === 'list' ? 'list' : 'tiles', toolSort: o.toolSort === 'question' || o.toolSort === 'az' ? o.toolSort : o.toolView === 'questions' ? 'question' : 'kind' };
  } catch { return { favourites: ['compress', 'merge'], recentTools: [], toolView: 'tiles', toolSort: 'kind' }; }
}
export function saveUi() {
  try { localStorage.setItem(KEY, JSON.stringify({ favourites: state.favourites, recentTools: state.recentTools, toolView: state.toolView, toolSort: state.toolSort })); } catch { /* not fatal */ }
}

export const state: AppState = {
  workspace: 'home', activeDoc: null, atStart: false, currentPage: 0, selection: [], zoom: 1,
  search: { open: false, query: '', matchCase: false, wholeWord: false, regex: false, hits: [], active: -1, running: false, error: '', scope: null },
  toolQuery: '', prefs: loadPrefs(), recoveryOffer: [],
  ...loadUi(),
};

type Part = 'chrome' | 'doc' | 'pages' | 'search' | 'workspace' | 'status';
const listeners = new Set<(parts: Set<Part>) => void>();
let queued: Set<Part> | null = null;

/** Batches UI refreshes to one per frame. */
export function refresh(...parts: Part[]) {
  if (!queued) {
    queued = new Set();
    requestAnimationFrame(() => { const q = queued!; queued = null; /* (one part of the window failing to redraw does not leave the others as they were) */
      listeners.forEach(fn => { try { fn(q); } catch (e) { console.error(e); } }); });
  }
  parts.forEach(p => queued!.add(p));
}
export const onRefresh = (fn: (parts: Set<Part>) => void) => listeners.add(fn);

/** Work kept outside the open PDFs (a project's workbooks, an open sheet window): each part of the app that holds some
 *  adds a function naming what is unsaved, so closing or leaving PDFBrick asks about it too. */
/** A document made from an Office file (Write, Slides) is a PDF inside, but its tab and the window title show the file's
 *  own name ("report.docx", OFFICE-3); saving never writes to that file (no path is kept for it). */
export const shownNames = new Map<string, string>();
/** Write documents and presentations made here and in no file yet: their tab has no ".pdf" (they are saved as Word or
 *  PowerPoint first), and the bar at the bottom does not call them Saved. */
export const fresh = new Set<string>();
export const shownName = (d: { id: string; name: string }) => shownNames.get(d.id) ?? (fresh.has(d.id) ? d.name.replace(/\.pdf$/i, '') : d.name);
/** Tabs made as presentations here (New ▸ Presentation, a deck template): Save as offers PowerPoint for them too. */
export const decks = new Set<string>();
/** Tabs made as Word documents here (New ▸ Document, a document template): the taskbar shows the DOC icon for them. */
export const writes = new Set<string>();
export const unsavedElsewhere = new Set<() => string[]>();
/** Work that is saved by itself a moment after each change: the app window has it saved, and waits for it, before it closes. */
export const lastSaves = new Set<() => Promise<void>>();
/** Whether the studio window (a sheet) holding an element has unsaved changes, by window rather than by name: Sheets
 *  sets it when it loads (before, no sheet is open). */
export const studioUnsaved: { of: (inside: Element) => boolean } = { of: () => false };
