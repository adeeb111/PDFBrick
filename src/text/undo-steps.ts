// Changes made to a text straight in the page (lines made into a table, an indent, a box ticked) as undo steps. The
// browser's own undo knows only what is typed or done through it, so these are noted here and taken back on the very
// same pieces of the page: what was typed before and after stays in the browser's undo, in its order.
import { endTypingStep } from './undo-words';
import { textOf } from '../office/docx-lists';

interface Change { target: Node; kind: 'attr' | 'text' | 'kids'; name?: string; ns?: string | null; was?: string | null; now?: string | null; added?: Node[]; removed?: Node[]; next?: Node | null; prev?: Node | null }
type Place = { n: Node; o: number } | null;
interface Step { changes: Change[]; before: string; after: string; from: Place; to: Place; /** done right after a step of the browser's own, and undone with it */ joined: boolean; base?: string }
const done = new WeakMap<HTMLElement, { undo: Step[]; redo: Step[] }>();
const MAX = 100;

const caret = (ed: HTMLElement): Place => { const s = getSelection(); return s?.rangeCount && s.anchorNode && ed.contains(s.anchorNode) ? { n: s.anchorNode, o: s.anchorOffset } : null; };
function putCaret(ed: HTMLElement, p: Place) {
  if (!p || !ed.contains(p.n)) return;
  const r = document.createRange(); r.setStart(p.n, Math.min(p.o, p.n.nodeType === 3 ? (p.n as Text).data.length : p.n.childNodes.length)); r.collapse(true);
  const s = getSelection(); s?.removeAllRanges(); s?.addRange(r);
}

/** Runs a change to `ed`'s content as one undo step. Only changes made straight to the page belong in `run`: what the
 *  browser does itself (execCommand) is in its own undo. `joined`: it finishes off such a command just done. */
export function step<T>(ed: HTMLElement | null, run: () => T, joined = false): T {
  if (!ed || typeof MutationObserver === 'undefined') return run();
  /* (typing before and after this are two steps) */
  const host = ed.parentElement; if (host && !joined) endTypingStep(host);
  const before = textOf(ed), from = caret(ed), seen = new MutationObserver(() => {});
  seen.observe(ed, { subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true });
  let out: T, recs: MutationRecord[];
  try { out = run(); } finally { recs = seen.takeRecords(); seen.disconnect(); }
  const changes = recs.map((m): Change => (m.type === 'attributes' ? { target: m.target, kind: 'attr', name: m.attributeName!, ns: m.attributeNamespace ?? null, was: m.oldValue }
    : m.type === 'characterData' ? { target: m.target, kind: 'text', was: m.oldValue } : { target: m.target, kind: 'kids', added: [...m.addedNodes], removed: [...m.removedNodes], next: m.nextSibling, prev: m.previousSibling }));
  if (changes.length && textOf(ed) !== before) {
    const h = done.get(ed) ?? { undo: [], redo: [] }; done.set(ed, h);
    h.undo.push({ changes, before, after: textOf(ed), from, to: caret(ed), joined }); h.redo = [];
    if (h.undo.length > MAX) h.undo.shift();
  }
  return out;
}

function swap(c: Change, back: boolean) {
  if (c.kind === 'attr') {
    const el = c.target as Element, v = back ? c.was : c.now; if (back) c.now = el.getAttributeNS(c.ns || null, c.name!);
    if (v === null || v === undefined) el.removeAttributeNS(c.ns || null, c.name!); else el.setAttributeNS(c.ns || null, c.name!, v);
  } else if (c.kind === 'text') { const n = c.target as CharacterData; if (back) c.now = n.data; n.data = (back ? c.was : c.now) ?? ''; }
  else {
    for (const n of (back ? c.added : c.removed)!) if (n.parentNode === c.target) c.target.removeChild(n);
    const at = c.next && c.next.parentNode === c.target ? c.next : c.prev && c.prev.parentNode === c.target ? c.prev.nextSibling : null;
    for (const n of (back ? c.removed : c.added)!) c.target.insertBefore(n, at);
  }
}

/** Takes back (or does again) the last change made with step(), when it is the latest thing done to the text. False
 *  when it is not: the browser's own undo has the next step. */
export function undoStep(ed: HTMLElement | null, redo = false): boolean {
  const h = ed ? done.get(ed) : undefined, list = redo ? h?.redo : h?.undo, s = list?.[list.length - 1];
  if (!ed || !h || !s) return false;
  const html = textOf(ed);
  if (!redo) {
    if (html !== s.after) return false;
    /* (the text was put in anew since, as after a save: these pieces are gone) */
    const last = s.changes[s.changes.length - 1]; if (last.target !== ed && !ed.contains(last.target) && !s.changes.some(c => ed.contains(c.target) && c.target !== ed)) { h.undo = []; return false; }
    for (const c of [...s.changes].reverse()) swap(c, true);
    if (textOf(ed) !== s.before) { h.undo = []; h.redo = []; ed.innerHTML = s.before; }
    else { h.undo.pop(); h.redo.push(s); }
    if (s.joined) { document.execCommand('undo'); s.base = textOf(ed); } else putCaret(ed, s.from);
  } else {
    if (html !== (s.joined ? s.base : s.before)) return false;
    if (s.joined) { document.execCommand('redo'); if (textOf(ed) !== s.before) { h.redo = []; return true; } }
    for (const c of s.changes) swap(c, false);
    h.redo.pop(); h.undo.push(s); putCaret(ed, s.to);
  }
  ed.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

/** Ctrl+Z, Ctrl+Y and the browser's own Undo in `ed` know these steps. */
export function undoKeys(ed: HTMLElement) {
  ed.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
    if (undoStep(ed, k === 'y' || e.shiftKey)) { e.preventDefault(); e.stopPropagation(); }
  });
  ed.addEventListener('beforeinput', e => { if ((e.inputType === 'historyUndo' || e.inputType === 'historyRedo') && undoStep(ed, e.inputType === 'historyRedo')) e.preventDefault(); });
}
