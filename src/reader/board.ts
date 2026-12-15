import { ask, askText } from '../app/form';
// Collected passages and the Research Board. Text selected while reading can be collected with where it came from
// (book, page, and the exact spot). The collection lists them by book with a way back to each page; the Research
// Board puts them on a Draw canvas, one card a passage grouped by book, to move about, connect with lines and write
// conclusions beside. Every card on the board keeps its source (Inspect ▸ Sources lists it), so a conclusion can
// always be traced back to the page it rests on.
import { esc, toast } from '../app/dom';
import { all, put, remove, clear, type Clip } from './store';
import { t, tn } from '../i18n/i18n';

const uid = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export async function collect(text: string, source: Clip['source'], boxes?: Clip['boxes']) {
  const whole = text.replace(/\s+/g, ' ').trim(), clean = whole.slice(0, 2000);
  if (!clean) return;
  const ok = await put<Clip>('clips', { id: uid(), text: clean, source, boxes, created: Date.now() });
  /* a passage longer than a clip holds says so */
  toast(ok ? (whole.length > clean.length ? t('Collected for the Research Board (its first 2,000 characters).') : t('Collected for the Research Board.')) : t('The passage could not be kept on this computer.'), ok ? 'ok' : 'bad', ok ? { label: t('See all'), run: () => void showClips() } : undefined);
}

/** Goes back to where a passage came from: the page, if the book is open; otherwise the book is opened there. */
async function goTo(c: Clip) {
  const { controller, state, refresh } = await import('../app/state');
  /* (the document itself; by its name only when none is known to be it) */
  const docs = controller.list(), known = c.source.fid ? (await import('./library')).openAs(c.source.fid) : undefined;
  const open = docs.find(d => d.id === known) ?? docs.find(d => d.name === c.source.name);
  if (open) {
    state.activeDoc = open.id; state.workspace = 'home';
    const { readDoc } = await import('../app/reader'); readDoc(open.id);
    refresh('chrome', 'workspace', 'doc', 'status');
    const { scrollToPage } = await import('../workspaces/home');
    setTimeout(() => scrollToPage(c.source.page), 120);
    return;
  }
  const { books } = await import('./library'), { openBook } = await import('./shelf');
  const all = await books(), b = all.find(x => x.fid === c.source.fid) ?? all.find(x => x.name === c.source.name);
  if (!b) { toast(t('Open {name} to go to page {n}.', { name: c.source.name, n: c.source.page + 1 })); return; }
  // the book opens where this passage is
  b.page = c.source.page; b.furthest = Math.max(b.furthest, c.source.page);
  const { update } = await import('./library'); await update(b.fid, { page: b.page, furthest: b.furthest });
  await openBook(b);
}

export async function showClips() {
  if (document.querySelector('.clipsdlg')) return;
  let list = (await all<Clip>('clips')).sort((a, b) => a.source.name.localeCompare(b.source.name) || a.source.page - b.source.page);
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog libdlg clipsdlg" role="dialog" aria-modal="true" aria-label="${esc(t('Collected passages'))}"><div class="lhead"><h2>${esc(t('Collected passages'))}</h2><span class="grow"></span><button class="secondary press" data-clear>${esc(t('Remove all'))}</button><button class="primary press" data-board>${esc(t('Put on a Research Board'))}</button><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="cbody"></div></div>`;
  document.body.append(wrap);
  const body = wrap.querySelector<HTMLElement>('.cbody')!;
  const draw = () => {
    wrap.querySelector<HTMLButtonElement>('[data-clear]')!.hidden = !list.length;
    if (!list.length) { body.innerHTML = `<p class="hint lempty">${esc(t('Select text while reading and choose Collect. Passages from any number of books gather here.'))}</p>`; return; }
    const by = new Map<string, Clip[]>();
    for (const c of list) { const k = c.source.name; by.set(k, [...(by.get(k) ?? []), c]); }
    body.innerHTML = `<p class="hint cprivate">${esc(t('Kept on this computer only, as plain text, even after the book is closed or deleted. Remove what you no longer need.'))}</p>` + [...by].map(([name, cs]) => `<section class="cgroup"><h3>${esc(name.replace(/\.pdf$/i, ''))} <span>${cs.length}</span></h3>${cs.map(c => `<div class="clip" data-id="${esc(c.id)}"><p>“${esc(c.text.length > 400 ? `${c.text.slice(0, 400)}…` : c.text)}”</p><span class="cmeta"><button class="linkbtn" data-go>${esc(t('Page {n}', { n: c.source.page + 1 }))}</button>${c.note ? ` · ${esc(c.note)}` : ''}<button class="linkbtn" data-note>${esc(c.note ? t('Edit note') : t('Add note'))}</button><button class="linkbtn" data-del>${esc(t('Remove'))}</button></span></div>`).join('')}</section>`).join('');
  };
  draw();
  const close = () => { wrap.remove(); removeEventListener('keydown', keys, true); };
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', keys, true);
  wrap.addEventListener('click', async e => {
    const tg = e.target as HTMLElement;
    if (tg === wrap || tg.closest('[data-x]')) { close(); return; }
    if (tg.closest('[data-board]')) { if (!list.length) return; close(); await toBoard(list); return; }
    if (tg.closest('[data-clear]')) {
      if (!await ask(tn(list.length, 'Remove all {n} collected passage? Research Boards already made are not changed.', 'Remove all {n} collected passages? Research Boards already made are not changed.'))) return;
      await clear('clips'); list = []; draw(); return;
    }
    const el = tg.closest<HTMLElement>('[data-id]'), c = el && list.find(x => x.id === el.dataset.id);
    if (!c) return;
    if (tg.closest('[data-go]')) { close(); await goTo(c); return; }
    if (tg.closest('[data-note]')) { const v = await askText(t('Your note on this passage'), c.note ?? ''); if (v === null) return; c.note = v.trim().slice(0, 300) || undefined; await put('clips', c); draw(); return; }
    if (tg.closest('[data-del]')) { await remove('clips', c.id); list = list.filter(x => x !== c); draw(); }
  });
}

/** Lines of about n characters, for a card's text (Draw boxes break lines where they are told to). */
function wrapLines(s: string, n: number, max: number) {
  const out: string[] = []; let cur = '';
  for (const w of s.split(' ')) { if ((cur + ' ' + w).trim().length > n && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) out.push(cur);
  return out.length > max ? [...out.slice(0, max - 1), `${out[max - 1]}…`] : out;
}

/** The passages on a new Draw canvas: a column a book, a card a passage, each with its source and page. */
export async function toBoard(list: Clip[]) {
  const { emptyPage } = await import('../draw/model');
  const page = emptyPage();
  const books = [...new Set(list.map(c => c.source.name))];
  /* laid out round the middle of the new drawing (A4 across), where the board is put down */
  const colW = 250, gap = 30, x0 = -(books.length * (colW + gap) - gap) / 2, top = -595 / 2;
  books.forEach((name, col) => {
    let y = top + 70;
    const x = x0 + col * (colW + gap) + colW / 2;
    page.texts.push({ id: `T:rb${col}${Date.now().toString(36)}`, text: name.replace(/\.pdf$/i, ''), x: x - colW / 2, y: top + 40, size: 12, b: true });
    for (const c of list.filter(q => q.source.name === name)) {
      /* the source line with its note is broken into lines as the passage is, and the card is as tall as both */
      const lines = wrapLines(c.text, 42, 7), foot = wrapLines(`— p. ${c.source.page + 1}${c.note ? ` · ${c.note}` : ''}`, 42, 4), h = 24 + (lines.length + foot.length - 1) * 13 + (c.note ? 14 : 0);
      page.boxes.push({
        id: `DB:rb${c.id}`, text: [...lines, ...foot].join('\n'), shape: 'box', x, y: y + h / 2, w: colW, h, fs: 9,
        props: { Source: c.source.name, Page: String(c.source.page + 1) }, origin: { file: c.source.name, where: `page ${c.source.page + 1}`, at: c.created },
      });
      y += h + 16;
    }
  });
  // a board of its own, not drawn over the book being read
  const { placeClip, newBlankDrawing } = await import('../workspaces/draw');
  await newBlankDrawing();
  await placeClip({ kind: 'pdfbrick-drawing', page }, tn(list.length, 'Research Board: {n} passage from {books}. Connect cards with lines and write your conclusions beside them; Inspect ▸ Sources keeps where each came from.', 'Research Board: {n} passages from {books}. Connect cards with lines and write your conclusions beside them; Inspect ▸ Sources keeps where each came from.', { books: tn(books.length, '{n} book', '{n} books') }));
}
