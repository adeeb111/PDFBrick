/* BrickNote's Ask panel, beside the page: the notebook's sources (files linked from Your files, or attached), and Ask
   this notebook, whose answers quote the pages and sources with where each line came from. A cited line opens its page
   or its file; an answer can go into the page. */
import { plainPath } from '../core/paths';
import { esc, toast } from '../app/dom';
import { t, tn, locale } from '../i18n/i18n';
import { uid, LIMITS, type Backend, type Notebook, type NSource, type NMade } from './store';
import { notebookDocs, askDocs, answerHtml, asksWhatChanged, whatChanged, NOTE, SRC, type Readers } from './ask';
import type { Passage } from '../agent/find';
import type { Unit } from '../search/extract';

/** What the panel needs from the notebook window. */
export interface Host {
  nb(): Notebook;
  be(): Backend;
  keep(): Promise<void>;
  /** shows a page of this notebook */ goPage(id: string): void;
  /** puts html at the end of the page shown */ intoPage(html: string): void;
  /** the page shown */ pageId(): string;
  /** versions of this notebook's pages (note: keys) */ lookup(key: string): Promise<string | null | undefined>;
  /** keeps what a saved answer was made from, with the page */ keepMade(m: NMade): Promise<void>;
  /** closes Notes (before a file opens over it) */ close(): void;
}

const desk = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const ic = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const LINK = '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>';
const CLIP = '<path d="m20 12-8.5 8.5a5 5 0 0 1-7-7L13 5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 8"/>';
const CHANGED = '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>';
const X = '<path d="M6 6l12 12M18 6 6 18"/>';

/** One answer shown in the panel (kept while Notes is open). */
interface Shown { q: string; text: string; cites: Passage[]; found: boolean; skipped: string[] }
let shown: Shown[] = [];
/** Attached files' words, read once while Notes is open (let go when it closes). */
const words = new Map<string, Unit[]>();
let host: Host | null = null, panel: HTMLElement | null = null, busy = false;
/** The index's version of each linked file (to say a file changed since it was added), as last looked at. */
let versions = new Map<string, number>();

export function freeAsk() { words.clear(); shown = []; versions = new Map(); host = null; panel = null; }

async function readVersions() {
  if (!desk()) { versions = new Map(); return; }
  try { const F = await import('../search/folders'); versions = new Map((await F.indexed()).map(l => [l.path, l.modified])); } catch { versions = new Map(); }
}

const readers: Readers = {
  async linked(s) {
    if (!s.path || !versions.has(s.path)) return null;
    const F = await import('../search/folders');
    return { units: await F.wordsOfFile(s.path), modified: versions.get(s.path) };
  },
  async attached(s) {
    if (!s.fileId || !host) return null;
    const had = words.get(s.fileId); if (had) return had;
    const bytes = await host.be().file(s.fileId); if (!bytes) return null;
    const F = await import('../search/folders');
    const u = await F.wordsOfBytes(s.name, bytes);
    words.set(s.fileId, u);
    return u;
  },
};

/** Shows the panel in `el` for this notebook. */
export async function mountAsk(el: HTMLElement, h: Host) {
  host = h; panel = el;
  await Promise.all([readVersions(), switchRead]);
  draw();
}
/** The notebook shown changed: its own sources and no answers of another notebook. */
export async function notebookChanged() { shown = []; if (panel) { await readVersions(); draw(); } }

function draw() {
  if (!panel || !host) return;
  const nb = host.nb(), src = nb.sources ?? [];
  const { askOn } = aiSwitch;
  const row = (s: NSource) => {
    const gone = s.kind === 'link' && desk() && !versions.has(s.path ?? '');
    const changed = s.kind === 'link' && !gone && s.ver !== undefined && versions.get(s.path ?? '') !== undefined && versions.get(s.path ?? '') !== s.ver;
    const flag = gone ? `<span class="nb-flag bad" role="img" aria-label="${esc(t('Not found on this computer'))}" title="${esc(t('Not found on this computer'))}">${ic(CHANGED)}</span>`
      : changed ? `<span class="nb-flag" role="img" aria-label="${esc(t('Changed since it was added'))}" title="${esc(t('Changed since it was added'))}">${ic(CHANGED)}</span>` : '';
    return `<li class="nb-src"><span class="nb-srck" role="img" aria-label="${esc(s.kind === 'link' ? t('Linked') : t('Attached'))}" title="${esc(s.kind === 'link' ? t('Linked: read where it is') : t('Attached: kept in the notebook'))}">${ic(s.kind === 'link' ? LINK : CLIP)}</span><span class="nb-srcn" title="${esc(plainPath(s.path ?? s.name))}">${esc(s.name)}</span>${flag}${changed ? `<button class="lnk" data-q="seen" data-id="${esc(s.id)}">${esc(t('Mark seen'))}</button>` : ''}<button class="iconbtn" data-q="rm" data-id="${esc(s.id)}" aria-label="${esc(t('Remove {name} from the sources', { name: s.name }))}">${ic(X)}</button></li>`;
  };
  panel.innerHTML = `<div class="nb-askhead"><h3>${esc(t('Sources'))} <small>${src.length}</small></h3>
      ${desk() ? `<button class="secondary press" data-q="add">${ic(LINK)}<span>${esc(t('From Your files'))}</span></button>` : ''}
      <button class="secondary press" data-q="attach">${ic(CLIP)}<span>${esc(t('Attach'))}</span></button></div>
    <ul class="nb-srcs">${src.map(row).join('') || `<li class="hint">${esc(t('Ask reads this notebook\'s pages. Add files to ask them too.'))}</li>`}</ul>
    <form class="nb-askf" data-q="form"><label class="sr-hide" for="nb-askq">${esc(t('Ask this notebook'))}</label>
      <input id="nb-askq" type="search" data-q="q" placeholder="${esc(t('Ask this notebook'))}" autocomplete="off"${askOn() ? '' : ' disabled'}>
      <button class="iconbtn primary press" type="submit" aria-label="${esc(t('Ask'))}" title="${esc(t('Ask'))} (Enter)"${askOn() ? '' : ' disabled'}>${ic('<path d="M12 19V5M6 11l6-6 6 6"/>')}</button></form>
    ${askOn() ? '' : `<p class="hint">${esc(t('Ask is off. Turn it on in Settings ▸ Intelligence.'))}</p>`}
    <div class="nb-answers" aria-live="polite">${shown.map(answerCard).join('')}</div>`;
}

/* (off until the switch has been read: Off means no answers) */
const aiSwitch = { askOn: () => false };
const switchRead = import('../ai/switch').then(m => { aiSwitch.askOn = m.askOn; }).catch(() => undefined);

function citeName(c: Passage): string {
  if (c.path.startsWith(NOTE)) return c.name;
  return host?.nb().sources?.find(s => `${SRC}${s.id}` === c.path)?.name ?? c.name;
}

function answerCard(a: Shown, i: number): string {
  const seen = new Set<string>();
  const cites = a.cites.filter(c => { const k = `${c.path}|${c.page ?? ''}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const body = a.found
    ? `${a.text.split('\n').filter(Boolean).map(l => `<p dir="auto">${esc(l)}</p>`).join('')}
       <div class="nb-cites">${cites.map(c => `<button class="nb-cite press" data-q="cite" data-path="${esc(c.path)}"${c.page ? ` data-page="${c.page}"` : ''} title="${esc(t('Open where this came from'))}">${ic(c.path.startsWith(NOTE) ? '<path d="M5 4h14v16H5z"/><path d="M9 9h6M9 13h6"/>' : '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>')}<span>${esc(citeName(c))}${c.page ? ` · ${esc(t('page {n}', { n: c.page }))}` : ''}</span></button>`).join('')}</div>
       <button class="lnk nb-save" data-q="save" data-i="${i}">${esc(t('Save to page'))}</button>`
    : `<p class="hint">${esc(t('This notebook and its sources don\'t say. Add a file that holds the answer, or ask in other words.'))}</p>`;
  return `<article class="nb-ans"><p class="nb-askedq" dir="auto">${esc(a.q)}</p>${body}${a.skipped.length ? `<p class="hint">${esc(tn(a.skipped.length, '{n} source could not be read: {names}', '{n} sources could not be read: {names}', { names: a.skipped.slice(0, 3).join(', ') + (a.skipped.length > 3 ? ` ${t('and {n} more', { n: a.skipped.length - 3 })}` : '') }))}</p>` : ''}</article>`;
}

/** Clicks and the question form in the panel. */
export async function onAskClick(e: Event): Promise<boolean> {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-q]'); if (!b || !panel?.contains(b) || !host) return false;
  const k = b.dataset.q;
  if (k === 'form' || k === 'q') return false;
  if (k === 'add') { await addFromYourFiles(); return true; }
  if (k === 'attach') { await attachSources(); return true; }
  if (k === 'rm') { await removeSource(b.dataset.id!); return true; }
  if (k === 'seen') { const s = host.nb().sources?.find(x => x.id === b.dataset.id); const v = s?.path ? versions.get(s.path) : undefined; if (s && v !== undefined) { s.ver = v; await host.keep(); draw(); } return true; }
  if (k === 'cite') { await openCite(b.dataset.path!, b.dataset.page ? Number(b.dataset.page) : undefined); return true; }
  if (k === 'save') {
    const a = shown[Number(b.dataset.i)]; if (!a) return true;
    host.intoPage(answerHtml(a.q, a, { q: t('Asked:'), from: t('From:'), page: n => t('page {n}', { n }) }, citeName));
    /* and what it was made from, so the page can say when a source changes (attached copies never do) */
    const { madeNow } = await import('../core/madefrom'), here = host.pageId(), nb = host.nb();
    const from = a.cites.flatMap(c => {
      if (c.path.startsWith(NOTE)) { const id = c.path.slice(NOTE.length); return id === here ? [] : [{ key: `note:${id}`, name: c.name }]; }
      const s = nb.sources?.find(x => `${SRC}${x.id}` === c.path);
      return s?.kind === 'link' && s.path ? [{ key: `file:${s.path}`, name: s.name }] : [];
    });
    if (from.length) await host.keepMade({ ...(await madeNow(from, host.lookup)), q: a.q });
    toast(t('Put at the end of the page.'), 'ok');
    return true;
  }
  return false;
}

/** Asks a question again in the panel (an answer saved in a page whose sources changed). */
export function askAgain(q: string) {
  const input = panel?.querySelector<HTMLInputElement>('[data-q="q"]'); if (!input) return;
  input.value = q;
  input.closest('form')?.requestSubmit();
}

export async function onAskSubmit(e: SubmitEvent) {
  const f = (e.target as HTMLElement).closest<HTMLFormElement>('.nb-askf'); if (!f || !host) return;
  e.preventDefault();
  const input = f.querySelector<HTMLInputElement>('[data-q="q"]')!, q = input.value.trim();
  if (!q || busy) return;
  busy = true; f.setAttribute('aria-busy', 'true');
  try {
    const { docs, skipped } = await notebookDocs(host.nb(), readers);
    /* "what changed…": the versions of the documents here compared; anything else: the lines that answer */
    const a = (asksWhatChanged(q) ? await whatChanged(docs, q) : null) ?? await askDocs(docs, q);
    shown.unshift({ q, text: a.text, cites: a.cites, found: a.found, skipped });
    shown = shown.slice(0, 20);
    input.value = '';
    draw();
    panel?.querySelector<HTMLInputElement>('[data-q="q"]')?.focus();
  } catch (err) { toast(String((err as Error)?.message ?? err), 'bad'); }
  finally { busy = false; f.removeAttribute('aria-busy'); }
}

async function openCite(path: string, page?: number) {
  const h = host!; const nb = h.nb();
  if (path.startsWith(NOTE)) { h.goPage(path.slice(NOTE.length)); return; }
  const s = nb.sources?.find(x => `${SRC}${x.id}` === path); if (!s) return;
  if (s.kind === 'link' && s.path) { const F = await import('../search/folders'); h.close(); await F.openIndexed(s.path, page); return; }
  const bytes = s.fileId ? await h.be().file(s.fileId) : null;
  if (!bytes) { toast(t('{name} is no longer in the notebook.', { name: s.name }), 'bad'); return; }
  h.close();
  await (await import('../search/folders')).openAtPage({ name: s.name, bytes }, page);
}

async function removeSource(id: string) {
  const h = host!, nb = h.nb(), s = nb.sources?.find(x => x.id === id); if (!s) return;
  if (s.kind === 'attach') {
    const { ask } = await import('../app/form');
    if (!(await ask(t('Remove {name}? The copy kept in this notebook goes too.', { name: s.name }), t('Remove')))) return;
    if (s.fileId) { words.delete(s.fileId); await h.be().delFile(s.fileId).catch(() => undefined); }
  }
  nb.sources = nb.sources!.filter(x => x !== s); if (!nb.sources.length) delete nb.sources;
  await h.keep(); draw();
}

/** Files from Your files as linked sources (also used by the Shelf's To a notebook). Returns how many were added. */
export async function addLinks(list: { path: string; name: string; size: number; modified: number }[]): Promise<number> {
  const h = host; if (!h) return 0;
  const nb = h.nb(), have = new Set((nb.sources ?? []).map(s => s.path).filter(Boolean));
  let n = 0;
  for (const f of list) {
    if (have.has(f.path)) continue;
    if ((nb.sources?.length ?? 0) >= LIMITS.sources) { toast(t('A notebook holds at most {n} sources.', { n: LIMITS.sources }), 'bad'); break; }
    (nb.sources ??= []).push({ id: uid('ns'), name: f.name, kind: 'link', path: f.path, ver: f.modified, size: f.size, at: Date.now() });
    have.add(f.path); n++;
  }
  if (n) { await h.keep(); await readVersions(); draw(); }
  return n;
}

async function attachSources() {
  const h = host!, nb = h.nb();
  const { pickWith } = await import('../app/dom');
  const files = await pickWith('*/*', true); if (!files.length) return;
  for (const f of files) {
    if (f.bytes.length > LIMITS.fileBytes) { toast(t('{name} is too big to keep in a notebook (256 MB at most).', { name: f.name }), 'bad'); continue; }
    if ((nb.sources?.length ?? 0) >= LIMITS.sources) { toast(t('A notebook holds at most {n} sources.', { n: LIMITS.sources }), 'bad'); break; }
    const fileId = uid('nf');
    try { await h.be().putFile(fileId, f.bytes); } catch { toast(t('The note could not be kept: this computer\'s storage for PDFBrick is full.'), 'bad'); break; }
    (nb.sources ??= []).push({ id: uid('ns'), name: f.name.replace(/[\\/]/g, '_').slice(0, LIMITS.name), kind: 'attach', fileId, size: f.bytes.length, at: Date.now() });
  }
  await h.keep(); draw();
}

/** A window to pick files from Your files: linked (read where they are) or attached (copied into the notebook). */
async function addFromYourFiles() {
  const F = await import('../search/folders');
  const all = (await F.indexed()).sort((a, b) => b.modified - a.modified);
  if (!all.length) { toast(t('Your files has no folders yet. Add one there first.')); return; }
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<form class="dialog nb-pickf" role="dialog" aria-modal="true" aria-label="${esc(t('Add sources'))}">
    <h2>${esc(t('Add sources'))}</h2>
    <input type="search" data-s placeholder="${esc(t('Find a file'))}" aria-label="${esc(t('Find a file'))}">
    <ul class="nb-picklist"></ul>
    <fieldset class="nb-how"><label><input type="radio" name="how" value="link" checked>${ic(LINK)}<span><b>${esc(t('Link'))}</b> <small>${esc(t('Read where it is: no copy, notices changes'))}</small></span></label>
      <label><input type="radio" name="how" value="attach">${ic(CLIP)}<span><b>${esc(t('Attach'))}</b> <small>${esc(t('A copy goes in the notebook and moves with it'))}</small></span></label></fieldset>
    <div class="dialog-actions"><button type="button" class="secondary press" data-x>${esc(t('Cancel'))}</button><button type="submit" class="primary press" data-go></button></div></form>`;
  document.body.append(wrap);
  const picked = new Set<string>(), list = wrap.querySelector<HTMLElement>('.nb-picklist')!, go = wrap.querySelector<HTMLButtonElement>('[data-go]')!;
  const fill = (q: string) => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = all.filter(l => words.every(w => l.name.toLowerCase().includes(w))).slice(0, 200);
    list.innerHTML = hits.map(l => `<li><label><input type="checkbox" value="${esc(l.path)}"${picked.has(l.path) ? ' checked' : ''}><span>${esc(l.name)}</span><small>${esc(new Date(l.modified).toLocaleDateString(locale()))}</small></label></li>`).join('') || `<li class="hint">${esc(t('Nothing matches.'))}</li>`;
  };
  const count = () => { go.textContent = tn(picked.size, 'Add {n} file', 'Add {n} files'); go.disabled = !picked.size; };
  fill(''); count();
  const close = () => wrap.remove();
  wrap.querySelector<HTMLInputElement>('[data-s]')!.addEventListener('input', e => fill((e.target as HTMLInputElement).value));
  list.addEventListener('change', e => { const c = e.target as HTMLInputElement; if (c.checked) picked.add(c.value); else picked.delete(c.value); count(); });
  wrap.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  wrap.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-x]') || e.target === wrap) close(); });
  wrap.querySelector<HTMLInputElement>('[data-s]')!.focus();
  wrap.querySelector('form')!.addEventListener('submit', async e => {
    e.preventDefault(); if (!picked.size) return;
    const how = (new FormData(e.target as HTMLFormElement).get('how') as string) || 'link', chosen = all.filter(l => picked.has(l.path));
    close();
    if (how === 'link') { const n = await addLinks(chosen.map(l => ({ path: l.path, name: l.name, size: l.size, modified: l.modified }))); toast(tn(n, '{n} file linked.', '{n} files linked.'), 'ok'); return; }
    const h = host!, nb = h.nb(); let n = 0;
    for (const l of chosen) {
      if (l.size > LIMITS.fileBytes) { toast(t('{name} is too big to keep in a notebook (256 MB at most).', { name: l.name }), 'bad'); continue; }
      if ((nb.sources?.length ?? 0) >= LIMITS.sources) { toast(t('A notebook holds at most {n} sources.', { n: LIMITS.sources }), 'bad'); break; }
      try {
        const bytes = await F.readIndexed(l.path, { asked: true }), fileId = uid('nf');
        await h.be().putFile(fileId, bytes);
        (nb.sources ??= []).push({ id: uid('ns'), name: l.name, kind: 'attach', fileId, size: bytes.length, at: Date.now() }); n++;
      } catch (err) { toast(`${l.name}: ${String((err as Error)?.message ?? err)}`, 'bad'); }
    }
    await h.keep(); draw();
    toast(tn(n, '{n} file attached.', '{n} files attached.'), 'ok');
  });
}
