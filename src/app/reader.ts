// The reading view (Adeeb 2026-11-29): a PDF opened from disk starts as in a reader, the page and a slim bar (page,
// zoom, fit, contents, search, tint, full screen, print) and one Edit button that brings the tools out. It belongs to
// the file: a template or a new document opens with the tools as before, and Read (Home toolbar) goes back to it.
// The last page read is remembered per file on this computer.
import { state, refresh, controller } from './state';

const reading = new Set<string>();
const TINT = 'pdfbrick.tint', LAST = 'pdfbrick.lastpage';
export type Tint = 'normal' | 'sepia' | 'night';

export const isReading = () => !!state.activeDoc && reading.has(state.activeDoc) && state.workspace === 'home';
export function startReading(id: string) { reading.add(id); }
export function readDoc(id = state.activeDoc) { if (!id) return; reading.add(id); state.workspace = 'home'; refresh('chrome', 'workspace', 'doc', 'status'); }
export function stopReading(to: 'home' | 'edit' = 'edit') {
  if (state.activeDoc) reading.delete(state.activeDoc);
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
  html.toggleAttribute('data-reading', on);
  if (on && tint() !== 'normal') html.dataset.tint = tint(); else delete html.dataset.tint;
}

export async function toggleFullscreen() {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { /* not allowed here */ }
}

// ---------------------------------------------------------------- the last page read, per file
const keyOf = (id: string) => { const d = controller.list().find(x => x.id === id); return d ? `${d.name}|${controller.current(id).pageCount}` : ''; };
function load(): Record<string, [number, number]> { try { return JSON.parse(localStorage.getItem(LAST) ?? '{}'); } catch { return {}; } }
let timer = 0;
export function rememberPage(id: string, page: number) {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    const k = keyOf(id); if (!k) return;
    const all = load();
    if (page <= 0) delete all[k]; else all[k] = [page, Date.now()];
    // the 300 most recent files are enough
    const keep = Object.entries(all).sort((a, b) => b[1][1] - a[1][1]).slice(0, 300);
    try { localStorage.setItem(LAST, JSON.stringify(Object.fromEntries(keep))); } catch { /* not kept */ }
  }, 600);
}
export function lastPage(id: string): number { const v = load()[keyOf(id)]; return v ? v[0] : 0; }
