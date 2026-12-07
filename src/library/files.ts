/* Your files: the files on this PC sorted into categories (invoices, contracts, papers…), opened from the start screen's
   Your files button, with a way back. Built on folder search's index (search/folders.ts): the same folders, read once,
   kept on this PC. Each category shows its files with the facts that matter (who, how much, when) and the next things
   to do with them, which lead into the rest of PDFBrick (a totals table in Sheets, papers into Research). */
import { esc, toast } from '../app/dom';
import { isTauri } from '../app/native';
import { t, tn, locale } from '../i18n/i18n';
import { hintBtn } from '../ui/hint';
import { CAT_IDS, classify, learn, emptyLearned, type Cat, type Learned, type Sorted } from './sort';
import type { IndexEntry } from '../search/folders';
import { parseQuery, matches, isEmpty, comingUp, related, type Doc, type Query } from './vault';

const svg = (d: string, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const CAT_ICON: Record<Cat, string> = {
  invoice: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  receipt: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 8h6M9 12h4"/>',
  statement: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  contract: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8 17c2-2 3 1 5-1s2 1 3 0"/>',
  paper: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4M9 8h6"/>',
  report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  letter: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  form: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  resume: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>',
  manual: '<path d="M12 6c-2-2-6-2-8-1v14c2-1 6-1 8 1 2-2 6-2 8-1V5c-2-1-6-1-8 1z"/><path d="M12 6v14"/>',
  slides: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  sheet: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
  picture: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  ebook: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4"/>',
  notes: '<path d="M5 6h14M5 12h14M5 18h9"/>',
  other: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
};
export const catName = (c: Cat) => ({ invoice: t('Invoices'), receipt: t('Receipts'), statement: t('Statements'), contract: t('Contracts'), paper: t('Papers'), report: t('Reports'), letter: t('Letters'), form: t('Forms'), resume: t('Résumés'), manual: t('Manuals'), slides: t('Slides'), sheet: t('Spreadsheets'), picture: t('Pictures'), ebook: t('eBooks'), notes: t('Notes and text'), other: t('Other documents') })[c];

/* ---------------------------------------------------------------- sorted files */
export interface Filed { e: IndexEntry; s: Sorted; when: number; dup?: number; /** for the Vault */ doc: Doc }
const LEARNED = 'pdfbrick.files.learned', SHOWN = 'pdfbrick.files.cat';
export function learned(): Learned { try { const v = JSON.parse(localStorage.getItem(LEARNED) ?? 'null'); return v && typeof v === 'object' && v.moved && v.words ? v : emptyLearned(); } catch { return emptyLearned(); } }
const keepLearned = (l: Learned) => { try { localStorage.setItem(LEARNED, JSON.stringify(l)); } catch { /* full or private: not kept */ } };
/** A YYYY-MM-DD date as that day here (Date.parse would read it as midnight in London: the evening before, in Toronto). */
const localDay = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const fullText = new Map<string, { at: number; text: string }>();
/** A file as the Vault searches it: every page's words (kept once per version of the file). */
function docOf(e: IndexEntry, s: Sorted): Doc {
  let ft = fullText.get(e.path);
  if (!ft || ft.at !== e.modified) { ft = { at: e.modified, text: e.units.map(u => u.text).join(' ').slice(0, 200_000) }; fullText.set(e.path, ft); }
  return { path: e.path, name: e.name, text: ft.text, cat: s.cat, party: s.facts.party, amount: s.facts.amount, date: s.facts.date, due: s.facts.due };
}
/* searches kept by the person (the Vault's saved searches) */
const SAVED = 'pdfbrick.files.saved';
export const savedSearches = (): { name: string; q: string }[] => { try { const v = JSON.parse(localStorage.getItem(SAVED) ?? '[]'); return Array.isArray(v) ? v.filter(x => x && typeof x.name === 'string' && typeof x.q === 'string').slice(0, 20) : []; } catch { return []; } };
const keepSaved = (l: { name: string; q: string }[]) => { try { localStorage.setItem(SAVED, JSON.stringify(l.slice(0, 20))); } catch { /* not kept */ } };
/** Files with a date coming up (due, ending, expiring) in the next 30 days, or passed in the last week. */
export async function upcoming(): Promise<Filed[]> { return comingUp((await sortedFiles()).map(f => Object.assign(f, { due: f.s.facts.due })), 30); }
const textOf = (e: IndexEntry) => e.units.slice(0, 2).map(u => u.text).join(' ').slice(0, 8000);
const cache = new Map<string, { at: number; s: Sorted }>();
let lastLearned = '';

/** Every indexed file with its category and facts, newest first; duplicates (same size and same words) numbered. */
export async function sortedFiles(): Promise<Filed[]> {
  const { indexed } = await import('../search/folders');
  const l = learned(), sig = JSON.stringify(l);
  if (sig !== lastLearned) { cache.clear(); lastLearned = sig; }
  const out: Filed[] = [];
  for (const e of await indexed()) {
    let c = cache.get(e.path);
    if (!c || c.at !== e.modified) { c = { at: e.modified, s: classify({ path: e.path, name: e.name, text: textOf(e) }, l) }; cache.set(e.path, c); }
    const d = c.s.facts.date ? localDay(c.s.facts.date) : NaN;
    out.push({ e, s: c.s, when: Number.isFinite(d) ? d : e.modified, doc: docOf(e, c.s) });
  }
  /* duplicates: the same size and the same words (or the same name, for a file whose words are not read) */
  const groups = new Map<string, Filed[]>();
  for (const f of out) { const k = `${f.e.size}|${f.e.units.length ? textOf(f.e).slice(0, 400) : f.e.name.toLowerCase()}`; groups.set(k, [...(groups.get(k) ?? []), f]); }
  let g = 0;
  for (const list of groups.values()) if (list.length > 1) { g++; for (const f of list) f.dup = g; }
  return out.sort((a, b) => b.when - a.when);
}

/** Moves a file to another category by hand (remembered, and learned from for files like it). */
export function moveTo(f: Filed, to: Cat) {
  keepLearned(learn(learned(), { path: f.e.path, name: f.e.name, text: textOf(f.e) }, to));
  cache.delete(f.e.path);
}

/* ---------------------------------------------------------------- the page */
let cat: Cat | 'all' | 'dups' = (() => { try { return (localStorage.getItem(SHOWN) as Cat) || 'all'; } catch { return 'all'; } })();
let q = '', status = '', busy = false, byDue = false;

/** Shows Your files in place of the start screen's tiles; `back` draws the start screen again. */
export async function showFiles(el: HTMLElement, back: () => void, opts: { cat?: string; q?: string } = {}) {
  if (opts.cat) cat = opts.cat as typeof cat;
  if (opts.q !== undefined) q = opts.q;
  el.innerHTML = `<div class="start"><div class="startin yfpage"></div></div>`;
  const page = el.querySelector<HTMLElement>('.yfpage')!;
  const { onIndexChange } = await import('../search/folders');
  const off = onIndexChange(() => { if (page.isConnected) void draw(page); else off(); });
  page.addEventListener('click', e => void onClick(e, page, () => { off(); back(); }));
  let timer = 0;
  page.addEventListener('change', async e => { const c = (e.target as HTMLElement).closest<HTMLInputElement>('[data-yfocr]'); if (c) { const F = await import('../search/folders'); F.setOcr(c.checked); if (c.checked) void update(page, F.refreshIndex); } });
  page.addEventListener('input', e => { const i = (e.target as HTMLElement).closest<HTMLInputElement>('[data-yfq]'); if (i) { q = i.value; clearTimeout(timer); timer = window.setTimeout(() => void drawList(page), 180); } });
  page.addEventListener('keydown', e => {
    if (e.key === 'Escape') { off(); back(); return; }
    /* arrow keys move between categories, like tabs */
    const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-yfcat]');
    if (chip && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const all = [...page.querySelectorAll<HTMLElement>('[data-yfcat]')], i = all.indexOf(chip), rtl = document.documentElement.dir === 'rtl';
      const next = all[(i + ((e.key === 'ArrowRight') !== rtl ? 1 : -1) + all.length) % all.length];
      next.focus(); next.click(); e.preventDefault();
    }
  });
  await draw(page);
  const { indexFolders, refreshIndex } = await import('../search/folders');
  if ((await indexFolders()).folders.length) void update(page, refreshIndex);
}

async function update(page: HTMLElement, refreshIndex: typeof import('../search/folders').refreshIndex) {
  if (busy) return;
  busy = true;
  try { await refreshIndex(s => { status = s; const st = page.querySelector('.yfstatus'); if (st) st.textContent = s; }); }
  finally { busy = false; }
}

const back = `<button class="lnk tplback" data-back>${svg('<path d="M15 6l-6 6 6 6"/>')}<span>${esc(t('Back'))}</span></button>`;
async function draw(page: HTMLElement) {
  const F = await import('../search/folders');
  const head = `${back}<div class="yfhead"><h2>${esc(t('Your files'))}${hintBtn(t('The files in the folders you choose, sorted into categories on this PC. Nothing is sent anywhere. Move a file to another category and files like it follow.'), t('Your files'))}</h2>`;
  if (!isTauri()) { page.innerHTML = `${head}</div><p class="hint yfnote">${esc(t('Your files works in the desktop app: it reads the folders you choose on your PC and sorts them.'))}</p>`; return; }
  const { folders, when } = await F.indexFolders();
  if (!folders.length) {
    const known = await F.knownFolders();
    page.innerHTML = `${head}</div>
      <form class="yffirst" data-yffirst><p>${esc(t('Choose folders to sort. PDFBrick reads them on this PC, puts each file in a category, and keeps them up to date.'))}</p>
        ${known.map(k => `<label class="yfpick"><input type="checkbox" name="k" value="${esc(k.key)}" checked>${svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>')}<span><b>${esc(k.key === 'documents' ? t('Documents') : k.key === 'downloads' ? t('Downloads') : t('Desktop'))}</b><small>${esc(k.path)}</small></span></label>`).join('')}
        <div class="yfbtns"><button class="secondary press" type="button" data-yfadd>${esc(t('Another folder…'))}</button><span class="spacer"></span><button class="primary press" type="submit">${esc(t('Sort these'))}</button></div>
        <p class="hint">${svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', 'ico sm')} ${esc(t('Read on this PC only. Nothing leaves it.'))}</p></form>`;
    page.querySelector<HTMLFormElement>('[data-yffirst]')!.addEventListener('submit', async e => {
      e.preventDefault();
      const keys = [...new FormData(e.target as HTMLFormElement).getAll('k')].map(String);
      if (!keys.length) { toast(t('Tick a folder, or choose another one.')); return; }
      await F.addFolders(keys); await draw(page); void update(page, F.refreshIndex);
    });
    return;
  }
  page.innerHTML = `${head}<span class="yfcount"></span><span class="spacer"></span>
      <button class="iconbtn press" data-yfup aria-label="${esc(t('Update'))}" title="${esc(t('Read new and changed files'))}">${svg('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>')}</button>
      <button class="iconbtn press" data-yffold aria-label="${esc(t('Folders'))}" title="${esc(t('Folders'))}">${svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>')}</button></div>
    <div class="yffolders" hidden>${folders.map(f => `<span class="fs-chip" title="${esc(f)}">${esc(f.split(/[\\/]/).pop() || f)}<button class="iconbtn" data-yfrm="${esc(f)}" aria-label="${esc(t('Stop sorting {name}', { name: f.split(/[\\/]/).pop() || f }))}">×</button></span>`).join('')}<button class="secondary press" data-yfadd>${esc(t('Add folder'))}</button><label class="chk" title="${esc(t('Scanned PDFs have no words of their own: their first two pages are read from the picture, on this PC. Slower.'))}"><input type="checkbox" data-yfocr${F.ocrOn() ? ' checked' : ''}> ${esc(t('Read scanned pages'))}</label></div>
    <p class="hint yfstatus" role="status">${esc(busy ? status : when ? t('Up to date {when}.', { when: new Date(when).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) }) : '')}</p>
    <div class="yfsaved"></div>
    <section class="yfsoon" hidden></section>
    <div class="yfcats" role="tablist" aria-label="${esc(t('Categories'))}"></div>
    <div class="yfbar"><label class="rssearch">${svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', 'ico sm')}<input type="search" data-yfq value="${esc(q)}" placeholder="${esc(t('Search everything: invoices from ACME over $500'))}" aria-label="${esc(t('Search your files'))}"></label><button class="iconbtn press" data-yfsave aria-label="${esc(t('Save this search'))}" title="${esc(t('Save this search'))}" hidden>${svg('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>')}</button>${hintBtn(t('Type what you want, as you would say it: "invoices from ACME over $500", "contracts due soon", "receipts in 2026", or words in the files. "Charge above $500" looks at every amount in a file, not only its total. Tags work too: cat:invoice from:ACME amount>500 after:2026-01-01.'), t('Search your files'))}<span class="yfacts"></span></div>
    <div class="yfparsed" aria-live="polite"></div>
    <div class="yfgrid" role="list"></div>`;
  await drawList(page);
}

let shown: Filed[] = [];
async function drawList(page: HTMLElement) {
  const all = await sortedFiles();
  const counts = new Map<Cat, number>();
  for (const f of all) counts.set(f.s.cat, (counts.get(f.s.cat) ?? 0) + 1);
  const dups = all.filter(f => f.dup).length;
  if (cat !== 'all' && cat !== 'dups' && !counts.get(cat)) cat = 'all';
  if (cat === 'dups' && !dups) cat = 'all';
  const count = page.querySelector('.yfcount'); if (count) count.textContent = tn(all.length, '{n} file', '{n} files');
  const chip = (id: string, label: string, n: number, icon = '') => `<button class="yfcat press" role="tab" data-yfcat="${id}" aria-selected="${cat === id}" tabindex="${cat === id ? 0 : -1}">${icon}${esc(label)}<small>${n}</small></button>`;
  page.querySelector('.yfcats')!.innerHTML = chip('all', t('All'), all.length) + CAT_IDS.filter(c => counts.get(c)).map(c => chip(c, catName(c), counts.get(c)!, svg(CAT_ICON[c], 'ico sm'))).join('') + (dups ? chip('dups', t('Duplicates'), dups, svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>', 'ico sm')) : '');
  const query = parseQuery(q), asked = !isEmpty(query), needle = asked;
  /* a search naming its own categories looks across them; else it looks in the category chosen */
  shown = all.filter(f => (query.cats.length || cat === 'all' || (cat === 'dups' ? f.dup : f.s.cat === cat)) && (!asked || matches(f.doc, query)));
  drawParsed(page, query, asked);
  drawSaved(page);
  drawSoon(page, all, asked);
  if (cat === 'dups') shown.sort((a, b) => (a.dup ?? 0) - (b.dup ?? 0));
  else if (byDue) shown.sort((a, b) => (a.s.facts.due ?? '9999').localeCompare(b.s.facts.due ?? '9999'));
  page.querySelector('.yfacts')!.innerHTML = actions(cat, shown);
  const day = (ms: number) => new Date(ms).toLocaleDateString(locale(), { month: 'short', day: 'numeric', year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  const money = (f: Filed) => f.s.facts.amount === undefined ? '' : `${f.s.facts.currency && f.s.facts.currency.length > 1 ? `${f.s.facts.currency} ` : f.s.facts.currency ?? ''}${f.s.facts.amount.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const soon = (f: Filed) => { if (!f.s.facts.due) return ''; const d = localDay(f.s.facts.due), days = Math.round((d - Date.now()) / 864e5); return days < 0 ? `<span class="yfdue past">${esc(t('Ended {date}', { date: day(d) }))}</span>` : days <= 60 ? `<span class="yfdue">${esc(t('Due {date}', { date: day(d) }))}</span>` : ''; };
  const money2 = (f: Filed) => [f.s.facts.party, money(f), day(f.when)].filter(Boolean).join(' · ');
  page.querySelector('.yfgrid')!.innerHTML = shown.slice(0, 300).map((f, i) => `<div class="yfcard" role="listitem">
      <button class="yfopen press" data-yfopen="${i}" title="${esc(f.e.path)}"><span class="yfic ${f.s.cat}">${svg(CAT_ICON[f.s.cat])}</span><span class="yftext"><b>${esc(f.e.name)}</b><small>${esc(money2(f))}</small>${asked && query.words.length ? snippetOf(f, query) : ''}${soon(f)}${f.dup && cat !== 'dups' ? `<span class="yfdue">${esc(t('Has a copy'))}</span>` : ''}</span></button>
      <button class="iconbtn press" data-yfinfo="${i}" aria-label="${esc(t('About {name}', { name: f.e.name }))}" title="${esc(t('Details, related files and versions'))}">${svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>')}</button>
      <button class="iconbtn press" data-yfmove="${i}" aria-label="${esc(t('Move {name} to another category', { name: f.e.name }))}" title="${esc(t('Move to another category'))}">${svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M10 13h5M13 11l2 2-2 2"/>')}</button></div>`).join('')
    + (shown.length > 300 ? `<p class="hint">${esc(t('Showing the newest 300. Find narrows the list.'))}</p>` : '')
    + (!shown.length ? `<p class="hint yfnote">${esc(busy ? t('Reading the folders… files show here as they are sorted.') : needle ? t('Nothing matches.') : t('No files here yet.'))}</p>` : '');
}

/** Where a search's words were found in a file: a few words around the first. */
function snippetOf(f: Filed, query: Query): string {
  const w = query.words[0], u = f.e.units.find(x => x.text.toLowerCase().includes(w)); if (!u) return '';
  const at = u.text.toLowerCase().indexOf(w), a = Math.max(0, at - 30), b = Math.min(u.text.length, at + w.length + 40);
  return `<small class="yfsnip">${esc(`${a ? '…' : ''}${u.text.slice(a, at)}`)}<mark>${esc(u.text.slice(at, at + w.length))}</mark>${esc(`${u.text.slice(at + w.length, b)}${b < u.text.length ? '…' : ''}`)}</small>`;
}
/** What the search was read as (so a person sees why a file is or is not there). */
function drawParsed(page: HTMLElement, query: Query, asked: boolean) {
  const box = page.querySelector<HTMLElement>('.yfparsed'), save = page.querySelector<HTMLElement>('[data-yfsave]');
  if (save) save.hidden = !asked;
  if (!box) return;
  if (!asked) { box.innerHTML = ''; return; }
  const n = (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: 2 });
  const parts = [...query.cats.map(c => catName(c)), query.from && t('From {who}', { who: query.from }), query.min !== undefined && t('Total {n} or more', { n: n(query.min) }), query.max !== undefined && t('Total {n} or less', { n: n(query.max) }), query.anyMin !== undefined && t('A charge over {n}', { n: n(query.anyMin) }),
    query.after && query.before && query.after.slice(0, 4) === query.before.slice(0, 4) && query.after.endsWith('01-01') && query.before.endsWith('12-31') ? query.after.slice(0, 4) : [query.after && t('From {date}', { date: query.after }), query.before && t('Until {date}', { date: query.before })].filter(Boolean).join(' · '),
    query.due === 'soon' ? t('Due soon') : query.due === 'past' ? t('Date passed') : query.due === 'any' ? t('Has a due date') : '', ...query.phrases.map(p => `“${p}”`), ...query.words].filter(Boolean) as string[];
  box.innerHTML = `<span class="hint">${esc(t('Looking for'))}</span>${parts.map(p => `<span class="yftag">${esc(p)}</span>`).join('')}`;
}
function drawSaved(page: HTMLElement) {
  const box = page.querySelector<HTMLElement>('.yfsaved'); if (!box) return;
  const l = savedSearches();
  box.innerHTML = l.length ? `${svg('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>', 'ico sm')}${l.map((x, i) => `<span class="fs-chip"><button class="lnk" data-yfrun="${i}" title="${esc(x.q)}">${esc(x.name)}</button><button class="iconbtn" data-yfunsave="${i}" aria-label="${esc(t('Forget the search {name}', { name: x.name }))}">×</button></span>`).join('')}` : '';
}
/** Dates coming up (due, ending, expiring): the Vault's reminders, shown when nothing is searched. */
function drawSoon(page: HTMLElement, all: Filed[], asked: boolean) {
  const box = page.querySelector<HTMLElement>('.yfsoon'); if (!box) return;
  const list = asked ? [] : comingUp(all.map(f => Object.assign(f, { due: f.s.facts.due })), 30).slice(0, 5);
  box.hidden = !list.length;
  const day = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(locale(), { month: 'short', day: 'numeric' }); };
  box.innerHTML = list.length ? `<h3>${svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', 'ico sm')}${esc(t('Coming up'))}</h3>${list.map(f => `<button class="yfsoonrow press" data-yfpath="${esc(f.e.path)}"><span>${esc(f.e.name)}</span><span class="yfdue${f.s.facts.due! < new Date().toISOString().slice(0, 10) ? ' past' : ''}">${esc(day(f.s.facts.due!))}</span></button>`).join('')}` : '';
}

/** A file's details: its facts, files related to it, and the versions the index has seen. */
async function details(f: Filed, all: Filed[]) {
  const { openIndexed } = await import('../search/folders');
  const r = related(f.doc, all.map(x => x.doc)), byPath = new Map(all.map(x => [x.doc, x]));
  const fmt = (ms: number) => new Date(ms).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
  const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
  const fx = f.s.facts, row = (k: string, v?: string) => (v ? `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>` : '');
  const link = (d: Doc) => `<button class="lnk" data-yfpath="${esc(d.path)}">${esc(d.name)}</button>`;
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog wide yfinfo" role="dialog" aria-modal="true" aria-label="${esc(f.e.name)}">
    <h2>${esc(f.e.name)}</h2><p class="hint yfpath">${esc(f.e.path)}</p>
    <dl class="rsmeta">${row(t('Category'), catName(f.s.cat) + (f.s.manual ? ` · ${t('moved by hand')}` : ''))}${row(t('From'), fx.party)}${row(t('Amount'), fx.amount !== undefined ? `${fx.currency ?? ''}${fx.amount.toLocaleString(locale(), { minimumFractionDigits: 2 })}` : undefined)}${row(t('Date'), fx.date)}${row(t('Due'), fx.due)}${f.e.ocr ? row(t('Words'), t('Read from the scanned pages')) : ''}</dl>
    ${r.sameFrom.length ? `<h3>${esc(t('More from {who}', { who: fx.party ?? '' }))}</h3><p class="yflinks">${r.sameFrom.map(link).join('')}</p>` : ''}
    ${r.mentions.length ? `<h3>${esc(t('Files that mention it'))}</h3><p class="yflinks">${r.mentions.map(link).join('')}</p>` : ''}
    <h3>${esc(t('Versions'))}</h3><ol class="yfvers">${[...(f.e.seen ?? []), { modified: f.e.modified, size: f.e.size }].reverse().map((v, i) => `<li>${esc(fmt(v.modified))} · ${esc(size(v.size))}${i === 0 ? ` · ${esc(t('now'))}` : ''}</li>`).join('')}</ol>
    ${(f.e.seen?.length ?? 0) ? '' : `<p class="hint">${esc(t('Changes are listed here as the file changes. Open it and use Time Machine to see what changed.'))}</p>`}
    <div class="row"><span class="grow"></span><button class="secondary press" data-x>${esc(t('Close'))}</button><button class="primary press" data-open>${esc(t('Open'))}</button></div></div>`;
  document.body.append(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  wrap.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    if (el === wrap || el.closest('[data-x]')) { close(); return; }
    if (el.closest('[data-open]')) { close(); await openIndexed(f.e.path); return; }
    const p = el.closest<HTMLElement>('[data-yfpath]')?.dataset.yfpath; if (p) { close(); await openIndexed(p); }
  });
  void byPath;
  wrap.querySelector<HTMLElement>('[data-open]')?.focus();
}

/** The next things to do with a category's files: where Your files leads into the rest of PDFBrick. */
function actions(c: typeof cat, list: Filed[]): string {
  const b = (id: string, label: string, icon: string, title = '') => `<button class="secondary press" data-yfact="${id}"${title ? ` title="${esc(title)}"` : ''}>${svg(icon, 'ico sm')}${esc(label)}</button>`;
  const money = list.some(f => f.s.facts.amount !== undefined);
  const out: string[] = [];
  if ((c === 'invoice' || c === 'receipt' || c === 'statement' || c === 'all') && money) out.push(b('table', t('Totals table'), CAT_ICON.sheet, t('Who, when and how much for every file shown, with the total, as a spreadsheet')));
  if (c === 'paper' && list.some(f => /\.pdf$/i.test(f.e.name))) out.push(b('research', t('Add to Research'), CAT_ICON.paper, t('The newest 25 papers become sources in Research, with their details read')));
  if (list.some(f => f.s.facts.due)) out.push(b('due', byDue ? t('Newest first') : t('By date due'), '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'));
  return out.join('');
}

async function onClick(e: Event, page: HTMLElement, leave: () => void) {
  const el = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!el) return;
  const d = el.dataset, F = await import('../search/folders');
  if (d.back !== undefined) { leave(); return; }
  if (d.yfcat) { cat = d.yfcat as typeof cat; try { localStorage.setItem(SHOWN, cat); } catch { /* not kept */ } await drawList(page); page.querySelector<HTMLElement>(`[data-yfcat="${cat}"]`)?.focus(); return; }
  if (d.yfopen) { const f = shown[Number(d.yfopen)]; if (f) await F.openIndexed(f.e.path); return; }
  if (d.yfmove) { await move(page, shown[Number(d.yfmove)]); return; }
  if (d.yfinfo) { const f = shown[Number(d.yfinfo)]; if (f) await details(f, await sortedFiles()); return; }
  if (d.yfpath) { await F.openIndexed(d.yfpath); return; }
  if (d.yfsave !== undefined && q.trim()) { const { askText } = await import('../app/form'); const name = (await askText(t('Name this search'), q.trim().slice(0, 40)))?.trim(); if (name) { keepSaved([...savedSearches().filter(x => x.name !== name), { name: name.slice(0, 40), q: q.trim() }]); drawSaved(page); } return; }
  if (d.yfrun) { const x = savedSearches()[Number(d.yfrun)]; if (x) { q = x.q; const i = page.querySelector<HTMLInputElement>('[data-yfq]'); if (i) i.value = q; await drawList(page); } return; }
  if (d.yfunsave) { keepSaved(savedSearches().filter((_, i) => i !== Number(d.yfunsave))); drawSaved(page); return; }
  if (d.yfup !== undefined) { await update(page, F.refreshIndex); return; }
  if (d.yffold !== undefined) { const box = page.querySelector<HTMLElement>('.yffolders')!; box.hidden = !box.hidden; return; }
  if (d.yfadd !== undefined) { if ((await F.addFolders(['pick'])).length) { await draw(page); void update(page, F.refreshIndex); } return; }
  if (d.yfrm) { await F.removeFolder(d.yfrm); await draw(page); return; }
  if (d.yfact === 'table') { await totalsTable(shown, cat); return; }
  if (d.yfact === 'research') { await toResearch(shown); return; }
  if (d.yfact === 'due') { byDue = !byDue; await drawList(page); return; }
}

async function move(page: HTMLElement, f?: Filed) {
  if (!f) return;
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Move {name}', { name: f.e.name }), [{ k: 'select', id: 'to', label: t('Category'), value: f.s.cat, raw: true, options: CAT_IDS.map(c => [c, catName(c)] as [string, string]) }], t('Move'));
  if (!v || v.to === f.s.cat) return;
  moveTo(f, v.to as Cat);
  toast(t('{name} is in {cat} now. Files like it will follow.', { name: f.e.name, cat: catName(v.to as Cat) }), 'ok');
  await drawList(page);
}

/** Who, when and how much for the files shown, with the total, opened in Sheets. */
async function totalsTable(list: Filed[], c: typeof cat) {
  /* a file with a copy is counted once */
  const seen = new Set<number>();
  const rows = list.filter(f => f.s.facts.amount !== undefined && (!f.dup || (!seen.has(f.dup) && seen.add(f.dup)))).slice(0, 5000);
  if (!rows.length) { toast(t('No amounts found in these files.')); return; }
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [[t('File'), t('From'), t('Date'), t('Amount'), t('Currency'), t('Due')].map(cell).join(',')];
  for (const f of rows) lines.push([f.e.name, f.s.facts.party ?? '', f.s.facts.date ?? new Date(f.e.modified).toISOString().slice(0, 10), String(f.s.facts.amount), f.s.facts.currency ?? '', f.s.facts.due ?? ''].map(cell).join(','));
  lines.push([t('Total'), '', '', `=SUM(D2:D${rows.length + 1})`, '', ''].map(cell).join(','));
  const name = `${c === 'all' || c === 'dups' ? t('Your files') : catName(c)}.csv`;
  const { newSpreadsheet } = await import('../office/newfile');
  await newSpreadsheet({ name, bytes: new TextEncoder().encode(lines.join('\r\n')) });
}

/** The newest papers (PDFs) added to Research as sources, their details read from the page. */
async function toResearch(list: Filed[]) {
  const pdfs = list.filter(f => /\.pdf$/i.test(f.e.name)).slice(0, 25);
  const { readPaths } = await import('../app/native'), { addPdf } = await import('../research/add');
  let added = 0, known = 0;
  for (const f of await readPaths(pdfs.map(x => x.e.path), true)) { try { const r = await addPdf({ name: f.name, bytes: f.bytes }); if (r.known) known++; else added++; } catch { /* a paper that cannot be read is left out */ } }
  toast(t('{added}, {known}.', { added: tn(added, '{n} paper added to Research', '{n} papers added to Research'), known: tn(known, '{n} was there already', '{n} were there already') }), 'ok');
  const { openResearch } = await import('../workspaces/research'); openResearch();
}
