// The reading view (Adeeb 2026-11-29): a PDF opened from disk starts as in a reader, the page and a slim bar (page,
// zoom, fit, contents, search, tint, full screen, print) and one Edit button that brings the tools out. It belongs to
// the file: a template or a new document opens with the tools as before, and Read (Home toolbar) goes back to it.
// The last page read is remembered per file on this computer.
import { state, refresh, controller } from './state';
import { may } from '../core/rights';

const reading = new Set<string>();
const TINT = 'pdfbrick.tint', LAST = 'pdfbrick.lastpage';
export type Tint = 'normal' | 'sepia' | 'night';

/** A file that may not be edited (core/rights.ts) is always in the reading view, and never in Edit or Draw. */
export const readOnly = (id: string | null) => !!id && !may(id, 'edit');
export const isReading = () => !state.atStart && !!state.activeDoc && reads(state.activeDoc) && state.workspace === 'home';
/** Whether the person has this file in the reading view, whatever is in front now. */
export const reads = (id: string) => reading.has(id) || readOnly(id);
export function startReading(id: string) { reading.add(id); }
export function readDoc(id = state.activeDoc) { if (!id) return; reading.add(id); state.activeDoc = id; state.atStart = false; state.workspace = 'home'; refresh('chrome', 'workspace', 'doc', 'status'); }
export function stopReading(to: 'home' | 'edit' = 'edit') {
  if (readOnly(state.activeDoc)) return;
  if (state.activeDoc) reading.delete(state.activeDoc);
  void import('../reader/aids').then(A => A.stopAll());
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  state.workspace = to;
  refresh('chrome', 'workspace', 'doc', 'status');
}
export function forget(id: string) { reading.delete(id); }

export const tint = (): Tint => { try { const t = localStorage.getItem(TINT); return t === 'sepia' || t === 'night' ? t : 'normal'; } catch { return 'normal'; } };
export function setTint(t: Tint) { try { localStorage.setItem(TINT, t); } catch { /* not kept */ } apply(); }

/** Marks the page for the reading view's CSS: hides the tools, tints the pages. */
export function apply() {
  const on = isReading(), html = document.documentElement;
  /* (the ruler, the lens and the scrolling belong to the page being read, and go with it) */
  if (!on && html.hasAttribute('data-reading')) void import('../reader/aids').then(A => { if (!isReading()) A.stopAll(); });
  const was = html.hasAttribute('data-reading');
  html.toggleAttribute('data-reading', on);
  if (was !== on) dispatchEvent(new Event('pb-reading'));
  if (on && tint() !== 'normal') html.dataset.tint = tint(); else delete html.dataset.tint;
}

export async function toggleFullscreen() {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { /* not allowed here */ }
}

// ---------------------------------------------------------------- the last page read, per file
// Kept in the reading library (reader/library.ts), which knows a book by its PDF ID and contents, not only its name.
// Places saved before the library (by name and page count) are still found once.
const keyOf = (id: string) => { const d = controller.list().find(x => x.id === id); return d ? `${d.name}|${controller.current(id).pageCount}` : ''; };
function legacy(): Record<string, [number, number]> { try { return JSON.parse(localStorage.getItem(LAST) ?? '{}'); } catch { return {}; } }
export function rememberPage(id: string, page: number) { void import('../reader/library').then(L => L.remember(id, page)); }
export async function lastPage(id: string): Promise<number> {
  const L = await import('../reader/library');
  const at = await L.placeOf(id).catch(() => null);
  if (at) return at.page;
  const v = legacy()[keyOf(id)];
  return v ? v[0] : 0;
}
