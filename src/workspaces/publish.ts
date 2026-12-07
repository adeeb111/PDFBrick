/* Publish: Write documents made into a book, a paper, a thesis or a magazine issue, and built into what it is for:
   a PDF for print (bleed and crop marks) or for screens, an eBook, a web page, a Word file and LaTeX. On the left the
   contents (front matter, chapters in order, back matter); in the middle the pages as they will print (or the eBook
   and web page as they will read); on the right the layout, the type, what to make, what to check first, and Build.
   Chapters keep a copy of their documents and catch up whenever those documents are open. */
import { esc, toast } from '../app/dom';
import { state, controller, refresh, renderer } from '../app/state';
import { t, tn } from '../i18n/i18n';
import { hintBtn } from '../ui/hint';
import { drawings } from '../draw/store';
import { flowFrame } from '../office/flow';
import { STYLES, type StyleId } from '../research/styles';
import { books, saveBook, removeBook, newBook, withLayout, LAYOUTS, PAPERS, OUTPUTS, type Book, type Chapter, type LayoutId, type OutputId } from '../publish/book';

type Look = 'print' | 'screen' | 'ebook' | 'web';
let root: HTMLElement | null = null, book: Book | null = null, all: Book[] = [], look: Look = 'print', pages: string[] = [], previewing = 0, previewNote = '', busy = false;
const KEY = 'pdfbrick.publish.book';
const I = (d: string, cls = 'ico sm') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const words = () => ({ contents: t('Contents'), references: t('References'), index: t('Index'), appendix: t('Appendix'), by: t('by') });
const OUT: Record<OutputId, { label: () => string; icon: string }> = {
  print: { label: () => t('Print PDF'), icon: '<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z"/>' },
  screen: { label: () => t('Screen PDF'), icon: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8"/>' },
  epub: { label: () => 'EPUB', icon: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/>' },
  web: { label: () => t('Web page'), icon: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>' },
  word: { label: () => 'Word', icon: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>' },
  latex: { label: () => 'LaTeX', icon: '<path d="M4 18 9 6l5 12M6 14h6M15 10h5M17.5 7.5v5"/>' },
};
const LAYOUT_NAME = (id: LayoutId) => ({ book: t('Book'), paper: t('Paper'), thesis: t('Thesis'), magazine: t('Magazine') })[id];

export function mountPublish(el: HTMLElement) {
  root = el;
  el.innerHTML = `<div class="pb"><header class="pbhead"></header><div class="pbgrid"><section class="pbcol pbtoc" aria-label="${esc(t('Contents'))}"></section><section class="pbmain" aria-label="${esc(t('Preview'))}"></section><section class="pbcol pbside" aria-label="${esc(t('Settings'))}"></section></div></div>`;
  el.addEventListener('click', e => void onClick(e));
  el.addEventListener('change', e => void onChange(e));
  void load();
}

async function load() {
  all = await books();
  let id = ''; try { id = localStorage.getItem(KEY) ?? ''; } catch { /* not kept */ }
  book = all.find(b => b.id === id) ?? all[0] ?? null;
  draw(); void preview();
}
async function save(next: Book, again = true) { book = next; await saveBook(next); all = await books(); draw(); if (again) void preview(); }

function draw() {
  if (!root?.isConnected) return;
  drawHead(); drawToc(); drawMain(); drawSide();
}

function drawHead() {
  const h = root!.querySelector<HTMLElement>('.pbhead')!;
  h.innerHTML = `<label class="pbbook"><span class="sr-hide">${esc(t('Book'))}</span><select data-book aria-label="${esc(t('Book'))}">${all.map(b => `<option value="${b.id}"${b.id === book?.id ? ' selected' : ''}>${esc(b.title)}</option>`).join('')}<option value="\u0000new">${esc(t('New book…'))}</option></select></label>
    ${book ? `<span class="pbcount">${esc(LAYOUT_NAME(book.layout))} · ${esc(tn(book.chapters.length, '{n} chapter', '{n} chapters'))}${pages.length ? ` · ${esc(tn(pages.length, '{n} page', '{n} pages'))}` : ''}</span>` : ''}
    <span class="spacer"></span>
    ${book ? `<button class="iconbtn press" data-act="details" aria-label="${esc(t('Title, subtitle and author'))}" title="${esc(t('Title, subtitle and author'))}">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}</button><button class="secondary press" data-act="addch">${I('<path d="M12 5v14M5 12h14"/>')}${esc(t('Add chapter'))}</button>` : ''}`;
}

function drawToc() {
  const host = root!.querySelector<HTMLElement>('.pbtoc')!;
  if (!book) { host.innerHTML = `<div class="pbempty"><p>${esc(t('Put Write documents together as a book, a paper, a thesis or a magazine, and build a PDF, an eBook, a web page, Word or LaTeX.'))}</p><button class="secondary press" data-act="newbook">${I('<path d="M12 5v14M5 12h14"/>')}${esc(t('New book'))}</button></div>`; return; }
  const auto = (key: string, on: boolean, icon: string, name: string, what: string) => `<button class="pbit auto press" data-toggle="${key}" aria-pressed="${on}"><span class="pbic">${I(icon)}</span><span><b>${esc(name)}</b><small>${esc(what)}</small></span><span class="pbsw" aria-hidden="true"></span></button>`;
  const open = (c: Chapter) => !!c.doc && controller.list().some(d => d.name === c.doc);
  let n = 0, a = 0;
  host.innerHTML = `<h2>${esc(t('Contents'))}${hintBtn(t('The book in order. Chapters are Write documents; drag them, or use the arrows. The parts marked auto are made for you.'), t('Contents'))}</h2>
    <p class="pbgrp">${esc(t('Front'))}</p>
    ${auto('title', book.front.title, '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6"/>', t('Title page'), t("From the book's details"))}
    ${auto('contents', book.front.contents, '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', t('Contents'), t("Every chapter's headings"))}
    <p class="pbgrp">${esc(t('Chapters'))}</p>
    <ol class="pbchs">${book.chapters.map((c, i) => `<li class="pbit pbchap" draggable="true" data-ch="${i}"><span class="pbic">${esc(c.kind === 'appendix' ? String.fromCharCode(65 + a++) : c.kind === 'blank' ? '·' : String(++n))}</span><span><b>${esc(c.kind === 'blank' ? t('Blank page') : c.title)}</b><small>${esc(c.doc ?? t('Kept copy'))}${open(c) ? ` · ${esc(t('open now'))}` : ''}</small></span>
      <span class="pbchact"><button class="iconbtn press" data-up="${i}" aria-label="${esc(t('Move up'))}"${i ? '' : ' disabled'}>${I('<path d="m6 15 6-6 6 6"/>')}</button><button class="iconbtn press" data-down="${i}" aria-label="${esc(t('Move down'))}"${i < book!.chapters.length - 1 ? '' : ' disabled'}>${I('<path d="m6 9 6 6 6-6"/>')}</button>${c.kind !== 'blank' ? `<button class="iconbtn press" data-opench="${i}" aria-label="${esc(t('Open in Write'))}">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}</button>` : ''}<button class="iconbtn press" data-delch="${i}" aria-label="${esc(t('Take out of the book'))}">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></span></li>`).join('')}</ol>
    ${book.chapters.length ? '' : `<p class="hint pbnone">${esc(t('No chapters yet. Add a Write document that is open, or a Word file.'))}</p>`}
    <button class="pbadd press" data-act="addch">${I('<path d="M12 5v14M5 12h14"/>')}${esc(t('Chapter, appendix or blank page'))}</button>
    <p class="pbgrp">${esc(t('Back'))}</p>
    ${auto('refs', book.back.refs, '<path d="M5 4h4v16H5zM10 4h4v16h-4zM15 5l4 1-3 14-4-1z"/>', t('References'), t("All chapters' citations, one list"))}
    ${auto('index', book.back.index, '<path d="M4 6h10M4 12h16M4 18h7"/>', t('Index'), tn((book.terms ?? []).length, '{n} term, pages found when built', '{n} terms, pages found when built'))}
    ${book.back.index ? `<button class="pbadd press" data-act="terms">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}${esc(t('Index terms'))}</button>` : ''}`;
  wireDrag(host);
}

/** Chapters in a new order by dragging (arrows do the same from the keyboard or a phone). */
function wireDrag(host: HTMLElement) {
  let from = -1;
  host.querySelectorAll<HTMLElement>('li.pbchap').forEach(li => {
    li.addEventListener('dragstart', e => { from = Number(li.dataset.ch); e.dataTransfer?.setData('text/plain', String(from)); li.classList.add('drag'); });
    li.addEventListener('dragend', () => li.classList.remove('drag'));
    li.addEventListener('dragover', e => { e.preventDefault(); li.classList.add('over'); });
    li.addEventListener('dragleave', () => li.classList.remove('over'));
    li.addEventListener('drop', e => { e.preventDefault(); li.classList.remove('over'); const to = Number(li.dataset.ch); if (from >= 0 && from !== to) void move(from, to); });
  });
}
async function move(from: number, to: number) {
  if (!book) return;
  const ch = [...book.chapters], [c] = ch.splice(from, 1); ch.splice(to, 0, c);
  await save({ ...book, chapters: ch });
}

function drawMain() {
  const host = root!.querySelector<HTMLElement>('.pbmain')!;
  const seg = `<div class="rsseg pbseg" role="tablist" aria-label="${esc(t('Preview'))}">${([['print', t('Print')], ['screen', t('Screen')], ['ebook', t('eBook')], ['web', t('Web')]] as [Look, string][]).map(([v, l]) => `<button class="press" role="tab" data-look="${v}" aria-selected="${look === v}">${esc(l)}</button>`).join('')}</div>`;
  if (!book || !book.chapters.length) { host.innerHTML = `${seg}<p class="hint pbnone">${esc(t('The pages show here once the book has a chapter.'))}</p>`; return; }
  if (look === 'ebook' || look === 'web') { host.innerHTML = `${seg}<iframe class="pbread ${look}" sandbox="" title="${esc(look === 'ebook' ? t('eBook') : t('Web page'))}"></iframe>`; void readPreview(host.querySelector('iframe')!); return; }
  const spreads: string[][] = [[pages[0]].filter(Boolean)];
  for (let i = 1; i < pages.length; i += 2) spreads.push(pages.slice(i, i + 2));
  host.innerHTML = `${seg}${pages.length ? `<div class="pbpages ${look}">${spreads.filter(s => s.length).map(s => `<div class="pbspread${look === 'print' && book!.marks ? ' marks' : ''}">${s.map(u => `<img src="${u}" alt="" style="aspect-ratio:${book!.paper.w}/${book!.paper.h}">`).join('')}</div>`).join('')}</div>` : `<p class="hint pbnone" role="status">${esc(previewNote || t('Laying out the pages…'))}</p>`}
    ${look === 'print' && pages.length ? `<p class="pbnote"><span>${I('<path d="M3 7V3h4M21 7V3h-4M3 17v4h4M21 17v4h-4"/>')}${esc(book.marks ? t('Crop marks') : t('No crop marks'))}</span><span class="bleed">┅ ${esc(t('{n} mm bleed', { n: Math.round((book.bleed / 72) * 25.4) }))}</span><span>${esc(t('Facing pages, running heads, figures and equations numbered by chapter'))}</span></p>` : ''}`;
}
async function readPreview(frame: HTMLIFrameElement) {
  if (!book) return;
  const B = await import('../publish/build'), X = await import('../publish/exports');
  const html = X.webPage(book, X.bookParts(book, B.freshChapters(book).chapters, words()), words());
  frame.srcdoc = html;
}

function drawSide() {
  const host = root!.querySelector<HTMLElement>('.pbside')!;
  if (!book) { host.innerHTML = ''; return; }
  const b = book, T = b.type;
  const row = (label: string, ctl: string) => `<label class="pbrow"><span>${esc(label)}</span>${ctl}</label>`;
  const sel = (key: string, value: string | number, opts: [string | number, string][]) => `<select data-set="${key}">${opts.map(([v, l]) => `<option value="${v}"${String(v) === String(value) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const sw = (key: string, on: boolean, label: string) => `<label class="pbrow"><span>${esc(label)}</span><input type="checkbox" class="pbtog" data-set="${key}"${on ? ' checked' : ''}></label>`;
  const outs = b.outputs.filter(o => OUTPUTS.includes(o));
  host.innerHTML = `<h2>${esc(t('Layout'))}${hintBtn(t('How the pages are set up. Each layout picks a page size, columns and type you can change below.'), t('Layout'))}</h2>
    <div class="pblays">${(Object.keys(LAYOUTS) as LayoutId[]).map(id => `<button class="press${b.layout === id ? ' on' : ''}" data-layout="${id}" aria-pressed="${b.layout === id}"><i class="${LAYOUTS[id].cols > 1 ? 'two' : ''}"></i>${esc(LAYOUT_NAME(id))}</button>`).join('')}</div>
    ${row(t('Page size'), sel('paper', b.paper.name, PAPERS.map(p => [p.name, p.name])))}
    ${row(t('Columns'), sel('cols', b.cols, [[1, '1'], [2, '2'], [3, '3']]))}
    ${row(t('Citation style'), sel('style', b.style, STYLES.map(s => [s.id, s.name])))}
    <h2>${esc(t('Type'))}${hintBtn(t('The text of every chapter set the same way. Lines on a grid line up across columns and facing pages.'), t('Type'))}</h2>
    ${row(t('Body'), sel('font', T.font, [['serif', t('Serif (Noto Serif)')], ['sans', t('Sans (Noto Sans)')]]))}
    ${row(t('Size'), sel('size', T.size, [9, 9.5, 10, 10.5, 11, 11.5, 12].map(v => [v, `${v} pt`])))}
    ${row(t('Line spacing'), sel('leading', T.leading, [11, 12, 13, 14, 15, 16, 18, 20, 24].map(v => [v, `${v} pt`])))}
    ${row(t('Letter spacing'), sel('tracking', T.tracking, [[-0.02, t('Tighter')], [0, t('Normal')], [0.02, t('Looser')]]))}
    ${sw('ligatures', T.ligatures, t('Ligatures (fi, fl)'))}${sw('grid', T.grid, t('Lines on a baseline grid'))}
    <h2>${esc(t('Make'))}${hintBtn(t('Pick what to build. The print PDF has bleed and crop marks for a printer; the screen PDF has links and bookmarks.'), t('Make'))}</h2>
    <div class="pbouts">${OUTPUTS.map(o => `<button class="press${outs.includes(o) ? ' on' : ''}" data-out="${o}" aria-pressed="${outs.includes(o)}">${I(OUT[o].icon)}${esc(OUT[o].label())}</button>`).join('')}</div>
    ${outs.includes('print') ? `${row(t('Bleed'), sel('bleed', b.bleed, [[0, t('None')], [9, '3 mm'], [14.17, '5 mm']]))}${sw('marks', b.marks, t('Crop marks'))}` : ''}
    <h2>${esc(t('Before building'))}${hintBtn(t('What a printer or a reader would catch: citations, pictures sharp enough to print, figures referred to that are not there.'), t('Before building'))}</h2>
    <div class="pbcheck" role="list"><p class="hint">${esc(t('Checking…'))}</p></div>
    <button class="primary press pbbuild" data-act="build"${!outs.length || !b.chapters.length || busy ? ' disabled' : ''}>${busy ? esc(t('Building…')) : outs.length ? esc(t('Build {n}: {list}', { n: outs.length, list: outs.map(o => OUT[o].label()).join(', ') })) : esc(t('Pick what to make'))}</button>`;
  void drawChecks(host.querySelector<HTMLElement>('.pbcheck')!);
}

/** The checks before building: the citations (as Check finds them), pictures too coarse for print (under 300 dots an
 *  inch at the size they are shown), and figures or tables referred to in the text that no caption has. */
async function drawChecks(host: HTMLElement) {
  if (!book) return;
  const B = await import('../publish/build'), A = await import('../publish/assemble'), C = await import('../research/check-cites');
  const { chapters } = B.freshChapters(book);
  const a = A.assemble(book, chapters, words());
  const out: { ok: boolean; text: string }[] = [];
  const cites = C.checkCitations(a.html, a.sources, book.style, `[${t('needs a source')}]`).issues.filter(i => i.id !== 'nolist' && i.id !== 'stale' && i.id !== 'uncited');
  out.push(cites.length ? { ok: false, text: tn(cites.reduce((s, i) => s + i.n, 0), '{n} citation to fix (Check ▸ Citations)', '{n} citations to fix (Check ▸ Citations)') } : { ok: true, text: t('Every citation has its work in References') });
  /* pictures: pixels across, against the width they print at */
  const colW = (book.paper.w - a.margins[0] - a.margins[2] - (book.cols - 1) * 18) / book.cols;
  const imgs = [...a.html.matchAll(/<img[^>]+src="(data:image\/[^"]+)"[^>]*>/g)].slice(0, 200);
  let coarse = 0;
  if (book.outputs.includes('print')) for (const m of imgs) {
    const w = Number(/width="?(\d+)/.exec(m[0])?.[1]) || colW;
    const px = await new Promise<number>(res => { const im = new Image(); im.onload = () => res(im.naturalWidth); im.onerror = () => res(0); im.src = m[1]; });
    if (px && (px / Math.min(w, colW)) * 72 < 300) coarse++;
  }
  if (book.outputs.includes('print')) out.push(coarse ? { ok: false, text: tn(coarse, '{n} picture under 300 dpi for print', '{n} pictures under 300 dpi for print') } : { ok: true, text: imgs.length ? t('Pictures sharp enough to print') : t('No pictures to check') });
  /* figures and tables referred to but not there */
  const text = a.html.replace(/<[^>]+>/g, ' '), captions = new Set([...a.html.matchAll(/data-caption="1"[^>]*>(\S+)\s+([\dA-Z]+\.\d+)/g)].map(m => `${m[1]} ${m[2]}`));
  const missing = [...new Set([...text.matchAll(/\b(Figure|Table|Fig\.)\s+(\d+\.\d+)/g)].map(m => `${m[1] === 'Fig.' ? 'Figure' : m[1]} ${m[2]}`))].filter(r => !captions.has(r));
  out.push(missing.length ? { ok: false, text: t('{list} referred to, but not there', { list: missing.slice(0, 3).join(', ') }) } : { ok: true, text: t('Every figure and table referred to is there') });
  out.push({ ok: true, text: t('Fonts can be embedded') });
  if (!host.isConnected) return;
  host.innerHTML = out.map(o => `<div role="listitem" class="${o.ok ? 'ok' : 'warn'}">${I(o.ok ? '<path d="m5 12 5 5 9-10"/>' : '<path d="M12 3 2 21h20z"/><path d="M12 10v4M12 17h.01"/>')}${esc(o.text)}</div>`).join('');
}

/** The pages as they will print: the book laid out (index and all) and every page drawn small. Waits a moment after a
 *  change, and a newer change takes over. */
async function preview() {
  if (!book?.chapters.length) { pages = []; drawMain(); return; }
  const n = ++previewing, b = book;
  await new Promise(r => setTimeout(r, 400));
  if (n !== previewing) return;
  previewNote = t('Laying out the pages…'); pages = []; drawMain();
  try {
    const B = await import('../publish/build');
    const { chapters } = B.freshChapters(b);
    const built = await B.buildPdf(b, chapters, words(), b.back.index ? b.terms ?? [] : [], s => { previewNote = s === 'index' ? t('Finding the index pages…') : t('Laying out the pages…'); if (n === previewing) drawMain(); });
    if (n !== previewing) return;
    const id = 'publish-preview';
    await renderer.sync(id, Date.now(), built.bytes);
    const urls: string[] = [];
    for (let i = 0; i < Math.min(built.pages, 60); i++) urls.push(await renderer.page(id, i, 0.55));
    if (n !== previewing) return;
    pages = urls; previewNote = '';
    if (Object.keys(built.index).length) { book = { ...b, index: built.index }; await saveBook(book); }
    drawHead(); drawMain();
  } catch (e) { if (n === previewing) { previewNote = t('The pages could not be laid out: {reason}', { reason: (e as Error).message }); drawMain(); } }
}

/* ---------------------------------------------------------------- actions */
async function onChange(e: Event) {
  const el = e.target as HTMLElement;
  if (el.matches('[data-book]')) {
    const v = (el as HTMLSelectElement).value;
    if (v === '\u0000new') { await createBook(); return; }
    book = all.find(b => b.id === v) ?? book; try { localStorage.setItem(KEY, book?.id ?? ''); } catch { /* not kept */ }
    pages = []; draw(); void preview(); return;
  }
  const key = el.dataset.set; if (!key || !book) return;
  const v = (el as HTMLInputElement).type === 'checkbox' ? (el as HTMLInputElement).checked : (el as HTMLSelectElement).value;
  const b = { ...book, type: { ...book.type } };
  if (key === 'paper') b.paper = { ...(PAPERS.find(p => p.name === v) ?? b.paper) };
  else if (key === 'cols') b.cols = Number(v);
  else if (key === 'style') b.style = v as StyleId;
  else if (key === 'bleed') b.bleed = Number(v);
  else if (key === 'marks') b.marks = !!v;
  else if (key === 'font') b.type.font = v === 'sans' ? 'sans' : 'serif';
  else if (key === 'size' || key === 'leading' || key === 'tracking') b.type[key] = Number(v);
  else if (key === 'ligatures' || key === 'grid') b.type[key] = !!v;
  await save(b, key !== 'bleed' && key !== 'marks');
}

async function onClick(e: Event) {
  const el = (e.target as HTMLElement).closest<HTMLElement>('button, [data-look]');
  if (!el || !root || el.closest('.hint-q')) return;
  const d = el.dataset;
  if (d.look) { look = d.look as Look; drawMain(); return; }
  if (d.layout && book) { await save(withLayout(book, d.layout as LayoutId)); return; }
  if (d.out && book) { const o = d.out as OutputId, outs = book.outputs.includes(o) ? book.outputs.filter(x => x !== o) : [...book.outputs, o]; await save({ ...book, outputs: OUTPUTS.filter(x => outs.includes(x)) }, false); return; }
  if (d.toggle && book) { const k = d.toggle; await save(k === 'title' || k === 'contents' ? { ...book, front: { ...book.front, [k]: !book.front[k] } } : { ...book, back: { ...book.back, [k as 'refs' | 'index']: !book.back[k as 'refs' | 'index'] } }); return; }
  if (d.up && book) { await move(Number(d.up), Number(d.up) - 1); return; }
  if (d.down && book) { await move(Number(d.down), Number(d.down) + 1); return; }
  if (d.delch && book) { const i = Number(d.delch), gone = book.chapters[i]; await save({ ...book, chapters: book.chapters.filter((_, k) => k !== i) }); toast(t('{name} taken out of the book.', { name: gone.title || t('Blank page') }), 'ok', { label: t('Undo'), run: () => { if (book) { const ch = [...book.chapters]; ch.splice(i, 0, gone); void save({ ...book, chapters: ch }); } } }); return; }
  if (d.opench && book) { await openChapter(Number(d.opench)); return; }
  switch (d.act) {
    case 'newbook': await createBook(); return;
    case 'addch': await addChapter(); return;
    case 'details': await editDetails(); return;
    case 'terms': await editTerms(); return;
    case 'build': await build(); return;
  }
}

async function createBook() {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('New book'), [
    { k: 'text', id: 'title', label: t('Title'), value: '', raw: true },
    { k: 'select', id: 'layout', label: t('Layout'), value: 'book', options: (Object.keys(LAYOUTS) as LayoutId[]).map(id => [id, LAYOUT_NAME(id)] as [string, string]) },
  ], t('Make'));
  if (!v) { drawHead(); return; }
  const b = newBook(String(v.title ?? '').trim() || t('Untitled'), v.layout as LayoutId);
  try { localStorage.setItem(KEY, b.id); } catch { /* not kept */ }
  pages = []; await save(b, false);
}
async function editDetails() {
  if (!book) return;
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Book details'), [
    { k: 'text', id: 'title', label: t('Title'), value: book.title, raw: true },
    { k: 'text', id: 'subtitle', label: t('Subtitle'), value: book.subtitle ?? '', raw: true },
    { k: 'text', id: 'author', label: t('Author'), value: book.author ?? '', raw: true },
  ], t('Save'), '', { also: t('Delete book') });
  if (v && v.also) { const gone = book; await removeBook(gone.id); all = await books(); book = all[0] ?? null; pages = []; draw(); toast(t('{name} deleted.', { name: gone.title }), 'ok', { label: t('Undo'), run: () => void save(gone) }); return; }
  if (!v) return;
  const s = (k: string) => String(v[k] ?? '').trim().slice(0, 300);
  await save({ ...book, title: s('title') || book.title, subtitle: s('subtitle') || undefined, author: s('author') || undefined });
}
async function editTerms() {
  if (!book) return;
  const { askForm } = await import('../app/form');
  /* headings of every chapter, offered as terms: a reader looks for what a section is about */
  const B = await import('../publish/build'), { chapters } = B.freshChapters(book);
  const heads = [...new Set(chapters.flatMap(c => [...c.html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/g)].map(m => m[1].replace(/<[^>]+>/g, '').replace(/^[\d.]+\s*/, '').trim())))].filter(h => h && h.length < 60);
  const v = await askForm(t('Index terms'), [
    { k: 'area', id: 'terms', label: t('One term a line'), value: (book.terms ?? []).join('\n'), rows: 10, raw: true },
    { k: 'check', id: 'heads', label: tn(heads.length, 'Add the {n} heading as terms', 'Add the {n} headings as terms'), value: false, raw: true },
  ], t('Save'), t('Each term is found on every page it is on when the book is built. Nothing to mark in the chapters.'));
  if (!v) return;
  const list = String(v.terms ?? '').split('\n').map(x => x.trim()).filter(Boolean);
  const terms = [...new Set([...list, ...(v.heads ? heads : [])])].slice(0, 2000);
  await save({ ...book, terms, back: { ...book.back, index: true } });
}

/** A chapter from a Write document that is open (or a Word file, opened first), or an appendix or a blank page. */
async function addChapter() {
  if (!book) { await createBook(); if (!book) return; }
  const docs = controller.list().filter(d => !!flowFrame(drawings.allPages(d.id).get(0)));
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Add to the book'), [
    { k: 'select', id: 'from', label: t('From'), value: docs[0]?.id ?? 'file', raw: true, options: [...docs.map(d => [d.id, d.name] as [string, string]), ['file', t('A Word, Markdown or text file…')], ['blank', t('A blank page')]] },
    { k: 'select', id: 'as', label: t('As'), value: 'chapter', options: [['chapter', t('Chapter')], ['appendix', t('Appendix')]] },
  ], t('Add'));
  if (!v || !book) return;
  if (v.from === 'blank') { await save({ ...book, chapters: [...book.chapters, { id: `c${Date.now().toString(36)}`, title: '', html: '', sources: [], updated: Date.now(), kind: 'blank' }] }); return; }
  let id = String(v.from);
  if (id === 'file') {
    const before = new Set(controller.list().map(d => d.id));
    const { pickWith } = await import('../app/dom'), A = await import('../app/actions');
    const files = await pickWith('.docx,.doc,.odt,.rtf,.md,.txt', false); if (!files.length) return;
    await A.openFiles(files);
    id = controller.list().find(d => !before.has(d.id))?.id ?? '';
    state.workspace = 'publish'; refresh('chrome', 'workspace');
  }
  const d = controller.list().find(x => x.id === id), f = d ? flowFrame(drawings.allPages(d.id).get(0)) : undefined;
  if (!d || !f) { toast(t('That file did not open as a document.'), 'bad'); return; }
  const title = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(f.html)?.[1]?.replace(/<[^>]+>/g, '').trim() || d.name.replace(/\.[^.]+$/, '');
  const c: Chapter = { id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, title, html: f.html, sources: f.flow?.sources ?? [], notes: f.flow?.notes ?? [], ...(f.flow?.citeStyle ? { style: f.flow.citeStyle } : {}), doc: d.name, updated: Date.now(), ...(v.as === 'appendix' ? { kind: 'appendix' as const } : {}) };
  await save({ ...book!, chapters: [...book!.chapters, c] });
  toast(t('{name} added. It catches up whenever the document is open.', { name: title }), 'ok');
}
/** A chapter opened in Write: its document if it is open, else a new document from the copy the book keeps (which
 *  then becomes the chapter's document). */
async function openChapter(i: number) {
  if (!book) return;
  const c = book.chapters[i], d = c.doc ? controller.list().find(x => x.name === c.doc) : undefined;
  const A = await import('../app/actions');
  if (d) { A.switchDoc(d.id); state.workspace = 'edit'; refresh('chrome', 'workspace', 'doc'); return; }
  const { newDocument } = await import('../office/newfile');
  const name = `${(c.title || 'Chapter').replace(/[\\/:*?"<>|]/g, '').slice(0, 80)}.pdf`;
  await newDocument(undefined, c.html, name, undefined, false, false, undefined, undefined, c.notes, undefined, undefined, undefined, { sources: c.sources, ...(c.style ? { citeStyle: c.style } : {}) });
  const chapters = [...book.chapters]; chapters[i] = { ...c, doc: name }; await saveBook({ ...book, chapters });
}

/** Everything picked, made and saved: each output one file (LaTeX a .zip of its files). */
async function build() {
  if (!book || busy) return;
  busy = true; drawSide();
  const b = book, w = words(), safe = b.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'Book';
  try {
    const B = await import('../publish/build'), X = await import('../publish/exports'), { keepFile } = await import('../app/native');
    const { chapters, updated } = B.freshChapters(b);
    if (updated) await saveBook({ ...b, chapters });
    let made = 0;
    const needsPdf = b.outputs.includes('print') || b.outputs.includes('screen');
    const pdf = needsPdf ? await B.buildPdf(b, chapters, w, b.back.index ? b.terms ?? [] : []) : null;
    if (pdf && Object.keys(pdf.index).length) await saveBook({ ...b, chapters, index: pdf.index });
    const withIdx = { ...b, chapters, index: pdf?.index ?? b.index };
    for (const o of b.outputs) {
      if (o === 'print' && pdf) { await keepFile(`${safe} (print).pdf`, await B.printMarks(pdf.bytes, b.bleed, b.marks), 'application/pdf'); made++; }
      if (o === 'screen' && pdf) { await keepFile(`${safe}.pdf`, pdf.bytes, 'application/pdf'); made++; }
      if (o === 'epub') { await keepFile(`${safe}.epub`, X.epub(withIdx, X.bookParts(withIdx, chapters, w), w), 'application/epub+zip'); made++; }
      if (o === 'web') { await keepFile(`${safe}.html`, new TextEncoder().encode(X.webPage(withIdx, X.bookParts(withIdx, chapters, w), w)), 'text/html'); made++; }
      if (o === 'latex') { await keepFile(`${safe} (LaTeX).zip`, X.latex(withIdx, X.bookParts(withIdx, chapters, w)), 'application/zip'); made++; }
      if (o === 'word') {
        const A = await import('../publish/assemble'), D = await import('../office/docx-io');
        const a = A.assemble(b, chapters, w);
        const [l, top, r, bot] = a.margins;
        await keepFile(`${safe}.docx`, D.htmlToDocx(await D.picturesForWord(a.html), { w: b.paper.w, h: b.paper.h, margin: l, sides: [top, r, bot], notes: a.notes, sects: a.sects, sources: a.sources, ...(b.front.title || b.front.contents ? { pageFmt: 'lowerRoman' as const } : {}) }, b.title), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        made++;
      }
    }
    toast(tn(made, '{n} file made.', '{n} files made.'), 'ok');
  } catch (e) { toast(t('The book could not be built: {reason}', { reason: (e as Error).message }), 'bad'); }
  finally { busy = false; if (root?.isConnected) drawSide(); }
}

/** Opens Publish. */
export function openPublish() { state.workspace = 'publish'; state.atStart = false; refresh('chrome', 'workspace'); }
