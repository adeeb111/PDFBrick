/* What Notes gives Ask (agent/chat-ui.ts), the same Ask as beside a PDF: the notebook's pages and its sources (files
   linked from Your files, or attached) to read, the bar at the top of Ask that lists those sources, and an answer put
   into the page. A cited page or source opens through notebook.ts openCited. */
import { plainPath } from '../core/paths';
import { esc, toast } from '../app/dom';
import { t, tn, locale } from '../i18n/i18n';
import { uid, LIMITS, type Backend, type Notebook, type NSource, type NMade } from './store';
import { notebookDocs, answerHtml, asksWhatChanged, whatChanged, pageText, NOTE, SRC, type Readers } from './ask';
import type { Doc, Passage } from '../agent/find';
import type { Cite, Reply } from '../agent/chat';
import type { Here } from '../agent/here';
import type { Unit } from '../search/extract';

/** What the panel needs from the notebook window. */
export interface Host {
  nb(): Notebook;
  be(): Backend;
  keep(): Promise<void>;
  /** lets go of kept files, once the notebook is kept without them */ dropFiles(ids: string[]): void;
  /** puts html at the end of the page shown */ intoPage(html: string): void;
  /** the page shown */ pageId(): string;
  /** versions of this notebook's pages (note: keys) */ lookup(key: string): Promise<string | null | undefined>;
  /** keeps what a saved answer was made from, with the page */ keepMade(m: NMade): Promise<void>;
}
/** A notebook, as Ask has it. */
export interface Book {
  /** What Ask reads: this notebook's pages and sources; `skipped`: the sources that could not be read, by name. */
  docs(): Promise<{ docs: Doc[]; skipped: string[] }>;
  /** Your files are read too (chosen in the bar). */
  allFiles(): boolean;
  /** The page shown, as a file of one page ("summarize this"); undefined when nothing is on it. */
  here(): (Here & { current: number; path: string }) | undefined;
  /** What an answer kept for a question is about. */
  mark(): string;
  /** "What changed…": the versions of the documents here compared; null for another question. */
  changed(q: string, docs: Doc[]): Promise<Reply | null>;
  /** Puts an answer at the end of the page shown. */
  save(q: string, text: string, cites: Cite[]): Promise<void>;
  /** Draws the bar of sources in this element, and again as they change. */
  strip(el: HTMLElement): Promise<void>;
  /** A button in the bar. */
  press(b: HTMLElement): Promise<void>;
}

const desk = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const ic = (d: string) => `<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const LINK = '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>';
const CLIP = '<path d="m20 12-8.5 8.5a5 5 0 0 1-7-7L13 5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 8"/>';
const CHANGED = '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>';
const X = '<path d="M6 6l12 12M18 6 6 18"/>';

/** Attached files' words, read once while Notes is open (let go when it closes). */
const words = new Map<string, Unit[]>();
let host: Host | null = null, panel: HTMLElement | null = null, all = false;
/** The index's version of each linked file (to say a file changed since it was added), as last looked at. */
let versions = new Map<string, number>();

export function freeAsk() { words.clear(); versions = new Map(); host = null; panel = null; all = false; }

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
    /* (one its author does not let an assistant read is left out, and named as such) */
    if (/\.pdf$/i.test(s.name) && await (await import('../core/pdf-rights')).refusedOf(bytes, 'ai')) return null;
    const F = await import('../search/folders');
    const u = await F.wordsOfBytes(s.name, bytes);
    words.set(s.fileId, u);
    return u;
  },
};

/** Notes, as the bar and Ask use it (set as Notes opens Ask, or adds sources). */
export function hostIs(h: Host) { host = h; }
/** Another notebook is shown, or its sources changed elsewhere. */
export async function notebookChanged() { if (panel?.isConnected) { await readVersions(); draw(); } }

/** A page's name, as an answer gives it. */
const pageOf = (id: string) => { for (const s of host?.nb().sections ?? []) { const p = s.pages.find(x => x.id === id); if (p) return p; } return undefined; };
/** The notebook in Notes, for Ask: one while Notes is open, whichever notebook it shows. */
export const bookForAsk: Book = {
  async docs() {
    await readVersions();
    const nb = host!.nb(), got = await notebookDocs(nb, readers), at = `${NOTE}${host!.pageId()}`;
    /* (a linked file goes by its own path, an attached one by its name too: hidden text in it is looked for by that) */
    const pathOf = (p: string) => { const s = p.startsWith(SRC) ? nb.sources?.find(x => `${SRC}${x.id}` === p) : undefined; return s ? (s.kind === 'link' && s.path ? s.path : `${p}/${s.name}`) : p; };
    return { docs: got.docs.map(d => ({ ...d, path: pathOf(d.path), ...(d.path === at ? { front: true } : {}) })), skipped: got.skipped };
  },
  allFiles: () => all,
  here() {
    const p = pageOf(host!.pageId()); if (!p) return undefined;
    const body = pageText(p), title = p.title.trim(); if (!body && !title) return undefined;
    return { name: title || body.slice(0, 60), rev: `${p.id}:${p.at}`, path: `${NOTE}${p.id}`, pages: 1, current: 0, outline: async () => [], text: async () => `${title ? `${title}\n` : ''}${body}`, go: () => undefined };
  },
  mark: () => `book:${host!.nb().id}`,
  async changed(q, docs) {
    const a = asksWhatChanged(q) ? await whatChanged(docs, q) : null;
    return a?.found ? { kind: 'answer', text: a.text, cites: a.cites.map((c: Passage) => ({ path: c.path, name: c.name, where: c.where, page: c.page, quote: c.text.split('\n')[0].slice(0, 200) })), from: 'files', fixed: [] } : null;
  },
  async save(q, text, cites) {
    const h = host!, from = cites.filter(c => c.path && !c.path.startsWith('pack:') && !c.path.startsWith('pin:'));
    h.intoPage(answerHtml(q, { text, cites: from as unknown as Passage[] }, { q: t('Asked:'), from: t('From:'), page: n => t('page {n}', { n }) }, c => c.name));
    /* and what it was made from, so the page can say when a source changes (attached copies never do) */
    const { madeNow } = await import('../core/madefrom'), here = h.pageId();
    const made = from.flatMap(c => (c.path.startsWith(NOTE) ? (c.path.slice(NOTE.length) === here ? [] : [{ key: c.path, name: c.name }]) : /^(?:src|tab|open):/.test(c.path) ? [] : [{ key: `file:${c.path}`, name: c.name }]));
    if (made.length) await h.keepMade({ ...(await madeNow(made, h.lookup)), q });
    toast(t('Put at the end of the page.'), 'ok');
  },
  async strip(el) { panel = el; await readVersions(); draw(); },
  async press(b) {
    const k = b.dataset.q;
    if (k === 'add') await addFromYourFiles();
    else if (k === 'attach') await attachSources();
    else if (k === 'rm') await removeSource(b.dataset.id!);
    else if (k === 'scope') { all = b.dataset.v === 'all'; draw(); panel?.querySelector<HTMLElement>(`[data-v="${b.dataset.v}"]`)?.focus(); }
    else if (k === 'seen') { const s = host?.nb().sources?.find(x => x.id === b.dataset.id), v = s?.path ? versions.get(s.path) : undefined; if (s && v !== undefined) { s.ver = v; await host!.keep(); draw(); } }
  },
};

function draw() {
  if (!panel || !host) return;
  const nb = host.nb(), src = nb.sources ?? [];
  const row = (s: NSource) => {
    const gone = s.kind === 'link' && desk() && !versions.has(s.path ?? '');
    const changed = s.kind === 'link' && !gone && s.ver !== undefined && versions.get(s.path ?? '') !== undefined && versions.get(s.path ?? '') !== s.ver;
    const flag = gone ? `<span class="nb-flag bad" role="img" aria-label="${esc(t('Not found on this computer'))}" title="${esc(t('Not found on this computer'))}">${ic(CHANGED)}</span>`
      : changed ? `<span class="nb-flag" role="img" aria-label="${esc(t('Changed since it was added'))}" title="${esc(t('Changed since it was added'))}">${ic(CHANGED)}</span>` : '';
    return `<li class="nb-src"><span class="nb-srck" role="img" aria-label="${esc(s.kind === 'link' ? t('Linked') : t('Attached'))}" title="${esc(s.kind === 'link' ? t('Linked: read where it is') : t('Attached: kept in the notebook'))}">${ic(s.kind === 'link' ? LINK : CLIP)}</span><span class="nb-srcn" title="${esc(plainPath(s.path ?? s.name))}">${esc(s.name)}</span>${flag}${changed ? `<button class="lnk" data-q="seen" data-id="${esc(s.id)}">${esc(t('Mark seen'))}</button>` : ''}<button class="iconbtn" data-q="rm" data-id="${esc(s.id)}" aria-label="${esc(t('Remove {name} from the sources', { name: s.name }))}">${ic(X)}</button></li>`;
  };
  const seg = (v: string, label: string, on: boolean) => `<button class="press" data-q="scope" data-v="${v}" aria-pressed="${on}">${esc(label)}</button>`;
  panel.innerHTML = `${desk() ? `<div class="seg asksegs" role="group" aria-label="${esc(t('What Ask reads'))}">${seg('book', t('This notebook'), !all)}${seg('all', t('And Your files'), all)}</div>` : ''}
    <div class="nb-askhead"><h3>${esc(t('Sources'))} <small>${src.length}</small></h3>
      ${desk() ? `<button class="secondary press" data-q="add">${ic(LINK)}<span>${esc(t('From Your files'))}</span></button>` : ''}
      <button class="secondary press" data-q="attach">${ic(CLIP)}<span>${esc(t('Attach'))}</span></button></div>
    ${src.length ? `<ul class="nb-srcs">${src.map(row).join('')}</ul>` : `<p class="hint">${esc(t('Ask reads this notebook\'s pages. Add files to ask them too.'))}</p>`}`;
}

async function removeSource(id: string) {
  const h = host!, nb = h.nb(), s = nb.sources?.find(x => x.id === id); if (!s) return;
  if (s.kind === 'attach') {
    const { ask } = await import('../app/form');
    if (!(await ask(t('Remove {name}? The copy kept in this notebook goes too.', { name: s.name }), t('Remove')))) return;
    if (s.fileId) { words.delete(s.fileId); h.dropFiles([s.fileId]); }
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
    const found = all.filter(l => words.every(w => l.name.toLowerCase().includes(w))), hits = found.slice(0, 200);
    list.innerHTML = hits.map(l => `<li><label><input type="checkbox" value="${esc(l.path)}"${picked.has(l.path) ? ' checked' : ''}><span>${esc(l.name)}</span><small>${esc(new Date(l.modified).toLocaleDateString(locale()))}</small></label></li>`).join('') || `<li class="hint">${esc(t('Nothing matches.'))}</li>`;
    if (found.length > hits.length) list.insertAdjacentHTML('beforeend', `<li class="hint">${esc(t('The first {n} of {all} are shown. Type more to find fewer.', { n: hits.length, all: found.length.toLocaleString(locale()) }))}</li>`);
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
