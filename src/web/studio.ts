/* Web Studio: a web page edited the way it looks (GrapesJS, bundled, loaded only when opened) or as code, and saved
   back changing only what was changed (source.ts). Pages open from a file, from a template, or blank. Nothing on the
   page runs while it is edited: scripts, frames and handlers stay out of the editor and go back into the file as they
   were. Nothing is fetched: pictures added here are put into the page itself. */
import { esc, toast } from '../app/dom';
import { t, tn, currentLang } from '../i18n/i18n';
import { backCrumb } from '../app/nav';
import { TEMPLATES } from './template-list';
import { Assets, needs, local, withFiles, sheetNeeds } from './assets';
import { editorWords } from './editor-words';
import { prepare, rebuild, withoutNumbers, unsafe, canonDom, type Original } from './source';
import { unsavedElsewhere } from '../app/state';
import type { Editor, Component, CssRule } from 'grapesjs';

export { TEMPLATES } from './template-list';
async function template(id: string): Promise<string> {
  const all: Record<string, () => Promise<{ default: string }>> = {
    landing: () => import('./templates/landing.html?raw'), portfolio: () => import('./templates/portfolio.html?raw'),
    business: () => import('./templates/business.html?raw'), menu: () => import('./templates/menu.html?raw'),
  };
  return (await all[id]()).default;
}
const BLANK = '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>New page</title>\n  <style>\n    body { margin: 0; font-family: system-ui, sans-serif; color: #1d1d1f; line-height: 1.55; }\n  </style>\n</head>\n<body>\n  <h1>A new page</h1>\n  <p>Drag blocks in from the left.</p>\n</body>\n</html>\n';

/** A page to edit: its text, and how the file had it (its encoding, a byte order mark) so it is saved the same way. */
interface Page { name: string; path?: string; stamp?: string; src: string; enc?: string; bom?: boolean }

const ic = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

/** Opens Web Studio: on a page from a file or a template, or on its start screen. */
export async function openStudio(page?: Page | { template: string }) {
  /* one Studio at a time: the one open (perhaps with changes) is not thrown away */
  if (document.querySelector('.webstudio')) { toast(t('Web Studio is already open. Close it first.')); return; }
  const el = document.createElement('div');
  el.className = 'webstudio'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Web Studio'));
  document.body.append(el);
  if (page && 'template' in page) { await edit(el, { name: `${page.template}.html`, src: await template(page.template) }); return; }
  if (page) { await edit(el, page); return; }
  start(el);
}

function start(el: HTMLElement) {
  el.innerHTML = `<header class="wsbar"><button class="rb press" data-w="close" aria-label="${esc(t('Close'))}" title="${esc(t('Close'))}">${ic('<path d="m15 18-6-6 6-6"/>')}</button>${backCrumb(t('Web Studio'))}<span class="spacer"></span><button class="secondary press" data-w="close">${esc(t('Close'))}</button></header>
    <div class="wsstart"><h1>${esc(t('Web Studio'))}</h1><p class="hint">${esc(t('Edit a web page the way it looks, or as code. Saving changes only what you changed.'))}</p>
      <div class="wscards">
        <button class="wscard press" data-w="open">${ic('<path d="M4 6h6l2 2h8v10H4z"/>')}<b>${esc(t('Open a page…'))}</b><span>${esc(t('An .html file on this PC'))}</span></button>
        <button class="wscard press" data-w="blank">${ic('<path d="M6 3h9l4 4v14H6zM14 3v5h5"/>')}<b>${esc(t('Blank page'))}</b><span>${esc(t('Start from nothing'))}</span></button>
        ${TEMPLATES().map(x => `<button class="wscard press" data-tpl="${x.id}">${ic(x.icon)}<b>${esc(x.name)}</b><span>${esc(x.what)}</span></button>`).join('')}
      </div></div>`;
  el.onclick = async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-w],[data-tpl]'); if (!b) return;
    if (b.dataset.tpl) { await edit(el, { name: `${b.dataset.tpl}.html`, src: await template(b.dataset.tpl) }); return; }
    if (b.dataset.w === 'close') { el.remove(); return; }
    if (b.dataset.w === 'blank') { await edit(el, { name: 'page.html', src: BLANK }); return; }
    if (b.dataset.w === 'open') { const p = await pickPage(); if (p) await edit(el, p); }
  };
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
  const { readText } = await import('../formats/registry');
  const { text, enc } = readText(f.bytes);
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

async function edit(el: HTMLElement, page: Page) {
  el.onclick = null;
  el.innerHTML = `<p class="hint" style="padding:24px" role="status">${esc(t('Opening the editor…'))}</p>`;
  let grapesjs: typeof import('grapesjs').default, prep: ReturnType<typeof prepare>;
  try {
    prep = prepare(page.src);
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
      <input class="sname" value="${esc(name)}" aria-label="${esc(t('File name'))}">
      <div class="seg" role="radiogroup" aria-label="${esc(t('Screen'))}">
        <button role="radio" aria-checked="true" data-dev="Desktop" title="${esc(t('Computer'))}">${ic('<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20h8M12 16v4"/>')}<span class="sr-hide">${esc(t('Computer'))}</span></button>
        <button role="radio" aria-checked="false" data-dev="Tablet" title="${esc(t('Tablet'))}">${ic('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/>')}<span class="sr-hide">${esc(t('Tablet'))}</span></button>
        <button role="radio" aria-checked="false" data-dev="Phone" title="${esc(t('Phone'))}">${ic('<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>')}<span class="sr-hide">${esc(t('Phone'))}</span></button></div>
      <button class="rb press" data-w="undo" title="${esc(t('Undo (Ctrl+Z)'))}">${ic('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>').replace('class="ico"', 'class="ico dirarrow"')}</button>
      <button class="rb press" data-w="redo" title="${esc(t('Redo (Ctrl+Y)'))}">${ic('<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>').replace('class="ico"', 'class="ico dirarrow"')}</button>
      <button class="rb wide press" data-w="code">${ic('<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>')}${esc(t('Code'))}</button>
      <span class="spacer"></span>
      <button class="secondary press" data-w="doc" title="${esc(t('Open the page as a document, to print it or make a PDF'))}">${esc(t('Open as document'))}</button>
      <button class="secondary press" data-w="saveas">${esc(t('Save as…'))}</button>
      <button class="primary press" data-w="save">${esc(t('Save'))}</button>
    </header>
    <div class="wsfiles" hidden></div>
    <div class="wsfiles wsrun" hidden></div>
    <div class="wsmain">
      <aside class="wsside"><div class="seg" role="tablist"><button role="tab" aria-selected="true" data-left="blocks">${esc(t('Add'))}</button><button role="tab" aria-selected="false" data-left="layers">${esc(t('Layers'))}</button></div><div class="wsblocks"></div><div class="wslayers" hidden></div></aside>
      <div class="wscanvas"><div class="wsgjs"></div></div>
      <aside class="wsside"><div class="seg" role="tablist"><button role="tab" aria-selected="true" data-right="style">${esc(t('Style'))}</button><button role="tab" aria-selected="false" data-right="traits">${esc(t('Settings'))}</button></div><div class="wsstyle"></div><div class="wstraits" hidden></div></aside>
    </div>`;

  let editor: Editor;
  try {
    editor = grapesjs.init({
      container: el.querySelector<HTMLElement>('.wsgjs')!,
      height: '100%', width: 'auto', fromElement: false, storageManager: false, undoManager: { trackSelection: false },
      components: prep.html, style: prep.css, protectedCss: '',
      canvas: { frameContent: CANVAS, frameStyle: 'html { background-color: #fff }' } as object,
      /* only for the editing view, never saved: kept parts shown as a quiet box, scripts not at all */
      canvasCss: `pb-keep{display:block;min-height:24px;margin:4px 0;border:1px dashed #c7c7cc;border-radius:6px;background:repeating-linear-gradient(45deg,#f5f5f7 0 8px,#fff 8px 16px)}p pb-keep,span pb-keep,a pb-keep,li pb-keep,h1 pb-keep,h2 pb-keep,h3 pb-keep{display:inline-block;min-width:40px;vertical-align:middle}pb-keep[data-kind=script],pb-keep[data-kind=style],pb-keep[data-kind=link],pb-keep[data-kind=meta],pb-keep[data-kind=base],pb-keep[data-kind=noscript],pb-keep[data-kind=template]{display:none}`,
      /* the editor's own words, in PDFBrick's language (every one of them, through the app's translations) */
      i18n: { locale: lang, localeFallback: 'en', detectLocale: false, messages: { [lang]: editorWords() } },
      /* (nothing fetched: no icon font from the internet) */
      cssIcons: '', panels: { defaults: [] },
      blockManager: { appendTo: el.querySelector<HTMLElement>('.wsblocks')!, blocks: blocks() },
      layerManager: { appendTo: el.querySelector<HTMLElement>('.wslayers')! },
      styleManager: { appendTo: el.querySelector<HTMLElement>('.wsstyle')! },
      traitManager: { appendTo: el.querySelector<HTMLElement>('.wstraits')! },
      selectorManager: { componentFirst: true },
      assetManager: { upload: false, embedAsBase64: true },
      deviceManager: { devices: [{ id: 'Desktop', name: 'Desktop', width: '' }, { id: 'Tablet', name: 'Tablet', width: '768px', widthMedia: '992px' }, { id: 'Phone', name: 'Phone', width: '375px', widthMedia: '480px' }] },
      parser: { optionsHtml: { allowScripts: false, allowUnsafeAttr: false, allowUnsafeAttrValue: false } } as object,
      plugins: [(ed: Editor) => {
        /* a kept part (a script, a frame) is a box that can be moved or taken away, never opened or typed into */
        const kept = { selectable: true, hoverable: true, editable: false, droppable: false, copyable: false, stylable: false, highlightable: true, layerable: true };
        /* an empty table body, head or foot stays empty (the editor would put a row and a cell of its own into it) */
        for (const type of ['tbody', 'thead', 'tfoot']) ed.DomComponents.addType(type, { model: { defaults: { rows: 0, columns: 0 } } as object });
        ed.DomComponents.addType('pb-keep', { isComponent: (n: HTMLElement) => n.tagName === 'PB-KEEP' || (n.tagName === 'TEMPLATE' && n.hasAttribute('data-pb-keep')), model: { defaults: kept } });
      }],
    });
    await new Promise<void>(res => editor.on('load', () => res()));
  } catch (e) { toast(t('The page could not be opened: {reason}', { reason: (e as Error).message }), 'bad'); el.remove(); return; }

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
  editor.Keymaps.add('pb:save', '⌘+s, ctrl+s', () => { void save(false); }, { prevent: true } as object);
  const unsaved = () => (dirty ? [name] : []);

  /* the page's own files beside it (style sheets, pictures): added by choosing them, shown in the editing view only */
  const assets = new Assets();
  let need: { sheets: string[]; files: string[] } = { sheets: [], files: [] };
  try { need = needs(original); } catch { /* a page whose addresses cannot be read: it is edited without its files */ }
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
  const fixFrame = () => {
    const doc = editor.Canvas.getDocument(); if (!doc || fixing || !assets.size) return;
    fixing = true;
    try {
      let linked = doc.head.querySelector<HTMLStyleElement>('style[data-pb-linked]');
      if (!linked) { linked = doc.createElement('style'); linked.setAttribute('data-pb-linked', ''); doc.head.append(linked); }
      if (linked.textContent !== css) linked.textContent = css;
      for (const st of doc.querySelectorAll<HTMLStyleElement>('style:not([data-pb-linked])')) { const now = withFiles(st.textContent ?? '', '', assets); if (now !== st.textContent) st.textContent = now; }
      /* a picture: its view shown from the file, by the address the editor keeps for it (the view may already show the
         editor's stand-in, put there when the address could not load) */
      editor.getWrapper()!.find('img').forEach((c: Component) => {
        const src = String(c.get('src') ?? ''), el = c.getEl() as HTMLImageElement | undefined; if (!el || !local(src)) return;
        const u = assets.url(src); if (u && el.getAttribute('src') !== u) el.setAttribute('src', u);
      });
      /* a video stays a quiet box while the page is edited (nothing plays); its picture before it plays is shown on it */
      for (const box of doc.querySelectorAll<HTMLElement>('pb-keep[data-kind=video]')) {
        const v = original.keeps[Number(box.getAttribute('data-pb-keep'))], poster = v?.attrs.find(x => x.name === 'poster')?.value ?? '';
        const u = local(poster) ? assets.url(poster) : null, bg = u ? `url("${u}") center / cover no-repeat` : '';
        if (box.style.background !== bg && (bg || box.style.background)) { box.style.background = bg; box.style.minHeight = bg ? '160px' : ''; }
      }
      /* (in the view only: the editor's own record of the page keeps each address, and that is what is saved) */
      for (const e of doc.querySelectorAll<HTMLElement>('[src],[poster]')) for (const k of ['src', 'poster']) {
        const v = e.getAttribute(k); if (!v || !local(v)) continue;
        const u = assets.url(v); if (u) e.setAttribute(k, u);
      }
    } finally { fixing = false; }
  };
  const watch = new MutationObserver(() => fixFrame());
  const startWatching = () => { const doc = editor.Canvas.getDocument(); if (doc) watch.observe(doc.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['src', 'poster', 'srcset'] }); };
  startWatching();
  async function addAssets(folder = false) {
    if (folder) { const got = await pickFolder(); if (!got.length) return; }
    else {
      const native = await import('../app/native');
      let files: { name: string; bytes: Uint8Array; path?: string }[] | null = await native.pickNative(true);
      if (files === null) files = await (await import('../app/actions')).pickFiles('', true);
      if (!files?.length) return;
      for (const f of files) { if (assets.bytes + f.bytes.length > 60_000_000) { toast(t('That is more than 60 MB of files: the rest were left out.'), 'bad'); break; } assets.add(f); }
    }
    css = need.sheets.map(p => { const text = assets.text(p); return text === null ? '' : withFiles(text, p, assets); }).join('\n');
    fixFrame(); paintFiles();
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
            if (assets.bytes + f.size > 60_000_000) { toast(t('That is more than 60 MB of files: the rest were left out.'), 'bad'); done(took); return; }
            assets.add({ name: f.name, path: rel, bytes: new Uint8Array(await f.arrayBuffer()) }); took.push(f);
          }
        }
        done(took);
      };
      input.click();
    });
  }
  unsavedElsewhere.add(unsaved);

  const nameInput = el.querySelector<HTMLInputElement>('.sname')!;
  nameInput.onchange = () => { name = /\.html?$/i.test(nameInput.value.trim()) ? nameInput.value.trim() : `${nameInput.value.trim() || 'page'}.html`; nameInput.value = name; };

  /** Ends typing in a paragraph, so what was typed is in the page. */
  const finishTyping = () => { const c = editor.getEditing?.(); if (c) (c.getView() as unknown as { disableEditing?: () => void } | undefined)?.disableEditing?.(); };

  /** The page as it would be saved now. */
  const output = (): string => {
    finishTyping();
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
    tpl.innerHTML = html.replace(/^<body[^>]*>|<\/body>\s*$/g, '');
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
    if (page.enc && page.enc !== 'utf-8') out = out.replace(/(<meta\b[^>]*charset\s*=\s*["']?)[\w-]+/i, '$1utf-8');
    return out;
  };

  const save = async (as: boolean) => {
    let src: string;
    try { src = output(); } catch (e) { toast(t('The page could not be put together: {reason}', { reason: (e as Error).message }), 'bad'); return false; }
    const bytes = new TextEncoder().encode(`${page.bom ? '﻿' : ''}${src}`);
    const native = await import('../app/native');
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
    } catch (e) { toast(t('Not saved: {reason}', { reason: native.fromDesktop(e) }), 'bad'); return false; }
    dirty = false;
    return true;
  };

  const close = async (ask = true) => {
    finishTyping();
    if (dirty && ask) {
      const { ask: question } = await import('../app/form');
      if (!await question(t('Close {name} without saving your changes?', { name }))) return;
    }
    unsavedElsewhere.delete(unsaved);
    watch.disconnect();
    try { editor.destroy(); } catch { /* the window goes anyway */ }
    el.remove();
  };

  el.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-w],[data-dev],[data-left],[data-right]'); if (!b) return;
    if (b.dataset.dev) { editor.setDevice(b.dataset.dev); el.querySelectorAll('[data-dev]').forEach(x => x.setAttribute('aria-checked', String(x === b))); return; }
    if (b.dataset.left) { el.querySelectorAll('[data-left]').forEach(x => x.setAttribute('aria-selected', String(x === b))); el.querySelector<HTMLElement>('.wsblocks')!.hidden = b.dataset.left !== 'blocks'; el.querySelector<HTMLElement>('.wslayers')!.hidden = b.dataset.left !== 'layers'; return; }
    if (b.dataset.right) { el.querySelectorAll('[data-right]').forEach(x => x.setAttribute('aria-selected', String(x === b))); el.querySelector<HTMLElement>('.wsstyle')!.hidden = b.dataset.right !== 'style'; el.querySelector<HTMLElement>('.wstraits')!.hidden = b.dataset.right !== 'traits'; return; }
    const w = b.dataset.w;
    if (w === 'close') await close();
    if (w === 'undo') editor.UndoManager.undo();
    if (w === 'redo') editor.UndoManager.redo();
    if (w === 'save' || w === 'saveas') await save(w === 'saveas');
    if (w === 'code') code();
    if (w === 'assets') await addAssets();
    if (w === 'folder') await addAssets(true);
    if (w === 'nofiles') filesBar.hidden = true;
    if (w === 'norun') runBar.hidden = true;
    if (w === 'doc') {
      let src: string; try { src = output(); } catch { return; }
      const { openFiles } = await import('../app/actions');
      /* the page goes on as a document: nothing is lost by closing here */
      await close(false);
      await openFiles([{ name, bytes: new TextEncoder().encode(src) }]);
    }
  });
  el.addEventListener('keydown', e => {
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, target = e.target as HTMLElement;
    if (mod && k === 's') { e.preventDefault(); void save(e.shiftKey); }
    if (k !== 'escape') return;
    /* Escape closes what is on top: the code, a picker of the editor's, then the Studio (never from a field) */
    const box = el.querySelector('.wscode');
    if (box) { e.preventDefault(); box.remove(); return; }
    if (target.closest('input, select, textarea, .gjs-mdl-container, .gjs-field, [contenteditable="true"]')) return;
    e.preventDefault(); void close();
  });

  /** The page as code: its body and its CSS, both editable. Parts that are the same as before keep their place in the
   *  file when applied (matched by what they are). */
  function code() {
    finishTyping();
    el.querySelector('.wscode')?.remove();
    const box = document.createElement('div');
    box.className = 'wscode'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', t('Code'));
    const numbered = editor.getHtml().replace(/^<body[^>]*>|<\/body>\s*$/g, '');
    const studio = [...rules(editor)].filter(([k, v]) => basePage.get(k) !== v).map(([, v]) => v).join('\n');
    const htmlNow = withoutNumbers(pretty(numbered)), cssNow = `${(cssTyped ?? prep.css).trim()}${studio ? `\n\n${studio}` : ''}`;
    box.innerHTML = `<div class="wscodebar"><b>${esc(t('Code'))}</b><span class="hint">${esc(t('Scripts stay in the file and are not shown here.'))}</span><span class="spacer"></span><button class="secondary press" data-c="cancel">${esc(t('Cancel'))}</button><button class="primary press" data-c="apply">${esc(t('Apply'))}</button></div>
      <div class="wscodepanes"><label><span>HTML</span><textarea spellcheck="false" dir="ltr" data-c="html"></textarea></label><label><span>CSS</span><textarea spellcheck="false" dir="ltr" data-c="css"></textarea></label></div>`;
    const htmlBox = box.querySelector<HTMLTextAreaElement>('[data-c="html"]')!, cssBox = box.querySelector<HTMLTextAreaElement>('[data-c="css"]')!;
    htmlBox.value = htmlNow; cssBox.value = cssNow;
    el.append(box);
    htmlBox.focus(); htmlBox.setSelectionRange(0, 0); htmlBox.scrollTop = 0;
    box.onclick = e => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('[data-c]')?.dataset.c;
      if (c === 'cancel') box.remove();
      if (c !== 'apply') return;
      const html = htmlBox.value, css = cssBox.value;
      if (html === htmlNow && css === cssNow) { box.remove(); return; }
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
      dirty = true; box.remove();
    };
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

/** The blocks that can be dragged onto the page, in the page's own plain style. */
function blocks() {
  const b = (id: string, label: string, content: string, svg: string) => ({ id, label, content, media: `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6">${svg}</svg>`, category: t('Blocks') });
  return [
    b('section', t('Section'), '<section style="padding:48px 24px"><h2>A section</h2><p>Some words about it.</p></section>', '<rect x="3" y="5" width="18" height="14" rx="1"/>'),
    b('heading', t('Heading'), '<h2>A heading</h2>', '<path d="M6 5v14M18 5v14M6 12h12"/>'),
    b('text', t('Text'), '<p>A paragraph of text. Click to change it.</p>', '<path d="M4 7h16M4 12h16M4 17h10"/>'),
    b('image', t('Picture'), { type: 'image', style: { 'max-width': '100%' }, activate: true } as unknown as string, '<rect x="3" y="5" width="18" height="14" rx="1"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-8 7"/>'),
    b('button', t('Button'), '<a href="#" style="display:inline-block;background:#a6321f;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">A button</a>', '<rect x="4" y="8" width="16" height="8" rx="3"/>'),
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
