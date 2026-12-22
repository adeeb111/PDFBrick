import { plainPath } from '../core/paths';
import { ask, askText } from '../app/form';
// The library shelf: books read in PDFBrick with their covers and how far each got, a short "continue reading" row on
// the start screen, and the whole library in a window (search, collections, favourites). Opening a book finds the
// file where it was (desktop app) or asks for it; the place is remembered either way.
import { esc, toast } from '../app/dom';
import { books, progress, update, forgetBook } from './library';
import type { Book } from './store';
import { t, tn, currentLang } from '../i18n/i18n';

const ago = (ts: number) => { const m = (Date.now() - ts) / 60000; return m < 1 ? t('just now') : m < 59.5 ? t('{n} min ago', { n: Math.round(m) }) : m < 1440 ? t('{n} h ago', { n: Math.round(m / 60) }) : m < 10080 ? tn(Math.round(m / 1440), '{n} day ago', '{n} days ago') : new Date(ts).toLocaleDateString(currentLang()); };
/* (a book opened and left at its first page is not started) */
const isReading = (b: Book) => progress(b) < 0.98 && (b.furthest > 0 || b.minutes >= 1);
const pct = (b: Book) => Math.round(progress(b) * 100);
const time = (min: number) => (min < 1 ? t('under a minute') : min < 60 ? t('{n} min', { n: Math.round(min) }) : t('{n} h', { n: (min / 60).toFixed(min < 600 ? 1 : 0) }));

const coverHtml = (b: Book, cls = 'bcover') => b.cover ? `<img class="${cls}" src="${b.cover}" alt="">` : `<span class="${cls} blank" aria-hidden="true">${esc(b.name.replace(/\.pdf$/i, '').slice(0, 1).toUpperCase())}</span>`;
const bar = (b: Book) => `<span class="bbar" role="progressbar" aria-valuenow="${pct(b)}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(t('Read'))}"><i style="width:${pct(b)}%"></i></span>`;

/** Opens a book: from where it was on disk when known, otherwise the person picks the file. */
export async function openBook(b: Book) {
  const A = await import('../app/actions');
  if (b.path) {
    const { readPaths } = await import('../app/native');
    const files = await readPaths([b.path]).catch(() => []);
    if (files.length) { await A.openFiles(files); return; }
    toast(t('{name} is no longer at {path}. Choose it again.', { name: b.name, path: plainPath(b.path) }), 'bad');
  }
  await A.openFiles();
}

/** The start screen's row: the books being read, most recent first (not the finished ones). */
export async function continueRow(host: HTMLElement) {
  /* the books the Library calls being read (one opened and left at its first page is not) */
  const list = (await books()).filter(isReading).sort((a, b) => b.updated - a.updated).slice(0, 3);
  if (!list.length) { host.hidden = true; return; }
  host.hidden = false;
  host.innerHTML = `<div class="rhead"><span>${esc(t('Continue reading'))}</span><button class="lnk" data-lib>${esc(t('Library'))}</button></div>
    <div class="crow">${list.map(b => `<button class="cbook" data-fid="${esc(b.fid)}" title="${esc(b.name)}">${coverHtml(b, 'ccover')}<span class="cinfo"><span class="cname">${esc(b.name.replace(/\.pdf$/i, ''))}</span>${bar(b)}<span class="cmeta">${esc(t('Page {n} of {total} · {pct}%', { n: Math.min(b.page + 1, Math.max(1, b.pages)), total: b.pages, pct: pct(b) }))}</span></span></button>`).join('')}</div>`;
  host.onclick = e => {
    const tg = e.target as HTMLElement;
    if (tg.closest('[data-lib]')) { void showLibrary(); return; }
    const fid = tg.closest<HTMLElement>('[data-fid]')?.dataset.fid, b = list.find(x => x.fid === fid);
    if (b) void openBook(b);
  };
}

export async function showLibrary() {
  if (document.querySelector('.libdlg')) return;
  let list = await books(), filter = 'all', q = '';
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog libdlg" role="dialog" aria-modal="true" aria-label="${esc(t('Library'))}">
    <div class="lhead"><h2>${esc(t('Library'))}</h2><label class="lsearch"><svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input placeholder="${esc(t('Find a book'))}" aria-label="${esc(t('Find a book'))}"></label><button class="iconbtn press" data-x aria-label="${esc(t('Close'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    <div class="lstats"></div>
    <div class="lchips" role="tablist" aria-label="${esc(t('Collections'))}"></div>
    <div class="lgrid"></div>
  </div>`;
  document.body.append(wrap);
  const $ = (s: string) => wrap.querySelector<HTMLElement>(s)!;
  const draw = () => {
    const cols = [...new Set(list.flatMap(b => b.collections))].sort();
    const done = list.filter(b => progress(b) >= 0.98).length, reading = list.filter(isReading).length;
    const mins = list.reduce((s, b) => s + b.minutes, 0);
    // the shelf at a glance: finished, being read, not started, as one bar
    const n = Math.max(1, list.length);
    $('.lstats').innerHTML = list.length ? `<div class="lsum"><span>${tn(list.length, '<b>{n}</b> book', '<b>{n}</b> books')}</span><span>${t('<b>{time}</b> reading', { time: esc(time(mins)) })}</span><span>${tn(done, '<b>{n}</b> finished', '<b>{n}</b> finished')}</span></div>
      <span class="lsplit" aria-hidden="true"><i class="ldone" style="width:${(done / n) * 100}%"></i><i class="lreading" style="width:${(reading / n) * 100}%"></i></span>
      <div class="lkey"><span><i class="ldone"></i>${esc(t('Finished'))}</span><span><i class="lreading"></i>${esc(t('Reading'))}</span></div>` : '';
    $('.lchips').innerHTML = [['all', t('All')], ['reading', t('Reading')], ['fav', t('Favourites')], ['done', t('Finished')], ...cols.map(c => [`c:${c}`, c])].map(([v, l]) => `<button role="tab" aria-selected="${filter === v}" data-f="${esc(v)}">${esc(l)}</button>`).join('');
    const shown = list.filter(b => (filter === 'all' || (filter === 'fav' && b.fav) || (filter === 'reading' && isReading(b)) || (filter === 'done' && progress(b) >= 0.98) || (filter.startsWith('c:') && b.collections.includes(filter.slice(2))))
      && (!q || b.name.toLowerCase().includes(q))).sort((a, b) => b.updated - a.updated);
    $('.lgrid').innerHTML = shown.length ? shown.map(b => `<div class="lbook" data-fid="${esc(b.fid)}">
        <button class="lopen" data-open title="${esc(t('Open {name}', { name: b.name }))}">${coverHtml(b)}</button>
        <div class="linfo"><button class="lname" data-open>${esc(b.name.replace(/\.pdf$/i, ''))}</button>${bar(b)}
          <span class="lmeta">${esc(t('{pct}% · page {n} of {total} · {when}', { pct: pct(b), n: Math.min(b.page + 1, Math.max(1, b.pages)), total: b.pages, when: ago(b.updated) }))}</span>
          ${b.collections.length ? `<span class="lcols">${b.collections.map(c => `<span>${esc(c)}</span>`).join('')}</span>` : ''}
          <span class="lacts"><button class="linkbtn" data-fav aria-pressed="${!!b.fav}">${esc(b.fav ? t('Favourite') : t('Add to favourites'))}</button><button class="linkbtn" data-col>${esc(t('Collections'))}</button><button class="linkbtn" data-del>${esc(t('Remove'))}</button></span></div>
      </div>`).join('') : `<p class="hint lempty">${esc(list.length ? t('No books match.') : t('Books you read in the reading view appear here, with how far you got.'))}</p>`;
  };
  draw();
  const close = () => { wrap.remove(); removeEventListener('keydown', keys, true); };
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', keys, true);
  $('.lsearch input').addEventListener('input', e => { q = (e.target as HTMLInputElement).value.trim().toLowerCase(); draw(); });
  wrap.addEventListener('click', async e => {
    const tg = e.target as HTMLElement;
    if (tg === wrap || tg.closest('[data-x]')) { close(); return; }
    const f = tg.closest<HTMLElement>('[data-f]'); if (f) { filter = f.dataset.f!; draw(); return; }
    const card = tg.closest<HTMLElement>('[data-fid]'), b = card && list.find(x => x.fid === card.dataset.fid);
    if (!b) return;
    if (tg.closest('[data-open]')) { close(); await openBook(b); return; }
    if (tg.closest('[data-fav]')) { b.fav = !b.fav; await update(b.fid, { fav: b.fav }); draw(); return; }
    if (tg.closest('[data-col]')) {
      const v = await askText(t('Collections for this book, separated by commas (for example: Networking, Exam prep)'), b.collections.join(', '));
      if (v === null) return;
      b.collections = [...new Set(v.split(',').map(s => s.trim()).filter(Boolean).map(s => s.slice(0, 40)))].slice(0, 12);
      await update(b.fid, { collections: b.collections }); draw(); return;
    }
    if (tg.closest('[data-del]') && await ask(t('Remove {name} from the library? The file itself is not touched.', { name: b.name }))) { await forgetBook(b.fid); list = list.filter(x => x !== b); draw(); }
  });
  $('.lsearch input').focus();
}
