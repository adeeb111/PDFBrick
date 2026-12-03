// Write: finding your way round a long document and reusing text. The navigation pane lists the headings at the side
// (click one to go there); a cross-reference points at a heading and shows its words or its page, made again each time
// the document is laid out (flow.ts contents); text blocks are pieces of text kept on this computer to put in any
// document later (a signature, an address, a clause).
import { t, tn } from '../i18n/i18n';
import { toast } from '../app/dom';
import { sanitizeHtml } from '../text/sanitize';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The headings a reader moves between (h1 to h3 with words, not those inside a table of contents). */
export function headingsIn(ed: HTMLElement): HTMLElement[] {
  return [...ed.querySelectorAll<HTMLElement>('h1,h2,h3')].filter(h => !h.closest('[data-toc]') && words(h));
}

/** Puts the caret at the start of a heading and brings it into view. */
export function goTo(h: HTMLElement) {
  h.scrollIntoView({ block: 'start', behavior: 'auto' });
  const r = document.createRange(); r.setStart(h, 0); r.collapse(true);
  const s = getSelection(); s?.removeAllRanges(); s?.addRange(r);
  (h.closest<HTMLElement>('[contenteditable="true"]') ?? h).focus({ preventScroll: true });
}

// ---------------------------------------------------------------- navigation pane
const NAV_KEY = 'pdfbrick.writeNav';
export const navWanted = () => { try { return localStorage.getItem(NAV_KEY) === '1'; } catch { return false; } };
export function setNavWanted(on: boolean) { try { localStorage.setItem(NAV_KEY, on ? '1' : '0'); } catch { /* private window: this time only */ } }

/** Fills the pane with the document's headings, the one the caret is under marked. `ed`: the document's text. */
export function fillNav(pane: HTMLElement, ed: HTMLElement | null) {
  const heads = ed ? headingsIn(ed) : [];
  const sel = getSelection(), at = sel?.rangeCount && ed?.contains(sel.anchorNode) ? sel.anchorNode : null;
  /* the heading the caret is under: the last one that starts before it */
  let current = -1;
  if (at) heads.forEach((h, i) => { if (h === at || h.contains(at) || (h.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_FOLLOWING)) current = i; });
  const list = heads.map((h, i) => `<li><button data-h="${i}" style="padding-inline-start:${8 + (Number(h.tagName[1]) - 1) * 14}px"${i === current ? ' aria-current="true"' : ''} title="${esc(words(h))}">${esc(words(h))}</button></li>`).join('');
  const html = `<section class="dn-sec" aria-label="${esc(t('Headings'))}"><h3>${esc(t('Headings'))}</h3>${list ? `<ol class="sheets">${list}</ol>` : `<p class="wnav-empty">${esc(t('Headings you add show here. Pick a heading style (Heading 1, 2 or 3) for a line to list it.'))}</p>`}</section>`;
  /* drawn again only when it changed, so a click in progress is not lost */
  if (pane.dataset.src !== html) { pane.innerHTML = html; pane.dataset.src = html; }
}

/** The pane's clicks: a heading goes to that heading. */
export function wireNav(pane: HTMLElement, ed: () => HTMLElement | null) {
  pane.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-h]'); if (!b) return;
    const h = ed() ? headingsIn(ed()!)[Number(b.dataset.h)] : undefined;
    if (h) goTo(h);
  });
}

// ---------------------------------------------------------------- cross-references
/** A bookmark name Word accepts for a heading (Word's own are _Ref and digits). */
const newHid = () => `_Ref${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;

/** Asks which heading and what to show, then puts the cross-reference at the caret. False when nothing was put in. */
export async function insertXref(ed: HTMLElement, restore: () => void): Promise<boolean> {
  const heads = headingsIn(ed);
  if (!heads.length) { toast(t('There are no headings to point at yet. Pick a heading style (Heading 1, 2 or 3) for a line first.')); return false; }
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Cross-reference'), [
    { k: 'select', id: 'to', label: t('Heading'), value: '0', raw: true, options: heads.map((h, i) => [String(i), `${'  '.repeat(Number(h.tagName[1]) - 1)}${words(h).slice(0, 80)}`]) },
    { k: 'select', id: 'show', label: t('Show'), value: 'text', raw: true, options: [['text', t('The heading\'s words')], ['page', t('The page it is on')]] },
  ], t('Insert'), t('Kept up to date: when the heading or its page changes, so does the reference.'));
  if (!v) return false;
  const h = heads[Number(v.to)]; if (!h) return false;
  if (!/^_Ref\w{1,36}$/.test(h.dataset.hid ?? '')) h.dataset.hid = newHid();
  restore();
  const sel = getSelection();
  if (!sel?.rangeCount || !ed.contains(sel.anchorNode)) { toast(t('Click in the text where the reference goes.')); return false; }
  const span = document.createElement('span');
  span.dataset.xref = h.dataset.hid!; span.dataset.show = String(v.show) === 'page' ? 'page' : 'text';
  span.contentEditable = 'false';
  /* the page is known once the document is laid out (at the next save or print); until then a # stands in */
  span.textContent = span.dataset.show === 'page' ? '#' : words(h);
  const r = sel.getRangeAt(0); r.deleteContents(); r.insertNode(span);
  r.setStartAfter(span); r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
  ed.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

/** Cross-references are one piece each: typing never goes inside one. */
export const lockRefs = (ed: HTMLElement) => ed.querySelectorAll<HTMLElement>('span[data-xref]').forEach(s => { s.contentEditable = 'false'; });

/** A click on a cross-reference goes to its heading. */
export function followRef(target: EventTarget | null): boolean {
  const s = (target as HTMLElement | null)?.closest?.<HTMLElement>('span[data-xref]'); if (!s) return false;
  const ed = s.closest<HTMLElement>('.ork-frame'); if (!ed) return false;
  const h = headingsIn(ed).find(x => x.dataset.hid === s.dataset.xref);
  if (h) goTo(h); else toast(t('The heading this points at is no longer in the document.'));
  return true;
}

// ---------------------------------------------------------------- text blocks
const BLOCKS_KEY = 'pdfbrick.textBlocks';
export type TextBlock = { name: string; html: string };
const MAX_BLOCKS = 100, MAX_BLOCK = 200_000;

export function readBlocks(): TextBlock[] {
  try {
    const v = JSON.parse(localStorage.getItem(BLOCKS_KEY) || '[]');
    return Array.isArray(v) ? v.filter(b => b && typeof b.name === 'string' && typeof b.html === 'string').slice(0, MAX_BLOCKS) : [];
  } catch { return []; }
}
function writeBlocks(list: TextBlock[]): boolean {
  try { localStorage.setItem(BLOCKS_KEY, JSON.stringify(list.slice(0, MAX_BLOCKS))); return true; }
  catch { toast(t('The text block could not be kept: this computer\'s storage for PDFBrick is full.'), 'bad'); return false; }
}

/** Keeps the selected text (with its look) as a block under a name. */
export async function saveBlock(range: Range | null): Promise<void> {
  if (!range || range.collapsed) { toast(t('Select the text to keep first.')); return; }
  const box = document.createElement('div'); box.append(range.cloneContents());
  /* cross-references point into this document only: in a block they are their words */
  box.querySelectorAll('span[data-xref]').forEach(s => s.replaceWith(s.textContent ?? ''));
  const html = sanitizeHtml(box.innerHTML, true);
  if (html.length > MAX_BLOCK) { toast(t('That is too much text for one block. Select less.')); return; }
  const { askForm } = await import('../app/form');
  const first = words(box).slice(0, 40);
  const v = await askForm(t('Keep as a text block'), [{ k: 'text', id: 'name', label: t('Name'), value: first, raw: true, required: true }], t('Keep'), t('Put it in any document later from Text blocks. Kept on this computer.'));
  const name = String(v?.name ?? '').trim().slice(0, 80);
  if (!v || !name) return;
  const list = readBlocks().filter(b => b.name !== name);
  if (writeBlocks([{ name, html }, ...list])) toast(t('Kept as “{name}”.', { name }));
}

/** Puts a block at the caret. */
export function putBlock(ed: HTMLElement, b: TextBlock): boolean {
  const sel = getSelection();
  if (!sel?.rangeCount || !ed.contains(sel.anchorNode)) { toast(t('Click in the text where the block goes.')); return false; }
  document.execCommand('insertHTML', false, sanitizeHtml(b.html, true));
  ed.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

export function removeBlock(name: string) { writeBlocks(readBlocks().filter(b => b.name !== name)); }

/** The menu's items: each block, then keep the selection, then remove one. */
export function blockItems(hasSel: boolean): string {
  const list = readBlocks();
  const item = (k: string, label: string, hint: string) => `<button role="menuitem" data-k="${esc(k)}" class="logoitem"><span><b>${esc(label)}</b><span>${esc(hint)}</span></span></button>`;
  return [
    ...list.map((b, i) => item(`put:${i}`, b.name, (() => { const d = new DOMParser().parseFromString(b.html, 'text/html'); return words(d.body).slice(0, 60); })())),
    item('keep', t('Keep the selection as a block'), hasSel ? t('A name, then it is here for any document') : t('Select some text first')),
    ...(list.length ? [item('remove', t('Remove a block'), tn(list.length, '{n} block kept', '{n} blocks kept'))] : []),
  ].join('');
}

/** Asks which block to remove. */
export async function askRemoveBlock() {
  const list = readBlocks(); if (!list.length) return;
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Remove a block'), [{ k: 'select', id: 'b', label: t('Block'), value: '0', raw: true, options: list.map((b, i) => [String(i), b.name]) }], t('Remove'));
  if (!v) return;
  const b = list[Number(v.b)]; if (b) { removeBlock(b.name); toast(t('“{name}” removed.', { name: b.name })); }
}
