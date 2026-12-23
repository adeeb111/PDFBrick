// Tracked changes in Write: insertions (<ins data-rev>) and deletions (<del data-rev>) as Word records them, shown in
// one colour; Accept or Reject them at the cursor or all at once; and, with "Track my edits" on, typing goes in as an
// insertion and deleting marks the text deleted instead of removing it. Written back to Word as its own revisions
// (office/docx-io.ts).
import { marksOf, REV_INS, REV_DEL, wasOf } from './docx-io';

/** The name a change is recorded under: the one set in PDFBrick, else "PDFBrick". */
export function author(): string {
  try { return localStorage.getItem('pdfbrick.author')?.trim().slice(0, 60) || 'PDFBrick'; } catch { return 'PDFBrick'; }
}
const stamp = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
/** A tracked insertion's mark (the person and the time), for content put in other than by typing. */
export const insertionMark = () => made('ins');
const made = (tag: 'ins' | 'del') => {
  const e = document.createElement(tag);
  e.dataset.rev = '1'; e.dataset.author = author(); e.dataset.date = stamp();
  e.setAttribute('style', tag === 'ins' ? REV_INS : REV_DEL);
  return e;
};
const changesIn = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('ins[data-rev], del[data-rev], span[data-rev="fmt"]')];

/** Accepts (keeps insertions, drops deletions) or rejects (the other way) the changes the cursor or selection touches,
 *  or every change when `all`. Returns how many were decided. */
export function decide(root: HTMLElement, accept: boolean, all: boolean): number {
  const sel = getSelection(), r = sel?.rangeCount ? sel.getRangeAt(0) : null;
  const near = (e: HTMLElement) => !!r && (r.intersectsNode(e) || e.contains(r.startContainer));
  const list = changesIn(root).filter(e => all || near(e));
  /* paragraphs, items and rows that were put in or taken out as a whole */
  const wholes = [...root.querySelectorAll<HTMLElement>('[data-mk]')].filter(b => all || list.some(e => b.contains(e)));
  for (const e of list) {
    if (!e.isConnected) continue;
    if (e.tagName === 'SPAN') { if (accept) e.replaceWith(...e.childNodes); else rejectFormat(e); continue; }
    if ((e.tagName === 'INS') === accept) e.replaceWith(...e.childNodes); else e.remove();
  }
  settle(wholes, accept, root);
  if (list.length || wholes.length) root.dispatchEvent(new Event('input', { bubbles: true }));
  return list.length;
}
/** Paragraphs, items and rows put in or taken out as a whole, once the words in them are decided: one that goes and has
 *  nothing left in it goes with its words, any other is an ordinary one from now on. */
function settle(wholes: HTMLElement[], accept: boolean, root: HTMLElement): void {
  for (const b of wholes.reverse()) {
    if (changesIn(b).length) continue;
    const goes = marksOf(b.dataset.mk).some(m => (m.kind === 'ins') !== accept); b.removeAttribute('data-mk');
    if (!goes || (b.textContent ?? '').trim() || b.querySelector('img,table,ul,ol,[data-field]')) continue;
    for (let e: HTMLElement | null = b; e && e !== root;) {
      const up: HTMLElement | null = e.parentElement; if (!up || (up.children.length < 2 && !/^(UL|OL|LI|TBODY|THEAD|TABLE)$/.test(up.tagName))) { if (!e.childNodes.length) e.append(document.createElement('br')); break; }
      e.remove(); if (!/^(UL|OL|TBODY|THEAD|TABLE)$/.test(up.tagName) || up.children.length) break; e = up;
    }
  }
}
export const count = (root: ParentNode) => changesIn(root).length;

/** A formatting change undone: the words get back the bold, italic, underline and strike they had, and their colour, size,
 *  highlight and font where the change recorded them. */
function rejectFormat(e: HTMLElement) {
  const was = wasOf(e.dataset.was ?? '');
  /* the formatting inside the change goes, then what it was goes on round the words */
  for (const b of [...e.querySelectorAll('b, strong, i, em, u, s, strike')]) b.replaceWith(...b.childNodes);
  /* (a tracked insertion or deletion inside keeps its own underline or strike) */
  for (const x of [e, ...[...e.querySelectorAll<HTMLElement>('[style]')].filter(q => !q.closest('ins[data-rev], del[data-rev]'))]) for (const k of ['font-weight', 'font-style', 'text-decoration-line', 'text-decoration', ...(was.full ? ['color', 'font-size', 'background-color', 'font-family'] : [])]) x.style.removeProperty(k);
  const span = document.createElement('span');
  if (was.b) span.style.fontWeight = '700';
  if (was.i) span.style.fontStyle = 'italic';
  if (was.color) span.style.color = `#${was.color}`;
  if (was.size) span.style.fontSize = `${was.size}px`;
  if (was.hl) span.style.backgroundColor = `#${was.hl}`;
  if (was.font) span.style.fontFamily = `'${was.font}', 'Noto Sans', 'Noto Sans Bengali', 'Noto Sans Arabic', 'Noto Sans Devanagari'`;
  const deco = [was.u ? 'underline' : '', was.s ? 'line-through' : ''].filter(Boolean).join(' ');
  if (deco) span.style.textDecorationLine = deco;
  span.append(...e.childNodes);
  e.replaceWith(...(span.getAttribute('style') ? [span] : [...span.childNodes]));
}

/** The block (paragraph, heading, list item, cell) a node is in. */
const blockOf = (n: Node | null) => ((n?.nodeType === 1 ? n as Element : n?.parentElement) ?? null)?.closest('p,h1,h2,h3,h4,h5,h6,li,td,th,pre,blockquote');
const elOf = (n: Node | null) => (n?.nodeType === 1 ? n as Element : n?.parentElement) ?? null;
const mine = (n: Node | null) => {
  const e = elOf(n)?.closest<HTMLElement>('ins[data-rev]');
  return e && e.dataset.author === author() ? e : null;
};
const isRev = (n: Node | null, tag: 'INS' | 'DEL'): n is HTMLElement => n instanceof HTMLElement && n.tagName === tag && !!n.dataset.rev;

/** Marks the part of a range inside one block deleted. Text the person put in themselves while tracking just goes; the
 *  words of someone else's insertion stay in it, marked deleted there (as Word records it). Returns the last node put
 *  in, for the cursor, or null when nothing was there to delete. */
function deleteIn(r: Range): Node | null {
  if (r.collapsed) return null;
  // all inside one's own insertion: simply taken out
  const own = mine(r.commonAncestorContainer);
  if (own) { r.deleteContents(); return null; }
  const frag = r.extractContents();
  frag.querySelectorAll<HTMLElement>('ins[data-rev]').forEach(e => { if (e.dataset.author === author()) e.remove(); });
  // text already deleted stays one deletion, not one inside another
  frag.querySelectorAll<HTMLElement>('del[data-rev]').forEach(e => e.replaceWith(...e.childNodes));
  if (!(frag.textContent ?? '').length && !frag.querySelector('img')) return null;
  // someone else's insertion keeps its words, marked deleted inside it
  frag.querySelectorAll<HTMLElement>('ins[data-rev]').forEach(e => { const d = made('del'); d.append(...e.childNodes); e.append(d); });
  // the rest, run by run, into deletions of their own
  const out = document.createDocumentFragment(); let cur: HTMLElement | null = null;
  for (const n of [...frag.childNodes]) {
    if (isRev(n, 'INS')) { cur = null; out.append(n); continue; }
    if (!cur) { cur = made('del'); out.append(cur); }
    cur.append(n);
  }
  const last = out.lastChild;
  r.insertNode(out);
  // a deletion next to one's own earlier deletion becomes one deletion (empty bits of text between them do not count)
  const same = (n: Node | null): n is HTMLElement => isRev(n, 'DEL') && n.dataset.author === author();
  const near = (n: Node, back: boolean) => { let x = back ? n.previousSibling : n.nextSibling; while (x && x.nodeType === 3 && !(x as Text).data) { const y = back ? x.previousSibling : x.nextSibling; x.remove(); x = y; } return x; };
  for (const d of [...(last?.parentNode?.childNodes ?? [])].filter(same)) {
    if (!d.isConnected) continue;
    const after = near(d, false);
    if (same(after)) { d.append(...after.childNodes); after.remove(); }
  }
  return last && last.isConnected ? last : (r.startContainer.childNodes[r.startOffset] ?? r.startContainer);
}

/** Marks a range deleted, paragraph by paragraph when it crosses paragraphs (the paragraphs themselves stay apart).
 *  Returns the node to put the cursor after (null: nothing marked), or false when the range is not in the text. */
function markDeleted(r: Range, root: HTMLElement): Node | null | false {
  if (r.collapsed) return null;
  if (!root.contains(r.commonAncestorContainer)) return false;
  const a = blockOf(r.startContainer), b = blockOf(r.endContainer);
  if (!a || !b) return false;
  if (a === b) return deleteIn(r);
  // the text nodes of the range, by the block each is in, deleted from the last block back (offsets stay right)
  const parts = new Map<Element, Text[]>();
  const walk = document.createTreeWalker(r.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) {
    if (!r.intersectsNode(t) || !t.data) continue;
    const bl = blockOf(t); if (!bl) continue;
    (parts.get(bl) ?? parts.set(bl, []).get(bl)!).push(t);
  }
  let first: Node | null = null;
  for (const [, ts] of [...parts].reverse()) {
    const p = document.createRange();
    const s0 = ts[0], e0 = ts[ts.length - 1];
    p.setStart(s0, s0 === r.startContainer ? r.startOffset : 0);
    p.setEnd(e0, e0 === r.endContainer ? r.endOffset : e0.data.length);
    const got = deleteIn(p); if (got) first = got;
  }
  return first;
}

/* Undo while tracking: the changes are made to the page directly (the browser's own undo does not know them), so each
   box keeps its own steps; typing in one go is one step. */
type Snap = { html: string; caret: Caret };
/* the cursor as the block it is in (by its place among the box's blocks) and the letters before it there: a count
   over the whole box is the same at one paragraph's end and the next one's start */
type Caret = { b: number; at: number };
const hist = new WeakMap<HTMLElement, { undo: Snap[]; redo: Snap[]; at: number; kind: string; word: boolean; sep: boolean }>();
const BLK = 'p,li,h1,h2,h3,h4,h5,h6,td,th,pre,blockquote,dt,dd';
const caretIn = (box: HTMLElement): Caret => {
  const sel = getSelection(); if (!sel?.rangeCount) return { b: -1, at: 0 };
  const n = sel.getRangeAt(0).startContainer, blk = elOf(n)?.closest(BLK), blocks = [...box.querySelectorAll(BLK)];
  const b = blk && box.contains(blk) ? blocks.indexOf(blk) : -1, host = b >= 0 ? blk! : box;
  const r = document.createRange(); r.selectNodeContents(host);
  try { r.setEnd(n, sel.getRangeAt(0).startOffset); } catch { return { b: -1, at: 0 }; }
  return { b, at: r.toString().length };
};
const putCaret = (box: HTMLElement, c: Caret) => {
  const host = c.b >= 0 ? box.querySelectorAll(BLK)[c.b] ?? box : box;
  let at = c.at;
  const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) {
    if (at <= t.data.length) { const r = document.createRange(); r.setStart(t, at); r.collapse(true); const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(r); return; }
    at -= t.data.length;
  }
  /* (a block with no text: the cursor at its start) */
  const r = document.createRange(); r.selectNodeContents(host); r.collapse(true); const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
};
const boxOf = (n: Node, root: HTMLElement) => { const e = elOf(n)?.closest<HTMLElement>('[contenteditable="true"]'); return e && root.contains(e) ? e : root; };
/* A change this module made (or one it took a step for before the browser made it). Any other change to a box (typing
   with tracking off, formatting) makes its tracked steps out of date: they are dropped, so Ctrl+Z goes to the
   browser's own undo and never puts back an old copy over later work. */
let ours = false, expected: HTMLElement | null = null;
function remember(box: HTMLElement, kind: string, text = '') {
  const h = hist.get(box) ?? { undo: [], redo: [], at: 0, kind: '', word: false, sep: false };
  hist.set(box, h);
  const now = Date.now();
  /* typing is one step a word at a time, as Word does: a word with the spaces and marks after it; deleting letter by
     letter in one go is one step */
  const word = /[^\s\u00a0\p{P}]/u.test(text.charAt(0)), newWord = kind === 'type' && word && h.word && h.sep;
  if (kind !== 'type' || h.kind !== 'type') { h.word = false; h.sep = false; }
  const step = newWord || !((kind === 'type' || kind === 'delete') && h.kind === kind && now - h.at < 1500);
  if (step) { h.word = false; h.sep = false; }
  if (kind === 'type') { if (/[^\s\u00a0\p{P}]/u.test(text)) h.word = true; if (/[\s\u00a0]$/u.test(text)) h.sep = true; else if (word) h.sep = false; }
  if (step) {
    h.undo.push({ html: box.innerHTML, caret: caretIn(box) });
    /* (at most 200 steps, and no more than about 25 million characters of them: a document with pictures is large) */
    let size = h.undo.reduce((n, x) => n + x.html.length, 0);
    while (h.undo.length > 1 && (h.undo.length > 200 || size > 25_000_000)) size -= h.undo.shift()!.html.length;
  }
  h.redo = []; h.at = now; h.kind = kind;
}
/** Undoes (or redoes) one step made while tracking in the box the cursor is in. False when there is none (the
 *  browser's own undo goes on). */
export function undoTracked(root: HTMLElement, redo = false): boolean {
  const sel = getSelection(), n = sel?.rangeCount ? sel.getRangeAt(0).startContainer : null;
  const box = n && root.contains(n) ? boxOf(n, root) : null, h = box ? hist.get(box) : undefined;
  const from = redo ? h?.redo : h?.undo, to = redo ? h?.undo : h?.redo;
  if (!box || !h || !from?.length) return false;
  to!.push({ html: box.innerHTML, caret: caretIn(box) });
  const s = from.pop()!; box.innerHTML = s.html; putCaret(box, s.caret); h.kind = '';
  ours = true; try { box.dispatchEvent(new Event('input', { bubbles: true })); } finally { ours = false; }
  return true;
}

const INSERT = /^(insertText|insertReplacementText|insertFromPaste|insertFromDrop|insertFromYank)$/;
const DELETE = /^delete(Content|Word|SoftLine|HardLine)(Backward|Forward)$|^deleteByCut$|^deleteByDrag$/;

/** Records typing and deleting in `root` as tracked changes while `on()` says so. Returns a function that stops it. */
export function trackEdits(root: HTMLElement, on: () => boolean): () => void {
  /* (sent from the box typed in, as the browser does: the editor listens there to store what was typed) */
  const changed = (box: HTMLElement) => { ours = true; try { box.dispatchEvent(new Event('input', { bubbles: true })); } finally { ours = false; } };
  const other = (e: Event) => { if (ours || !(e.target instanceof Node) || !root.contains(e.target)) return; const box = boxOf(e.target, root); if (expected === box) { expected = null; return; } hist.delete(box); };
  root.addEventListener('input', other, true);
  const handler = (e: InputEvent) => {
    if (!on() || !(e.target instanceof Node) || !root.contains(e.target)) return;
    const sel = getSelection(); if (!sel?.rangeCount) return;
    const box = boxOf(e.target, root);
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { if (undoTracked(root, e.inputType === 'historyRedo')) e.preventDefault(); return; }
    const r = sel.getRangeAt(0);
    const caret = (node: Node, offset: number) => { const c = document.createRange(); c.setStart(node, offset); c.collapse(true); sel.removeAllRanges(); sel.addRange(c); };
    if (INSERT.test(e.inputType)) {
      const text = (e.data ?? e.dataTransfer?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n');
      remember(box, e.inputType === 'insertText' ? 'type' : 'other', text);
      // typing over a selection marks it deleted first; the new text goes after it
      let at: { node: Node; offset: number } = { node: r.startContainer, offset: r.startOffset };
      if (!r.collapsed) {
        const del = markDeleted(r, root); if (del === false) return;
        if (del) at = { node: del.parentNode!, offset: [...del.parentNode!.childNodes].indexOf(del as ChildNode) + 1 };
        else { const s = sel.getRangeAt(0); at = { node: s.startContainer, offset: s.startOffset }; }
      }
      e.preventDefault();
      /* (never inside a footnote's mark: after it) */
      const mark = elOf(at.node)?.closest('sup[data-fn]');
      if (mark && root.contains(mark)) at = { node: mark.parentNode!, offset: [...mark.parentNode!.childNodes].indexOf(mark as ChildNode) + 1 };
      if (!text) { changed(box); return; }
      // never inside a deletion: the new words go after it
      const inDel = elOf(at.node)?.closest<HTMLElement>('del[data-rev]');
      if (inDel && root.contains(inDel)) { let top = inDel; for (let up = top.parentElement?.closest<HTMLElement>('del[data-rev]'); up && root.contains(up); up = up.parentElement?.closest<HTMLElement>('del[data-rev]')) top = up; at = { node: top.parentNode!, offset: [...top.parentNode!.childNodes].indexOf(top) + 1 }; }
      // typing on inside one's own insertion adds to it; anywhere else it starts a new one (lines pasted stay lines)
      const own = mine(at.node);
      if (own && at.node.nodeType === 3 && !text.includes('\n')) { (at.node as Text).insertData(at.offset, text); caret(at.node, at.offset + text.length); }
      else if (own && !text.includes('\n')) { const tx = document.createTextNode(text), c = document.createRange(); c.setStart(at.node, at.offset); c.insertNode(tx); caret(tx, text.length); }
      else {
        const ins = made('ins');
        text.split('\n').forEach((line, k) => { if (k) ins.append(document.createElement('br')); if (line) ins.append(line); });
        const c = document.createRange(); c.setStart(at.node, at.offset); c.insertNode(ins);
        if (ins.lastChild?.nodeType === 3) caret(ins.lastChild, (ins.lastChild as Text).data.length);
        else { const end = document.createRange(); end.selectNodeContents(ins); end.collapse(false); sel.removeAllRanges(); sel.addRange(end); }
      }
      changed(box);
      return;
    }
    if (DELETE.test(e.inputType)) {
      const back = !e.inputType.endsWith('Forward');
      /* (taken before modify(): getRangeAt gives the selection's own range, which modify() then widens) */
      const wasCollapsed = r.collapsed, from = { node: r.startContainer, offset: r.startOffset };
      if (wasCollapsed) sel.modify('extend', back ? 'backward' : 'forward', /Word/.test(e.inputType) ? 'word' : /Line/.test(e.inputType) ? 'lineboundary' : 'character');
      const range = sel.getRangeAt(0);
      if (range.collapsed) return;
      /* (a letter at a time is one step for as long as it goes on; a cut, a dragged or a selected deletion one of its own) */
      remember(box, wasCollapsed && /^deleteContent(Backward|Forward)$/.test(e.inputType) ? 'delete' : 'other');
      const res = markDeleted(range, root);
      if (res === false) { if (wasCollapsed) caret(from.node, from.offset); return; }
      e.preventDefault();
      // the cursor goes before the deleted text when deleting backwards, after it when deleting forwards (a paragraph
      // break is not taken out while tracking: the cursor just moves over it)
      range.collapse(back); sel.removeAllRanges(); sel.addRange(range);
      changed(box);
      return;
    }
    // anything else (a new paragraph, formatting) is done by the editor, and can be undone here too
    remember(box, 'other'); expected = box;
  };
  /* words put in through an input method (Bengali, Chinese, accents) arrive when the composing ends: they become an
     insertion then */
  const composed = (e: CompositionEvent) => {
    if (!on() || !e.data || !(e.target instanceof Node) || !root.contains(e.target)) return;
    const sel = getSelection(); if (!sel?.rangeCount) return;
    const r = sel.getRangeAt(0), t = r.startContainer;
    if (t.nodeType !== 3 || mine(t) || r.startOffset < e.data.length || (t as Text).data.slice(r.startOffset - e.data.length, r.startOffset) !== e.data) return;
    const w = document.createRange(); w.setStart(t, r.startOffset - e.data.length); w.setEnd(t, r.startOffset);
    const ins = made('ins'); w.surroundContents(ins);
    const end = document.createRange(); end.selectNodeContents(ins); end.collapse(false); sel.removeAllRanges(); sel.addRange(end);
    changed(boxOf(ins, root));
  };
  root.addEventListener('beforeinput', handler as EventListener, true);
  root.addEventListener('compositionend', composed as EventListener, true);
  return () => { root.removeEventListener('beforeinput', handler as EventListener, true); root.removeEventListener('compositionend', composed as EventListener, true); root.removeEventListener('input', other, true); };
}
