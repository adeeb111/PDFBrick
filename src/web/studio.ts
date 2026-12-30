/* Web Studio: a web page edited the way it looks (GrapesJS, bundled, loaded only when opened) or as code, and saved
   back changing only what was changed (source.ts). Pages open from a file, from a template, or blank. Nothing on the
   page runs while it is edited: scripts, frames and handlers stay out of the editor and go back into the file as they
   were. Nothing is fetched: pictures added here are put into the page itself. */
import { SaveLine } from '../core/save-turn';
import { keepVarShorthands } from './css-vars';
import { esc, toast, openPicker } from '../app/dom';
import { t, tn, currentLang } from '../i18n/i18n';
import { backCrumb } from '../app/nav';
import { addSheetTab, moveTab, nameTab, parkSheet, showTabOf, tabChanged } from '../app/sheet-tabs';
import { keyMenu } from '../app/menu';
import { TEMPLATES } from './template-list';
import { Assets, needs, local, withFiles, sheetNeeds, join } from './assets';
import { editorWords } from './editor-words';
import type { Site } from './site';
import { sections, LAYOUTS } from './sections';
import type { Finding } from './design-check';
import { openTimeline, putMotion, takeMotion, type Track } from './motion';
import { prepare, rebuild, withoutNumbers, unsafe, canonDom, type Original } from './source';
import { state, unsavedElsewhere } from '../app/state';
import type { Editor, Component, CssRule } from 'grapesjs';

async function template(id: string): Promise<string> {
  const all: Record<string, () => Promise<{ default: string }>> = {
    landing: () => import('./templates/landing.html?raw'), portfolio: () => import('./templates/portfolio.html?raw'),
    business: () => import('./templates/business.html?raw'), menu: () => import('./templates/menu.html?raw'),
    event: () => import('./templates/event.html?raw'), pricing: () => import('./templates/pricing.html?raw'),
    resume: () => import('./templates/resume.html?raw'), help: () => import('./templates/help.html?raw'),
    blog: () => import('./templates/blog.html?raw'), soon: () => import('./templates/soon.html?raw'),
  };
  return (await all[id]()).default;
}
const BLANK = '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>New page</title>\n  <style>\n    body { margin: 0; font-family: system-ui, sans-serif; color: #1d1d1f; line-height: 1.55; }\n  </style>\n</head>\n<body>\n  <h1>A new page</h1>\n  <p>Drag blocks in from the left.</p>\n</body>\n</html>\n';

/** A page to edit: its text, and how the file had it (its encoding, a byte order mark) so it is saved the same way. */
interface Page { name: string; path?: string; stamp?: string; src: string; enc?: string; bom?: boolean }

const ic = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

/* a page waiting for a part being sketched in Draw (Sketch a part): Convert ▸ Web page puts it in */
let sketchInto: ((html: string, css: string) => void) | null = null;
/* the drawing it is sketched in: the page keeps waiting for that one while other tabs are looked at */
let sketchDoc: string | null = null;
/** Where Convert ▸ Web page should put its part instead of opening a new page: the Studio put aside for it. */
export const sketchTarget = () => (!sketchDoc || sketchDoc === state.activeDoc ? sketchInto : null);
/* the start screen shown now, and the saved website a page being edited came from (its window) */
let shown: { el: HTMLElement; path?: string; close: () => Promise<void> } | null = null;
let starting: HTMLElement | null = null, from: HTMLElement | null = null;
export const editedFrom = () => (document.querySelector('.webstudio') ? from : null);

/** The window to open a page in: a new one, or the one there while it still shows its start screen. Null when it has a
 *  page open: that one comes to the front instead, and says so. */
function ownWindow(): HTMLElement | null {
  const there = document.querySelector<HTMLElement>('.webstudio');
  if (there) {
    showTabOf(there);
    if (there === starting && there.classList.contains('tabbed') && !there.querySelector('.wsnewsite')) { from = null; return there; }
    toast(t('Web Studio is already open. Close it first.')); return null;
  }
  from = null;
  const el = document.createElement('div');
  el.className = 'webstudio'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Web Studio'));
  document.body.append(el);
  /* a tab beside the open files */
  addSheetTab(el, () => t('Web Studio'), () => false, '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M10 9v11"/>', '.wsgjs iframe');
  return el;
}

/** Opens Web Studio: on a page from a file or a template, or on its start screen. */
export async function openStudio(page?: Page | { template: string }) {
  /* one Studio at a time: the one open (perhaps with changes) is not thrown away; one put aside while a part is
     sketched in Draw comes back */
  const open = document.querySelector<HTMLElement>('.webstudio');
  if (open?.hidden && !open.classList.contains('tabbed')) { open.hidden = false; sketchInto = null; return; }
  if (open?.classList.contains('tabbed') && !page) { showTabOf(open); return; }
  /* the page open already comes to the front; another one takes its place, and changes in the first are asked about */
  if (open && page && shown?.el === open) {
    showTabOf(open);
    if (!('template' in page) && page.path && page.path === shown.path) return;
    await shown.close();
    if (open.isConnected) return;
  }
  const el = ownWindow(); if (!el) return;
  if (page && 'template' in page) { await edit(el, { name: `${page.template}.html`, src: await template(page.template) }); return; }
  if (page) { await edit(el, page); return; }
  start(el);
}

function start(el: HTMLElement) {
  starting = el;
  el.innerHTML = `<header class="wsbar"><button class="rb press" data-w="close" aria-label="${esc(t('Close'))}" title="${esc(t('Close'))}">${ic('<path d="m15 18-6-6 6-6"/>')}</button>${backCrumb(t('Web Studio'))}<span class="spacer"></span><button class="secondary press" data-w="close">${esc(t('Close'))}</button></header>
    <div class="wsstart"><h1>${esc(t('Web Studio'))}</h1><p class="hint">${esc(t('Edit a web page the way it looks, or as code. Saving changes only what you changed.'))}</p>
      <div class="wscards wsfirst">
        <button class="wscard press" data-w="open">${ic('<path d="M4 6h6l2 2h8v10H4z"/>')}<b>${esc(t('Open a page…'))}</b><span>${esc(t('An .html file on this PC'))}</span></button>
        <button class="wscard press" data-w="newsite">${ic('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/>')}<b>${esc(t('New website'))}</b><span>${esc(t('Several pages, one look, a menu'))}</span></button>
        <button class="wscard press" data-w="opensite">${ic('<path d="M3 7h6l2 2h10v10H3z"/><path d="M12 13h5"/>')}<b>${esc(t('Open a website folder…'))}</b><span>${esc(t('Its pages, style sheet and pictures'))}</span></button>
        <button class="wscard press" data-w="openweb">${ic('<path d="M5 4h14v16H5z"/><path d="M5 8h14M8 12h8M8 15.5h5"/>')}<b>${esc(t('Open a one-file website…'))}</b><span>${esc(t('A .brickweb file'))}</span></button>
        <button class="wscard press" data-w="blank">${ic('<path d="M6 3h9l4 4v14H6zM14 3v5h5"/>')}<b>${esc(t('Blank page'))}</b><span>${esc(t('Start from nothing'))}</span></button>
      </div><h2 class="wstplh">${esc(t('Templates'))}</h2><div class="wscards wstpls">
        ${TEMPLATES().map(x => `<button class="wscard press" data-tpl="${x.id}">${ic(x.icon)}<b>${esc(x.name)}</b><span>${esc(x.what)}</span></button>`).join('')}
      </div></div>`;
  /* the start screen's clicks stop once a page is open (the editor has its own; this one's Close would skip asking) */
  const go = async (page: Page, ctx?: SiteCtx) => { el.onclick = null; await edit(el, page, ctx); };
  el.onclick = async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-w],[data-tpl]'); if (!b) return;
    if (b.dataset.tpl) { await go({ name: `${b.dataset.tpl}.html`, src: await template(b.dataset.tpl) }); return; }
    if (b.dataset.w === 'close') { el.remove(); return; }
    if (b.dataset.w === 'blank') { await go({ name: 'page.html', src: BLANK }); return; }
    if (b.dataset.w === 'open') { const p = await pickPage(); if (p) await go(p); }
    if (b.dataset.w === 'openweb') { if (await (await import('./brickweb/view')).pickWeb()) el.remove(); }
    if (b.dataset.w === 'newsite') newSiteForm(el, go);
    if (b.dataset.w === 'opensite') { const got = await openSiteFolder(); if (got) await go({ name: got.rel, src: (await import('./site')).textOf(got.site, got.rel)! }, got); }
  };
}

/** The new website form, in place of the start screen's cards: the site's name, its pages and its accent colour. */
function newSiteForm(el: HTMLElement, go: (page: Page, ctx?: SiteCtx) => Promise<void>) {
  const box = el.querySelector<HTMLElement>('.wscards')!;
  el.querySelector('.wstplh')?.remove(); el.querySelector('.wstpls')?.remove();
  const L = LAYOUTS(t).filter(l => l.id !== 'blank');
  box.outerHTML = `<form class="wsnewsite"><h2>${esc(t('New website'))}</h2>
    <label>${esc(t('Name of the site'))}<input name="name" required maxlength="60" value="${esc(t('My site'))}"></label>
    <fieldset><legend>${esc(t('Pages'))}</legend>${L.map(l => `<label class="wscheckrow"><input type="checkbox" name="p" value="${l.id}"${l.id === 'home' ? ' checked disabled' : l.id === 'prices' ? '' : ' checked'}><span><b>${esc(l.name)}</b> <small>${esc(l.what)}</small></span></label>`).join('')}</fieldset>
    <label class="wscol">${esc(t('Accent colour'))}<input type="color" name="accent" value="#2457c5"></label>
    <div class="row"><button type="button" class="secondary press" data-back>${esc(t('Back'))}</button><button class="primary press">${esc(t('Make the site'))}</button></div></form>`;
  const form = el.querySelector<HTMLFormElement>('.wsnewsite')!;
  form.querySelector<HTMLInputElement>('[name="name"]')!.select();
  form.querySelector('[data-back]')!.addEventListener('click', e => { e.stopPropagation(); start(el); });
  form.onsubmit = async e => {
    e.preventDefault();
    const S = await import('./site'), M = await import('./sections');
    const name = (form.elements.namedItem('name') as HTMLInputElement).value.trim() || t('My site');
    const picked = ['home', ...[...form.querySelectorAll<HTMLInputElement>('[name="p"]:checked:not(:disabled)')].map(x => x.value)];
    const site = S.newSite(name, picked, t, { ...M.LOOK, accent: (form.elements.namedItem('accent') as HTMLInputElement).value }, currentLang());
    await go({ name: 'index.html', src: S.textOf(site, 'index.html')! }, { site, rel: 'index.html' });
  };
}

/** A website folder opened: on the desktop the folder itself (saved back into it); in the browser its files read
 *  through the folder picker (saved as a .zip). A folder with no pages can start a new site. */
async function openSiteFolder(): Promise<SiteCtx | null> {
  const S = await import('./site');
  let site: Site;
  if (S.isDesktop()) {
    const dir = await S.pickFolder(); if (!dir) return null;
    let got: Awaited<ReturnType<typeof S.readSite>>;
    try { got = await S.readSite(dir); } catch (e) { toast(String((e as Error)?.message ?? e), 'bad'); return null; }
    site = got.site;
    if (got.left) toast(tn(got.left, '{n} file of the folder was left out (too large, or not readable).', '{n} files of the folder were left out (too large, or not readable).'), 'bad');
  } else {
    const files = await new Promise<File[]>(res => {
      const input = document.createElement('input'); input.type = 'file'; input.multiple = true;
      (input as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
      input.onchange = () => res([...input.files ?? []]); input.addEventListener('cancel', () => res([])); openPicker(input);
    });
    if (!files.length) return null;
    const top = (files[0].webkitRelativePath || files[0].name).split('/')[0];
    site = { name: top, files: new Map(), changed: new Set() };
    let total = 0, left = 0;
    for (const f of files) {
      const rel = (f.webkitRelativePath || f.name).split('/').slice(1).join('/');
      if (!rel || rel.split('/').some(x => x.startsWith('.') || x === 'node_modules')) continue;
      if (total + f.size > S.MAX_BYTES || site.files.size >= S.MAX_FILES) { left++; continue; }
      total += f.size; site.files.set(rel, new Uint8Array(await f.arrayBuffer()));
    }
    if (left) toast(tn(left, '{n} file of the folder was left out (too large, or not readable).', '{n} files of the folder were left out (too large, or not readable).'), 'bad');
  }
  const pages = S.pagesOf(site);
  if (!pages.length) {
    const { ask } = await import('../app/form');
    if (!await ask(t('This folder has no web pages. Start a new site in it?'))) return null;
    const fresh = S.newSite(site.name, ['home', 'about', 'contact'], t, undefined, currentLang());
    for (const [k, v] of site.files) if (!fresh.files.has(k)) fresh.files.set(k, v);
    fresh.dir = site.dir; site = fresh;
  }
  const rel = S.pagesOf(site)[0];
  return { site, rel };
}

/** A page of a website kept as one file (.brickweb), to edit; Save writes a new version into that file. `own`: the window
 *  showing that website, which comes back when this one closes. */
export async function editWeb(site: Site, rel: string, own: HTMLElement) {
  await (await import('./brickweb/edit')).ensure(site, rel);
  const el = ownWindow(); if (!el) return;
  from = own;
  await edit(el, { name: rel, src: (await import('./site')).textOf(site, rel) ?? '' }, { site, rel });
}

/** A web page opened from Explorer's right-click menu (Edit with PDFBrick Web Studio): Save writes back into it. */
export async function editFile(f: { name: string; bytes: Uint8Array; path?: string; stamp?: string }) {
  const page = await pageOf(f); if (page) await openStudio(page);
}

/** An .html file chosen by the person (the desktop app's own dialog, so Save can write it back). */
async function pickPage(): Promise<Page | null> {
  const native = await import('../app/native');
  let files: { name: string; bytes: Uint8Array; path?: string; stamp?: string }[] | null = await native.pickNative(false);
  if (files === null) files = await (await import('../app/actions')).pickFiles('.html,.htm', false);
  const f = files?.[0]; if (!f) return null;
  return pageOf(f);
}

/** A web page file made ready for editing; null (said why) when it is not one or is too large. */
async function pageOf(f: { name: string; bytes: Uint8Array; path?: string; stamp?: string }): Promise<Page | null> {
  if (!/\.html?$/i.test(f.name)) { toast(t('Web Studio opens web pages (.html). Open other files from the start screen.'), 'bad'); return null; }
  if (f.bytes.length > 8_000_000) { toast(t('This page is too large to edit here (over 8 MB).'), 'bad'); return null; }
  const { text, enc } = (await import('./charset')).read(f.bytes);
  return { name: f.name, path: f.path, stamp: f.stamp, src: text, enc, bom: f.bytes[0] === 0xef && f.bytes[1] === 0xbb && f.bytes[2] === 0xbf };
}

// ---------------------------------------------------------------- editing
/* the editing view's own rules: nothing in the page may run, load or send anything (the app's rules stand too) */
const CANVAS = '<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; form-action \'none\'; base-uri \'none\'; img-src data: blob:; media-src data: blob:; style-src \'unsafe-inline\'; font-src data:"></head><body></body></html>';
type Style = Record<string, string>;
const styleText = (st: Style) => Object.entries(st).map(([k, v]) => `${k}:${v}`).join(';');
const parseStyle = (text: string): Style => { const o: Style = {}; for (const d of text.split(';')) { const i = d.indexOf(':'); if (i > 0) o[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).trim(); } return o; };
const sameStyle = (a: Style, b: Style) => { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every(k => a[k] === b[k]); };
/** An element's own style for every screen (not the one shown now, not :hover). */
const styleOf = (c: Component): Style => { try { return (c.getStyle as (o?: object) => Style)({ mediaText: '', state: '' }) ?? {}; } catch { return c.getStyle() as Style; } };

/** A page of a site being edited: the site, and the page's path in it. */
interface SiteCtx { site: Site; rel: string }

async function edit(el: HTMLElement, page: Page, ctx?: SiteCtx) {
  const site = ctx?.site;
  /* where an address on the page leads: from the page's own folder (a captured site has pages in folders) */
  const beside = (u: string) => (site && local(u) ? join(u.trim().startsWith('/') ? '' : ctx!.rel, u) : u), here = ctx?.rel ?? '';
  const S = site ? await import('./site') : null;
  el.onclick = null; if (starting === el) starting = null;
  el.innerHTML = `<p class="hint" style="padding:24px" role="status">${esc(t('Opening the editor…'))}</p>`;
  let grapesjs: typeof import('grapesjs').default, prep: ReturnType<typeof prepare>;
  let tracks: Track[] = [], shut = () => {};
  try {
    /* (the timeline's own style block is kept apart: the editor would take its keyframes to pieces) */
    const m = takeMotion(page.src); tracks = m.tracks; prep = prepare(m.html);
    [{ default: grapesjs }] = await Promise.all([import('grapesjs'), import('grapesjs/dist/css/grapes.min.css')]);
  } catch (e) { toast(t('The page could not be opened: {reason}', { reason: (e as Error).message }), 'bad'); el.remove(); return; }
  const lang = currentLang();
  const original: Original = prep.original;
  let dirty = false, name = page.name, path = page.path, stamp = page.stamp;
  /* the CSS as typed in the code view, which then stands for the page's own styles */
  let cssTyped: string | null = null;
  /* ids the page itself has (in the file, or typed in the code view): never taken away */
  const ownIds = new Set(original.els.flatMap(e => e.attrs.filter(a => a.name === 'id').map(a => a.value)));
  if (page.enc && page.enc !== 'utf-8') toast(t('This page is written in {enc}. It will be saved as UTF-8, which every browser reads.', { enc: page.enc }));

  el.innerHTML = `<header class="wsbar">
      <button class="rb press" data-w="close" data-close aria-label="${esc(t('Close'))}" title="${esc(t('Close'))}"><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>${backCrumb(t('Web Studio'))}
      <input class="sname" value="${esc(name)}" aria-label="${esc(t('File name'))}"${site ? ' readonly' : ''}>
      <div class="seg" role="radiogroup" aria-label="${esc(t('Screen'))}">
        <button role="radio" aria-checked="true" data-dev="Desktop" title="${esc(t('Computer'))}">${ic('<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20h8M12 16v4"/>')}<span class="sr-hide">${esc(t('Computer'))}</span></button>
        <button role="radio" aria-checked="false" data-dev="Tablet" title="${esc(t('Tablet'))}">${ic('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/>')}<span class="sr-hide">${esc(t('Tablet'))}</span></button>
        <button role="radio" aria-checked="false" data-dev="Phone" title="${esc(t('Phone'))}">${ic('<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>')}<span class="sr-hide">${esc(t('Phone'))}</span></button></div>
      <button class="rb press" data-w="undo" title="${esc(t('Undo (Ctrl+Z)'))}">${ic('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>').replace('class="ico"', 'class="ico dirarrow"')}</button>
      <button class="rb press" data-w="redo" title="${esc(t('Redo (Ctrl+Y)'))}">${ic('<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>').replace('class="ico"', 'class="ico dirarrow"')}</button>
      <button class="rb wide press" data-w="chart" aria-haspopup="dialog" title="${esc(t('A chart drawn into the page: bars, flows, maps, timelines and more'))}">${ic('<path d="M4 20V10M10 20V4M16 20v-7M3 20h18"/>')}${esc(t('Chart'))}</button>
      <button class="rb wide press" data-w="app" aria-haspopup="dialog" title="${esc(t('A web app (a calculator or form) in the page'))}">${ic('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2"/>')}${esc(t('App'))}</button>
      <button class="rb wide press" data-w="values" aria-haspopup="dialog" title="${esc(t('Put in a live value from Document Fusion'))}">${ic('<path d="M5 7h14M5 12h9M5 17h6"/><circle cx="18" cy="16" r="3"/>')}${esc(t('Values'))}</button>
      <button class="rb wide press" data-w="sketch" title="${esc(t('Draw a part of the page by hand; Convert brings it back here as real parts'))}">${ic('<path d="M3 21l3-1 12-12-2-2L4 18z"/><path d="m14 6 4 4"/>')}${esc(t('Sketch a part'))}</button>
      <button class="rb wide press" data-w="send" aria-haspopup="menu" aria-expanded="false">${ic('<path d="M4 12h12M12 6l6 6-6 6"/><path d="M20 5v14"/>')}${esc(t('Send to…'))}</button>
      <button class="rb wide press" data-w="motion" title="${esc(t('How parts of the page come in'))}">${ic('<path d="M4 6h9M8 12h12M6 18h7"/><circle cx="16" cy="6" r="2"/><circle cx="5" cy="12" r="1.5"/><circle cx="16" cy="18" r="2"/>')}${esc(t('Motion'))}</button>
      <button class="rb wide press" data-w="code">${ic('<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>')}${esc(t('Code'))}</button>
      <span class="spacer"></span>
      <div class="wsend">
      ${site && !site.web ? `<button class="secondary press" data-w="more" aria-haspopup="menu">${esc(t('More'))}</button>` : `<button class="secondary press" data-w="doc" title="${esc(t('Open the page as a document, to print it or make a PDF'))}">${esc(t('Open as document'))}</button>`}
      <button class="rb wide press wscheckbtn" data-w="check" hidden></button>
      ${site?.web ? '' : site ? `<button class="secondary press wsicbtn" data-w="browser">${ic('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5z"/>')}${esc(t('Open in browser'))}</button>` : `<button class="secondary press" data-w="saveas">${esc(t('Save as…'))}</button>`}
      <button class="primary press" data-w="save">${esc(site ? t('Save site') : t('Save'))}</button>
      </div>
    </header>
    <div class="wslive" hidden></div>
    <div class="wsfiles" hidden></div>
    <div class="wsfiles wsrun" hidden></div>
    <div class="wsmain">
      <aside class="wsside"><div class="seg" role="tablist">${site ? `<button role="tab" aria-selected="true" data-left="pages">${esc(t('Pages'))}</button>` : ''}<button role="tab" aria-selected="${site ? 'false' : 'true'}" data-left="blocks">${esc(t('Add'))}</button><button role="tab" aria-selected="false" data-left="layers">${esc(t('Layers'))}</button></div>${site ? '<div class="wspages"></div>' : ''}<div class="wsblocks"${site ? ' hidden' : ''}><button class="secondary press wsown" data-w="own" aria-haspopup="dialog" title="${esc(t('Your saved signatures, logos, banners and other drawings'))}">${esc(t('Your drawings'))}</button></div><div class="wslayers" hidden></div></aside>
      <div class="wscanvas"><div class="wsgjs"></div></div>
      <aside class="wsside"><div class="seg" role="tablist"><button role="tab" aria-selected="true" data-right="style">${esc(t('Style'))}</button><button role="tab" aria-selected="false" data-right="traits">${esc(t('Settings'))}</button>${site ? `<button role="tab" aria-selected="false" data-right="look">${esc(t('Look'))}</button>` : ''}<button role="tab" aria-selected="false" data-right="check">${esc(t('Check'))}</button></div><div class="wsstyle"></div><div class="wstraits" hidden></div>${site ? '<div class="wslook" hidden></div>' : ''}<div class="wscheck" hidden></div></aside>
    </div><div class="wsmotion" hidden></div>`;

  let editor: Editor;
  try {
    editor = grapesjs.init({
      container: el.querySelector<HTMLElement>('.wsgjs')!,
      height: '100%', width: 'auto', fromElement: false, storageManager: false, telemetry: false, undoManager: { trackSelection: false },
      components: prep.html, style: prep.css, protectedCss: '',
      canvas: { frameContent: CANVAS, frameStyle: 'html { background-color: #fff }' } as object,
      /* only for the editing view, never saved: kept parts shown as a quiet box, scripts not at all */
      canvasCss: `pb-keep{display:block;min-height:24px;margin:4px 0;border:1px dashed #c7c7cc;border-radius:6px;background:repeating-linear-gradient(45deg,#f5f5f7 0 8px,#fff 8px 16px)}p pb-keep,span pb-keep,a pb-keep,li pb-keep,h1 pb-keep,h2 pb-keep,h3 pb-keep{display:inline-block;min-width:40px;vertical-align:middle}pb-keep[data-kind=script],pb-keep[data-kind=style],pb-keep[data-kind=link],pb-keep[data-kind=meta],pb-keep[data-kind=base],pb-keep[data-kind=noscript],pb-keep[data-kind=template]{display:none}`,
      /* the editor's own words, in PDFBrick's language (every one of them, through the app's translations) */
      i18n: { locale: lang, localeFallback: 'en', detectLocale: false, messages: { [lang]: editorWords() } },
      /* (nothing fetched: no icon font from the internet) */
      cssIcons: '', panels: { defaults: [] },
      blockManager: { appendTo: el.querySelector<HTMLElement>('.wsblocks')!, blocks: [...sectionBlocks(), ...blocks()] },
      layerManager: { appendTo: el.querySelector<HTMLElement>('.wslayers')! },
      styleManager: { appendTo: el.querySelector<HTMLElement>('.wsstyle')! },
      traitManager: { appendTo: el.querySelector<HTMLElement>('.wstraits')! },
      selectorManager: { componentFirst: true },
      assetManager: { upload: false, embedAsBase64: true },
      deviceManager: { devices: [{ id: 'Desktop', name: 'Desktop', width: '' }, { id: 'Tablet', name: 'Tablet', width: '768px', widthMedia: '992px' }, { id: 'Phone', name: 'Phone', width: '375px', widthMedia: '480px' }] },
      parser: { optionsHtml: { allowScripts: false, allowUnsafeAttr: false, allowUnsafeAttrValue: false } } as object,
      plugins: [(ed: Editor) => {
        /* a shorthand written with a variable is kept as written (the editor's reader would drop it) */
        ed.on('parse:css', x => keepVarShorthands(x.input, x.output as { style?: Record<string, string>; mediaText?: string }[]));
        /* a kept part (a script, a frame) is a box that can be moved or taken away, never opened or typed into */
        const kept = { selectable: true, hoverable: true, editable: false, droppable: false, copyable: false, stylable: false, highlightable: true, layerable: true };
        /* an empty table body, head or foot stays empty (the editor would put a row and a cell of its own into it) */
        for (const type of ['tbody', 'thead', 'tfoot']) ed.DomComponents.addType(type, { model: { defaults: { rows: 0, columns: 0 } } as object });
        ed.DomComponents.addType('pb-keep', { isComponent: (n: HTMLElement) => n.tagName === 'PB-KEEP' || (n.tagName === 'TEMPLATE' && n.hasAttribute('data-pb-keep')), model: { defaults: kept } });
      }],
    });
    await new Promise<void>(res => editor.on('load', () => res()));
  } catch (e) { toast(t('The page could not be opened: {reason}', { reason: (e as Error).message }), 'bad'); el.remove(); return; }
  /* live values (Document Fusion) checked against their sources; updated only when asked */
  if (/data-live=/.test(page.src)) void import('./live-values').then(m => m.checkLive(editor, el.querySelector<HTMLElement>('.wslive')!));

  /* what was there when the page was opened: each element's own style, and the page's CSS rules (without and with the
     Studio's own block) */
  const elementStyle = new Map<string, Style>();
  const remember = () => { elementStyle.clear(); editor.getWrapper()!.find('*').forEach((c: Component) => { const n = c.getAttributes()['data-pb']; if (n !== undefined) elementStyle.set(String(n), styleOf(c)); }); };
  remember();
  let basePage = rules(editor);
  if (prep.managedCss) editor.addStyle(prep.managedCss);
  let baseAll = rules(editor);
  editor.UndoManager.clear();
  editor.on('update', () => { dirty = true; });
  /* typing in a paragraph is a change before the editor says so */
  editor.Canvas.getDocument()?.addEventListener('input', () => { dirty = true; });
  /* Ctrl+S in the editing view (its frame); not while the Studio is put aside for Draw, whose own Ctrl+S that is */
  editor.Keymaps.add('pb:save', '⌘+s, ctrl+s', () => { if (!el.hidden) void save(false); }, { prevent: true } as object);
  /** The code pane while it is open: whether something is typed in it that is not in the page yet, and putting it there. */
  let pane: { typed: () => boolean; apply: () => void; stay: () => (() => void) | undefined } | null = null;
  const unsaved = () => (dirty || pane?.typed() || site?.changed.size || site?.web?.gone.size ? [site ? site.name : name] : []);

  /* the page's own files beside it (style sheets, pictures): added by choosing them, shown in the editing view only */
  const assets = site ? S!.assetsOf(site) : new Assets();
  let need: { sheets: string[]; files: string[] } = { sheets: [], files: [] };
  try { need = needs(original); need = { sheets: need.sheets.map(beside), files: need.files.map(beside) }; } catch { /* a page whose addresses cannot be read: it is edited without its files */ }
  /* what the page uses, and what its style sheets use once they are added */
  const wantedNow = () => [...new Set([...need.sheets, ...need.files, ...need.sheets.flatMap(p => sheetNeeds(p, assets))])];
  const filesBar = el.querySelector<HTMLElement>('.wsfiles:not(.wsrun)')!;
  /* a page with scripts or handlers: they do not run here, and they are saved back as they were, not checked or
     cleaned (the Studio is an editor, not a filter: a page from somewhere else stays as safe or unsafe as it came) */
  const runBar = el.querySelector<HTMLElement>('.wsrun')!;
  const runs = (() => { try { return /<script\b|\son[a-z]+\s*=|javascript:/i.test(original.src); } catch { return false; } })();
  if (runs) {
    runBar.hidden = false;
    runBar.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/><path d="M12 8v5M12 16h.01"/></svg><span>${esc(t('This page has scripts. They do not run here, and Save keeps them as they were: they are not checked or cleaned.'))}</span><button class="rb press" data-w="norun" aria-label="${esc(t('Not now'))}" title="${esc(t('Not now'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
  }
  /* a page that waits for its scripts: what they would uncover shows in the view; a page they draw whole gets a panel */
  const showHidden = async () => {
    /* (behind another tab it has no size, and every page would seem empty: looked at once it is in front) */
    if (el.hidden || !el.offsetWidth) { if (el.isConnected) setTimeout(() => void showHidden(), 600); return; }
    const doc = editor.Canvas.getDocument(); if (!runs || !doc?.body || !el.isConnected) return;
    const V = await import('./page-view'), host = el.querySelector<HTMLElement>('.wscanvas')!, n = V.uncover(doc);
    if (n) runBar.querySelector('span')!.textContent = t('This page has scripts, which do not run here. Parts they would bring in are shown so you can edit them. Save keeps the page’s own scripts.');
    if (V.isBlank(doc)) V.emptyPanel(host, {
      page: async () => V.whole(await output(), { url: u => (local(u) ? assets.url(beside(u)) : null), text: u => (local(u) ? assets.text(beside(u)) : null) }),
      outside: () => V.needsInternet(original.src), path: () => (site ? undefined : path), bad: why => toast(t('The page could not be shown: {reason}', { reason: why }), 'bad'),
    }); else host.querySelector('.wsempty:not(.shown)')?.remove();
  };
  /* (once its styles have settled) */
  if (runs) setTimeout(() => void showHidden(), 400);
  const paintFiles = () => {
    const missing = wantedNow().filter(p => !assets.find(p));
    filesBar.hidden = !missing.length;
    if (!missing.length) return;
    const names = missing.slice(0, 3).map(p => p.split('/').pop()).join(', ') + (missing.length > 3 ? '…' : '');
    filesBar.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h6l2 2h8v10H4z"/></svg><span>${esc(tn(missing.length, 'This page uses {n} file beside it ({names}). Add it to see the page as it looks.', 'This page uses {n} files beside it ({names}). Add them to see the page as it looks.', { names }))}</span><button class="secondary press" data-w="assets">${esc(t('Add files…'))}</button>${'__TAURI_INTERNALS__' in window ? '' : `<button class="secondary press" data-w="folder">${esc(t('Add folder…'))}</button>`/* (the app's own dialog gives each file's folder already) */}<button class="rb press" data-w="nofiles" aria-label="${esc(t('Not now'))}" title="${esc(t('Not now'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
  };
  paintFiles();
  /** Puts the added files into the editing view: the style sheets (with what they point to), and each picture or
   *  CSS address of a file beside the page. Only the view changes: what is saved keeps the page's own addresses. */
  let fixing = false, css = '';
  /** The page's linked style sheets as the editing view shows them (with what they point to put in). */
  const sheetsCss = () => { css = need.sheets.map(p => { const text = assets.text(p); return text === null ? '' : withFiles(text, p, assets); }).join('\n'); };
  const fixFrame = () => {
    const doc = editor.Canvas.getDocument(); if (!doc || fixing || !assets.size) return;
    fixing = true;
    try {
      let linked = doc.head.querySelector<HTMLStyleElement>('style[data-pb-linked]');
      if (!linked) { linked = doc.createElement('style'); linked.setAttribute('data-pb-linked', ''); doc.head.append(linked); }
      if (linked.textContent !== css) linked.textContent = css;
      for (const st of doc.querySelectorAll<HTMLStyleElement>('style:not([data-pb-linked])')) { const now = withFiles(st.textContent ?? '', here, assets); if (now !== st.textContent) st.textContent = now; }
      /* a picture: its view shown from the file, by the address the editor keeps for it (the view may already show the
         editor's stand-in, put there when the address could not load) */
      editor.getWrapper()!.find('img').forEach((c: Component) => {
        const src = String(c.get('src') ?? ''), el = c.getEl() as HTMLImageElement | undefined; if (!el || !local(src)) return;
        const u = assets.url(beside(src)); if (u && el.getAttribute('src') !== u) el.setAttribute('src', u);
      });
      /* a video stays a quiet box while the page is edited (nothing plays); its picture before it plays is shown on it */
      for (const box of doc.querySelectorAll<HTMLElement>('pb-keep[data-kind=video]')) {
        const v = original.keeps[Number(box.getAttribute('data-pb-keep'))], poster = v?.attrs.find(x => x.name === 'poster')?.value ?? '';
        const u = local(poster) ? assets.url(beside(poster)) : null, bg = u ? `url("${u}") center / cover no-repeat` : '';
        if (box.style.background !== bg && (bg || box.style.background)) { box.style.background = bg; box.style.minHeight = bg ? '160px' : ''; }
      }
      /* (in the view only: the editor's own record of the page keeps each address, and that is what is saved) */
      for (const e of doc.querySelectorAll<HTMLElement>('[src],[poster]')) for (const k of ['src', 'poster']) {
        const v = e.getAttribute(k); if (!v || !local(v)) continue;
        const u = assets.url(beside(v)); if (u) e.setAttribute(k, u);
      }
    } finally { fixing = false; }
  };
  const watch = new MutationObserver(() => fixFrame());
  const startWatching = () => { const doc = editor.Canvas.getDocument(); if (doc) watch.observe(doc.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['src', 'poster', 'srcset'] }); };
  startWatching();
  /* a site's page shows with the site's style sheet and pictures from the start */
  if (site) { sheetsCss(); fixFrame(); paintFiles(); }
  /* 60 MB may be added, beside what the site has itself */
  const most = assets.bytes + 60_000_000;
  async function addAssets(folder = false) {
    if (folder) { const got = await pickFolder(); if (!got.length) return; }
    else {
      const native = await import('../app/native');
      let files: { name: string; bytes: Uint8Array; path?: string }[] | null = await native.pickNative(true);
      if (files === null) files = await (await import('../app/actions')).pickFiles('', true);
      if (!files?.length) return;
      for (const f of files) { if (assets.bytes + f.bytes.length > most) { toast(t('That is more than 60 MB of files: the rest were left out.'), 'bad'); break; } assets.add(f); }
    }
    sheetsCss(); fixFrame(); paintFiles(); void showHidden();
    const left = wantedNow().filter(p => !assets.find(p)).length;
    toast(left ? tn(left, '{n} file the page uses is still missing.', '{n} files the page uses are still missing.') : t('The page shows with its own files now.'));
  }
  /** The page's folder chosen in the browser: only the files the page uses are read from it. Each is found by its
   *  path below the page (img/a.png is …/img/a.png, never another folder's a.png); where the page sits in the chosen
   *  folder is learnt from the files found that way. A file found by its name alone is taken only when it is the one
   *  file of that name in the folder. Style sheets first, then what they use too. */
  function pickFolder(): Promise<File[]> {
    return new Promise(done => {
      const input = document.createElement('input');
      input.type = 'file'; input.multiple = true; (input as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
      input.addEventListener('cancel', () => done([]));
      input.onchange = async () => {
        const all = [...input.files ?? []].map(f => ({ f, rel: (f.webkitRelativePath || f.name).replace(/\\/g, '/').toLowerCase() }));
        const took: File[] = [], named = new Map<string, number>();
        for (const x of all) { const n = x.rel.split('/').pop()!; named.set(n, (named.get(n) ?? 0) + 1); }
        /* the folder the page is in, inside the one chosen ("site/"), learnt from the first file found by its path */
        let home: string | null = null;
        const pick = (want: string) => {
          if (home !== null) {
            /* (a path that climbs out with ../ is followed from the page's folder) */
            const parts: string[] = home.split('/').filter(Boolean);
            for (const seg of want.split('/')) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg); }
            const at = parts.join('/'), hit = all.find(x => x.rel === at); if (hit || !want.includes('..')) return hit;
          }
          const by = all.filter(x => x.rel === want || x.rel.endsWith(`/${want}`));
          if (by.length === 1) { home = by[0].rel.slice(0, by[0].rel.length - want.length); return by[0]; }
          if (by.length > 1) {
            /* (several: the shallowest is the page's own; the folder is learnt only when that is clear) */
            by.sort((p, q) => p.rel.length - q.rel.length);
            if (by[0].rel.length < by[1].rel.length) { home = by[0].rel.slice(0, by[0].rel.length - want.length); return by[0]; }
            return undefined;
          }
          const name = want.split('/').pop()!;
          return named.get(name) === 1 ? all.find(x => x.rel.split('/').pop() === name) : undefined;
        };
        for (let round = 0; round < 4; round++) {
          const these = wantedNow().filter(p => !assets.find(p)).map(pick).filter((x): x is { f: File; rel: string } => !!x && !took.includes(x.f));
          if (!these.length) break;
          for (const { f, rel } of these) {
            if (assets.bytes + f.size > most) { toast(t('That is more than 60 MB of files: the rest were left out.'), 'bad'); done(took); return; }
            assets.add({ name: f.name, path: rel, bytes: new Uint8Array(await f.arrayBuffer()) }); took.push(f);
          }
        }
        done(took);
      };
      openPicker(input);
    });
  }
  unsavedElsewhere.add(unsaved);
  /* its tab: the page's name (a website's own), and whether something is unsaved */
  nameTab(el, () => (site ? site.name : name), () => unsaved().length > 0);
  editor.on('update', tabChanged); editor.Canvas.getDocument()?.addEventListener('input', tabChanged);
  /* the editor's keys (Delete, Ctrl+Z, Ctrl+C) listen on the whole window: while this one is behind they are taken away */
  const keymaps = Object.values(editor.Keymaps.getAll()) as { id: string; keys: string; handler: string }[];
  const keysFollow = () => { for (const k of keymaps) if (el.hidden) editor.Keymaps.remove(k.id); else if (!editor.Keymaps.get(k.id)) editor.Keymaps.add(k.id, k.keys, k.handler, { prevent: /^(pb:save|core:component-delete)$/.test(k.id) } as object); };
  const hiding = new MutationObserver(keysFollow); hiding.observe(el, { attributes: true, attributeFilter: ['hidden'] }); keysFollow();
  /** This page is done with: its watchers, its keys and the editor go. */
  const letGo = () => { unsavedElsewhere.delete(unsaved); watch.disconnect(); hiding.disconnect(); clearTimeout(checkTimer); sketchInto = null; sketchDoc = null; try { editor.destroy(); } catch { /* replaced, or the window goes anyway */ } };

  // ---------------------------------------------------------------- side tabs
  function showTab(side: 'left' | 'right', id: string) {
    el.querySelectorAll(`[data-${side}]`).forEach(x => x.setAttribute('aria-selected', String(x.getAttribute(`data-${side}`) === id)));
    const panes = side === 'left' ? { pages: '.wspages', blocks: '.wsblocks', layers: '.wslayers' } : { style: '.wsstyle', traits: '.wstraits', look: '.wslook', check: '.wscheck' };
    for (const [k, sel] of Object.entries(panes)) { const p = el.querySelector<HTMLElement>(sel); if (p) p.hidden = k !== id; }
    if (id === 'check') runCheck(true);
    if (id === 'look') paintLook();
  }

  // ---------------------------------------------------------------- sections dropped in
  /* a section brings its CSS: into the site's style sheet, or (a page alone) into the page's own Studio styles */
  editor.on('block:drag:stop', (_c: unknown, block: { getId(): string | number } | undefined) => {
    const id = String(block?.getId() ?? ''); if (!id.startsWith('sec-')) return;
    void import('./sections').then(M => {
      const sec = M.sections(t).find(x => `sec-${x.id}` === id); if (!sec) return;
      const base = M.BASE_CSS.split('\n').filter(l => l.startsWith('.site-')).join('\n');
      if (site) {
        const now = S!.textOf(site, 'style.css') ?? '';
        const add = [base, sec.css].filter(c => c && !now.includes(c.split('{')[0].trim())).join('\n');
        if (add) { S!.put(site, 'style.css', `${now}\n${add}\n`); siteCssChanged(); }
      } else {
        const have = editor.getCss() ?? '';
        const add = [base, sec.css].filter(c => c && !have.includes(c.split('{')[0].trim().split(',')[0])).join('\n');
        if (add) editor.addStyle(add);
      }
    });
  });
  /** The site's style sheet changed (the look, a section's CSS): the editing view shows it again. */
  function siteCssChanged() {
    if (!site) return;
    const b = site.files.get('style.css'); if (b) assets.add({ name: 'style.css', path: 'style.css', bytes: b });
    if (!need.sheets.some(p => p === 'style.css')) need.sheets.push('style.css');
    sheetsCss(); fixFrame(); scheduleCheck();
  }

  // ---------------------------------------------------------------- the site: pages, saving, the browser
  /** The page being edited put into the site as it is now. */
  /* (a captured page is written again only when it was changed: looking at it leaves it, and its file, as it was) */
  const commit = async () => { if (!site) return; await finishTyping(); if (site.web && !dirty) return; const src = await output(); S!.put(site, ctx!.rel, src); dirty = false; };
  /** Takes the next page out of the site's one file, with what it uses. */
  const fetchPage = async (rel: string) => { if (!site?.web) return true; try { await (await import('./brickweb/edit')).ensure(site, rel); return true; } catch { toast(t('{name} could not be read.', { name: rel }), 'bad'); return false; } };
  /** Another page of the site in the Studio (this one kept first). */
  async function goTo(rel: string) {
    if (!site) return;
    try { await commit(); } catch (e) { toast(t('The page could not be put together: {reason}', { reason: (e as Error).message }), 'bad'); return; }
    if (!await fetchPage(rel)) return;
    letGo();
    /* (a fresh window: this one's listeners go with it) */
    const fresh = document.createElement('div'); fresh.className = el.className;
    for (const a of ['role', 'aria-label']) fresh.setAttribute(a, el.getAttribute(a) ?? '');
    el.replaceWith(fresh); moveTab(el, fresh);
    await edit(fresh, { name: rel, src: S!.textOf(site, rel) ?? '' }, { site, rel });
  }
  async function saveSite(src: string): Promise<boolean> {
    if (site!.web) return saveOneFile(false);
    S!.put(site!, ctx!.rel, src); dirty = false;
    if (!S!.isDesktop()) {
      const { download } = await import('../app/dom');
      /* (what is changed while the .zip is made is still to be saved) */
      const sent = new Map([...site!.changed].map(p => [p, site!.files.get(p)]));
      download(`${site!.name.replace(/[\\/:*?"<>|]+/g, '-') || 'site'}.zip`, await S!.zipOf(site!), 'application/zip');
      for (const [p, b] of sent) if (site!.files.get(p) === b) site!.changed.delete(p);
      toast(t('{name} was downloaded as a .zip. Unpack it to put the site online.', { name: site!.name }));
      return true;
    }
    if (!site!.dir) {
      toast(t('Choose an empty folder for the site.'));
      const dir = await S!.pickFolder(); if (!dir) return false;
      const there = await S!.readSite(dir).catch(() => null);
      if (there && S!.pagesOf(there.site).length) {
        const { ask } = await import('../app/form');
        if (!await ask(t('That folder already has web pages. Save the site there anyway? Pages with the same name are replaced.'))) return false;
      }
      site!.dir = dir; site!.disk = there?.site.disk ?? new Map();
      for (const k of site!.files.keys()) site!.changed.add(k);
    }
    const over = async (names: string[]) => (await import('../app/form')).ask(t('Changed in the folder since the site was opened here: {names}. Save over them?', { names: names.slice(0, 6).join(', ') + (names.length > 6 ? '…' : '') }));
    let other: string[];
    try {
      other = await S!.changedOutside(site!);
      if (other.length && !await over(other)) return false;
    } catch (e) { toast(t('Not saved: {reason}', { reason: String((e as Error)?.message ?? e) }), 'bad'); return false; }
    try { const n = await S!.writeSite(site!, other, over); if (n === null) return false; toast(n ? tn(n, 'Saved {n} file of {site}.', 'Saved {n} files of {site}.', { site: site!.name }) : t('Nothing to save.')); return true; }
    catch (e) { toast(t('Not saved: {reason}', { reason: String((e as Error)?.message ?? e) }), 'bad'); return false; }
  }
  /** The website saved as one file: a new version in the file it came from, or (`pack`) a file made of a folder's site. */
  async function saveOneFile(pack: boolean): Promise<boolean> {
    const E = await import('./brickweb/edit'), native = await import('../app/native');
    try {
      await commit();
      if (!pack && !site!.changed.size && !site!.web!.gone.size) { toast(t('Nothing to save.')); return true; }
      const ok = await E.saveWeb(site!);
      if (ok) toast(t('Saved {name}.', { name: site!.name }));
      return ok;
    } catch (e) { toast(native.changedElsewhere(e) ? t('{name} was changed by another program after it was opened here, so it was not saved over.', { name: site!.name }) : t('Not saved: {reason}', { reason: native.fromDesktop(e) }), 'bad'); return false; }
  }
  async function inBrowser() {
    if (!site) return;
    try { await commit(); } catch (e) { toast(t('The page could not be put together: {reason}', { reason: (e as Error).message }), 'bad'); return; }
    if (S!.isDesktop()) {
      if (site.changed.size || !site.dir) { if (!await saveSite(S!.textOf(site, ctx!.rel)!)) return; }
      try { await S!.openInBrowser(site, ctx!.rel); } catch (e) { toast(String((e as Error)?.message ?? e), 'bad'); }
      return;
    }
    if (S!.preview(site, ctx!.rel, site.name, { missing: name => t('{name} is not in the site.', { name }), back: t('Back') })) { if (S!.hasScripts(site)) toast(t('The preview leaves out the site’s scripts. Download the site and open it from its folder to see them run.')); }
    else toast(t('The browser blocked the new tab. Allow pop-ups for PDFBrick and try again.'), 'bad');
  }

  /** The Pages tab: each page (the one shown marked), and adding, renaming or taking one away. */
  function paintPages() {
    const box = el.querySelector<HTMLElement>('.wspages'); if (!box || !site) return;
    const pages = S!.pagesOf(site);
    box.innerHTML = `<ul class="wsplist">${pages.map(p => `<li><button class="wspage press${p === ctx!.rel ? ' on' : ''}" data-page="${esc(p)}" ${p === ctx!.rel ? 'aria-current="page"' : ''}>${ic('<path d="M7 3h7l4 4v14H7zM14 3v4h4"/>')}<span><b>${esc(S!.nameOf(site, p))}</b><small>${esc(p)}</small></span></button>
      <button class="rb press" data-rename="${esc(p)}" title="${esc(t('Rename'))}" aria-label="${esc(t('Rename'))}">${ic('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}</button>${p === (site.web?.a.manifest.start ?? 'index.html') ? '' : `<button class="rb press" data-unpage="${esc(p)}" title="${esc(t('Remove page'))}" aria-label="${esc(t('Remove page'))}">${ic('<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>')}</button>`}</li>`).join('')}</ul>
      <form class="wsaddpage"><b>${esc(t('Add a page'))}</b><input name="title" required maxlength="60" placeholder="${esc(t('Our team'))}" aria-label="${esc(t('Page name'))}">${site.web ? `<p class="hint">${esc(t('It starts as a copy of the page shown.'))}</p>` : `<select name="layout" aria-label="${esc(t('Layout'))}">${LAYOUTS(t).map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select>`}<button class="secondary press">${esc(t('Add page'))}</button></form>`;
    box.onclick = async e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-page],[data-rename],[data-unpage]'); if (!b) return;
      if (b.dataset.page && b.dataset.page !== ctx!.rel) await goTo(b.dataset.page);
      if (b.dataset.rename) {
        const { askText } = await import('../app/form');
        const was = S!.nameOf(site, b.dataset.rename);
        const now = (await askText(t('The page’s name, as the menu shows it'), was))?.trim(); if (!now || now === was) return;
        try { await commit(); } catch { return; }
        /* (one still in the site's file is taken out of it) */
        if (S!.textOf(site, b.dataset.rename) === null) { try { site.files.set(b.dataset.rename, await site.web!.a.read(site.web!.a.index.files.get(b.dataset.rename)!)); } catch { return; } }
        const html = S!.textOf(site, b.dataset.rename)!;
        S!.put(site, b.dataset.rename, /<title[^>]*>[\s\S]*?<\/title>/i.test(html) ? html.replace(/(<title[^>]*>)[\s\S]*?(<\/title>)/i, (_m, a, z) => `${a}${esc(now)}${site.web ? '' : ` — ${esc(site.name)}`}${z}`) : html.replace(/<\/head>/i, () => `<title>${esc(now)}</title></head>`));
        S!.syncMenus(site); await reopen(ctx!.rel);
      }
      if (b.dataset.unpage) {
        const { ask } = await import('../app/form');
        if (!await ask(t('Remove {name} from the site? Its links in the menu go too.', { name: b.dataset.unpage }))) return;
        try { await commit(); } catch { return; }
        site.files.delete(b.dataset.unpage); site.changed.delete(b.dataset.unpage); site.web?.gone.add(b.dataset.unpage);
        S!.syncMenus(site);
        if (site.dir) toast(t('{name} is out of the site. The file stays in the folder until you delete it.', { name: b.dataset.unpage }));
        await reopen(b.dataset.unpage === ctx!.rel ? site.web?.a.manifest.start ?? 'index.html' : ctx!.rel);
      }
    };
    box.querySelector<HTMLFormElement>('.wsaddpage')!.onsubmit = async e => {
      e.preventDefault();
      const f = e.target as HTMLFormElement, title = (f.elements.namedItem('title') as HTMLInputElement).value.trim(), layout = (f.elements.namedItem('layout') as HTMLSelectElement | null)?.value ?? '';
      if (!title) return;
      try { await commit(); } catch { return; }
      if (site.web) { await reopen((await import('./brickweb/edit')).copyPage(site, ctx!.rel, S!.fileName(site, title), title)); return; }
      const rel = S!.fileName(site, title);
      S!.put(site, rel, S!.pageFrom(layout, title, site.name, t, lang, site.files.has('contact.html')));
      S!.syncMenus(site);
      await reopen(rel);
    };
  }
  /** The site after a change to its pages: the page shown again (its menu may have changed too). */
  async function reopen(rel: string) {
    if (!await fetchPage(rel)) return;
    dirty = false;
    letGo();
    const fresh = document.createElement('div'); fresh.className = el.className;
    for (const a of ['role', 'aria-label']) fresh.setAttribute(a, el.getAttribute(a) ?? '');
    el.replaceWith(fresh); moveTab(el, fresh);
    await edit(fresh, { name: rel, src: S!.textOf(site!, rel) ?? '' }, { site: site!, rel });
  }

  /** The Look tab: the site's colours, type, corners and spacing, set once for every page, with what each colour
   *  pair's contrast is. */
  function paintLook() {
    const box = el.querySelector<HTMLElement>('.wslook'); if (!box || !site) return;
    void import('./sections').then(M => {
      const look = M.lookOf(S!.textOf(site, 'style.css') ?? '');
      const ratio = (a: string, b: string) => { const x = M.rgbOf(a), y = M.rgbOf(b); return x && y ? M.contrast(x, y) : 0; };
      const bar = (r: number, need: number) => `<span class="wsratio${r >= need ? '' : ' low'}" title="${esc(t('Contrast {r}:1 (at least {need}:1 reads well)', { r: r.toFixed(1), need }))}"><i style="width:${Math.min(100, (r / 7) * 100)}%"></i><span>${r.toFixed(1)}:1</span></span>`;
      const fonts: [string, string][] = [['system', t('Clean (the system’s)')], ['serif', t('Classic (serif)')], ['rounded', t('Friendly (rounded)')], ['mono', t('Technical (monospaced)')]];
      box.innerHTML = `<form class="wslookf">
        <label>${esc(t('Accent'))}<span class="wscol"><input type="color" name="accent" value="${look.accent}">${bar(ratio(look.accent, look.bg), 3)}</span></label>
        <label>${esc(t('Text'))}<span class="wscol"><input type="color" name="text" value="${look.text}">${bar(ratio(look.text, look.bg), 4.5)}</span></label>
        <label>${esc(t('Background'))}<span class="wscol"><input type="color" name="bg" value="${look.bg}"></span></label>
        <label>${esc(t('Type'))}<select name="font">${fonts.map(([v, l]) => `<option value="${v}"${v === look.font ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label>${esc(t('Corners'))}<input type="range" name="radius" min="0" max="24" step="2" value="${look.radius}"></label>
        <label>${esc(t('Spacing'))}<input type="range" name="space" min="6" max="10" step="1" value="${look.space}"></label>
        <p class="hint">${esc(t('Colours too close to read are made readable on the pages. Every page of the site uses this look.'))}</p></form>`;
      const form = box.querySelector<HTMLFormElement>('form')!;
      let timer = 0;
      form.oninput = () => {
        clearTimeout(timer);
        timer = window.setTimeout(() => {
          const v = (k: string) => (form.elements.namedItem(k) as HTMLInputElement).value;
          const next = { accent: v('accent'), text: v('text'), bg: v('bg'), font: v('font') as typeof look.font, radius: Number(v('radius')), space: Number(v('space')) };
          S!.put(site, 'style.css', M.withLook(S!.textOf(site, 'style.css') ?? '', next));
          siteCssChanged();
          for (const [k, need] of [['accent', 3], ['text', 4.5]] as const) { const r = form.querySelector(`[name="${k}"]`)!.nextElementSibling; if (r) r.outerHTML = bar(ratio(next[k], next.bg), need); }
        }, 120);
      };
    });
  }

  // ---------------------------------------------------------------- the design check
  let checkTimer = 0, findings: import('./design-check').Finding[] = [];
  const scheduleCheck = () => { clearTimeout(checkTimer); checkTimer = window.setTimeout(() => runCheck(false), 900); };
  editor.on('update', scheduleCheck);
  editor.on('change:device device:select', scheduleCheck);
  /** Checks the page as drawn now; `show`: the Check tab is drawn too. */
  function runCheck(show: boolean) {
    /* (a check timed just before the window closed or moved to another page: the editor is gone by then) */
    if (!el.isConnected) return;
    const doc = editor.Canvas?.getDocument(); if (!doc) return;
    void import('./design-check').then(D => {
      if (!el.isConnected) return;
      findings = D.designCheck(doc, editor.getDevice() === 'Phone');
      const btn = el.querySelector<HTMLButtonElement>('.wscheckbtn')!;
      const fixable = findings.filter(f => f.style).length;
      btn.hidden = false;
      btn.innerHTML = findings.length ? `${ic('<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17h.01"/>')}${esc(tn(findings.length, '{n} to look at', '{n} to look at'))}` : `${ic('<path d="m5 12 5 5 9-10"/>')}${esc(t('Design check passes'))}`;
      btn.classList.toggle('ok', !findings.length);
      if (show || !el.querySelector<HTMLElement>('.wscheck')!.hidden) paintCheck(fixable);
    });
  }
  function paintCheck(fixable: number) {
    const box = el.querySelector<HTMLElement>('.wscheck')!;
    box.innerHTML = findings.length ? `${fixable > 1 ? `<button class="secondary press wsfixall" data-fixall>${esc(tn(fixable, 'Fix {n} simple one', 'Fix the {n} simple ones'))}</button>` : ''}<ul class="wsfindings">${findings.map((f, i) => `<li class="${f.level}"><span>${esc(checkWords(f))}</span><span class="wsfact">${f.el ? `<button class="rb press" data-show="${i}" title="${esc(t('Show'))}" aria-label="${esc(t('Show'))}">${ic('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>')}</button>` : ''}${f.style ? `<button class="secondary press" data-fix="${i}">${esc(t('Fix'))}</button>` : ''}</span></li>`).join('')}</ul>${editor.getDevice() !== 'Phone' ? `<p class="hint">${esc(t('Switch to the phone screen to check sizes for fingers.'))}</p>` : ''}` : `<p class="wsallgood">${ic('<path d="m5 12 5 5 9-10"/>')}${esc(t('Nothing to fix: easy to read, easy to tap, calm to watch.'))}</p>${editor.getDevice() !== 'Phone' ? `<p class="hint">${esc(t('Switch to the phone screen to check sizes for fingers.'))}</p>` : ''}`;
    const model = (e?: Element) => (e as (Element & { __gjsv?: { model?: Component } }) | undefined)?.__gjsv?.model;
    const fix = (f: import('./design-check').Finding) => { const m = model(f.el); if (m && f.style) m.addStyle(f.style); };
    box.onclick = e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-show],[data-fix],[data-fixall]'); if (!b) return;
      if (b.dataset.show) { const m = model(findings[Number(b.dataset.show)].el); if (m) { editor.select(m); (m.getEl() as HTMLElement | undefined)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }
      if (b.dataset.fix) fix(findings[Number(b.dataset.fix)]);
      if (b.hasAttribute('data-fixall')) findings.filter(f => f.style).forEach(fix);
      if (b.dataset.fix || b.hasAttribute('data-fixall')) { dirty = true; setTimeout(() => runCheck(true), 50); }
    };
  }
  if (site) paintPages();
  scheduleCheck();

  const nameInput = el.querySelector<HTMLInputElement>('.sname')!;
  nameInput.onchange = () => { name = /\.html?$/i.test(nameInput.value.trim()) ? nameInput.value.trim() : `${nameInput.value.trim() || 'page'}.html`; nameInput.value = name; };

  /** Ends typing in a paragraph, so what was typed is in the page. The editor puts it there a moment later, so this is
   *  waited for: read before that, the page still had the words from before (Ctrl+S while typing saved those). */
  /* (code typed in the pane is part of the page too: saving, closing or another page takes it along) */
  const finishTyping = async () => { if (pane?.typed()) pane.apply(); const c = editor.getEditing?.(); if (c) await (c.getView() as unknown as { disableEditing?: () => Promise<void> } | undefined)?.disableEditing?.(); };

  /** The page as it would be saved now. */
  const output = async (): Promise<string> => {
    await finishTyping();
    /* an element styled for one screen or state keeps an id to be found by: a readable one (p-2), not the editor's own */
    const taken = new Set(editor.getWrapper()!.find('[id]').map((c: Component) => c.getId()));
    for (const r of editor.Css.getRules()) {
      const m = /^#([\w-]+)/.exec(r.selectorsToString()); if (!m || !(r.getAtRule() || r.get('state')) || ownIds.has(m[1]) || /^ws-/.test(m[1]) || !Object.keys(r.getStyle() ?? {}).length) continue;
      const c = editor.getWrapper()!.find('*').find((x: Component) => x.getId() === m[1]); if (!c) continue;
      const tag = (c.get('tagName') as string | undefined) || 'el';
      let n = 1; while (taken.has(`ws-${tag}-${n}`) || ownIds.has(`ws-${tag}-${n}`)) n++;
      const was = m[1], id = `ws-${tag}-${n}`;
      /* every rule of the old id, in the page's order (the editor moves only the one of the screen and state shown, so
         all are moved here, in the same order: a phone's rule stays after the tablet's and still wins) */
      const of = (x: string) => editor.Css.getRules().filter(o => new RegExp(`^#${x}(?![\\w-])`).test(o.selectorsToString()));
      const moved = of(was).map(o => ({ style: { ...(o.getStyle() as Record<string, string>) }, state: (o.get('state') as string) || '', mediaText: (o.get('mediaText') as string) || '' }));
      c.setId(id); taken.add(id);
      for (const o of [...of(was), ...of(id)]) editor.Css.remove(o);
      for (const o of moved) editor.Css.setIdRule(id, o.style, { state: o.state, mediaText: o.mediaText } as object);
    }
    /* a style kept per screen or per state (:hover) needs the element's id to find it */
    const byRule = new Set<string>();
    for (const r of editor.Css.getRules()) { const m = /^#([\w-]+)/.exec(r.selectorsToString()); if (m && (r.getAtRule() || r.get('state')) && Object.keys(r.getStyle() ?? {}).length) byRule.add(m[1]); }
    /* each element found again in the page by a mark of its own (the editor writes an id only for the screen shown) */
    const all = editor.getWrapper()!.find('*');
    all.forEach((c: Component, i: number) => c.addAttributes({ 'data-ws-at': String(i) }, { silent: true }));
    let html: string;
    try { html = editor.getHtml(); } finally { all.forEach((c: Component) => c.removeAttributes('data-ws-at', { silent: true })); }
    const tpl = document.createElement('template');
    /* (a line's end right behind <pre> is not read: one that is content is written twice) */
    tpl.innerHTML = html.replace(/^<body[^>]*>|<\/body>\s*$/g, '').replace(/(<(?:pre|textarea|listing)\b(?:[^>"']|"[^"]*"|'[^']*')*>)\n/gi, '$1\n\n');
    const body = document.createElement('body'); body.append(tpl.content);
    const at = new Map<string, Element>(); for (const n of body.querySelectorAll('[data-ws-at]')) { at.set(n.getAttribute('data-ws-at')!, n); n.removeAttribute('data-ws-at'); }
    all.forEach((c: Component, i: number) => {
      const id = c.getId(), node = at.get(String(i)); if (!node) return;
      node.setAttribute('id', id);
      const n = c.getAttributes()['data-pb'], O = n !== undefined ? original.els[Number(n)] : undefined;
      const own = O?.attrs.find(a => a.name === 'id')?.value, inline = O?.attrs.find(a => a.name === 'style')?.value ?? null;
      /* an element's own style goes back into its style attribute, as the page had it: unchanged, exactly as written;
         changed, with only what changed */
      const now = styleOf(c), was = n !== undefined ? elementStyle.get(String(n)) ?? {} : {};
      if (sameStyle(now, was)) { if (inline !== null) node.setAttribute('style', inline); else node.removeAttribute('style'); }
      else {
        const st = inline !== null ? parseStyle(inline) : {};
        for (const [k, v] of Object.entries(now)) if (was[k] !== v) st[k] = v;
        for (const k of Object.keys(was)) if (!(k in now)) delete st[k];
        if (Object.keys(st).length) node.setAttribute('style', styleText(st)); else node.removeAttribute('style');
      }
      /* the page's own id stays (the editor renames a repeated one); one the editor made goes, unless a rule needs it */
      if (own) node.setAttribute('id', own);
      else if (!ownIds.has(id) && !byRule.has(id)) node.removeAttribute('id');
    });
    const now = rules(editor);
    const same = now.size === baseAll.size && [...now].every(([k, v]) => baseAll.get(k) === v);
    const changed = same ? [] : [...now].filter(([k, v]) => basePage.get(k) !== v).map(([, v]) => v);
    /* CSS typed in the code view stands for the page's own styles; a page with no style block of its own keeps it in
       the Studio's block */
    if (cssTyped !== null && !original.styles.length) changed.unshift(cssTyped);
    const managed = same && cssTyped === null ? null : changed.join('\n') || (original.managed ? '' : null);
    let out = rebuild(original, body, { managed, ...(cssTyped !== null && original.styles.length ? { all: cssTyped } : {}) });
    /* saved as UTF-8, so the page says so */
    out = putMotion(out, tracks);
    const C = await import('./charset');
    if (page.enc && page.enc !== 'utf-8') out = C.saysUtf8(out, page.name);
    /* (a site's page is made to say so where it is kept: site.ts) */
    else if (!site && !page.bom && out !== page.src) out = C.agrees(out, page.name);
    return out;
  };

  const line = new SaveLine();
  /* (Save as takes its turn like every save, so what the tab knows of its file is what was written last; pressed twice it is one) */
  let asked: Promise<boolean> | null = null;
  const save = (as: boolean): Promise<boolean> => (as ? asked ??= line.alone(() => write(true)).finally(() => { asked = null; }) : line.run(() => write(false)));
  const write = async (as: boolean) => {
    let src: string;
    try { src = await output(); } catch (e) { toast(t('The page could not be put together: {reason}', { reason: (e as Error).message }), 'bad'); return false; }
    if (site) { const ok = await saveSite(src); tabChanged(); return ok; }
    const bytes = new TextEncoder().encode(`${page.bom ? '﻿' : ''}${src}`);
    const native = await import('../app/native');
    /* what is typed while the page is written is not in it: it makes the page unsaved again */
    const was = dirty; dirty = false; let ok = false;
    try {
      if (!as && path && native.isTauri()) {
        try { stamp = await native.saveToPath(path, bytes, false, stamp); }
        catch (e) {
          if (!native.changedElsewhere(e)) throw e;
          const { ask } = await import('../app/form');
          if (!await ask(t('{name} was changed by another program after it was opened here. Save over it?', { name }))) return false;
          stamp = await native.saveToPath(path, bytes, true);
        }
        toast(t('Saved {name}.', { name }));
      } else {
        const where = await native.keepFile(name, bytes, 'text/html'); if (!where) return false;
        if (where !== 'download') { path = where; stamp = await native.fileStamp(where); }
        toast(where === 'download' ? t('{name} was downloaded.', { name }) : t('Saved {name}.', { name }));
      }
      ok = true;
    } catch (e) { toast(t('Not saved: {reason}', { reason: native.fromDesktop(e) }), 'bad'); } finally { if (!ok) dirty = dirty || was; tabChanged(); }
    return ok;
  };

  const close = async (ask = true) => {
    await finishTyping();
    if ((dirty || site?.changed.size || site?.web?.gone.size) && ask) {
      const { ask: question } = await import('../app/form');
      if (!await question(t('Close {name} without saving your changes?', { name: site ? site.name : name }))) return;
    }
    letGo(); el.remove();
    /* back to the website this page is part of */
    const back = from; from = null; if (back?.isConnected && ask) showTabOf(back);
  };

  shown = { el, path: site ? undefined : page.path, close: () => close() };

  /** What a website's bar has no room for: its choices are the bar's own buttons, in a menu. */
  function moreMenu(anchor: HTMLElement) {
    const m = document.createElement('div'), r = anchor.getBoundingClientRect(); m.className = 'menu wsmore'; m.setAttribute('role', 'menu');
    Object.assign(m.style, { position: 'fixed', top: `${r.bottom + 4}px`, left: 'auto', right: `${Math.max(8, innerWidth - r.right)}px` });
    m.innerHTML = [['doc', t('Open as document'), t('Open the page as a document, to print it or make a PDF')], ['pack', t('As one file…'), t('The whole website in one file (.brickweb), to send or keep')]].map(([k, n, x]) => `<button role="menuitem" data-w="${k}"><b>${esc(n)}</b><small>${esc(x)}</small></button>`).join('');
    el.querySelector('.wsmore')?.remove(); el.append(m); const menu = keyMenu(m, { anchor, close: () => m.remove() });
    m.addEventListener('click', () => setTimeout(() => menu.close()));
  }

  el.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-w],[data-dev],[data-left],[data-right]'); if (!b) return;
    if (b.dataset.dev) { editor.setDevice(b.dataset.dev); el.querySelectorAll('[data-dev]').forEach(x => x.setAttribute('aria-checked', String(x === b))); return; }
    if (b.dataset.left) { showTab('left', b.dataset.left); return; }
    if (b.dataset.right) { showTab('right', b.dataset.right); return; }
    const w = b.dataset.w;
    if (w === 'close') await close();
    if (w === 'more') moreMenu(b);
    /* (a copy: the site stays its folder's, and what is unsaved there stays so) */
    if (w === 'pack') { try { await commit(); } catch { /* said by the save below */ } const keep = [...site!.changed]; await saveOneFile(true); for (const k of keep) site!.changed.add(k); }
    if (w === 'undo') editor.UndoManager.undo();
    if (w === 'redo') editor.UndoManager.redo();
    if (w === 'save' || w === 'saveas') await save(w === 'saveas');
    if (w === 'send') { const title = (editor.getWrapper()?.find('h1')[0]?.getEl()?.textContent ?? name.replace(/\.html?$/i, '')).trim(); void import('../app/sendto').then(m => m.sendTo(el.querySelector<HTMLElement>('[data-w="send"]')!, { kind: 'html', html: editor.getHtml().replace(/^<body[^>]*>|<\/body>$/g, ''), name: title || t('Web page') })); }
    if (w === 'sketch') {
      const tab = el.classList.contains('tabbed');
      if (tab) parkSheet(); else el.hidden = true;
      sketchInto = (html, css) => {
        if (tab) showTabOf(el); else el.hidden = false;
        sketchInto = null; sketchDoc = null;
        const sel = editor.getSelected(), parent = sel?.parent();
        if (sel && parent) parent.append(html, { at: parent.components().indexOf(sel) + 1 }); else editor.getWrapper()!.append(html);
        if (css) editor.Css.addRules(css);
        toast(t('The sketched part is in the page, after what was selected. Ctrl+Z takes it out.'), 'ok');
      };
      void import('../workspaces/draw').then(async m => {
        await m.newBlankDrawing(t('Sketch')); if (tab) sketchDoc = state.activeDoc;
        toast(t('Draw the part, then Convert ▸ Web page puts it into your page.'), 'ok', { label: t('Back to Web Studio'), run: () => void openStudio() });
      });
    }
    if (w === 'chart') void import('../viz/studio').then(m => m.openViz({ insert: { label: t('Insert'), run: v => {
      /* the chart goes in as its own drawing (SVG), so it stays sharp at any size and the page needs nothing else */
      const sel = editor.getSelected(), target = sel && sel.get('type') !== 'image' && sel.get('droppable') !== false ? sel : editor.getWrapper()!;
      target.append(`<figure style="margin:24px 0;max-width:${v.w}px">${v.svg.replace('<svg ', '<svg style="width:100%;height:auto" ')}</figure>`);
    } } }));
    if (w === 'own') void import('../draw/own').then(async O => {
      const d = await O.pickOwnDrawing(el.querySelector<HTMLElement>('[data-w="own"]')!); if (!d || !el.isConnected) return;
      const sel = editor.getSelected(), parent = sel?.parent(), z = O.ownSize(d.kind, d.w, d.h, 800, 800), html = `<img src="${d.src}" alt="${esc(d.name)}" style="max-width:100%;width:${Math.round(z.w * 4 / 3)}px">`;
      if (sel && parent) parent.append(html, { at: parent.components().indexOf(sel) + 1 }); else editor.getWrapper()!.append(html);
    });
    if (w === 'app') void import('../apps/builder').then(B => B.openAppBuilder({ use: { label: t('Put in the page'), run: async a => {
      /* the app is a file of its own beside the page, shown in a frame: its code stays out of the page (Web Studio never
         puts running code into a page), and the app can be changed and saved again without touching the page */
      const file = `${(a.name || 'app').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'app'}.html`;
      const { keepFile } = await import('../app/native');
      const got = await keepFile(file, new TextEncoder().encode(await B.appHtml(a)), 'text/html');
      if (!got) return;
      const name = got === 'download' ? file : got.split(/[\\/]/).pop() || file;
      const sel = editor.getSelected(), target = sel && sel.get('type') !== 'image' && sel.get('droppable') !== false ? sel : editor.getWrapper()!;
      const { appFrame } = await import('./site');
      target.append(appFrame(name, a.title || a.name, a.id));
      toast(t('{file} is the app. Keep it in the same folder as this page: the page shows it from there.', { file: name }), 'ok');
    } } }));
    if (w === 'values') void import('./live-values').then(m => m.valuesMenu(editor, el.querySelector<HTMLElement>('[data-w="values"]')!));
    if (w === 'motion') { const host = el.querySelector<HTMLElement>('.wsmotion')!; if (host.hidden) shut = openTimeline(editor, host, tracks, () => { dirty = true; }); else shut(); }
    if (w === 'code') await code();
    if (w === 'assets') await addAssets();
    if (w === 'folder') await addAssets(true);
    if (w === 'nofiles') filesBar.hidden = true;
    if (w === 'norun') runBar.hidden = true;
    if (w === 'browser') await inBrowser();
    if (w === 'check') showTab('right', 'check');
    if (w === 'doc') {
      let src: string; try { src = await output(); } catch { return; }
      const { openFiles } = await import('../app/actions');
      /* the page goes on as a document: nothing is lost by closing here */
      await close(false);
      await openFiles([{ name, bytes: new TextEncoder().encode(src) }]);
    }
  });
  el.addEventListener('keydown', e => {
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, target = e.target as HTMLElement;
    /* (not on to the editor's Ctrl+S, which listens on the whole window and would save a second time) */
    if (mod && k === 's') { e.preventDefault(); e.stopPropagation(); const back = pane?.stay(); void save(e.shiftKey).then(() => back?.()); }
    if (k !== 'escape') return;
    /* Escape closes what is on top: the code, a picker of the editor's, then the Studio (never from a field; in a tab it
       stays open, as a letter does: its × closes it) */
    const box = el.querySelector('.wscode');
    if (box) {
      e.preventDefault(); if (document.querySelector('.dialog-wrap')) return;
      const shut = () => { box.remove(); pane = null; };
      if (!pane?.typed()) shut(); else void import('../app/form').then(async f => { if (await f.ask(t('Close without saving the changes?'), 'Close without saving')) shut(); });
      return;
    }
    if (target.closest('input, select, textarea, .gjs-mdl-container, .gjs-field, [contenteditable="true"]') || el.classList.contains('tabbed')) return;
    e.preventDefault(); void close();
  });

  /** The page as code: its body and its CSS, both editable. Parts that are the same as before keep their place in the
   *  file when applied (matched by what they are). */
  async function code() {
    await finishTyping();
    el.querySelector('.wscode')?.remove();
    const box = document.createElement('div');
    box.className = 'wscode'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', t('Code'));
    let numbered = editor.getHtml().replace(/^<body[^>]*>|<\/body>\s*$/g, '');
    const studio = [...rules(editor)].filter(([k, v]) => basePage.get(k) !== v).map(([, v]) => v).join('\n');
    let htmlNow = withoutNumbers(pretty(numbered)), cssNow = `${(cssTyped ?? prep.css).trim()}${studio ? `\n\n${studio}` : ''}`;
    box.innerHTML = `<div class="wscodebar"><b>${esc(t('Code'))}</b><span class="hint">${esc(t('Scripts stay in the file and are not shown here.'))}</span><span class="spacer"></span><button class="secondary press" data-c="cancel">${esc(t('Cancel'))}</button><button class="primary press" data-c="apply">${esc(t('Apply'))}</button></div>
      <div class="wscodepanes"><label><span>HTML</span><textarea spellcheck="false" dir="ltr" data-c="html"></textarea></label><label><span>CSS</span><textarea spellcheck="false" dir="ltr" data-c="css"></textarea></label></div>`;
    const htmlBox = box.querySelector<HTMLTextAreaElement>('[data-c="html"]')!, cssBox = box.querySelector<HTMLTextAreaElement>('[data-c="css"]')!;
    htmlBox.value = htmlNow; cssBox.value = cssNow;
    el.append(box);
    htmlBox.focus(); htmlBox.setSelectionRange(0, 0); htmlBox.scrollTop = 0;
    box.onclick = e => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('[data-c]')?.dataset.c;
      if (c === 'cancel') { box.remove(); pane = null; }
      if (c === 'apply') apply();
    };
    /* (saving with the keyboard: the pane stays, and what is typed meanwhile goes on in it) */
    let staying = false; const stay = () => { staying = box.contains(document.activeElement); return () => { staying = false; }; };
    pane = { stay, typed: () => box.isConnected && (htmlBox.value !== htmlNow || cssBox.value !== cssNow), apply: () => apply() };
    function apply() {
      const html = htmlBox.value, css = cssBox.value, keep = staying; if (!keep) pane = null;
      if (html === htmlNow && css === cssNow) { if (!keep) box.remove(); return; }
      if (html !== htmlNow) {
        /* read without running anything (a template's content is never live), with nothing active let in */
        const tpl = document.createElement('template'); tpl.innerHTML = html;
        let removed = 0;
        tpl.content.querySelectorAll('script,iframe,object,embed,frame,frameset,base,meta,link,portal').forEach(x => { x.remove(); removed++; });
        tpl.content.querySelectorAll('*').forEach(x => [...x.attributes].forEach(a => { if (unsafe(a.name, a.value)) { x.removeAttribute(a.name); removed++; } }));
        if (removed) toast(t('Scripts and event handlers are left out of the editor. Add them to the file in another editor.'), 'bad');
        /* the parts that are as they were get their numbers back, so they keep their place and spacing in the file */
        const was = document.createElement('template'); was.innerHTML = numbered;
        const byWhat = new Map<string, string[]>();
        was.content.querySelectorAll('[data-pb]').forEach(x => { const k = canonDom(x); (byWhat.get(k) ?? byWhat.set(k, []).get(k)!).push(x.getAttribute('data-pb')!); });
        tpl.content.querySelectorAll('*').forEach(x => { const n = byWhat.get(canonDom(x))?.shift(); if (n !== undefined) x.setAttribute('data-pb', n); });
        /* an id typed here is the page's own; one the editor made before is not */
        const made = new Set([...was.content.querySelectorAll('[id]')].map(x => x.id).filter(x => !ownIds.has(x)));
        tpl.content.querySelectorAll('[id]').forEach(x => { if (!made.has(x.id)) ownIds.add(x.id); });
        const holder = document.createElement('div'); holder.append(tpl.content);
        /* each element's own style goes with it into the new content (the editor drops it with the old one) */
        const kept = new Map<string, Style>();
        editor.getWrapper()!.find('*').forEach((x: Component) => { const n = x.getAttributes()['data-pb']; if (n !== undefined) kept.set(String(n), styleOf(x)); });
        editor.setComponents(holder.innerHTML);
        editor.getWrapper()!.find('*').forEach((x: Component) => { const n = x.getAttributes()['data-pb'], st = n !== undefined ? kept.get(String(n)) : undefined; if (st && Object.keys(st).length) x.setStyle(st); });
      }
      if (css !== cssNow) {
        /* the page's rules are replaced; each element's own style stays */
        const ids = new Set(editor.getWrapper()!.find('*').map((x: Component) => x.getId()));
        editor.Css.getRules().filter((r: CssRule) => { const sel = r.selectorsToString(); return !(sel.startsWith('#') && ids.has(sel.slice(1)) && !r.getAtRule() && !r.get('state')); }).forEach((r: CssRule) => editor.Css.remove(r));
        editor.addStyle(css);
        cssTyped = css; basePage = rules(editor); baseAll = basePage;
      }
      dirty = true;
      if (keep) { htmlNow = html; cssNow = css; numbered = editor.getHtml().replace(/^<body[^>]*>|<\/body>\s*$/g, ''); } else box.remove();
    }
  }
}

/** The page's CSS rules, each by where it applies, as the editor writes them: not an element's own style (its style
 *  attribute), and not an empty rule (made when an element is only picked). */
function rules(editor: Editor): Map<string, string> {
  const ids = new Set(editor.getWrapper()!.find('*').map((c: Component) => c.getId()));
  const got: [string, string, number][] = [];
  editor.Css.getRules().forEach((r: CssRule) => {
    const sel = r.selectorsToString(), state = r.get('state') ?? '', at = r.getAtRule();
    if (!Object.keys(r.getStyle() ?? {}).length) return;
    if (sel.startsWith('#') && ids.has(sel.slice(1)) && !at && !state) return;
    /* the order screens need: every screen first, then narrower and narrower (a phone's rule after the tablet's, so it
       wins on a phone), then wider and wider; anything else as it stood */
    const max = /max-width:\s*([\d.]+)px/.exec(at), min = /min-width:\s*([\d.]+)px/.exec(at);
    got.push([`${at}|${sel}|${state}`, r.toCSS(), !at ? 0 : max ? 1e6 - Number(max[1]) : min ? 2e6 + Number(min[1]) : 3e6]);
  });
  return new Map(got.map((g, i) => [g, i] as const).sort((a, b) => a[0][2] - b[0][2] || a[1] - b[1]).map(([g]) => [g[0], g[1]]));
}

/** HTML laid out one element a line, for reading. */
function pretty(html: string): string { return html.replace(/></g, '>\n<'); }

/** The design-ready sections, as blocks to drag in. */
function sectionBlocks() {
  return sections(t).map(x => ({ id: `sec-${x.id}`, label: x.label, content: x.html, media: `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6">${x.icon}</svg>`, category: t('Sections') }));
}

/** A design check finding in plain words. */
function checkWords(f: Finding): string {
  const v = f.v ?? {};
  switch (f.id) {
    case 'contrast': return t('Text too faint to read easily: {have}:1, needs {need}:1', v);
    case 'small': return t('Text of {px} px is too small to read', v);
    case 'body': return t('Reading text of {px} px: 16 px reads better', v);
    case 'target': return t('Too small for a finger: {w} by {h} px (44 by 44 is comfortable)', v);
    case 'measure': return t('Lines too long to follow: keep them under about 70 letters');
    case 'fonts': return t('{n} typefaces: one or two look calmer', v);
    case 'colours': return t('{n} text colours: fewer read as one design', v);
    case 'motion-all': return t('Every property is animated ({sel}): animate only what moves', v);
    case 'motion-long': return t('Movement of {ms} ms ({sel}): under 300 ms feels quicker', v);
    case 'motion-in': return t('Movement that starts slowly ({sel}): starting fast feels more responsive', v);
    case 'motion-zero': return t('Something grows from nothing ({sel}): start from 95% and faded', v);
    case 'motion-reduce': return t('Movement keeps going for people who ask their computer for less: add a reduced motion rule');
    case 'alt': return t('A picture without a description for people who cannot see it (Settings ▸ Picture description)');
    case 'name': return t('A button or link with no words: say what it does');
    case 'off': return t('{px} px of this are cut off at the left edge of the screen', v);
    case 'wide': return t('The page is {px} px wider than the screen: it scrolls sideways', v);
    case 'h1': return Number(v.n) ? t('{n} main headings: one per page is clearer', v) : t('No main heading: one big heading says what the page is');
    case 'levels': return t('Headings skip a level ({from} then {to})', v);
    case 'nowhere': return tn(Number(v?.n), '{n} link goes nowhere yet: give it an address (Settings ▸ Link to)', '{n} links go nowhere yet: give each an address (Settings ▸ Link to)');
    case 'form': return t('This form sends nothing yet: its action needs the address that receives the answers');
    case 'focus': return t('The keyboard focus is hidden ({sel}): people using a keyboard lose their place', v);
  }
}

/** The blocks that can be dragged onto the page, in the page's own plain style. */
function blocks() {
  const b = (id: string, label: string, content: string, svg: string) => ({ id, label, content, media: `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6">${svg}</svg>`, category: t('Blocks') });
  return [
    b('section', t('Section'), '<section style="padding:48px 24px"><h2>A section</h2><p>Some words about it.</p></section>', '<rect x="3" y="5" width="18" height="14" rx="1"/>'),
    b('heading', t('Heading'), '<h2>A heading</h2>', '<path d="M6 5v14M18 5v14M6 12h12"/>'),
    b('text', t('Text'), '<p>A paragraph of text. Click to change it.</p>', '<path d="M4 7h16M4 12h16M4 17h10"/>'),
    b('image', t('Picture'), { type: 'image', style: { 'max-width': '100%' }, activate: true } as unknown as string, '<rect x="3" y="5" width="18" height="14" rx="1"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-8 7"/>'),
    b('button', t('Button'), '<a href="#" style="display:inline-block;background:#2457c5;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">A button</a>', '<rect x="4" y="8" width="16" height="8" rx="3"/>'),
    b('columns2', t('Two columns'), '<div style="display:grid;grid-template-columns:1fr 1fr;gap:24px"><div><h3>One</h3><p>Text</p></div><div><h3>Two</h3><p>Text</p></div></div>', '<rect x="3" y="5" width="8" height="14" rx="1"/><rect x="13" y="5" width="8" height="14" rx="1"/>'),
    b('columns3', t('Three columns'), '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:20px"><div><h3>One</h3><p>Text</p></div><div><h3>Two</h3><p>Text</p></div><div><h3>Three</h3><p>Text</p></div></div>', '<rect x="2" y="5" width="6" height="14" rx="1"/><rect x="9" y="5" width="6" height="14" rx="1"/><rect x="16" y="5" width="6" height="14" rx="1"/>'),
    b('card', t('Card'), '<div style="border:1px solid #e5e5ea;border-radius:12px;padding:22px"><h3 style="margin:0 0 6px">A card</h3><p style="margin:0;color:#515154">A few words.</p></div>', '<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M8 10h8M8 14h5"/>'),
    b('list', t('List'), '<ul><li>First</li><li>Second</li><li>Third</li></ul>', '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/>'),
    b('quote', t('Quoted text'), '<blockquote style="margin:0;padding:8px 18px;border-inline-start:3px solid #d1d1d6;color:#515154">“Something someone said.”</blockquote>', '<path d="M7 7h4v4c0 3-2 5-4 6M15 7h4v4c0 3-2 5-4 6"/>'),
    b('divider', t('Line'), '<hr style="border:0;border-top:1px solid #e5e5ea;margin:32px 0">', '<path d="M3 12h18"/>'),
    b('form', t('Contact form'), '<form style="display:grid;gap:12px;max-width:420px"><label>Name <input name="name"></label><label>Email <input name="email" type="email"></label><label>Message <textarea name="message" rows="4"></textarea></label><button type="submit">Send</button></form>', '<rect x="4" y="4" width="16" height="4" rx="1"/><rect x="4" y="10" width="16" height="4" rx="1"/><rect x="4" y="16" width="8" height="4" rx="1"/>'),
    b('link', t('Link'), '<a href="#">A link</a>', '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>'),
  ];
}
