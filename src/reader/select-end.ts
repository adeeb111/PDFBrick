// Selecting words on a page: the words stand apart from each other, each in its own place, so a drag that passed over
// the empty paper between or beside them jumped to the end of the page and took everything with it. While the button is
// down an empty sheet lies under the words, next in line after the last one reached: over paper, the selection stays there.
let busy = false, before: Range | null = null;
const sheets = new Map<Element, HTMLElement>();
const clear = () => { busy = false; before = null; for (const s of sheets.values()) s.remove(); sheets.clear(); };

function moved() {
  const sel = getSelection(); if (!busy || !sel?.rangeCount) return;
  const r = sel.getRangeAt(0);
  /* the end that moves: the start, when the end stands where it stood */
  const start = !!before && !r.collapsed && r.compareBoundaryPoints(Range.END_TO_END, before) === 0 && r.compareBoundaryPoints(Range.START_TO_START, before) !== 0;
  before = r.cloneRange();
  const n = start ? r.startContainer : r.endContainer, word = (n.nodeType === 1 ? n as Element : n.parentElement)?.closest('.tlayer > span'), layer = word?.parentElement;
  if (!word || !layer) return;
  let s = sheets.get(layer);
  if (!s) { s = document.createElement('div'); s.className = 'tend'; sheets.set(layer, s); }
  const next = start ? word : word.nextSibling;
  if (next !== s && s.nextSibling !== next || !s.parentElement) layer.insertBefore(s, next);
}
export function hookSelection(viewer: HTMLElement) {
  viewer.addEventListener('pointerdown', e => { if (e.button === 0 && (e.target as HTMLElement).closest('.page')) { clear(); busy = true; } }, true);
}
document.addEventListener('selectionchange', moved);
for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, () => setTimeout(clear, 0), true);
/** Whether any words of a page are in what is selected, wherever the selection starts (Ctrl+A starts outside the page). */
export function pageWordsSelected(): boolean {
  const sel = getSelection(); if (!sel || sel.isCollapsed) return false;
  const layers = [...document.querySelectorAll('.tlayer')];
  return Array.from({ length: sel.rangeCount }, (_, i) => sel.getRangeAt(i)).some(r => layers.some(l => r.intersectsNode(l)));
}
