/* Inspect ▸ Side by side: two documents next to each other, paragraph by paragraph (a translation and its original,
   two versions of a text). The paragraphs that go together sit on the same row and scroll together; a paragraph
   with no partner shows a gap on the other side. A Write document's paragraphs can be changed right here; a PDF's
   text is shown to read (Edit changes it). */
import { state, controller, renderer, refresh } from '../app/state';
import { esc, toast } from '../app/dom';
import { drawings } from '../draw/store';
import { flowFrame } from '../office/flow';
import { sanitizeHtml } from '../text/sanitize';
import { t, tn } from '../i18n/i18n';
import { matchTwin, type TwinBlock, type TwinPair } from '../inspect/twin-match';

/** One side: its paragraphs, and for a Write document the elements they are (edited in place, then written back). */
interface Side { id: string; name: string; blocks: TwinBlock[]; els?: Element[]; /** a Write document that records tracked changes: shown to read here (Edit tracks them) */ tracked?: boolean }

let left: string | null = null, right: string | null = null, by: 'paragraph' | 'heading' = 'paragraph', together = true;
const pdfText = new WeakMap<Uint8Array, Promise<TwinBlock[]>>();
const BLOCK = 'p,h1,h2,h3,h4,h5,h6,li,table,pre,blockquote';
/** The paragraphs of a Write document: the outermost paragraphs, headings, list items and tables (a table's own
 *  paragraphs go with the table), and text sitting straight in a box; not a table of contents. */
const blocksOf = (root: ParentNode) => [...root.querySelectorAll(`${BLOCK},div`)].filter(el =>
  !el.parentElement?.closest(BLOCK) && !el.closest('[data-toc]') &&
  (el.tagName !== 'DIV' || (!el.querySelector(BLOCK) && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()))));
/* parts of a paragraph Write keeps whole: a cross-reference, a field, a footnote mark, a content control */
const LOCKED = '[data-xref],[data-field],sup[data-fn],[data-cc]';
let mounts = 0;
/** Writes the typing still waiting (the app closing, a document closing). */
let pending: (() => void) | null = null;
let hooked = false;
/** The document last changed here, for Undo outside a paragraph. */
let lastEdited: string | null = null;
/* where the panes were, kept over a showing again */
let kept: { key: string; tops: [number, number] } | null = null, keep: () => void = () => {};
const isHeading = (el: Element) => /^H[1-6]$/.test(el.tagName) || /^(heading|title)/i.test(el.getAttribute('data-style') ?? '');

async function side(id: string): Promise<Side> {
  const name = controller.get(id).name;
  const frame = flowFrame(drawings.page(id, 0));
  if (frame) {
    const tpl = document.createElement('template'); tpl.innerHTML = frame.html;
    const els = blocksOf(tpl.content);
    return { id, name, els, tracked: !!frame.flow?.track, blocks: els.map(el => ({ text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(), heading: isHeading(el) })) };
  }
  const bytes = controller.current(id).bytes;
  let job = pdfText.get(bytes);
  if (!job) {
    job = (async () => {
      const { extract } = await import('../rebuild/extract');
      const doc = await extract(renderer, bytes, { pictures: false, pageImages: false });
      return doc.pages.flatMap(p => p.blocks.flatMap(b => (b.kind === 'para' ? [{ text: b.spans.map(s => s.text).join(''), heading: b.heading > 0 }] : b.kind === 'table' ? [{ text: b.rows.map(r => r.join(' · ')).join('\n'), heading: false }] : [])))
        .filter(b => b.text.trim());
    })();
    pdfText.set(bytes, job); job.catch(() => pdfText.delete(bytes));
  }
  return { id, name, blocks: await job };
}

export async function mountTwin(body: HTMLElement, outer: () => boolean) {
  pending?.();
  if (body.querySelector('.twview')) keep(); else kept = null;
  /* a newer showing (swap, another document, By heading) wins over one still reading */
  const gen = ++mounts, still = () => outer() && gen === mounts;
  if (!hooked) {
    hooked = true;
    window.addEventListener('beforeunload', () => pending?.());
    /* closing a document with Ctrl+W: its typing is written first, so closing asks about it as usual */
    window.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') pending?.(); }, true);
  }
  const docs = controller.list();
  if (docs.length < 2) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('Side by side'))}</h1><p>${esc(t('Open two documents, such as a text and its translation, to read them paragraph by paragraph.'))}</p></div></div>`; return; }
  /* the open document on the left, another on the right (kept while both stay open) */
  if (!left || !docs.some(d => d.id === left)) left = state.activeDoc && docs.some(d => d.id === state.activeDoc) ? state.activeDoc : docs[0].id;
  if (!right || right === left || !docs.some(d => d.id === right)) right = docs.find(d => d.id !== left)!.id;
  body.innerHTML = `<p class="hint" style="padding:24px" role="status">${esc(t('Reading the documents…'))}</p>`;
  let A: Side, B: Side;
  try { [A, B] = await Promise.all([side(left), side(right)]); }
  catch (e) { if (still()) body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('The file could not be examined: {reason}', { reason: (e as Error).message }))}</p>`; return; }
  if (!still()) return;
  if (!A.blocks.length && !B.blocks.length) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('Side by side'))}</h1><p>${esc(t('Neither document has text to show. A scan needs Make searchable (OCR) first.'))}</p></div></div>`; return; }
  const pairs = matchTwin(A.blocks, B.blocks, by);
  const alone = pairs.filter(([x, y]) => x < 0 || y < 0).length;
  const pick = (which: 'l' | 'r', sel: string) => `<select data-pick="${which}" aria-label="${esc(which === 'l' ? t('Left document') : t('Right document'))}">${docs.map(d => `<option value="${esc(d.id)}"${d.id === sel ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select>`;
  body.innerHTML = `<div class="twview">
    <div class="tw-bar"><span class="tw-docs">${pick('l', left)}<button class="secondary press tw-swap" data-swap title="${esc(t('Swap sides'))}" aria-label="${esc(t('Swap sides'))}"><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h15l-4-4M20 16H5l4 4"/></svg></button>${pick('r', right)}</span>
      <span class="tw-sep" aria-hidden="true"></span>
      <label class="tw-check"><input type="checkbox" data-together${together ? ' checked' : ''}>${esc(t('Scroll together'))}</label>
      <div class="seg" role="radiogroup" aria-label="${esc(t('Match'))}"><button role="radio" aria-checked="${by === 'paragraph'}" data-by="paragraph">${esc(t('By paragraph'))}</button><button role="radio" aria-checked="${by === 'heading'}" data-by="heading">${esc(t('By heading'))}</button></div>
      <span class="grow"></span>
      ${alone ? `<span class="pp-state part">${esc(tn(alone, '{n} paragraph has no match', '{n} paragraphs have no match'))}</span>` : `<span class="pp-state ok">${esc(t('Every paragraph has a match'))}</span>`}</div>
    <div class="tw-panes">${pane(A, pairs, 0)}${pane(B, pairs, 1)}</div>
    <p class="hint tw-foot">${esc((A.els && !A.tracked) || (B.els && !B.tracked) ? t('Click a paragraph to see its match. Paragraphs of a Write document can be changed here.') : A.tracked || B.tracked ? t('Click a paragraph to see its match. A document that tracks changes is changed in Edit, where each change is recorded.') : t('Click a paragraph to see its match. To change a PDF\u2019s text, open it in Edit.'))}</p></div>`;
  wire(body, A, B, still, outer);
}

/** One column: a row for every pair, its paragraph or a gap where this side has none. */
function pane(s: Side, pairs: TwinPair[], k: 0 | 1): string {
  const rows = pairs.map((pr, r) => {
    const i = pr[k];
    if (i < 0) return `<div class="tw-b tw-gap" data-r="${r}">${esc(t('No matching paragraph here'))}</div>`;
    const lone = pr[1 - k] < 0 ? ' tw-lone' : '';
    if (s.els) {
      const el = s.els[i], shown = sanitizeHtml(el.outerHTML, true);
      /* the paragraph as it is in the document (cleaned), the person types into it: not a table, and not when cleaning
         changed what the paragraph is */
      const edit = !s.tracked && !/^(TABLE|PRE)$/.test(el.tagName) && new RegExp(`^<${el.tagName}[\\s>]`, 'i').test(shown);
      /* a list item inside its own kind of list, numbered from where it is in it */
      const list = el.tagName === 'LI' && el.parentElement?.tagName === 'OL' ? `ol start="${[...el.parentElement.children].indexOf(el) + Number(el.parentElement.getAttribute('start') ?? 1)}"` : el.tagName === 'LI' ? 'ul' : '';
      return `<div class="tw-b${lone}" data-r="${r}" data-i="${i}" dir="auto"${edit ? ' data-edit' : ''}>${list ? `<${list} class="tw-list">${shown}</${list.slice(0, 2)}>` : shown}</div>`;
    }
    const b = s.blocks[i];
    return `<div class="tw-b${lone}${b.heading ? ' tw-h' : ''}" data-r="${r}" data-i="${i}" dir="auto">${esc(b.text)}</div>`;
  }).join('');
  return `<section class="tw-pane" data-k="${k}" aria-label="${esc(s.name)}" tabindex="0"><div class="tw-page">${rows}</div></section>`;
}

/** The element of a row that takes the typing: the paragraph itself (inside its list for a list item). */
const editable = (row: HTMLElement) => (row.firstElementChild?.classList.contains('tw-list') ? row.firstElementChild.firstElementChild : row.firstElementChild) as HTMLElement | null;

function wire(body: HTMLElement, A: Side, B: Side, still: () => boolean, outer: () => boolean) {
  const view = body.querySelector<HTMLElement>('.twview')!;
  const panes = [...view.querySelectorAll<HTMLElement>('.tw-pane')];
  /* the editable paragraphs: their first element takes the typing, and reads its direction from its words */
  for (const b of view.querySelectorAll<HTMLElement>('.tw-b[data-edit]')) {
    const el = editable(b); if (!el) continue;
    el.contentEditable = 'true'; el.setAttribute('dir', 'auto'); el.spellcheck = true;
    el.querySelectorAll<HTMLElement>(LOCKED).forEach(x => { x.contentEditable = 'false'; });
  }
  view.addEventListener('keydown', e => {
    /* Undo and Redo outside a paragraph: the last change made here (the app's own would undo the PDF behind it) */
    if (!(e.target as HTMLElement).isContentEditable) {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y') && lastEdited && controller.list().some(d => d.id === lastEdited)) {
        e.preventDefault(); e.stopPropagation();
        if (k === 'y' || e.shiftKey) drawings.redo(lastEdited); else drawings.undo(lastEdited);
      }
      return;
    }
    const k = e.key.toLowerCase();
    /* undo and redo of the typing are the browser's own here (the app's would undo the whole document behind it) */
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.stopPropagation(); return; }
    /* a paragraph stays one paragraph: Enter does nothing, Shift+Enter breaks the line */
    if (k === 'enter') { e.preventDefault(); if (e.shiftKey) document.execCommand('insertLineBreak'); }
  });
  /* pasted or dropped in: the words only (no pictures fetched, no paragraphs inside the paragraph) */
  const words = (e: ClipboardEvent | DragEvent) => {
    if (!(e.target as HTMLElement).isContentEditable) return;
    const data = 'clipboardData' in e ? e.clipboardData : e.dataTransfer;
    e.preventDefault();
    document.execCommand('insertText', false, (data?.getData('text/plain') ?? '').replace(/\s*\n\s*/g, ' '));
  };
  view.addEventListener('paste', words);
  view.addEventListener('drop', words);
  view.addEventListener('change', e => {
    const el = e.target as HTMLElement;
    if (el.matches('[data-pick]')) {
      const v = (el as HTMLSelectElement).value;
      if (el.dataset.pick === 'l') { if (v === right) right = left; left = v; } else { if (v === left) left = right; right = v; }
      void mountTwin(body, outer);
    }
    if (el.matches('[data-together]')) together = (el as HTMLInputElement).checked;
  });
  view.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    if (el.closest('[data-swap]')) { [left, right] = [right, left]; void mountTwin(body, outer); return; }
    const b = el.closest<HTMLElement>('[data-by]')?.dataset.by as typeof by | undefined;
    if (b && b !== by) { by = b; void mountTwin(body, outer); return; }
    const row = el.closest<HTMLElement>('.tw-b')?.dataset.r; if (row === undefined) return;
    view.querySelectorAll('.tw-on').forEach(x => x.classList.remove('tw-on'));
    const both = [...view.querySelectorAll<HTMLElement>(`.tw-b[data-r="${row}"]`)];
    both.forEach(x => x.classList.add('tw-on'));
    /* its match brought into view on the other side */
    const from = el.closest<HTMLElement>('.tw-pane'), other = both.find(x => x.closest('.tw-pane') !== from);
    if (other && from) { const p = other.closest<HTMLElement>('.tw-pane')!; move(p, p.scrollTop + other.getBoundingClientRect().top - el.closest<HTMLElement>('.tw-b')!.getBoundingClientRect().top); }
  });
  /* scrolling one side scrolls the other to the same row, part way through it as far as this side is */
  let syncing: HTMLElement | null = null;
  /* moves a pane; its own scroll event that follows is not passed back (only when it really moved) */
  function move(o: HTMLElement, want: number) {
    const was = o.scrollTop; o.scrollTop = want;
    if (o.scrollTop !== was) syncing = o;
  }
  const rowsOf = panes.map(p => [...p.querySelectorAll<HTMLElement>('.tw-b')]);
  /* each pair of rows as tall as the taller of the two, so rows stay level as the panes scroll */
  const level = (only?: number) => {
    const rows = only === undefined ? rowsOf[0].map((_, r) => r) : [only];
    /* all cleared, then all measured, then all set: one layout, not one a row */
    for (const r of rows) for (const side of rowsOf) if (side[r]) side[r].style.minHeight = '';
    const h = rows.map(r => Math.max(rowsOf[0][r]?.offsetHeight ?? 0, rowsOf[1][r]?.offsetHeight ?? 0));
    rows.forEach((r, i) => { for (const side of rowsOf) if (side[r]) side[r].style.minHeight = `${h[i]}px`; });
  };
  level();
  const sized = new ResizeObserver(() => { if (!view.isConnected) { sized.disconnect(); return; } level(); });
  panes.forEach(p => sized.observe(p));
  view.addEventListener('input', e => { const r = (e.target as HTMLElement).closest<HTMLElement>('.tw-b')?.dataset.r; if (r !== undefined) level(Number(r)); });
  /* shown again (a change made elsewhere): back where the person was */
  if (kept && kept.key === `${A.id}|${B.id}|${by}`) { panes[0].scrollTop = kept.tops[0]; panes[1].scrollTop = kept.tops[1]; }
  keep = () => { kept = { key: `${A.id}|${B.id}|${by}`, tops: [panes[0].scrollTop, panes[1].scrollTop] }; };
  for (const [k, p] of panes.entries()) p.addEventListener('scroll', () => {
    if (syncing === p) { syncing = null; return; }
    if (!together) return;
    const o = panes[1 - k], rows = rowsOf[k];
    /* the first row still showing at the top, found by halving (rows sit in order down the pane) */
    let lo = 0, hi = rows.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid].offsetTop + rows[mid].offsetHeight > p.scrollTop) hi = mid; else lo = mid + 1; }
    const at = rows[lo]; if (!at) return;
    const part = Math.min(1, Math.max(0, (p.scrollTop - at.offsetTop) / Math.max(1, at.offsetHeight)));
    const mate = rowsOf[1 - k][lo]; if (!mate) return;
    /* at the end of one, the other at its end too */
    const want = p.scrollTop + p.clientHeight >= p.scrollHeight - 1 ? o.scrollHeight : mate.offsetTop + part * mate.offsetHeight;
    if (Math.abs(o.scrollTop - want) > 1) move(o, want);
  }, { passive: true });
  /* typing into a Write document's paragraph: written back a moment after the last key (one undo step a pause). The
     document as it is then is read again, so a change made elsewhere meanwhile (undo, Replace) is kept; if the
     paragraph is no longer the one shown, nothing is written and the view is shown again. */
  const timers = new Map<string, { id: number; run: () => void }>();
  const flush = () => { for (const [, w] of timers) { clearTimeout(w.id); w.run(); } timers.clear(); };
  let writing = false;
  const ours = new Map<string, number>([[A.id, drawings.version(A.id)], [B.id, drawings.version(B.id)]]);
  view.addEventListener('input', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.tw-b[data-edit]'); if (!el) return;
    const s = el.closest<HTMLElement>('.tw-pane')!.dataset.k === '0' ? A : B; if (!s.els) return;
    const i = Number(el.dataset.i), key = `${s.id}:${i}`;
    clearTimeout(timers.get(key)?.id);
    const run = () => {
      const typed = editable(el);
      if (!typed || !controller.list().some(d => d.id === s.id)) return;
      const frame = flowFrame(drawings.page(s.id, 0)); if (!frame) return;
      const tpl = document.createElement('template'); tpl.innerHTML = frame.html;
      const now = blocksOf(tpl.content)[i];
      if (!now || (now.textContent ?? '').replace(/\s+/g, ' ').trim() !== s.blocks[i].text) { toast(t('The document changed in the meantime, so it is shown again. Type the change once more.')); if (still()) void mountTwin(body, outer); return; }
      const html = sanitizeHtml(typed.innerHTML, true);
      if (html === now.innerHTML) return;
      now.innerHTML = html;
      s.blocks[i].text = (now.textContent ?? '').replace(/\s+/g, ' ').trim();
      const all = tpl.innerHTML;
      writing = true;
      try { drawings.change(s.id, 0, p => { const f = flowFrame(p); if (f) f.html = all; }); } finally { writing = false; }
      ours.set(s.id, drawings.version(s.id));
      lastEdited = s.id;
      refresh('chrome', 'status');
    };
    timers.set(key, { id: window.setTimeout(() => { timers.delete(key); run(); }, 600), run });
  });
  /* leaving the paragraph (another tab, another workspace): whatever is waiting is written now */
  view.addEventListener('focusout', flush);
  pending = flush;
  /* a change made elsewhere (undo, Replace) shows here too, once nobody is typing here */
  const off = drawings.on(() => {
    if (!view.isConnected) { off(); if (pending === flush) pending = null; return; }
    if (writing) return;
    const elsewhere = [A.id, B.id].some(id => controller.list().some(d => d.id === id) && drawings.version(id) !== ours.get(id));
    if (elsewhere && !timers.size && !view.contains(document.activeElement)) { off(); void mountTwin(body, outer); }
  });
}
