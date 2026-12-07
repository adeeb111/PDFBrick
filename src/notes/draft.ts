// The page being typed when the window closes: the notebooks are in a store that writes a moment later, which a closing
// window may not wait for, so that page also goes into one that writes at once, and from there into its notebook the
// next time Notes opens.
import type { Notebook, NPage } from './store';
import { sanitizeHtml } from '../text/sanitize';

const KEY = 'pdfbrick.noteDraft.';
export function putDraft(nb: Notebook, p: NPage) { try { localStorage.setItem(KEY + nb.id, JSON.stringify({ page: p.id, title: p.title, html: p.html, at: p.at })); } catch { /* too large, or no storage: the notebook's own store has it, if it had the time */ } }
export function dropDraft(book: string) { try { localStorage.removeItem(KEY + book); } catch { /* no storage */ } }
/** Puts the pages kept that way into their notebooks (`books`, changed in place) where they are newer than what is
 *  there. Returns the notebooks changed, to be written. */
export function takeDrafts(books: Notebook[]): Notebook[] {
  return books.filter(b => {
    const d = read(b.id); if (!d) return false;
    const p = b.sections.flatMap(s => s.pages).find(x => x.id === d.page);
    if (!p || typeof d.html !== 'string' || typeof d.title !== 'string' || typeof d.at !== 'number' || !(d.at > p.at)) { dropDraft(b.id); return false; }
    p.html = sanitizeHtml(d.html, true); p.title = d.title; p.at = d.at; b.at = Math.max(b.at, d.at); return true;
  });
}
function read(book: string): Record<string, unknown> | null { try { const d: unknown = JSON.parse(localStorage.getItem(KEY + book) ?? 'null'); return d && typeof d === 'object' ? d as Record<string, unknown> : null; } catch { return null; } }
