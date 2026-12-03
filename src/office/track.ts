// Tracked changes in Write: insertions (<ins data-rev>) and deletions (<del data-rev>) as Word records them, shown in
// one colour; Accept or Reject them at the cursor or all at once; and, with "Track my edits" on, typing goes in as an
// insertion and deleting marks the text deleted instead of removing it. Written back to Word as its own revisions
// (office/docx-io.ts).
import { REV_INS, REV_DEL } from './docx-io';

/** The name a change is recorded under: the one set in PDFBrick, else "PDFBrick". */
export function author(): string {
  try { return localStorage.getItem('pdfbrick.author')?.trim().slice(0, 60) || 'PDFBrick'; } catch { return 'PDFBrick'; }
}
const stamp = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const made = (tag: 'ins' | 'del') => {
  const e = document.createElement(tag);
  e.dataset.rev = '1'; e.dataset.author = author(); e.dataset.date = stamp();
  e.setAttribute('style', tag === 'ins' ? REV_INS : REV_DEL);
  return e;
};
const changesIn = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('ins[data-rev], del[data-rev]')];

/** Accepts (keeps insertions, drops deletions) or rejects (the other way) the changes the cursor or selection touches,
 *  or every change when `all`. Returns how many were decided. */
export function decide(root: HTMLElement, accept: boolean, all: boolean): number {
  const sel = getSelection(), r = sel?.rangeCount ? sel.getRangeAt(0) : null;
  const near = (e: HTMLElement) => !!r && (r.intersectsNode(e) || e.contains(r.startContainer));
  const list = changesIn(root).filter(e => all || near(e));
  for (const e of list) {
    if (!e.isConnected) continue;
    if ((e.tagName === 'INS') === accept) e.replaceWith(...e.childNodes); else e.remove();
  }
  if (list.length) root.dispatchEvent(new Event('input', { bubbles: true }));
  return list.length;
}
export const count = (root: ParentNode) => changesIn(root).length;

/** The block (paragraph, heading, list item, cell) a node is in. */
const blockOf = (n: Node | null) => ((n?.nodeType === 1 ? n as Element : n?.parentElement) ?? null)?.closest('p,h1,h2,h3,h4,h5,h6,li,td,th,pre,blockquote');
const mine = (n: Node | null) => {
  const e = ((n?.nodeType === 1 ? n as Element : n?.parentElement) ?? null)?.closest<HTMLElement>('ins[data-rev]');
  return e && e.dataset.author === author() ? e : null;
};

/** Marks a range deleted: the text goes into a deletion (text the person put in themselves while tracking just goes).
 *  False when the range crosses paragraphs (left to the editor as an ordinary edit). */
function markDeleted(r: Range, root: HTMLElement): HTMLElement | true | false {
  if (r.collapsed) return true;
  if (blockOf(r.startContainer) !== blockOf(r.endContainer) || !root.contains(r.commonAncestorContainer)) return false;
  const frag = r.extractContents();
  frag.querySelectorAll<HTMLElement>('ins[data-rev]').forEach(e => { if (e.dataset.author === author()) e.remove(); else e.replaceWith(...e.childNodes); });
  // text already deleted stays one deletion, not one inside another
  frag.querySelectorAll<HTMLElement>('del[data-rev]').forEach(e => e.replaceWith(...e.childNodes));
  if (!(frag.textContent ?? '').length) return true;
  const del = made('del'); del.append(frag);
  r.insertNode(del);
  // a deletion next to one's own earlier deletion becomes one deletion (empty bits of text between them do not count)
  const same = (n: Node | null): n is HTMLElement => n instanceof HTMLElement && n.tagName === 'DEL' && !!n.dataset.rev && n.dataset.author === author();
  const near = (n: Node, back: boolean) => { let x = back ? n.previousSibling : n.nextSibling; while (x && x.nodeType === 3 && !(x as Text).data) { const y = back ? x.previousSibling : x.nextSibling; x.remove(); x = y; } return x; };
  const before = near(del, true), after = near(del, false);
  if (same(before)) { before.append(...del.childNodes); del.remove(); if (same(after)) { before.append(...after.childNodes); after.remove(); } return before; }
  if (same(after)) { after.prepend(...del.childNodes); del.remove(); return after; }
  return del;
}

/** Records typing and deleting in `root` as tracked changes while `on()` says so. Returns a function that stops it. */
export function trackEdits(root: HTMLElement, on: () => boolean): () => void {
  const handler = (e: InputEvent) => {
    if (!on() || !(e.target instanceof Node) || !root.contains(e.target)) return;
    const sel = getSelection(); if (!sel?.rangeCount) return;
    const r = sel.getRangeAt(0);
    const caret = (node: Node, offset: number) => { const c = document.createRange(); c.setStart(node, offset); c.collapse(true); sel.removeAllRanges(); sel.addRange(c); };
    if (e.inputType === 'insertText' || e.inputType === 'insertReplacementText') {
      const text = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
      // typing over a selection marks it deleted first; the new text goes after it
      let at: { node: Node; offset: number } = { node: r.startContainer, offset: r.startOffset };
      if (!r.collapsed) {
        const del = markDeleted(r, root); if (del === false) return;
        if (del !== true) at = { node: del.parentNode!, offset: [...del.parentNode!.childNodes].indexOf(del) + 1 };
      }
      e.preventDefault();
      if (!text) return;
      // typing on inside one's own insertion adds to it; anywhere else it starts a new one
      const own = mine(at.node);
      if (own && at.node.nodeType === 3) { (at.node as Text).insertData(at.offset, text); caret(at.node, at.offset + text.length); }
      else {
        const ins = made('ins'); ins.textContent = text;
        const c = document.createRange(); c.setStart(at.node, at.offset); c.insertNode(ins);
        caret(ins.firstChild!, text.length);
      }
      root.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (e.inputType === 'deleteContentBackward' || e.inputType === 'deleteContentForward' || e.inputType === 'deleteWordBackward' || e.inputType === 'deleteWordForward') {
      const back = e.inputType.endsWith('Backward');
      if (r.collapsed) {
        // a character of one's own insertion is simply taken out
        const own = mine(r.startContainer);
        if (own && (back ? r.startOffset > 0 || r.startContainer !== own.firstChild : true)) return;
        sel.modify('extend', back ? 'backward' : 'forward', /Word/.test(e.inputType) ? 'word' : 'character');
      }
      const range = sel.getRangeAt(0);
      e.preventDefault();
      if (markDeleted(range, root) === false) return;
      // the cursor goes before the deleted text when deleting backwards, after it when deleting forwards
      range.collapse(back); sel.removeAllRanges(); sel.addRange(range);
      root.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };
  root.addEventListener('beforeinput', handler as EventListener, true);
  return () => root.removeEventListener('beforeinput', handler as EventListener, true);
}
