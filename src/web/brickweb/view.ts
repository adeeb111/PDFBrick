/* A website kept as one file (.brickweb), looked at offline: its pages with their links working, on three screens, with
   what is wrong with it, what can be made better, and its versions beside it. Nothing in it runs and nothing is fetched
   (page.ts). Every change goes into a draft (draft.ts), seen beside what the file has until it is kept or thrown away. */
import { esc, toast } from '../../app/dom';
import { t, tn } from '../../i18n/i18n';
import { backCrumb } from '../../app/nav';
import { addSheetTab, showTabOf, tabChanged } from '../../app/sheet-tabs';
import { unsavedElsewhere } from '../../app/state';
import { keyMenu } from '../../app/menu';
import { Archive, EXTRA, isPage, writeArchive, writeZip, type FileInfo } from './archive';
import { Broken } from './zip';
import { hold, make, desktop, type Held } from './place';
import { wholePage, Finder, decode, elements, type Whole } from './page';
import { checkSite, blocks, type Report } from './check';
import { generator } from './edit';
import { Draft } from './draft';
import { sha } from '../../inspect/hash';
import { rulesBytes, rulesIn, runRules, sealIn, sealOf, type Result } from './rules';
import { collectionsIn, contentBytes } from './content';
import { about, check, content, day, files, fileOf, ic, improvePanel, bar, rename, size, versions, type Desk, type Other, type Tab } from './panels';
import type { Seen } from './draw';
import type { Site } from '../site';

/** Why a file could not be opened, in the person's words. */
export function refused(e: unknown): string {
  const m = String((e as Error)?.message ?? e); if (m === 'too-large') return t('it is too large to open here'); if (m === 'not-warc') return t('it is damaged or not a website file');
  if (!(e instanceof Broken)) return m;
  if (e.why === 'newer') return t('it was made by a newer version. Update PDFBrick to open it');
  if (e.why === 'changed') return t('its contents are not what it says they are, so it may be damaged or tampered with');
  if (['bomb', 'overlap', 'too-many', 'name', 'path', 'twice'].includes(e.why)) return t('it is built in a way that is not safe to open');
  return t('it is damaged or not a website file');
}
const WEB = /\.(brickweb|wacz|warc|warc\.gz)$/i;
interface Chosen { name: string; bytes?: Uint8Array; path?: string; blob?: Blob }
async function choose(): Promise<Chosen | null> {
  const native = await import('../../app/native'), picked = await native.pickNative(false); if (picked) return picked[0] ?? null;
  /* (in the browser the file itself is kept, never read whole) */
  const file = await (await import('./panels')).pickFile('.brickweb,.wacz,.warc,.gz'); return file ? { name: file.name, blob: file } : null;
}
/** The file chosen in Web Studio's start screen. True once it is open. */
export async function pickWeb(): Promise<boolean> { const f = await choose(); return f ? openWeb(f) : false; }

/** The file as a website: a .brickweb as it is, a web archive turned into one (which is then still to be saved). */
async function load(f: Chosen): Promise<{ a: Archive; held: Held; fresh: boolean } | null> {
  if (/\.brickweb$/i.test(f.name)) { const held = await hold(f); return { a: await Archive.open(held.src), held, fresh: false }; }
  const { openWebArchive } = await import('./warc'), { memory } = await import('./place'); toast(t('Reading {name}…', { name: f.name }));
  const got = await openWebArchive(f.bytes ?? new Uint8Array(await f.blob!.arrayBuffer())); if (!got) { toast(t('{name} has no pages in it.', { name: f.name }), 'bad'); return null; }
  const held = await memory(out => writeArchive(out, { ...got, generator: generator() })); return { a: await Archive.open(held.src), held, fresh: true };
}
export async function openWeb(f: Chosen): Promise<boolean> {
  if (!WEB.test(f.name)) { toast(t('Choose a .brickweb, .wacz or .warc file.'), 'bad'); return false; }
  const there = document.querySelector<HTMLElement>('.webview');
  if (there) { showTabOf(there); toast(t('A website is already open. Close it first.')); return false; }
  try { const x = await load(f); if (!x) return false; show(x.a, x.held, f.name.replace(WEB, '') + '.brickweb', x.fresh); return true; } catch (e) { toast(t('{name} could not be opened: {reason}.', { name: f.name, reason: refused(e) }), 'bad'); return false; }
}

function show(a: Archive, held: Held, fileName: string, fresh: boolean) {
  const el = document.createElement('div');
  el.className = 'webview'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', a.manifest.name);
  let d = new Draft(a), finder = new Finder(d), now = a.manifest.start, whole: Whole | null = null, turn = 0, busy = false, stop = false, past: string[] = [], next: string[] = [], width = '', seen = false, dirty = { rules: false, content: false }, picking: ((i: number | null) => void) | null = null, settled = '[]'; const undo: string[] = [];
  const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
  const TABS: [Tab, string, string][] = [['about', t('About'), '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>'], ['check', t('Check'), '<path d="M9 11l3 3 8-8"/><path d="M20 12v7H5V5h9"/>'], ['improve', t('Improve'), '<path d="M5 19 16 8M14 6l4 4M6 5v4M4 7h4M18 15v4M16 17h4"/>'], ['content', t('Content'), '<path d="M4 6h16M4 12h16M4 18h10"/>'], ['files', t('Files'), '<path d="M4 6h6l2 2h8v10H4z"/>'], ['versions', t('Versions'), '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>']];
  el.innerHTML = `<header class="wsbar">
      <button class="rb press" data-v="close" data-close aria-label="${esc(t('Close'))}" title="${esc(t('Close'))}">${ic('<path d="m15 18-6-6 6-6"/>', true)}</button>${backCrumb(t('Website'))}
      <button class="rb press" data-v="back" aria-label="${esc(t('Previous page'))}" title="${esc(t('Previous page'))}">${ic('<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>', true)}</button>
      <button class="rb press" data-v="next" aria-label="${esc(t('Next page'))}" title="${esc(t('Next page'))}">${ic('<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>', true)}</button>
      <span class="wvat" dir="ltr"></span><button class="rb press" data-v="rename" aria-label="${esc(t('Rename'))}" title="${esc(t('Rename'))}">${ic('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}</button>
      <div class="seg" role="radiogroup" aria-label="${esc(t('Screen'))}">${[['', t('Computer'), '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20h8M12 16v4"/>'], ['768px', t('Tablet'), '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/>'], ['375px', t('Phone'), '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>']].map(([w, n, x]) => `<button role="radio" aria-checked="${w === ''}" data-width="${w}" aria-label="${esc(n)}" title="${esc(n)}">${ic(x)}</button>`).join('')}</div>
      <span class="spacer"></span>
      <span class="wvoff" role="note">${ic('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>')}${esc(t('Offline. Scripts do not run.'))}</span>
      <button class="secondary press" data-v="export" aria-haspopup="menu">${esc(t('Export…'))}</button>
      <button class="primary press" data-v="edit">${esc(t('Edit page'))}</button>
    </header>
    <div class="wsfiles wvjob" hidden><span role="status"></span><button class="secondary press" data-v="stop">${esc(t('Stop'))}</button></div>
    <div class="wsfiles wvdraft" hidden></div>
    <div class="wsmain"><aside class="wsside"><input class="wvfind" type="search" placeholder="${esc(t('Find a page or words'))}" aria-label="${esc(t('Find a page or words'))}"><div class="wvpages"></div></aside>
      <div class="wscanvas wvstage"></div>
      <aside class="wsside"><div class="wvtabs" role="tablist">${TABS.map(([k, n, x]) => `<button role="tab" aria-selected="${k === 'about'}" data-tab="${k}">${ic(x)}${esc(n)}</button>`).join('')}</div><div class="wvside"></div></aside></div>`;
  document.body.append(el);
  /* closing PDFBrick asks about it too: it may be behind another tab, out of sight */
  const listed = () => (unsaved() ? [a.manifest.name] : []); unsavedElsewhere.add(listed);
  /* while a page of it is open in Web Studio, it is changed and saved there only: two sets of changes would undo each other */
  let studio: typeof import('../studio') | null = null;
  const inStudio = () => { if (studio?.editedFrom() !== el) return false; toast(t('Web Studio is already open. Close it first.')); return true; };

  // ---------------------------------------------------------------- the page
  const frame = (html: string, label: string) => {
    const f = document.createElement('iframe');
    /* no allow-scripts: nothing in the page can run, so reading it from here (to follow its links) gives it nothing */
    f.setAttribute('sandbox', 'allow-same-origin'); f.title = label; f.style.width = width || '100%'; f.srcdoc = html;
    return f;
  };
  /** Side by side, a computer's screen is shown whole, made smaller to fit. */
  const fit = () => { for (const f of el.querySelectorAll<HTMLIFrameElement>('.wvstage figure iframe')) { const host = f.parentElement!, wide = host.clientWidth, k = width ? 1 : Math.min(1, wide / 1280), tall = host.clientHeight - 24; f.style.cssText = width ? `width:${width}` : `width:1280px;height:${tall / k}px;flex:none;max-width:none;align-self:flex-start;transform-origin:0 0;transform:scale(${k})`; } };
  const wire = (f: HTMLIFrameElement, page: string, hash = '') => f.addEventListener('load', () => {
    const doc = f.contentDocument; if (!doc) return;
    const jump = (h: string) => { const to = h && (doc.getElementById(h) ?? doc.getElementsByName(h)[0]); if (to) to.scrollIntoView(); else if (!h || h === 'top') f.contentWindow?.scrollTo(0, 0); };
    if (hash) jump(hash);
    const click = (e: Event) => {
      if (picking) { e.preventDefault(); e.stopPropagation(); const n = (e.target as Element | null)?.closest?.('[data-wb-n]')?.getAttribute('data-wb-n'); if (n) { const p = picking; picking = null; p(Number(n)); } return; }
      const link = (e.target as Element | null)?.closest?.('a, area'); if (!link) return;
      const href = link.getAttribute('href') ?? link.getAttribute('xlink:href'); if (href === null) return;
      e.preventDefault();
      const to = finder.follow(page, href);
      if ('out' in to) { toast(t('{address} is outside this website, so it was not opened.', { address: to.out.slice(0, 120) })); return; }
      if ('missing' in to) { toast(t('{name} is not in the site.', { name: to.missing.slice(0, 120) }), 'bad'); return; }
      if (to.to === page) { jump(to.hash); return; }
      if (isPage(to.to, d.info(to.to))) go(to.to, to.hash); else void saveFile(to.to);
    };
    doc.addEventListener('click', click, true); doc.addEventListener('auxclick', click, true);
    if (picking) doc.documentElement.style.cursor = 'crosshair';
  });
  const go = (p: string, hash = '') => { if (p !== now) { past.push(now); next = []; } now = p; void draw(hash); };
  async function draw(hash = '') {
    const mine = ++turn, stage = q('.wvstage'), at = d.info(now) as (FileInfo | undefined), other = desk.other;
    q('.wvat').innerHTML = `<b>${esc(now)}</b>${at?.url ? `<small>${esc(at.url)}</small>` : ''}`;
    (q('[data-v="back"]') as HTMLButtonElement).disabled = !past.length; (q('[data-v="next"]') as HTMLButtonElement).disabled = !next.length;
    for (const b of el.querySelectorAll<HTMLElement>('.wvpages [data-page]')) { const on = b.dataset.page === now; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    if (other && seen) { await drawSeen(mine, other); return; }
    let w: Whole, was: Whole | null = null;
    try { w = await wholePage(finder, now, true); if (other?.index.files.has(now)) was = await wholePage(other.finder, now); } catch (e) { if (mine === turn) stage.innerHTML = `<p class="hint" style="padding:24px">${esc(t('{name} could not be opened: {reason}.', { name: now, reason: refused(e) }))}</p>`; return; }
    if (mine !== turn || !el.isConnected) { w.free(); was?.free(); return; }
    whole?.free(); const both = w, old = was; whole = { ...w, free: () => { both.free(); old?.free(); } };
    stage.classList.toggle('two', !!other);
    const f = frame(w.html, now);
    if (other) {
      const none = document.createElement('p'); none.className = 'hint'; none.textContent = t('Not in this version.');
      const o = was ? frame(was.html, now) : none; if (o instanceof HTMLIFrameElement) wire(o, now);
      stage.replaceChildren(seeing(), box(o, other.label), box(f, t('Now'))); fit();
    } else stage.replaceChildren(f);
    wire(f, now, hash);
    if (w.left.length) toast(tn(w.left.length, '{n} file of this page could not be shown: {names}.', '{n} files of this page could not be shown: {names}.', { names: w.left.slice(0, 3).map(p => p.split('/').pop()).join(', ') }), 'bad');
  }
  const box = (x: HTMLElement, name: string) => { const f = document.createElement('figure'), c = document.createElement('figcaption'); c.textContent = name; f.append(c, x); return f; };
  const seeing = (words = '') => { const s = document.createElement('div'); s.className = 'wvsee'; s.innerHTML = `<button class="secondary press" data-v="see" aria-pressed="${seen}">${esc(seen ? t('Show the pages') : t('Mark what differs'))}</button><button class="secondary press" data-v="uncompare">${esc(t('Stop comparing'))}</button><span class="hint">${esc(words)}</span>`; return s; };
  /** The two drawn as pictures, what differs framed. */
  async function drawSeen(mine: number, other: Other) {
    const { compare } = await import('./draw'); let s: Seen | null;
    try { s = await job(t('Comparing the pages…'), () => compare(other.finder, finder, now, parseInt(width) || 1280)); } catch { toast(t('This page could not be drawn to compare it.'), 'bad'); seen = false; await draw(); return; }
    if (mine !== turn || !el.isConnected) return; if (!s) { seen = false; await draw(); return; } const stage = q('.wvstage'), pic = (c: HTMLCanvasElement | null, side: 'a' | 'b') => {
      if (!c) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = t('Not in this version.'); return p; }
      const x = c.getContext('2d')!; x.lineWidth = 3; x.strokeStyle = '#d92d20'; x.fillStyle = 'rgba(217,45,32,.08)'; for (const p of s.places) { const [y0, y1] = p[side], l = Math.max(2, p.x[0] - 8), r = Math.min(c.width - 2, p.x[1] + 8), h = Math.max(3, y1 - y0); x.fillRect(l, y0, r - l, h); x.strokeRect(l, y0 - 3, r - l, h + 6); }
      const w = document.createElement('div'); w.className = 'wvpic'; w.append(c); return w;
    };
    const l = pic(s.before, 'a'), r = pic(s.now, 'b'), n = s.places.length; stage.classList.add('two');
    stage.replaceChildren(seeing(!s.before || !s.now ? '' : n ? `${tn(n, '{n} place differs', '{n} places differ')} · ${s.share < 0.01 ? '<1' : Math.round(s.share * 100)}%` : t('This page looks the same.')), box(l, other.label), box(r, t('Now')));
    /* the two scroll together */
    let by: Element | null = null; for (const [x, y] of [[l, r], [r, l]]) x.addEventListener('scroll', () => { if (by && by !== x) return; by = x; y.scrollTop = x.scrollTop; requestAnimationFrame(() => { by = null; }); });
  }
  async function saveFile(p: string) {
    try { const b = await d.read(p); await (await import('../../app/native')).keepFile(p.split('/').pop()!, b, 'application/octet-stream'); } catch (e) { toast(t('{name} could not be opened: {reason}.', { name: p, reason: refused(e) }), 'bad'); }
  }

  // ---------------------------------------------------------------- the pages, and words in them
  const pages = () => [...d.paths()].filter(p => isPage(p, d.info(p))).map(p => [p, d.info(p)!] as const).sort(([p], [r]) => Number(r === d.start) - Number(p === d.start) || p.localeCompare(r));
  let finding = 0;
  function paintPages() {
    const host = q('.wvpages'), want = q<HTMLInputElement>('.wvfind').value.trim().toLowerCase(), mine = ++finding;
    const all = pages(), hits = want ? all.filter(([p, f]) => p.toLowerCase().includes(want) || (f.title ?? '').toLowerCase().includes(want)) : all;
    const row = (p: string, f: { title?: string }, more = '') => `<li><button class="wspage press${p === now ? ' on' : ''}" data-page="${esc(p)}"${p === now ? ' aria-current="page"' : ''}>${ic('<path d="M7 3h7l4 4v14H7zM14 3v4h4"/>')}<span><b>${esc(f.title || p.split('/').pop()!)}</b><small dir="auto">${more || esc(p)}</small></span></button></li>`;
    host.innerHTML = `<ul class="wsplist">${hits.slice(0, 300).map(([p, f]) => row(p, f)).join('')}</ul>${hits.length > 300 ? `<p class="hint">${esc(tn(hits.length - 300, 'and {n} more: type to narrow the list', 'and {n} more: type to narrow the list'))}</p>` : ''}${want.length > 2 ? `<h3 class="wvh">${esc(t('In the text'))}</h3><ul class="wsplist" data-words></ul>` : ''}`;
    if (want.length < 3) return;
    void (async () => {
      const list = q('[data-words]'); let n = 0, at = Date.now();
      for (const [p, f] of all) {
        if (mine !== finding || !el.isConnected || n >= 100) return;
        if (Date.now() - at > 30) { await new Promise(r => setTimeout(r)); at = Date.now(); }
        let text = ''; try { const html = decode(await d.read(p)); text = elements(html).filter(e => !/^(script|style|template|noscript|head|title)$/.test(e.tagName)).flatMap(e => e.childNodes.map(c => (c.nodeName === '#text' && 'value' in c ? c.value : ''))).join(' ').replace(/\s+/g, ' '); } catch { continue; }
        const i = text.toLowerCase().indexOf(want); if (i < 0) continue;
        n++; if (mine === finding) list.insertAdjacentHTML('beforeend', row(p, f, `${esc(text.slice(Math.max(0, i - 12), i))}<mark>${esc(text.slice(i, i + want.length))}</mark>${esc(text.slice(i + want.length, i + want.length + 40))}`));
      }
      if (!n && mine === finding) list.innerHTML = `<li class="hint">${esc(t('Not found.'))}</li>`;
    })();
  }

  // ---------------------------------------------------------------- work, and what it changed
  /** Something that takes a while: said, with how far it is, and stopped when asked. */
  async function job<T>(words: string, work: (step: (part: number) => boolean) => Promise<T>): Promise<T | null> {
    if (busy) { toast(t('Wait for what is running to finish, or stop it.')); return null; }
    busy = true; stop = false; const line = q('.wvjob'), says = line.querySelector('span')!; says.innerHTML = `${esc(words)} ${bar(0)}`;
    /* (what is over at once is not announced) */
    const late = setTimeout(() => { line.hidden = false; }, 250), fill = says.querySelector<HTMLElement>('i')!;
    try { const r = await work(part => { fill.style.width = `${Math.round(part * 100)}%`; return !stop && el.isConnected; }); return stop ? null : r; }
    finally { busy = false; clearTimeout(late); line.hidden = true; }
  }
  const unsaved = () => d.count > 0 || fresh || dirty.rules || dirty.content;
  function paintDraft() {
    tabChanged();
    const line = q('.wvdraft'); line.hidden = !unsaved(); if (line.hidden) return;
    const n = d.count, last = d.steps[d.steps.length - 1];
    line.innerHTML = `${ic('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}<span>${esc(fresh && !n ? t('Not saved as a .brickweb file yet.') : n ? tn(n, '{n} file changed, not saved yet.', '{n} files changed, not saved yet.') : t('Not saved yet.'))}</span>
      ${n && desk.other?.id !== 'file' ? `<button class="secondary press" data-v="before">${esc(t('Before and after'))}</button>` : ''}${last ? `<button class="secondary press" data-v="undo">${esc(t('Take back: {name}', { name: last.name }))}</button>` : ''}${n ? `<button class="secondary press" data-v="discard">${esc(t('Throw away'))}</button>` : ''}<button class="primary press" data-v="keep">${esc(fresh ? t('Save') : t('Keep as new version'))}</button>`;
  }
  /** The website is another now: everything read from it is read again. */
  function changed() {
    finder = new Finder(d); desk.report = null; desk.drawn = null; desk.results = null; now = d.where(now); if (!d.has(now)) now = d.start;
    past = past.map(p => d.where(p)).filter(p => d.has(p)); next = next.map(p => d.where(p)).filter(p => d.has(p)); paintPages(); paintDraft();
  }
  const desk: Desk = {
    get a() { return a; }, get d() { return d; }, get finder() { return finder; }, get page() { return now; }, tab: 'about', report: null, drawn: null, results: null, seal: null, rules: [], collections: [], other: null, job, go: p => go(p),
    async change(name, words, work, some = () => true) {
      if (inStudio()) return null;
      let r: Awaited<ReturnType<typeof work>> | null;
      try { const had = d.steps.length; r = await job(words, step => d.step(name, () => work(d, step), x => !stop && some(x))); if (r === null || stop || d.steps.length === had && !some(r)) { if (r !== null && !stop) toast(t('Nothing to change.')); return null; } } catch (e) { toast((e as Error).message === 'room' ? t('That is too much to change at once. Keep what is here first.') : t('Not done: {reason}', { reason: refused(e) }), 'bad'); return null; }
      undo.push(settled); settled = JSON.stringify(desk.collections); changed(); void draw(); await paint(); return r;
    },
    paint, touched(what) { dirty[what] = true; paintDraft(); },
    async compare(o) { desk.other = o; seen = false; paintDraft(); await Promise.all([draw(), desk.tab === 'versions' ? paint() : undefined]); },
    async check() { return desk.report ??= await job(t('Checking the website…'), async step => { const r = await checkSite(finder, d.missing, (n, all) => step(n / all)); return r.stopped ? null : r; }); },
    async drawnCheck() { const r = await desk.check(), { checkDrawn } = await import('./draw'); if (!r) return; const x = await job(t('Looking at every page…'), step => checkDrawn(finder, step)); if (!x) return; r.findings.push(...x.findings); desk.drawn = x; await paint(); },
    async test() { const { withPage, past: over } = await import('./draw'); desk.results = await job(t('Running the tests…'), step => runRules(d, desk.rules, { report: desk.report ?? undefined, step, fits: p => withPage(finder, p, 375, over) })); },
    restore, forget, save: saveFile, makeReady: () => makeReady(), verify,
    async pick(words) {
      const line = q('.wvjob'); if (busy) return null; line.hidden = false; line.querySelector('span')!.textContent = words; for (const f of el.querySelectorAll<HTMLIFrameElement>('.wvstage iframe')) if (f.contentDocument) f.contentDocument.documentElement.style.cursor = 'crosshair';
      const i = await new Promise<number | null>(r => { picking = r; }); line.hidden = true; for (const f of el.querySelectorAll<HTMLIFrameElement>('.wvstage iframe')) if (f.contentDocument) f.contentDocument.documentElement.style.cursor = ''; return i;
    },
    async differences() {
      const o = desk.other, { compare } = await import('./draw'); if (!o) return null; const list = pages().map(p => p[0]).filter(p => o.index.files.has(p));
      return job(t('Comparing the pages…'), async step => { const out: [string, number][] & { of?: number } = []; out.of = list.length; for (const [i, p] of list.entries()) { if (!step(i / list.length)) return out; try { out.push([p, (await compare(o.finder, finder, p, parseInt(width) || 1280)).share]); } catch { /* a page that cannot be drawn is not said to differ; the count below says it was not compared */ } } return out; });
    },
  };
  async function paint() {
    for (const b of el.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === desk.tab));
    const old = q('.wvside'), top = old.parentElement!.scrollTop, host = document.createElement('div'); host.className = 'wvside'; host.dataset.of = desk.tab;
    /* (the parts opened by hand stay open when the panel is drawn again) */
    const open = old.dataset.of === desk.tab ? [...old.querySelectorAll('details')].map(x => x.open) : [];
    old.replaceWith(host);
    if (desk.tab === 'about') about(desk, host); if (desk.tab === 'check') await check(desk, host); if (desk.tab === 'improve') improvePanel(desk, host); if (desk.tab === 'content') content(desk, host); if (desk.tab === 'files') files(desk, host); if (desk.tab === 'versions') versions(desk, host, otherFile);
    [...host.querySelectorAll('details')].forEach((x, i) => { if (open[i] !== undefined && !x.open) x.open = open[i]; }); if (host.isConnected) host.parentElement!.scrollTop = open.length ? top : 0;
  }
  async function otherFile() {
    const f = await choose(); if (!f) return; if (!WEB.test(f.name)) { toast(t('Choose a .brickweb, .wacz or .warc file.'), 'bad'); return; }
    try { const x = await load(f); if (x) await desk.compare({ id: 'other', label: f.name, index: x.a.index, finder: new Finder(fileOf(x.a)) }); } catch (e) { toast(t('{name} could not be opened: {reason}.', { name: f.name, reason: refused(e) }), 'bad'); }
  }

  // ---------------------------------------------------------------- kept, checked, and out again
  const failed = (e: unknown) => import('../../app/native').then(n => toast(n.changedElsewhere(e) ? t('{name} was changed by another program after it was opened here, so it was not saved over.', { name: a.manifest.name }) : t('Not saved: {reason}', { reason: e instanceof Broken ? refused(e) : n.fromDesktop(e) }), 'bad'));
  /** Writes the draft into the file as a new version. `seal`: what the last check found, kept with it. */
  async function keep(sealed?: { report: Report; results: Result[] }, forgets = false): Promise<boolean> {
    if (inStudio()) return false;
    const extra = new Map<string, Uint8Array | null>(); if (dirty.rules) extra.set(EXTRA.tests, rulesBytes(desk.rules)); if (dirty.content) extra.set(EXTRA.content, contentBytes(desk.collections));
    const all = d.now(), { start } = d; if (!all.has(start)) { toast(t('A website needs at least one page.'), 'bad'); return false; }
    const note = [...new Set(d.steps.map(s => s.name))].slice(0, 4).join(', '), where = held.path && !fresh ? { over: true as const } : { name: fileName };
    try {
      let h: Held | null;
      if (sealed) h = await job(t('Saving…'), () => make(held, async out => { const asked = extra.get(EXTRA.tests), rules = asked === undefined ? await a.hashOf(EXTRA.tests) : asked ? await sha('SHA-256', asked) : ''; const s = sealOf(a.manifest.index.sha256, rules, generator(), sealed.report, sealed.results); extra.set(EXTRA.seal, new TextEncoder().encode(JSON.stringify(s))); await writeArchive(out, { name: a.manifest.name, start, files: all, missing: d.missing, generator: generator(), was: a, extra }); }, where));
      else h = await job(t('Saving…'), () => make(held, out => writeArchive(out, { name: a.manifest.name, start, files: all, missing: d.missing, note, generator: generator(), was: a, extra, forget: forgets }), where));
      if (!h) return false; fresh = false; dirty = { rules: false, content: false }; await renew(await Archive.open(h.src), h); toast(t('Saved {name}.', { name: a.manifest.name })); return true;
    } catch (e) { await failed(e); return false; }
  }
  /** Everything checked; when all is well the file says so, for the app that puts the website online. */
  async function makeReady() {
    if (unsaved() && !await keep()) return;
    const bad = await job(t('Checking every file…'), step => a.verify(step)); if (!bad) return; if (bad.length) { toast(tn(bad.length, '{n} file is damaged: {names}.', '{n} files are damaged: {names}.', { names: bad.slice(0, 3).join(', ') }), 'bad'); return; }
    const r = await desk.check(); if (!r) return; if (desk.rules.length) { await desk.test(); if (!desk.results) return; } const wrong = blocks(r).length, missed = (desk.results ?? []).filter(x => !x.ok).length;
    if (wrong || missed) { desk.tab = 'check'; await paint(); toast([wrong ? tn(wrong, '{n} link or file does not work.', '{n} links or files do not work.') : '', missed ? tn(missed, '{n} test fails.', '{n} tests fail.') : ''].filter(Boolean).join(' '), 'bad'); return; }
    await keep({ report: r, results: desk.results ?? [] });
  }
  async function verify() { const bad = await job(t('Checking every file…'), step => a.verify(step)); if (bad) toast(bad.length ? tn(bad.length, '{n} file is damaged: {names}.', '{n} files are damaged: {names}.', { names: bad.slice(0, 3).join(', ') }) : t('Every file is as it was saved.'), bad.length ? 'bad' : undefined); }
  /** Asked before a website with broken links or files leaves; false when the person stays. */
  async function ready(): Promise<boolean> {
    const { ask } = await import('../../app/form');
    const bad = await job(t('Checking every file…'), step => a.verify(step)); if (!bad) return false;
    if (bad.length) { toast(tn(bad.length, '{n} file is damaged, so the website was not saved: {names}.', '{n} files are damaged, so the website was not saved: {names}.', { names: bad.slice(0, 3).join(', ') }), 'bad'); return false; }
    const r = await desk.check(); if (!r) return false;
    const n = blocks(r).length;
    return !n || ask(tn(n, '{n} link or file does not work. Save it anyway?', '{n} links or files do not work. Save it anyway?'), t('Save anyway'));
  }
  const plain = () => a.manifest.name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'website';
  async function toZip() {
    if (!await ready()) return;
    try { const done = await job(t('Saving…'), () => make(held, out => writeZip(out, a, d.now()), { name: `${plain()}.zip`, zip: true })); if (done) toast(t('Saved {name}.', { name: `${plain()}.zip` })); } catch (e) { await failed(e); }
  }
  async function toFolder() {
    if (!await ready()) return;
    const S = await import('../site'), dir = await S.pickFolder(); if (!dir) return;
    const { invoke } = await import('@tauri-apps/api/core'), rels: string[] = [], skipped: string[] = [];
    try {
      const there = await S.listSite(dir); if (there.length) { const { ask } = await import('../../app/form'); if (!await ask(t('That folder is not empty. Files with the same name are replaced. Save there?'))) return; }
      const done = await job(t('Saving…'), async step => {
        let n = 0; const all = [...d.paths()];
        for (const p of all) {
          if (!step(n++ / all.length)) throw new Error(t('Stopped'));
          /* (a folder takes a website's own kinds of file, up to 64 MB each, as Web Studio does; a .zip takes all) */
          if (d.info(p)!.size > 64_000_000) { skipped.push(p); continue; }
          try { await invoke('write_site_file', await d.read(p), { headers: { 'x-folder': encodeURIComponent(dir), 'x-name': encodeURIComponent(p) } }); rels.push(p); } catch (e) { if (/own files|inside the site|on Windows/.test(String(e))) skipped.push(p); else throw e; }
        }
        await invoke('finish_site_files', { path: dir, rels, keep: true }); return true;
      });
      if (done) toast(skipped.length ? tn(skipped.length, 'Saved, without {n} file a website folder does not take: {names}. Save as .zip keeps all.', 'Saved, without {n} files a website folder does not take: {names}. Save as .zip keeps all.', { names: skipped.slice(0, 3).join(', ') }) : t('Saved {name}.', { name: plain() }), skipped.length ? 'bad' : undefined);
    } catch (e) { await invoke('finish_site_files', { path: dir, rels, keep: false }).catch(() => undefined); if (!stop) await failed(e); }
  }
  /** The website, or the page shown, as a PDF opened in PDFBrick. */
  const MOST_PAGES = 1000;
  async function toPdf(one: boolean) {
    const P = await import('./to-pdf'), all = one ? [now] : pages().map(p => p[0]), list = all.slice(0, MOST_PAGES), title = one ? d.info(now)?.title || now : a.manifest.name;
    try {
      const r = await job(t('Making the PDF…'), step => P.toPdf(finder, list, { title, paper: /^en-(US|CA)|^es-MX/.test(navigator.language) ? 'letter' : 'a4', step })); if (!r) return;
      r.left.push(...all.slice(MOST_PAGES));
      await (await import('../../app/actions')).openFiles([{ name: `${title.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80)}.pdf`, bytes: r.bytes }]);
      toast(r.left.length ? tn(r.left.length, 'The PDF is open, without {n} page that could not be drawn.', 'The PDF is open, without {n} pages that could not be drawn.') : t('The PDF is open.'), r.left.length ? 'bad' : 'ok', el.classList.contains('tabbed') ? undefined : { label: t('Show it'), run: () => void leave() });
    } catch (e) { toast(t('The PDF could not be made: {reason}', { reason: refused(e) }), 'bad'); }
  }
  function exports(anchor: HTMLElement) {
    document.querySelector('.wvexport')?.remove(); const m = document.createElement('div'), r = anchor.getBoundingClientRect(); m.className = 'menu wvexport'; m.setAttribute('role', 'menu');
    Object.assign(m.style, { position: 'fixed', top: `${r.bottom + 4}px`, left: 'auto', right: `${Math.max(8, innerWidth - r.right)}px` });
    m.innerHTML = ([['zip', t('Website as .zip'), t('For any web host')], ...(desktop() ? [['folder', t('Website in a folder'), t('Its files, ready to put online')]] : []), ['pdf', t('Website as PDF'), t('Every page, links working, words searchable')], ['page', t('This page as PDF'), '']] as string[][]).map(([k, n, x]) => `<button role="menuitem" data-k="${k}"><b>${esc(n)}</b>${x ? `<small>${esc(x)}</small>` : ''}</button>`).join('');
    el.append(m); const km = keyMenu(m, { anchor, close: () => m.remove() });
    m.addEventListener('click', e => { const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k; if (!k) return; e.stopPropagation(); km.close(); if (k === 'zip') void toZip(); if (k === 'folder') void toFolder(); if (k === 'pdf' || k === 'page') void toPdf(k === 'page'); });
  }

  /** A new version of the file is open now (kept here, saved from Web Studio, or gone back to). */
  async function renew(b: Archive, h: Held) {
    a = b; held = h; d = new Draft(a); undo.length = 0; desk.other = null; seen = false; desk.seal = await sealIn(a); if (!dirty.rules) desk.rules = await rulesIn(a); if (!dirty.content) desk.collections = await collectionsIn(a); settled = JSON.stringify(desk.collections);
    changed(); await paint(); void draw();
  }
  /** The earlier versions taken out of the file, which then holds only what is shown now. */
  async function forget() {
    const { ask } = await import('../../app/form'), was = a.sizes.file; if (!await ask(t('Remove every earlier version? The original is in them, and this cannot be undone.'), t('Remove'), { cancelFirst: true })) return;
    if (await keep(undefined, true)) toast(t('{size} saved', { size: size(Math.max(0, was - a.sizes.file)) }));
  }
  async function restore(id: string) {
    const { ask } = await import('../../app/form');
    if (!await ask(t('Go back to this version? What is here now stays in the list of versions.'), t('Go back to it'))) return;
    const i = await a.version(id), v = a.manifest.versions.find(x => x.id === id)!;
    await desk.change(t('Back to {name}', { name: day(v.at) }), t('Going back…'), async x => { x.clear(); for (const p of a.index.files.keys()) if (!i.files.has(p)) x.changes.set(p, null); for (const [p, f] of i.files) if (a.index.files.get(p)?.sha256 !== f.sha256) x.changes.set(p, f); x.missing = i.missing; return x.changes.size; }, n => n > 0) !== null && await keep();
  }
  async function editPage() {
    studio = await import('../studio');
    const { editWeb } = studio, site: Site = { name: a.manifest.name, files: new Map(), changed: new Set(), web: { a, held, gone: new Set(), start: d.start, missing: d.missing, saved: (b, h) => { fresh = false; void renew(b, h); } } };
    /* (what is changed here and not kept yet goes along, and is saved with the page) */
    for (const [p, f] of d.changes) if (!f) site.web!.gone.add(p); else { site.files.set(p, await d.read(p)); site.changed.add(p); }
    try { await editWeb(site, now, el); } catch (e) { toast(t('{name} could not be opened: {reason}.', { name: now, reason: refused(e) }), 'bad'); }
  }
  async function leave() {
    if (unsaved()) { const { askUnsaved } = await import('../../app/form'), x = await askUnsaved(t('Save the changes to {name}?', { name: a.manifest.name })); if (!x) return; if (x === 'save' && !await keep()) return; }
    stop = true; turn++; picking?.(null); whole?.free(); unsavedElsewhere.delete(listed); el.remove();
  }

  new ResizeObserver(() => { if (desk.other && !seen) fit(); }).observe(q('.wvstage'));
  let typing = 0;
  q('.wvfind').addEventListener('input', () => { clearTimeout(typing); typing = window.setTimeout(paintPages, 250); });
  el.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v],[data-page],[data-width],[data-tab]'); if (!b) return;
    if (b.dataset.page) { go(b.dataset.page); return; }
    if (b.dataset.width !== undefined) { width = b.dataset.width; for (const x of el.querySelectorAll('[data-width]')) x.setAttribute('aria-checked', String(x === b)); if (desk.other) { if (seen) void draw(); else fit(); } else for (const f of el.querySelectorAll<HTMLElement>('.wvstage iframe')) f.style.width = width || '100%'; return; }
    if (b.dataset.tab) { desk.tab = b.dataset.tab as Tab; await paint(); return; }
    switch (b.dataset.v) {
      case 'close': await leave(); break;
      case 'back': { const p = past.pop(); if (p) { next.push(now); now = p; await draw(); } break; }
      case 'next': { const p = next.pop(); if (p) { past.push(now); now = p; await draw(); } break; }
      case 'stop': stop = true; if (picking) { const p = picking; picking = null; p(null); } break;
      case 'rename': await rename(desk, now); break;
      case 'before': await desk.compare({ id: 'file', label: t('Before'), index: a.index, finder: new Finder(fileOf(a)) }); break;
      case 'undo': { if (inStudio()) break; const n = d.undo(), c = undo.pop(); if (n === null) break; if (c !== undefined) { desk.collections = JSON.parse(c); settled = c; } if (!d.count && desk.other?.id === 'file') { desk.other = null; seen = false; } changed(); void draw(); await paint(); break; }
      case 'discard': { if (inStudio()) break; const { ask } = await import('../../app/form'); if (!await ask(t('Throw away every change that is not saved?'), t('Throw away'))) break; dirty = { rules: false, content: false }; await renew(a, held); break; }
      case 'keep': await keep(); break;
      case 'see': seen = !seen; await draw(); break;
      case 'uncompare': await desk.compare(null); break;
      case 'export': exports(b); break;
      case 'edit': await editPage(); break;
    }
  });
  /* a tab beside the open files */
  addSheetTab(el, () => a.manifest.name, () => unsaved(), '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/>', '.wvfind');
  void renew(a, held);
}
