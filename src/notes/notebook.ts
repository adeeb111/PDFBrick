// BrickNote: notebooks for everyday notes. A notebook has sections, a section has pages; a page is rich text (headings,
// lists, checklists, tables, pictures) with ink drawn over it and files kept with it. Everything is kept on this
// computer as it is typed (store.ts), and moves as one .bricknote file. A page can go on to Write, and a file kept on
// a page opens in PDFBrick to edit.
import { linkedHtml, renamed, unlinked, wireLinks } from './links';
import { plainPath } from '../core/paths';
import { esc, toast, pickWith } from '../app/dom';
import { followSpelling } from '../app/spelling';
import { backCrumb, barEnd } from '../app/nav';
import { speaking } from '../i18n/relabel';
import { addSheetTab, frontSheet, parkSheet, showTabOf } from '../app/sheet-tabs';
import { icons as I } from '../ui/icons';
import { sanitizeHtml } from '../text/sanitize';
import { step, undoKeys } from '../text/undo-steps';
import { liftLists } from '../text/word';
import { onWhite, photoCanvas, seenThrough } from '../core/photo';
import { photoKind } from '../formats/photo-kind';
import { PHOTO_ACCEPT } from '../formats/registry';
import type { Host } from './askpanel';
import { putDraft, dropDraft, takeDrafts } from './draft';
import type { Brick } from '../draw/bricks';
import { t, tn, plain, locale } from '../i18n/i18n';
import { idbBackend, newNotebook, newPage, newSection, packNotebook, unpackNotebook, searchNotebook, filesOf, uid, LIMITS, type Backend, type Notebook, type NSection, type NPage, type NInk } from './store';

let el: HTMLElement | null = null;
let inkOnResize = false;
let be: Backend | null = null;
let books: Notebook[] = [];
let nb: Notebook, sec: NSection, page: NPage;
let saveTimer = 0, pen: 'off' | 'pen' | 'erase' = 'off', inkColor = '#1F2937';

const ic = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const Q = <T extends HTMLElement>(s: string) => el!.querySelector<T>(s)!;
const size = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const when = (at: number) => new Date(at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
const pageName = (p: NPage) => p.title.trim() || (p.html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|\s+/g, ' ').trim().slice(0, 60)) || t('Untitled page');

/** For tests: where notebooks are kept. */
export function useBackend(b: Backend) { be = b; }

/** Opens BrickNote with the notebook last worked on (a first notebook is made when there is none). Two opens at once
 *  (a double-click) are one. */
let opening: Promise<void> | null = null;
export function openNotes(id?: string): Promise<void> {
  if (opening) return opening.then(() => (id && el ? openNotes(id) : undefined));
  opening = openNow(id).finally(() => { opening = null; });
  return opening;
}
/** The notebook asked for is not there any more (deleted in another window): said, as another one opens. */
const gone = () => toast(t('That notebook is no longer here, so another one is shown.'), 'bad');
async function openNow(id?: string): Promise<void> {
  if (el) showTabOf(el);
  if (el) { if (id && id !== nb.id) { flush(); const b = books.find(x => x.id === id); if (!b) gone(); else { nb = b; sec = nb.sections[0]; page = sec.pages[0]; fillBooks(); show(); askFollows(); } } Q<HTMLElement>('.nb-ed').focus(); return; }
  be ??= idbBackend();
  /* (what was typed before Notes closed is written first, or it would be read as it was before) */
  await keeping;
  try { books = await be.books(); for (const b of books) nowKept(b); } catch { toast(t('Notes could not be read on this computer (its storage for PDFBrick is not available).'), 'bad'); return; }
  /* what was typed just before the window closed last time, if it had not been written */
  for (const b of takeDrafts(books)) await be.putBook(b).then(() => { nowKept(b); dropDraft(b.id); }, () => undefined);
  books.sort((a, b) => b.at - a.at);
  if (!books.length) { const first = newNotebook(t('My notebook'), t('Notes')); books = [first]; await be.putBook(first); nowKept(first); }
  if (id && !books.some(b => b.id === id)) gone();
  nb = books.find(b => b.id === id) ?? books[0]; sec = nb.sections[0]; page = sec.pages[0];
  el = document.createElement('div');
  followSpelling(); el.className = 'noteapp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Notes'));
  speaking(el, () => `<header class="sbar">
      ${backCrumb(t('Notes'))}
      <button class="iconbtn press" data-a="close" aria-label="${esc(t('Close Notes'))}" title="${esc(t('Close (Esc)'))}" hidden>${I.close}</button>
      <select class="nb-pick" aria-label="${esc(t('Notebook'))}"></select>
      <button class="iconbtn press" data-a="bookmenu" aria-haspopup="menu" aria-label="${esc(t('Notebook menu'))}" title="${esc(t('New, rename, save as a file, open a file'))}">${ic('<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>')}</button>
      <div class="spacer"></div>
      <label class="nb-find">${I.search}<input type="search" data-f="find" placeholder="${esc(t('Search this notebook'))}" aria-label="${esc(t('Search this notebook'))}"></label>
      <span class="nb-saved" aria-live="polite"></span>
      <button class="secondary press nb-askbtn" data-a="ask" aria-pressed="false" title="${esc(t('Ask this notebook, and its sources'))}">${ic('<path d="M4 5h16v11H9l-5 4z"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5"/>')}<span>${esc(t('Ask'))}</span></button>
      <button class="secondary press" data-a="write" title="${esc(t('Open this page as a Write document, to save it as Word or PDF'))}">${esc(t('To Write'))}</button>
      <button class="secondary press" data-a="send" aria-haspopup="menu" aria-expanded="false">${esc(t('Send to…'))}</button>${barEnd()}
    </header>
    <div class="nb-body">
      <aside class="nb-side">
        <section><h3>${esc(t('Sections'))}</h3><ol class="nb-list" data-list="sections"></ol><button class="lnk dn-add" data-a="addsec">+ ${esc(t('Section'))}</button></section>
        <section><h3 data-h="pages">${esc(t('Pages'))}</h3><ol class="nb-list" data-list="pages"></ol><button class="lnk dn-add" data-a="addpage">+ ${esc(t('Page'))}</button></section>
      </aside>
      <main class="nb-main">
        <div class="nb-tabs wtabs" role="tablist" aria-label="${esc(t('Ribbon'))}">${([['home', t('Home')], ['insert', t('Insert')], ['draw', t('Draw')], ['make', t('Make')]] as const).map(([k, l]) => `<button role="tab" class="wtab" data-tab="${k}" aria-selected="${k === 'home'}" tabindex="${k === 'home' ? 0 : -1}">${esc(l)}</button>`).join('')}</div>
        <div class="nb-tools" role="toolbar" aria-label="${esc(t('Formatting'))}">
          <div class="nb-panel" data-panel="home"><div class="nb-g"><button class="rb press" data-x="h1" title="${esc(t('Heading 1'))}"><b>H1</b></button><button class="rb press" data-x="h2" title="${esc(t('Heading 2'))}"><b>H2</b></button><button class="rb press" data-x="h3" title="${esc(t('Heading 3'))}"><b>H3</b></button><button class="rb press" data-x="p" title="${esc(t('Normal text'))}">¶</button><button class="rb press" data-x="quote" title="${esc(t('Quote'))}">${ic('<path d="M7 7h4v4c0 3-2 5-4 6M14 7h4v4c0 3-2 5-4 6"/>')}</button></div><span class="nb-sep"></span><div class="nb-g"><button class="rb press" data-x="bold" title="${esc(t('Bold (Ctrl+B)'))}"><b>B</b></button><button class="rb press" data-x="italic" title="${esc(t('Italic (Ctrl+I)'))}"><i>I</i></button><button class="rb press" data-x="underline" title="${esc(t('Underline (Ctrl+U)'))}"><u>U</u></button><button class="rb press" data-x="strike" title="${esc(t('Strikethrough'))}"><s>ab</s></button>${['#16181D', '#C2352B', '#2F6FDE', '#1F7A4D'].map(c => `<button class="rb press" data-fc="${c}" title="${esc(t('Font colour'))}"><b style="color:${c};${c === '#16181D' ? 'background:#FFF;' : '' /* (seen on the dark theme's bar too) */}border-bottom:3px solid ${c};line-height:1;padding:0 1px">A</b></button>`).join('')}<button class="rb press" data-x="hilite" title="${esc(t('Text highlight colour'))}">${ic('<path d="m9 15 6-6 3 3-6 6H9z"/><path d="M4 21h16" stroke="#E5C000" stroke-width="3"/>')}</button><button class="rb press" data-x="clear" title="${esc(t('Clear all formatting'))}">${ic('<path d="M6 5h12M12 5l-3 14M15 13l5 5M20 13l-5 5"/>')}</button></div><span class="nb-sep"></span><div class="nb-g"><button class="rb press" data-x="bullets" title="${esc(t('Bullets'))}">${ic('<circle cx="5" cy="7" r="1.2" fill="currentColor"/><circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="5" cy="17" r="1.2" fill="currentColor"/><path d="M9 7h11M9 12h11M9 17h11"/>')}</button><button class="rb press" data-x="numbers" title="${esc(t('Numbering'))}">${ic('<path d="M4 5h1.5v4M4 9h3M9 7h11M9 12h11M9 17h11M4 14h3l-3 4h3"/>')}</button><button class="rb press" data-x="check" title="${esc(t('Checklist: click a box to tick it'))}">${ic('<rect x="3" y="4" width="6" height="6" rx="1"/><path d="m4.5 7 1.2 1.2L8 5.8M12 7h9M3 14h6v6H3zM12 17h9"/>')}</button><button class="rb press" data-x="outdent" title="${esc(t('Decrease indent'))}">${ic('<path d="M4 6h16M10 10h10M10 14h10M4 18h16M7 9l-3 3 3 3"/>')}</button><button class="rb press" data-x="indent" title="${esc(t('Increase indent'))}">${ic('<path d="M4 6h16M10 10h10M10 14h10M4 18h16M4 9l3 3-3 3"/>')}</button><button class="rb press" data-x="left" title="${esc(t('Align left (Ctrl+L)'))}">${ic('<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>')}</button><button class="rb press" data-x="center" title="${esc(t('Center (Ctrl+E)'))}">${ic('<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>')}</button><button class="rb press" data-x="right" title="${esc(t('Align right (Ctrl+R)'))}">${ic('<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>')}</button></div></div>
          <div class="nb-panel" data-panel="insert" hidden><div class="nb-g"><button class="rb press" data-x="table" title="${esc(t('Table'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 10h18M3 14.5h18M9 5v14M15 5v14"/>')}</button><button class="rb press" data-x="picture" title="${esc(t('Picture'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>')}</button><button class="rb press" data-x="own" aria-haspopup="dialog" aria-expanded="false" title="${esc(t('Your saved signatures, logos, banners and other drawings'))}">${ic('<path d="M4 17c3-6 5-9 7-9s-1 8 1 8 3-4 5-4 1 3 3 3"/><path d="M4 21h16"/>')}<span>${esc(t('Your drawings'))}</span></button><button class="rb press" data-x="attach" title="${esc(t('Keep a file with this page (PDF, Word, Excel, PowerPoint or any other)'))}">${ic('<path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7"/>')}</button><button class="rb press" data-x="link" title="${esc(t('Link'))}">${ic('<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>')}</button><button class="rb press" data-x="date" title="${esc(t("Today's date"))}">${ic('<rect x="4" y="5" width="16" height="15" rx="1.5"/><path d="M4 10h16M8 3v4M16 3v4"/>')}</button><button class="rb press" data-x="code" title="${esc(t('Code block: keeps its spacing'))}">${ic('<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>')}</button></div></div>
          <div class="nb-panel" data-panel="draw" hidden><div class="nb-g"><button class="rb press" data-x="pen" aria-pressed="false" title="${esc(t('Draw on the page'))}">${ic('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}</button><button class="rb press" data-x="erase" aria-pressed="false" title="${esc(t('Rub out a line you drew: click it'))}">${ic('<path d="m7 21-4-4 10-10 7 7-7 7zM14 21h7"/>')}</button>${['#1F2937', '#2F6FDE', '#C2352B', '#1F7A4D', '#D97706'].map(c => `<button class="rb press nb-ink-c" data-ink="${c}" aria-pressed="${c === inkColor}" title="${esc(t('Pen colour'))}"><i style="background:${c}"></i></button>`).join('')}</div></div>
          <div class="nb-panel" data-panel="make" hidden><div class="nb-g"><button class="rb press" data-x="mk:table" title="${esc(t('The selected lines as a table: cells split at tabs or commas'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 10h18M3 15h18M10 5v14"/>')}<span>${esc(t('To table'))}</span></button><button class="rb press" data-x="mk:chart" title="${esc(t('The table the cursor is in as a chart: its first column the names, the others the numbers'))}">${ic('<path d="M4 20V4M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>')}<span>${esc(t('To chart'))}</span></button><button class="rb press" data-x="mk:deck" title="${esc(t('A deck from this page: a slide for each heading, with the text under it'))}">${ic('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/>')}<span>${esc(t('Deck'))}</span></button><button class="rb press" data-x="mk:write" title="${esc(t('Open this page as a Write document, to save it as Word or PDF'))}">${ic('<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7"/>')}<span>${esc(t('To Write'))}</span></button></div></div>
        </div>
        <div class="nb-scroll">
          <div class="nb-paper">
            <input class="nb-title" data-f="title" maxlength="${LIMITS.name}" placeholder="${esc(t('Title'))}" aria-label="${esc(t('Page title'))}" dir="auto">
            <div class="nb-meta"></div>
            <div class="nb-stale" role="status" hidden></div>
            <div class="nb-files"></div>
            <div class="nb-ed" contenteditable="true" spellcheck="true" dir="auto" aria-label="${esc(t('Page'))}"></div>
            <nav class="nb-linked" aria-label="${esc(t('What links here'))}" hidden></nav>
            <svg class="nb-ink" aria-hidden="true"></svg>
          </div>
        </div>
      </main>
    </div>`, () => { flush(); el!.setAttribute('aria-label', t('Notes')); fillBooks(); show(); return Q<HTMLElement>('.nb-ed'); });
  document.body.append(el);
  /* a tab beside the open files; what was typed is kept, and Ask about this notebook closes, when another comes to the front */
  addSheetTab(el, () => nb.name, () => false, '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v18M12 8h4M12 12h4"/>', '.nb-ed');
  el.addEventListener('pb-park', () => { flush(); void toggleAsk(false); });
  /* the rest of the window is out of reach while Notes covers it (the keyboard stays in Notes); in a tab, layers.ts sees to it */
  if (!el.classList.contains('tabbed')) for (const c of [...document.body.children]) if (c !== el && !(c as HTMLElement).inert && !c.matches('.toast, .toasts, dialog, .dialog-wrap')) { (c as HTMLElement).inert = true; madeInert.push(c as HTMLElement); }
  wire();
  fillBooks(); show();
  Q<HTMLElement>('.nb-ed').focus();
}

const madeInert: HTMLElement[] = [];
/* typing not kept yet is kept when the window is hidden, reloaded or closed */
if (typeof addEventListener === 'function') {
  /* (the window may close before the notebook is written: the page goes where writing is at once too) */
  const last = () => { if (saveTimer) { flush(); putDraft(nb, page); } };
  addEventListener('pagehide', last);
  addEventListener('beforeunload', last);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') last(); });
}
/** Out of the way for a file opened over it: behind its tab, or closed where there are no tabs (what was typed is kept). */
export function closeNotes() { if (!el?.classList.contains('tabbed')) close(); else if (frontSheet()?.el === el) parkSheet(); }
function close() {
  if (!el) return;
  flush();
  void Promise.all([import('../agent/chat-ui'), import('./askpanel')]).then(([C, A]) => { if (el) return; C.closeChat({ book: true }); A.freeAsk(); });
  el.remove(); el = null;
  for (const c of madeInert.splice(0)) c.inert = false;
  /* the start screen's Notes row shows the notebooks as they are now */
  const row = document.querySelector<HTMLElement>('.cnotes'); if (row) void notesRow(row);
}

// ---------------------------------------------------------------- keeping
/** Keeps the page as typed, a moment after the typing stops. */
function soon() { window.clearTimeout(saveTimer); saveTimer = window.setTimeout(flush, 600); Q<HTMLElement>('.nb-saved').textContent = ''; }
function flush() {
  if (!el || !be) return;
  window.clearTimeout(saveTimer); saveTimer = 0;
  const ed = Q<HTMLElement>('.nb-ed'), title = Q<HTMLInputElement>('.nb-title').value;
  const html = sanitizeHtml(ed.innerHTML, true);
  /* (a page only looked at is no change, though the browser writes its text back a little differently) */
  if ((html !== page.html && html !== shownHtml) || title !== page.title) { shownHtml = html; const named = title !== page.title; if (named) renamed(nb, page.id, page.title, title); page.html = html; page.title = title; page.at = Date.now(); if (named && !Q<HTMLInputElement>('[data-f="find"]').value) fillLists(); }
  void keep();
}
/** The notebooks as they were last read or kept here (`at`, and their words): one that is the same is not written again,
 *  and one another window has kept since is not written over. */
const asKept = new Map<string, { at: number; text: string }>();
const textOf = (b: Notebook) => JSON.stringify({ ...b, at: 0 });
const nowKept = (b: Notebook, text = textOf(b)) => { asKept.set(b.id, { at: b.at, text }); };
let keeping: Promise<void> = Promise.resolve();
/** Files taken out of a notebook, by its id: they go once the notebook is kept without them, never before. */
const goneFiles = new Map<string, Set<string>>();
function dropFiles(b: Notebook, ids: string[]) { if (!ids.length) return; const s = goneFiles.get(b.id) ?? new Set<string>(); ids.forEach(i => s.add(i)); goneFiles.set(b.id, s); }
/** (one that could not be deleted is tried again at the next keeping) */
async function clearGone(b: Notebook) {
  const s = goneFiles.get(b.id); if (!s) return;
  const named = new Set(filesOf(b).map(f => f.id));
  for (const id of [...s]) { if (named.has(id)) continue; try { await be!.delFile(id); s.delete(id); } catch { /* next time */ } }
  if (!s.size) goneFiles.delete(b.id);
}
/** One at a time, in the order they were asked for. */
function keep(): Promise<void> { const b = nb; return keeping = keeping.then(() => keepBook(b)); }
async function keepBook(b: Notebook) {
  const s = el?.querySelector<HTMLElement>('.nb-saved'), was = asKept.get(b.id), text = textOf(b);
  if (was?.text === text) { dropDraft(b.id); await clearGone(b); return; }
  /* (always later than the one before, so a save by another window is told apart) */
  const at = Math.max(Date.now(), (was?.at ?? 0) + 1), kept = { ...b, at };
  try {
    if (!(await be!.putBook(kept, was?.at))) { await apart(b); return; }
    b.at = at; asKept.set(b.id, { at, text }); dropDraft(b.id);
    await clearGone(JSON.parse(text) as Notebook);
    if (s) s.textContent = t('Kept on this computer');
  } catch { if (s) s.textContent = ''; toast(t('The note could not be kept: this computer\'s storage for PDFBrick is full.'), 'bad'); }
}
/** Another window kept this notebook after it was read here: both stay, the one here as a notebook of its own, with its
 *  own copies of the files (deleting one never takes the other's). */
async function apart(b: Notebook) {
  const old = b.id, name = b.name, theirs = await be!.book(old);
  /* (the files taken out here are still in theirs) */
  goneFiles.delete(old);
  for (const f of filesOf(b)) {
    const bytes = await be!.file(f.id); if (!bytes) continue;
    const id = uid('nf'); await be!.putFile(id, bytes);
    for (const p of b.sections.flatMap(x => x.pages)) for (const g of p.files ?? []) if (g.id === f.id) g.id = id;
    for (const g of b.sources ?? []) if (g.fileId === f.id) g.fileId = id;
  }
  b.id = uid('nb'); b.name = plain(t('{name} (changed in this window)', { name })).slice(0, LIMITS.name);
  b.at = Date.now(); const text = textOf(b);
  await be!.putBook({ ...b }); asKept.set(b.id, { at: b.at, text }); dropDraft(old);
  if (theirs) { nowKept(theirs); if (!books.some(x => x.id === old)) books.push(theirs); } else asKept.delete(old);
  if (el) { fillBooks(); if (b === nb) fillFiles(); }
  toast(t('{name} was also changed in another window. Both are kept: yours is now {copy}.', { name, copy: b.name }), 'bad');
}

// ---------------------------------------------------------------- showing
function fillBooks() {
  Q<HTMLSelectElement>('.nb-pick').innerHTML = books.map(b => `<option value="${esc(b.id)}"${b === nb ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
}
function fillLists() {
  const q = Q<HTMLInputElement>('[data-f="find"]').value.trim();
  Q<HTMLElement>('[data-list="sections"]').innerHTML = nb.sections.map(s => `<li><button data-sec="${esc(s.id)}"${s === sec ? ' aria-current="true"' : ''} title="${esc(t('Double-click to rename'))}">${esc(s.name)}</button>${s === sec && nb.sections.length > 1 ? `<button class="nb-del" data-a="delsec" aria-label="${esc(t('Delete section'))}">${I.trash}</button>` : ''}</li>`).join('');
  const pagesH = Q<HTMLElement>('[data-h="pages"]');
  if (q) {
    const all = searchNotebook(nb, q, Infinity), found = all.slice(0, 100);
    pagesH.textContent = tn(all.length, '{n} page found', '{n} pages found');
    Q<HTMLElement>('[data-list="pages"]').innerHTML = found.map(f => `<li><button data-page="${esc(f.page.id)}" data-insec="${esc(f.section.id)}"${f.page === page ? ' aria-current="true"' : ''}><b>${esc(pageName(f.page))}</b><small>${esc(f.section.name)} · ${esc(f.snippet)}</small></button></li>`).join('') || `<li class="nb-none">${esc(t('Nothing found.'))}</li>`;
    if (all.length > found.length) Q<HTMLElement>('[data-list="pages"]').insertAdjacentHTML('beforeend', `<li class="nb-none">${esc(t('The first {n} are shown. Add a word to find fewer.', { n: found.length }))}</li>`);
    return;
  }
  pagesH.textContent = t('Pages');
  Q<HTMLElement>('[data-list="pages"]').innerHTML = sec.pages.map(p => `<li><button data-page="${esc(p.id)}"${p === page ? ' aria-current="true"' : ''}><b>${esc(pageName(p))}</b><small>${esc(when(p.at))}</small></button>${p === page && sec.pages.length > 1 ? `<button class="nb-del" data-a="delpage" aria-label="${esc(t('Delete page'))}">${I.trash}</button>` : ''}</li>`).join('');
}
let shownHtml = '';
function show() {
  const ed = Q<HTMLElement>('.nb-ed');
  ed.innerHTML = page.html; shownHtml = sanitizeHtml(ed.innerHTML, true);
  Q<HTMLInputElement>('.nb-title').value = page.title;
  Q<HTMLElement>('.nb-meta').textContent = when(page.at);
  fillFiles(); drawInk(); fillLists(); void drawStale(); drawLinked();
}
/** Under the page: the pages that link to it. */
function drawLinked() { const box = Q<HTMLElement>('.nb-linked'); box.innerHTML = linkedHtml(nb, page.id); box.hidden = !box.innerHTML; }
function goTo(id: string) { flush(); for (const s of nb.sections) { const p = s.pages.find(x => x.id === id); if (p) { sec = s; page = p; show(); Q<HTMLElement>('.nb-scroll').scrollTop = 0; /* (what was clicked under the page is gone with it) */ if (!el!.contains(document.activeElement)) Q<HTMLElement>('.nb-ed').focus({ preventScroll: true }); return; } } toast(t('That page is no longer in this notebook.'), 'bad'); }

// ---------------------------------------------------------------- answers whose sources changed
/** Versions of this notebook's own pages, for the records of answers saved in it (core/madefrom.ts). */
const noteLookup = async (key: string) => { if (!key.startsWith('note:')) return undefined; const id = key.slice(5); for (const s of nb.sections) { const p = s.pages.find(x => x.id === id); if (p) return String(p.at); } return null; };
/** Above the page: the answers saved in it whose sources changed or are gone since (each can be asked again, or marked
 *  checked). */
async function drawStale() {
  const box = el?.querySelector<HTMLElement>('.nb-stale'), me = page;
  if (!box) return;
  if (!me.made?.length) { box.hidden = true; box.innerHTML = ''; return; }
  const { staleness } = await import('../core/madefrom');
  const found = (await Promise.all(me.made.map(async (m, i) => ({ m, i, s: await staleness(m, noteLookup) })))).filter(x => x.s.changed.length || x.s.gone.length);
  if (page !== me || !el) return;
  box.hidden = !found.length;
  box.innerHTML = found.map(({ m, i, s }) => `<div class="nb-staleone">${ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>')}<span><b>${esc(t('A saved answer may be out of date'))}</b> <small>“${esc(m.q)}”</small><br><small>${esc([
      s.changed.length ? t('Changed since: {names}', { names: s.changed.map(o => o.name).slice(0, 4).join(', ') }) : '',
      s.gone.length ? t('Gone: {names}', { names: s.gone.map(o => o.name).slice(0, 4).join(', ') }) : ''].filter(Boolean).join(' · '))}</small></span>
    <button class="secondary press" data-stale="ask" data-i="${i}">${esc(t('Ask again'))}</button><button class="lnk" data-stale="ok" data-i="${i}">${esc(t('Mark checked'))}</button></div>`).join('');
}
async function onStale(b: HTMLElement) {
  const i = Number(b.dataset.i), m = page.made?.[i]; if (!m) return;
  if (b.dataset.stale === 'ok') {
    const { checkedNow } = await import('../core/madefrom');
    page.made![i] = { ...(await checkedNow(m, noteLookup)), q: m.q };
    await keep(); void drawStale(); return;
  }
  await toggleAsk(true, m.q);
}
function fillFiles() {
  const fs = page.files ?? [];
  Q<HTMLElement>('.nb-files').innerHTML = fs.map(f => `<button class="nb-file press" data-file="${esc(f.id)}" aria-haspopup="menu" title="${esc(t('Open, save a copy or remove'))}">${ic('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>')}<span>${esc(f.name)}</span><small>${esc(size(f.size))}</small></button>`).join('');
}

// ---------------------------------------------------------------- ink
/** The ink layer made the size of the paper, which grows as the page is written: all typing and a resize need (the
 *  strokes are drawn again only when they change). */
function sizeInk() {
  const paper = Q<HTMLElement>('.nb-paper'), svg = Q<HTMLElement>('.nb-ink');
  svg.setAttribute('width', String(paper.scrollWidth)); svg.setAttribute('height', String(paper.scrollHeight));
}
function drawInk() {
  sizeInk();
  const paper = Q<HTMLElement>('.nb-paper'), svg = Q<HTMLElement>('.nb-ink') as unknown as SVGSVGElement;
  svg.innerHTML = (page.ink ?? []).map((k, i) => `<path data-k="${i}" d="${esc(k.d)}" stroke="${esc(k.c)}" stroke-width="${k.w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  paper.classList.toggle('inking', pen !== 'off');
}
function wireInk() {
  const svg = Q<HTMLElement>('.nb-ink') as unknown as SVGSVGElement, paper = Q<HTMLElement>('.nb-paper');
  let pts: string[] = [], live: SVGPathElement | null = null;
  const at = (e: PointerEvent) => { const r = paper.getBoundingClientRect(); return `${(e.clientX - r.left).toFixed(1)} ${(e.clientY - r.top).toFixed(1)}`; };
  svg.addEventListener('pointerdown', e => {
    if (pen === 'erase') {
      const k = (e.target as Element).closest?.('path')?.getAttribute('data-k');
      if (k !== null && k !== undefined && page.ink) { page.ink.splice(Number(k), 1); if (!page.ink.length) delete page.ink; drawInk(); page.at = Date.now(); void keep(); }
      return;
    }
    if (pen !== 'pen') return;
    svg.setPointerCapture(e.pointerId);
    pts = [`M${at(e)}`];
    live = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    Object.entries({ stroke: inkColor, 'stroke-width': '2', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }).forEach(([a, v]) => live!.setAttribute(a, v));
    svg.append(live);
  });
  /* a stroke is kept when the pen lifts; a page that is full says so, instead of losing it quietly */
  const put = () => {
    if (pts.length < 2) return;
    if ((page.ink?.length ?? 0) >= LIMITS.ink || (page.ink ?? []).reduce((n, k) => n + k.d.length, 0) > LIMITS.inkChars) { toast(t('This page holds as much ink as a page can. Go on with a new page.'), 'bad'); return; }
    (page.ink ??= []).push({ d: pts.join(' '), c: inkColor, w: 2 } satisfies NInk); page.at = Date.now(); void keep();
  };
  svg.addEventListener('pointermove', e => {
    if (!live) return;
    pts.push(`L${at(e)}`); live.setAttribute('d', pts.join(' '));
    /* (a very long line goes on as another stroke from where it is) */
    if (pts.length >= 4000) { put(); pts = [`M${at(e)}`]; live = live.parentNode!.insertBefore(live.cloneNode() as SVGPathElement, live.nextSibling); live.setAttribute('d', pts[0]); }
  });
  const end = () => {
    if (!live) return;
    put();
    live = null; pts = []; drawInk();
  };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
}

// ---------------------------------------------------------------- what the buttons do
function setPen(p: typeof pen) {
  pen = pen === p ? 'off' : p;
  Q<HTMLElement>('[data-x="pen"]').setAttribute('aria-pressed', String(pen === 'pen'));
  Q<HTMLElement>('[data-x="erase"]').setAttribute('aria-pressed', String(pen === 'erase'));
  drawInk();
}

/** The ribbon's tab on screen: Home, Insert, Draw or Make. */
function showTab(k: string) {
  el!.querySelectorAll<HTMLElement>('.nb-tabs [data-tab]').forEach(b => { const on = b.dataset.tab === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  el!.querySelectorAll<HTMLElement>('.nb-panel').forEach(p => { p.hidden = p.dataset.panel !== k; });
}

/** The blocks (paragraphs, list items, headings) the selection is in, inside the page. */
function selectedBlocks(ed: HTMLElement): HTMLElement[] {
  const s = getSelection(); if (!s?.rangeCount) return [];
  const r = s.getRangeAt(0); if (!ed.contains(r.commonAncestorContainer)) return [];
  const isBlock = (e: Element) => /^(P|H1|H2|H3|DIV|LI|BLOCKQUOTE|PRE)$/.test(e.tagName) && e !== ed && !e.closest('table');
  const out: HTMLElement[] = [];
  ed.querySelectorAll<HTMLElement>('p, h1, h2, h3, div, li, blockquote, pre').forEach(e => { if (isBlock(e) && r.intersectsNode(e) && ![...e.children].some(isBlock)) out.push(e); });
  /* (a selection ending at the very start of a line leaves that line out) */
  if (!r.collapsed && out.length > 1) { try { const q = document.createRange(); q.setStart(out[out.length - 1], 0); q.setEnd(r.endContainer, r.endOffset); if (!q.toString()) out.pop(); } catch { /* the end is before it */ } }
  /* (lines typed straight into the page, with no paragraph round them) */
  if (!out.length) { const n = r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer as HTMLElement; const b = n?.closest<HTMLElement>('p, h1, h2, h3, div, li'); if (b && b !== ed && ed.contains(b)) out.push(b); }
  return out;
}

async function format(x: string) {
  const ed = Q<HTMLElement>('.nb-ed');
  if (x === 'pen' || x === 'erase') { setPen(x); return; }
  if (x === 'attach') { await attach(); return; }
  if (x === 'mk:write') { await toWrite(); return; }
  if (x === 'mk:deck') {
    flush();
    const M = await import('../text/make'), head = page.title.trim() ? `<h1>${esc(page.title.trim())}</h1>` : '';
    const pages = M.deckFromHtml(head + page.html), stays = !!(page.ink?.length || page.files?.length);
    if (!pages.length) { toast(t('Give the page headings first: each heading becomes a slide.')); return; }
    close();
    await (await import('../office/newfile')).newPresentation(pages, { w: 960, h: 540 }, `${(page.title.trim() || t('Note')).replace(/[\\/:*?"<>|]/g, '_')}.pdf`);
    toast(tn(pages.length, 'A deck of {n} slide was made from the headings.', 'A deck of {n} slides was made from the headings.') + (stays ? ` ${t('The pen drawing and the attached files on this page stay in the notebook.')}` : ''));
    return;
  }
  ed.focus();
  document.execCommand('styleWithCSS', false, 'true');
  if (x === 'mk:table') {
    const bl = selectedBlocks(ed);
    if (!bl.length || !(bl.length > 1 || /[\t,]/.test(bl[0].textContent ?? ''))) { toast(t('Select the lines to turn into a table first.')); return; }
    /* (the lines are replaced in place, so what comes after them stays as it is: a heading stays a heading) */
    const M = await import('../text/make'), tmp = document.createElement('div');
    tmp.innerHTML = M.rowsToTable(M.linesToRows(bl.map(b => b.textContent ?? '')), 'border:1px solid #C9CED6;padding:4px 8px');
    const table = tmp.firstElementChild!;
    step(ed, () => {
      bl[0].before(table); bl.forEach(b => b.remove());
      const r = document.createRange(); r.selectNodeContents(table.querySelector('td')!); r.collapse(false); const sel = getSelection()!; sel.removeAllRanges(); sel.addRange(r);
    });
    toast(t('Made into a table.'));
  }
  else if (x === 'mk:chart') {
    const at = getSelection()?.anchorNode, tb = (at?.nodeType === 1 ? at as Element : at?.parentElement)?.closest('table');
    if (!tb || !ed.contains(tb)) { toast(t('Click in a table with numbers first.')); return; }
    const M = await import('../text/make'), spec = await M.rowsToChart([...(tb as HTMLTableElement).rows].map(r => [...r.cells].map(c => (c.textContent ?? '').trim())));
    if (!spec) { toast(t('The table needs a row of names and at least one row of numbers.')); return; }
    const img = await M.chartImg(spec, Math.min(Math.round((tb as HTMLElement).offsetWidth || 400), 520));
    const r = document.createRange(); r.setStartAfter(tb); r.collapse(true); const sel = getSelection()!; sel.removeAllRanges(); sel.addRange(r);
    document.execCommand('insertHTML', false, `<p>${img}</p>`);
  }
  else if (x === 'h3' || x === 'quote' || x === 'code') document.execCommand('formatBlock', false, x === 'quote' ? 'blockquote' : x === 'code' ? 'pre' : 'h3');
  else if (x === 'strike') document.execCommand('strikeThrough');
  else if (x === 'hilite') document.execCommand('hiliteColor', false, '#FFF3A3');
  else if (x === 'clear') document.execCommand('removeFormat');
  else if (x === 'numbers') { document.execCommand('insertOrderedList'); liftLists(ed); }
  else if (x === 'indent' || x === 'outdent') document.execCommand(x);
  else if (x === 'left' || x === 'center' || x === 'right') document.execCommand(x === 'left' ? 'justifyLeft' : x === 'center' ? 'justifyCenter' : 'justifyRight');
  else if (x === 'date') document.execCommand('insertText', false, new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }));
  else if (x === 'link') {
    const s0 = getSelection(), keep = s0?.rangeCount ? s0.getRangeAt(0).cloneRange() : null;
    const { askText } = await import('../app/form'), url = (await askText(t('Link'), 'https://'))?.trim();
    if (!url || !/^(https?:\/\/|mailto:)[^\s"<>]+$/i.test(url)) { if (url) toast(t('A link starts with https:// or mailto:.'), 'bad'); return; }
    ed.focus(); if (keep) { const s1 = getSelection()!; s1.removeAllRanges(); s1.addRange(keep); }
    if (keep && !keep.collapsed) document.execCommand('createLink', false, url); else document.execCommand('insertHTML', false, `<a href="${esc(url)}">${esc(url)}</a>`);
  }
  if (x === 'h1' || x === 'h2' || x === 'p') document.execCommand('formatBlock', false, x);
  else if (x === 'bold' || x === 'italic' || x === 'underline') document.execCommand(x);
  else if (x === 'bullets') { document.execCommand('insertUnorderedList'); liftLists(ed); }
  else if (x === 'check') {
    const at = getSelection()?.anchorNode, li = (at?.nodeType === 1 ? at as Element : at?.parentElement)?.closest('li');
    const ul = li?.closest('ul');
    if (ul && ed.contains(ul)) step(ed, () => { if (ul.hasAttribute('data-check')) { ul.removeAttribute('data-check'); ul.querySelectorAll('li').forEach(i => i.removeAttribute('data-check')); } else { ul.setAttribute('data-check', '1'); ul.querySelectorAll(':scope > li').forEach(i => i.setAttribute('data-check', '0')); } });
    else {
      /* the lines picked (or the one the cursor is in) become the checklist's items, their words kept */
      const bl = selectedBlocks(ed).filter(b => !b.closest('table, ul, ol'));
      if (!bl.length) document.execCommand('insertHTML', false, '<ul data-check="1"><li data-check="0"><br></li></ul>');
      else {
        const list = document.createElement('ul'); list.setAttribute('data-check', '1');
        for (const b of bl) { const item = document.createElement('li'); item.setAttribute('data-check', '0'); item.innerHTML = b.innerHTML || '<br>'; list.append(item); }
        step(ed, () => {
          bl[0].before(list); bl.forEach(b => b.remove());
          const r = document.createRange(); r.selectNodeContents(list.lastElementChild!); r.collapse(false); const sel = getSelection()!; sel.removeAllRanges(); sel.addRange(r);
        });
      }
    }
  }
  else if (x === 'table') document.execCommand('insertHTML', false, `<table style="border-collapse:collapse;width:100%"><tbody>${'<tr>'.concat('<td style="border-top:1px solid #C9CED6;border-bottom:1px solid #C9CED6;border-left:1px solid #C9CED6;border-right:1px solid #C9CED6"><br></td>'.repeat(3), '</tr>').repeat(3)}</tbody></table><p><br></p>`);
  else if (x === 'picture') {
    const [f] = await pickWith(PHOTO_ACCEPT, false); if (!f) return;
    const url = await asPicture(f.bytes); if (!url) { toast(t('That picture could not be read.'), 'bad'); return; }
    ed.focus(); document.execCommand('insertHTML', false, `<img src="${url}" alt="${esc(f.name)}" style="width:min(100%, 520px)">`);
  }
  else if (x === 'own') {
    const s0 = getSelection(), keep = s0?.rangeCount && ed.contains(s0.anchorNode) ? s0.getRangeAt(0).cloneRange() : null;
    const b = await (await import('../draw/own')).chooseOwn(Q<HTMLElement>('[data-x="own"]'), { drag: true });
    if (b && el) await putOwn(b, keep);
    return;
  }
  soon();
}

/** One of Your drawings on the page, at the cursor (or where it was let go). */
async function putOwn(b: Brick, at: Range | null) {
  const O = await import('../draw/own'), d = await O.drawingOf(b), on = page;
  if (!d) { toast(t('That drawing could not be made into a picture.'), 'bad'); return; }
  if (!el || page !== on) return;
  const ed = Q<HTMLElement>('.nb-ed'); ed.focus();
  if (at && ed.contains(at.startContainer)) { const s = getSelection()!; s.removeAllRanges(); s.addRange(at); }
  const w = Math.round(O.ownSize(b.kind, d.w, d.h, 520, 520).w * 4 / 3);
  document.execCommand('insertHTML', false, `<img src="${d.src}" alt="${esc(d.name)}" style="width:min(100%, ${w}px)">`);
  soon();
}

/** A picture as PNG or JPEG data the page can keep, at most 1600 px wide. */
async function asPicture(bytes: Uint8Array): Promise<string | null> {
  try {
    /* a photo (JPEG, HEIC…) becomes a JPEG; a drawing or a screenshot (PNG, GIF), and one that can be seen through (WebP,
       AVIF, HEIC), stays a PNG */
    const kind = photoKind(bytes), c = await photoCanvas(bytes, 1600), drawn = kind === 'png' || kind === 'gif' || (kind !== 'jpeg' && seenThrough(c.canvas));
    if (c.said) toast(c.said);
    return (drawn ? c.canvas : onWhite(c.canvas)).toDataURL(drawn ? 'image/png' : 'image/jpeg', 0.88);
  } catch { return null; }
}

async function attach() {
  const files = await pickWith('*/*', true); if (!files.length) return;
  for (const f of files) {
    if (f.bytes.length > LIMITS.fileBytes) { toast(t('{name} is too big to keep in a notebook (256 MB at most).', { name: f.name }), 'bad'); continue; }
    if (filesOf(nb).length >= LIMITS.files) { toast(t('This notebook holds as many files as it can.'), 'bad'); break; }
    const id = uid('nf');
    try { await be!.putFile(id, f.bytes); } catch { toast(t('The note could not be kept: this computer\'s storage for PDFBrick is full.'), 'bad'); break; }
    (page.files ??= []).push({ id, name: f.name.replace(/[\\/]/g, '_').slice(0, LIMITS.name), size: f.bytes.length });
  }
  page.at = Date.now(); fillFiles(); void keep();
}

async function fileMenu(b: HTMLElement) {
  const f = page.files?.find(x => x.id === b.dataset.file); if (!f) return;
  const item = (k: string, label: string, hint: string) => `<button role="menuitem" data-k="${k}" class="logoitem"><span><b>${esc(label)}</b><span>${esc(hint)}</span></span></button>`;
  const F = await import('../office/finish');
  F.menu(b, [item('open', t('Open in PDFBrick'), t('To read, edit, sign or print it; Notes closes')), item('copy', t('Save a copy'), t('Somewhere on this computer')), item('remove', t('Remove from the page'), t('The file goes from the notebook'))].join(''), async k => {
    const bytes = await be!.file(f.id);
    if (k !== 'remove' && !bytes) { toast(t('{name} is no longer in the notebook.', { name: f.name }), 'bad'); return; }
    if (k === 'open') { close(); await (await import('../app/actions')).openFiles([{ name: f.name, bytes: bytes! }]); return; }
    if (k === 'copy') { const where = await (await import('../app/native')).keepFile(f.name, bytes!, 'application/octet-stream'); if (where) toast(where === 'download' ? t('Saved to your downloads.') : t('Saved to {path}.', { path: plainPath(where) })); return; }
    const { ask } = await import('../app/form');
    if (!(await ask(t('Remove {name} from this page? It goes from the notebook too.', { name: f.name }), t('Remove')))) return;
    page.files = page.files!.filter(x => x !== f); if (!page.files.length) delete page.files;
    dropFiles(nb, [f.id]);
    page.at = Date.now(); fillFiles(); void keep();
  });
}

async function bookMenu(b: HTMLElement) {
  const item = (k: string, label: string, hint: string) => `<button role="menuitem" data-k="${k}" class="logoitem"><span><b>${esc(label)}</b><span>${esc(hint)}</span></span></button>`;
  const F = await import('../office/finish');
  F.menu(b, [
    item('new', t('New notebook'), t('Its own sections and pages')),
    item('rename', t('Rename notebook'), nb.name),
    item('export', t('Save as a file'), nb.sources?.some(s => s.kind === 'link') ? t('.bricknote, to move or back up. It holds the folder names of linked files.') : t('.bricknote: the notebook and its files, to move or back up')),
    item('md', t('Save as Markdown'), t('.zip of folders and .md files: Obsidian, Notion, Joplin and others open it')),
    item('enex', t('Save for Evernote'), t('.enex: Evernote, Joplin and OneNote\'s importer read it')),
    item('import', t('Import notes'), t('From PDFBrick, Evernote, OneNote (as Word), Notion, Obsidian, Joplin, Google Keep, Markdown')),
    ...(books.length > 1 ? [item('delete', t('Delete notebook'), t('With its pages and files, from this computer'))] : []),
  ].join(''), k => void bookAction(k));
}
async function bookAction(k: string) {
  const { askText, ask } = await import('../app/form');
  flush();
  if (k === 'new') {
    const name = (await askText(t('Notebook name'), t('Notebook')))?.trim().slice(0, LIMITS.name); if (!name) return;
    nb = newNotebook(name, t('Notes')); books.unshift(nb); sec = nb.sections[0]; page = sec.pages[0];
    await keep(); fillBooks(); show(); askFollows(); return;
  }
  if (k === 'rename') { const name = (await askText(t('Notebook name'), nb.name))?.trim().slice(0, LIMITS.name); if (!name) return; nb.name = name; await keep(); fillBooks(); return; }
  if (k === 'export') {
    const bytes = await packNotebook(nb, id => be!.file(id));
    const safe = nb.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'Notebook';
    const where = await (await import('../app/native')).keepFile(`${safe}.bricknote`, bytes, 'application/zip');
    if (where) toast(where === 'download' ? t('Saved to your downloads.') : t('Saved to {path}.', { path: plainPath(where) }));
    return;
  }
  if (k === 'md' || k === 'enex') {
    const X = await import('./interop');
    const bytes = k === 'md' ? await X.exportMarkdown(nb, id => be!.file(id)) : await X.exportEnex(nb, id => be!.file(id));
    const safe = nb.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'Notebook';
    const where = await (await import('../app/native')).keepFile(`${safe}.${k === 'md' ? 'zip' : 'enex'}`, bytes, k === 'md' ? 'application/zip' : 'application/xml');
    if (where) toast(where === 'download' ? t('Saved to your downloads.') : t('Saved to {path}.', { path: plainPath(where) }));
    return;
  }
  if (k === 'import') { await importFromApps(); return; }
  if (k === 'delete' && books.length > 1) {
    if (!(await ask(t('Delete the notebook {name}, with its pages and files? This cannot be undone.', { name: nb.name }), t('Delete')))) return;
    const gone = nb;
    await be!.delBook(gone.id);
    books = books.filter(x => x !== gone); nb = books[0]; sec = nb.sections[0]; page = sec.pages[0];
    dropFiles(nb, filesOf(gone).map(f => f.id)); await keep();
    fillBooks(); show(); askFollows();
  }
}

/** A .bricknote file into this computer's notebooks (shown, when Notes is open). False when it was not one. */
export async function importNotebook(name: string, bytes: Uint8Array, open = true): Promise<boolean> {
  be ??= idbBackend();
  const got = unpackNotebook(bytes);
  if (typeof got === 'string') { toast(t('{name} could not be opened as a notebook: {reason}.', { name, reason: got === 'not a notebook' ? t('it is not a notebook file') : got === 'damaged' ? t('it is damaged') : got.replace(/\.$/, '') }), 'bad'); return false; }
  try {
    for (const [id, b] of got.files) await be.putFile(id, b);
    await be.putBook(got.notebook); nowKept(got.notebook);
  } catch { toast(t('The note could not be kept: this computer\'s storage for PDFBrick is full.'), 'bad'); return false; }
  if (got.cut.sections) toast(t('A notebook holds up to {n} sections; the rest were left out.', { n: LIMITS.sections }), 'bad');
  if (got.cut.pages) toast(t('A notebook holds up to {n} pages; the rest were left out.', { n: LIMITS.pages }), 'bad');
  if (got.missing) toast(tn(got.missing, '{n} file kept in that notebook was missing or too big, and was left out.', '{n} files kept in that notebook were missing or too big, and were left out.'), 'bad');
  if (!el && open) await openNotes(got.notebook.id);
  else if (el) {
    flush();
    books = books.filter(b => b.id !== got.notebook.id); books.unshift(got.notebook); nb = got.notebook; sec = nb.sections[0]; page = sec.pages[0];
    fillBooks(); show(); askFollows();
  }
  toast(t('Notebook {name} opened.', { name: got.notebook.name }));
  return true;
}

/** The kinds of file Import notes takes. */
export const IMPORTS = '.bricknote,.enex,.zip,.md,.markdown,.html,.htm,.txt,.json,.docx,.pdf,.one,.onepkg';

/** Notes from this or another app: .bricknote notebooks come in as they are; anything else (Evernote, Markdown,
 *  HTML, Keep, Word, a .zip of them) becomes one new notebook. */
export async function importFromApps(given?: { name: string; bytes: Uint8Array }[]): Promise<boolean> {
  const files = given ?? await pickWith(IMPORTS, true);
  if (!files.length) return false;
  let any = false;
  for (const f of files.filter(x => /\.bricknote$/i.test(x.name))) any = (await importNotebook(f.name, f.bytes)) || any;
  const rest = files.filter(x => !/\.bricknote$/i.test(x.name));
  if (!rest.length) return any;
  be ??= idbBackend();
  const X = await import('./interop');
  const name = rest.length === 1 ? rest[0].name.replace(/\.[^.]+$/, '') : t('Imported notes');
  const got = await X.importNotes(rest, name);
  if (typeof got === 'string') { toast(t('No notes came in: {reason}.', { reason: got.replace(/\.$/, '') }), 'bad'); return any; }
  try { for (const [id, b] of got.files) await be.putFile(id, b); await be.putBook(got.notebook); nowKept(got.notebook); }
  catch { toast(t('The note could not be kept: this computer\'s storage for PDFBrick is full.'), 'bad'); return any; }
  const n = got.notebook.sections.reduce((a, s2) => a + s2.pages.length, 0);
  if (el) { flush(); books = books.filter(b => b.id !== got.notebook.id); books.unshift(got.notebook); nb = got.notebook; sec = nb.sections[0]; page = sec.pages[0]; fillBooks(); show(); askFollows(); }
  else await openNotes(got.notebook.id);
  toast([tn(n, '{n} page came in, as the notebook {name}.', '{n} pages came in, as the notebook {name}.', { name: got.notebook.name }), ...got.notes].join(' '), got.notes.length ? 'bad' : undefined);
  return true;
}

/** The start screen's Notes row: the notebooks last worked on, New and Import. */
export async function notesRow(host: HTMLElement) {
  be ??= idbBackend();
  let list: Notebook[] = [];
  try { list = (await be.books()).sort((a, b) => b.at - a.at).slice(0, 5); } catch { /* storage not there: the row still offers New and Import */ }
  if (!host.isConnected) return;
  const count = (b: Notebook) => b.sections.reduce((n, s2) => n + s2.pages.length, 0);
  const ico = '<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z"/><path d="M6 3v18M4 7h4M4 12h4M4 17h4M11 8h5M11 12h5"/></svg>';
  host.innerHTML = `<div class="rhead"><h2>${esc(t('Notes'))}</h2><span class="rhead-acts"><button class="lnk" data-nb-new>${esc(t('New notebook'))}</button><button class="lnk" data-nb-import title="${esc(t('From PDFBrick, Evernote, OneNote (as Word), Notion, Obsidian, Joplin, Google Keep, Markdown'))}">${esc(t('Import notes'))}</button></span></div>
    ${list.map(b => `<button class="ritem" data-nb="${esc(b.id)}">${ico}<span class="rname">${esc(b.name)}</span><span class="rwhen">${esc(tn(count(b), '{n} page', '{n} pages'))} · ${esc(new Date(b.at).toLocaleDateString(locale()))}</span></button>`).join('')}`;
  /* the Notes tile starts a notebook, so the row only shows once there is one to go back to */
  host.hidden = !list.length;
  host.onclick = async e => {
    const tg = e.target as HTMLElement;
    if (tg.closest('[data-nb-import]')) { await importFromApps(); return; }
    if (tg.closest('[data-nb-new]')) { await openNotes(); if (el) void bookAction(list.length ? 'new' : 'rename'); return; }
    const id = tg.closest<HTMLElement>('[data-nb]')?.dataset.nb; if (id) await openNotes(id);
  };
}

async function toWrite() {
  flush();
  const nf = await import('../office/newfile');
  const head = page.title.trim() ? `<h1>${esc(page.title.trim())}</h1>` : '';
  /* checklists go as lists with a ticked or empty box before each item */
  const d = new DOMParser().parseFromString(`<body>${unlinked(page.html)}</body>`, 'text/html');
  for (const ul of [...d.querySelectorAll('ul[data-check]')]) ul.replaceWith(...[...ul.children].map(li => { const p = d.createElement('p'); p.innerHTML = `${li.getAttribute('data-check') === '1' ? '☑' : '☐'} ${li.innerHTML}`; return p; }));
  const body = d.body.innerHTML, stays = !!(page.ink?.length || page.files?.length);
  close();
  await nf.newDocument(undefined, sanitizeHtml(head + body, true), `${(page.title.trim() || t('Note')).replace(/[\\/:*?"<>|]/g, '_')}.pdf`);
  if (stays) toast(t('The pen drawing and the attached files on this page stay in the notebook.'));
}

// ---------------------------------------------------------------- Ask this notebook
/** Shows a page of the notebook shown. */
function goPage(id: string) {
  flush();
  for (const s of nb.sections) { const pg = s.pages.find(x => x.id === id); if (pg) { sec = s; page = pg; show(); Q<HTMLElement>('.nb-paper').classList.add('nb-flash'); setTimeout(() => el?.querySelector('.nb-paper')?.classList.remove('nb-flash'), 1200); return; } }
  toast(t('That page is no longer in this notebook.'), 'bad');
}
/** Notes, as its sources and Ask use it (askpanel.ts). */
const host = (): Host => ({
  nb: () => nb, be: () => be!, keep, dropFiles: ids => dropFiles(nb, ids),
  pageId: () => page.id,
  lookup: noteLookup,
  keepMade: async m => { (page.made ??= []).push(m); page.made = page.made.slice(-50); await keep(); void drawStale(); },
  intoPage: html => {
    const ed = Q<HTMLElement>('.nb-ed'); ed.focus();
    const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false);
    const s = getSelection(); s?.removeAllRanges(); s?.addRange(r);
    /* (the browser runs the first block put in into the line the caret is on: an empty one goes first, so the last line
       written stays as it is) */
    document.execCommand('insertHTML', false, `<p><br></p>${sanitizeHtml(html, true)}`);
    soon(); sizeInk();
  },
});
/** Opens or closes Ask beside the page: the one Ask of the app, given this notebook to read. `say`: asked at once. */
async function toggleAsk(open?: boolean, say?: string) {
  const [C, A] = await Promise.all([import('../agent/chat-ui'), import('./askpanel')]); if (!el) return;
  if (!(open ?? Q<HTMLElement>('.nb-askbtn').getAttribute('aria-pressed') !== 'true')) { C.closeChat({ book: true }); return; }
  flush();
  A.hostIs(host());
  C.openChat({ book: A.bookForAsk, say });
}
/** The bar of sources in Ask shows the notebook now shown. */
function askFollows() { if (el && Q<HTMLElement>('.nb-askbtn').getAttribute('aria-pressed') === 'true') void import('./askpanel').then(A => A.notebookChanged()); }

/** The notebook a cited source is in: "note:" and a page's id, or "src:", a source's id and its name. */
async function citedIn(path: string): Promise<{ book: Notebook; page?: string; src?: NonNullable<Notebook['sources']>[number] } | null> {
  be ??= idbBackend();
  const list = el ? [nb, ...books.filter(b => b !== nb)] : await be.books(), id = path.slice(path.indexOf(':') + 1).split('/')[0];
  for (const book of list) {
    if (path.startsWith('note:')) { if (book.sections.some(s => s.pages.some(p => p.id === id))) return { book, page: id }; }
    else { const src = book.sources?.find(x => x.id === id); if (src) return { book, src }; }
  }
  return null;
}
/** The bytes of a file attached to a notebook, cited in Ask. */
export async function readCited(path: string): Promise<Uint8Array> {
  const at = await citedIn(path), bytes = at?.src?.fileId ? await be!.file(at.src.fileId) : null;
  if (!bytes) throw new Error(t('That file is no longer in the notebook.'));
  return bytes;
}
/** Opens a page of a notebook, or a file attached to one, cited in Ask (in Notes, or later beside a PDF). */
export async function openCited(path: string, pageNo?: number) {
  const at = await citedIn(path);
  if (at?.page) { await openNotes(at.book.id); if (el) goPage(at.page); return; }
  const bytes = at?.src?.fileId ? await be!.file(at.src.fileId) : null;
  if (!bytes) { toast(at?.src ? t('{name} is no longer in the notebook.', { name: at.src.name }) : t('That page is no longer in this notebook.'), 'bad'); return; }
  close();
  await (await import('../search/folders')).openAtPage({ name: at!.src!.name, bytes }, pageNo);
}
/** Opens Notes with the Ask panel, the files given added to the notebook shown as linked sources (the Shelf of Your files). */
export async function openNotesWithLinks(list: { path: string; name: string; size: number; modified: number }[]) {
  await openNotes(); if (!el) return;
  const A = await import('./askpanel'); A.hostIs(host());
  const n = await A.addLinks(list);
  await toggleAsk(true);
  toast(n ? tn(n, '{n} file linked to {book}.', '{n} files linked to {book}.', { book: nb.name }) : t('Already sources of {book}.', { book: nb.name }), 'ok');
}

/** No room for another page: said. */
const full = () => { const over = nb.sections.reduce((n, s) => n + s.pages.length, 0) >= LIMITS.pages; if (over) toast(t('A notebook holds at most {n} pages. Start another notebook for more.', { n: LIMITS.pages.toLocaleString(locale()) })); return over; };

// ---------------------------------------------------------------- wiring
function wire() {
  const root = el!, ed = Q<HTMLElement>('.nb-ed');
  root.addEventListener('click', e => {
    const tg = e.target as HTMLElement;
    const a = tg.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'close') { close(); return; }
    if (a === 'write') { void toWrite(); return; }
    if (a === 'ask') { void toggleAsk(); return; }
    const stale = tg.closest<HTMLElement>('[data-stale]'); if (stale) { void onStale(stale); return; }
    if (a === 'send') { flush(); void import('../app/sendto').then(m => m.sendTo((e.target as HTMLElement).closest<HTMLElement>('[data-a="send"]')!, { kind: 'html', html: unlinked(page.html), name: page.title || t('Note') })); return; }
    if (a === 'bookmenu') { void bookMenu(tg.closest<HTMLElement>('[data-a]')!); return; }
    if (a === 'addsec') { void (async () => { flush(); if (nb.sections.length >= LIMITS.sections) { toast(t('A notebook holds at most {n} sections.', { n: LIMITS.sections.toLocaleString(locale()) })); return; } const { askText } = await import('../app/form'); const name = (await askText(t('Section name'), t('Section')))?.trim().slice(0, LIMITS.name); if (!name) return; sec = newSection(name); nb.sections.push(sec); page = sec.pages[0]; await keep(); show(); })(); return; }
    if (a === 'addpage') { flush(); if (full()) return; const after = sec.pages.indexOf(page); page = newPage(); sec.pages.splice(after + 1, 0, page); void keep(); show(); Q<HTMLInputElement>('.nb-title').focus(); return; }
    if (a === 'delpage') { void (async () => { const { ask } = await import('../app/form'); if (!(await ask(t('Delete the page {name}?', { name: pageName(page) }), t('Delete')))) return; const gone = page; dropFiles(nb, (gone.files ?? []).map(f => f.id)); const i = sec.pages.indexOf(gone); sec.pages.splice(i, 1); page = sec.pages[Math.max(0, i - 1)]; await keep(); show(); })(); return; }
    if (a === 'delsec') { void (async () => { const { ask } = await import('../app/form'); if (!(await ask(t('Delete the section {name}, with its pages?', { name: sec.name }), t('Delete')))) return; const gone = sec; dropFiles(nb, gone.pages.flatMap(p => (p.files ?? []).map(f => f.id))); nb.sections = nb.sections.filter(s => s !== gone); sec = nb.sections[0]; page = sec.pages[0]; await keep(); show(); })(); return; }
    const s = tg.closest<HTMLElement>('[data-sec]'); if (s) { flush(); sec = nb.sections.find(x => x.id === s.dataset.sec) ?? sec; page = sec.pages[0]; show(); return; }
    const to = tg.closest<HTMLElement>('[data-goto]')?.dataset.goto; if (to) { goTo(to); return; }
    const p = tg.closest<HTMLElement>('[data-page]');
    if (p) { flush(); if (p.dataset.insec) sec = nb.sections.find(x => x.id === p.dataset.insec) ?? sec; page = sec.pages.find(x => x.id === p.dataset.page) ?? page; show(); return; }
    const tab = tg.closest<HTMLElement>('.nb-tabs [data-tab]')?.dataset.tab; if (tab) { showTab(tab); return; }
    const fc = tg.closest<HTMLElement>('[data-fc]')?.dataset.fc; if (fc) { ed.focus(); document.execCommand('styleWithCSS', false, 'true'); document.execCommand('foreColor', false, fc); soon(); return; }
    const x = tg.closest<HTMLElement>('[data-x]')?.dataset.x; if (x) { void format(x); return; }
    const c = tg.closest<HTMLElement>('[data-ink]')?.dataset.ink;
    if (c) { inkColor = c; root.querySelectorAll('[data-ink]').forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.ink === c))); if (pen !== 'pen') setPen('pen'); return; }
    const f = tg.closest<HTMLElement>('[data-file]'); if (f) { void fileMenu(f); return; }
  });
  /* (the first click draws the list again, so the double-click is known by the list it lands in: the section shown) */
  root.addEventListener('dblclick', e => {
    const s = (e.target as HTMLElement).closest<HTMLElement>('[data-list="sections"]'); if (!s) return;
    void (async () => { const { askText } = await import('../app/form'); const name = (await askText(t('Section name'), sec.name))?.trim().slice(0, LIMITS.name); if (!name) return; sec.name = name; await keep(); fillLists(); })();
  });
  /* the toolbar keeps the selection in the page */
  Q<HTMLElement>('.nb-tools').addEventListener('mousedown', e => { if ((e.target as HTMLElement).closest('[data-x]:not([data-x="picture"]):not([data-x="attach"]), [data-fc]')) e.preventDefault(); });
  Q<HTMLElement>('.nb-tabs').addEventListener('mousedown', e => e.preventDefault());
  /* the tabs: arrow keys, Home and End along them */
  Q<HTMLElement>('.nb-tabs').addEventListener('keydown', e => {
    const all = [...Q<HTMLElement>('.nb-tabs').querySelectorAll<HTMLElement>('[data-tab]')], at = all.findIndex(b => b.getAttribute('aria-selected') === 'true'), rtl = getComputedStyle(el!).direction === 'rtl';
    const to = ({ ArrowRight: at + (rtl ? -1 : 1), ArrowLeft: at + (rtl ? 1 : -1), Home: 0, End: all.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return; e.preventDefault(); const b = all[(to + all.length) % all.length]; showTab(b.dataset.tab!); b.focus();
  });
  Q<HTMLSelectElement>('.nb-pick').addEventListener('change', e => { flush(); nb = books.find(b => b.id === (e.target as HTMLSelectElement).value) ?? nb; sec = nb.sections[0]; page = sec.pages[0]; show(); askFollows(); });
  Q<HTMLInputElement>('[data-f="find"]').addEventListener('input', () => fillLists());
  Q<HTMLInputElement>('.nb-title').addEventListener('input', () => { soon(); });
  Q<HTMLInputElement>('.nb-title').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ed.focus(); } });
  ed.addEventListener('input', () => { soon(); sizeInk(); });
  wireLinks(ed, { nb: () => nb, page: () => page, go: goTo, changed: () => { soon(); fillLists(); }, add: title => { if (full()) return null; const p = { ...newPage(title.slice(0, LIMITS.name)) }; sec.pages.push(p); return p; } });
  /* (Ctrl+Z a word at a time, as in Write) */
  void import('../text/undo-words').then(U => U.undoByWords(ed, ed.parentElement ?? document.body));
  undoKeys(ed);
  /* (kept once a click that took the focus is over: keeping draws the lists again, and the page pressed on was gone
     before the button came up, so the first click on another page did nothing) */
  let pressed = false;
  root.addEventListener('pointerdown', () => { pressed = true; }, true);
  ed.addEventListener('blur', () => {
    if (!saveTimer) return;
    if (!pressed) { flush(); return; }
    addEventListener('pointerup', () => setTimeout(() => { pressed = false; if (saveTimer) flush(); }), { once: true });
  });
  root.addEventListener('pointerup', () => { pressed = false; }, true);
  /* a checklist's box ticks and unticks; a new item starts unticked */
  ed.addEventListener('click', e => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('ul[data-check] > li'); if (!li) return;
    const r = li.getBoundingClientRect(), rtl = getComputedStyle(li).direction === 'rtl';
    if (rtl ? e.clientX < r.right - 24 : e.clientX > r.left + 24) return;
    step(ed, () => li.setAttribute('data-check', li.getAttribute('data-check') === '1' ? '0' : '1')); soon();
  });
  ed.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    setTimeout(() => { const at = getSelection()?.anchorNode, li = (at?.nodeType === 1 ? at as Element : at?.parentElement)?.closest('ul[data-check] > li'); if (li && !(li.textContent ?? '').trim()) li.setAttribute('data-check', '0'); });
  });
  void import('../draw/own').then(O => O.takeOwnDrops(ed, (b, e) => void putOwn(b, document.caretRangeFromPoint?.(e.clientX, e.clientY) ?? null)));
  /* pasted text is cleaned the same way the page is kept */
  ed.addEventListener('paste', e => {
    const html = e.clipboardData?.getData('text/html'); if (!html) return;
    e.preventDefault(); document.execCommand('insertHTML', false, sanitizeHtml(html.replace(/^[\s\S]*<!--StartFragment-->|<!--EndFragment-->[\s\S]*$/g, ''), true));
  });
  /* Ctrl+S keeps the page now; Ctrl+F searches the notebook */
  root.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    if (e.key.toLowerCase() === 's') { e.preventDefault(); flush(); }
    else if (e.key.toLowerCase() === 'f') { e.preventDefault(); const f = Q<HTMLInputElement>('[data-f="find"]'); f.focus(); f.select(); }
  });
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && pen !== 'off') { e.stopPropagation(); setPen(pen); } else if (e.key === 'Escape' && !root.classList.contains('tabbed') && !document.querySelector('dialog[open], .finishmenu, .dialog-wrap') && !(e.target as HTMLElement).closest?.('.nb-ed, .nb-title, input, textarea, select')) close(); });
  wireInk();
  /* (once: Notes is built again on every open, and each open's listener would stay behind) */
  if (!inkOnResize) { inkOnResize = true; window.addEventListener('resize', () => { if (el) sizeInk(); }); }
}
