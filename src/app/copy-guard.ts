// Where a PDF's author does not allow copying, its words are not copied or cut anywhere they show: the reader, Edit's
// boxes, Draw, the search results and Inspect. (What is typed in a dialog, a sheet or a note is the person's own.)
import { toast } from './dom';
import { state } from './state';
import { may, refused, rightsOf } from '../core/rights';

const PLACES = '.viewer, .editstage, .drawstage, .panel .results, .insp, .tlayer';
/** Whether what is selected, or the place itself, shows the open file's words. */
export const showsFile = (at: Element | null): boolean => !!at?.closest(PLACES) && !at.closest('input, textarea, .sheetapp');
function guard(e: ClipboardEvent) {
  const id = state.activeDoc; if (!id || state.atStart || may(id, 'copy')) return;
  /* (Ctrl+A starts outside the page: any part of it in what is selected counts) */
  const s = getSelection(), over = !!s && !s.isCollapsed && s.rangeCount > 0 && [...document.querySelectorAll(PLACES)].some(p => s.getRangeAt(0).intersectsNode(p)), el = (n: Node | null | undefined) => (n instanceof Element ? n : n?.parentElement ?? null), typed = document.activeElement?.closest('input, textarea');
  if (typed || !(showsFile(el(e.target as Node)) || over)) return;
  e.clipboardData?.setData('text/plain', ''); e.preventDefault(); e.stopImmediatePropagation();
  toast(refused('copy', rightsOf(id)), 'bad');
}
export function guardCopying() { for (const k of ['copy', 'cut'] as const) window.addEventListener(k, guard, true); }
