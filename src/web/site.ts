// Web Studio's sites: a website as a folder of pages, one style sheet (style.css, with the site's look at the top) and
// its pictures. Pages are edited one at a time in the Studio; the menu that links them (the <nav data-site-menu> in
// each page) is kept in step whenever a page is added, renamed or taken away. On the desktop a site is a folder on the
// PC (written through the app's site-folder commands, which keep to web files inside it); in the browser it is kept
// while the Studio is open and saved as a .zip. "Open in browser" shows the site as a visitor sees it: from its folder
// in the PC's own browser, or (in the browser version) in a new tab, walled off from PDFBrick (its scripts do not run).
import { BASE_CSS, LOOK, sectionsCss, sections, LAYOUTS, withLook, type Look } from './sections';
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { Assets, withFiles, join, local, joinSrcset, splitSrcset, viewOf, sheetNeeds } from './assets';
import { asUtf8, read, saysUtf8, forAnyPage, agrees, namesUtf8 } from './charset';
import type { Web } from './brickweb/edit';

export interface Site {
  /** the folder on the PC (desktop), once there is one */
  dir?: string;
  name: string;
  /** every file of the site by its path inside it (forward slashes) */
  files: Map<string, Uint8Array>;
  /** files changed since the site was last saved */
  changed: Set<string>;
  /** each file as the folder had it when it was last read or written here (size and time), to see a change made outside */
  disk?: Map<string, string>;
  /** a website kept as one file (.brickweb): `files` then holds only the page shown, what it uses and what was changed */
  web?: Web;
}

// ---------------------------------------------------------------- reading and changing a page's own source
type El = DefaultTreeAdapterMap['element'];
/** The elements of a page with their places in the file. What looks like a tag in a comment, a script or a text is none. */
function elements(html: string): El[] {
  const out: El[] = [];
  const walk = (n: DefaultTreeAdapterMap['node']) => { if ('tagName' in n && n.sourceCodeLocation) out.push(n); if ('childNodes' in n) for (const c of n.childNodes) walk(c); };
  walk(parse(html, { sourceCodeLocationInfo: true }));
  return out;
}
type Edit = [from: number, to: number, text: string];
const splice = (html: string, edits: Edit[]) => [...edits].sort((a, b) => b[0] - a[0]).reduce((h, [f, t, x]) => h.slice(0, f) + x + h.slice(t), html);
const attr = (e: El, k: string) => e.attrs.find(a => a.name === k)?.value;
/** The change that gives an attribute another value (written with double quotes); none when it is not in the file. */
function setAttr(e: El, k: string, value: string): Edit[] { const l = e.sourceCodeLocation?.attrs?.[k]; return l ? [[l.startOffset, l.endOffset, `${k}="${escHtml(value)}"`]] : []; }
/** What is between an element's tags (null when it is not closed in the file). */
function inner(e: El): [number, number] | null { const l = e.sourceCodeLocation; return l?.startTag && l.endTag ? [l.startTag.endOffset, l.endTag.startOffset] : null; }

const enc = new TextEncoder();
/** A file's text as it is once saved (a page in an older encoding says UTF-8 then: charset.ts). */
export const textOf = (s: Site, rel: string) => { const b = s.files.get(rel); return b ? asUtf8(b, rel) : null; };
export const put = (s: Site, rel: string, text: string | Uint8Array) => {
  const was = s.files.get(rel);
  /* (what names a sheet's encoding counts only as its very first words, and the site's look is put at the top) */
  if (typeof text === 'string' && was && /\.css$/i.test(rel) && read(was).enc !== 'utf-8') text = saysUtf8(text.replace(/@charset\s+["'][^"']*["'];?\r?\n?/i, ''), rel);
  if (was && typeof text === 'string') { if (asUtf8(was, rel) === text) return; text = agrees(text, rel); }
  const b = typeof text === 'string' ? enc.encode(text) : text;
  if (was && was.length === b.length && was.every((x, i) => x === b[i])) return;
  s.files.set(rel, b); s.changed.add(rel);
  /* (a page now in UTF-8 would read its scripts and sheets as UTF-8 too: those that are not, and name no encoding,
     go with it) */
  if (was && /\.html?$/i.test(rel) && (read(was).enc !== 'utf-8' || (typeof text === 'string' && namesUtf8(text) && !namesUtf8(read(was).text)))) for (const p of beside(s, rel, b)) { const old = s.files.get(p)!, now = forAnyPage(old, p); if (now !== old) { s.files.set(p, now); s.changed.add(p); } }
};
/** The scripts and style sheets of the site a page uses, and the sheets those import. */
function beside(s: Site, rel: string, page: Uint8Array): string[] {
  const a = assetsOf(s), out = new Set<string>(), all = new Map([...s.files.keys()].map(p => [p.toLowerCase(), p]));
  for (const e of elements(asUtf8(page, rel))) {
    const u = e.tagName === 'script' ? attr(e, 'src') : e.tagName === 'link' && /stylesheet/i.test(attr(e, 'rel') ?? '') ? attr(e, 'href') : undefined; if (!u || !local(u)) continue;
    const at = join(u.trim().startsWith('/') ? '' : rel, u);
    for (const p of [at, ...(e.tagName === 'link' ? sheetNeeds(at, a).filter(q => /\.css$/i.test(q)) : [])]) { const have = all.get(p); if (have) out.add(have); }
  }
  return [...out];
}
/** The site's pages: its web pages in the folder itself (not in subfolders), the home page first. */
export const pagesOf = (s: Site) => (s.web ? [...new Set([...s.web.a.index.files.keys(), ...s.files.keys()])].filter(p => /\.x?html?$/i.test(p) && !s.web!.gone.has(p)) : [...s.files.keys()].filter(p => /^[^/]+\.html?$/i.test(p))).sort((a, b) => (b === 'index.html' ? 1 : 0) - (a === 'index.html' ? 1 : 0) || a.localeCompare(b));
/** A page's name for the list of pages: read from it, or (one still in its file) as the file says. */
export const nameOf = (s: Site, rel: string) => { const html = textOf(s, rel); return html === null ? s.web?.a.index.files.get(rel)?.title || titleOf('', rel) : titleOf(html, rel); };
/** A page's name as its menu shows it: its <title> (before a dash or bar), else its file name. */
export function titleOf(html: string, rel: string) {
  /* (read from the head only: a drawing in the page can have a title of its own) */
  const head = html.slice(0, /<\/head\s*>|<body[\s>]/i.exec(html)?.index ?? html.length);
  const el = elements(head).find(e => e.tagName === 'title' && e.namespaceURI === 'http://www.w3.org/1999/xhtml');
  const tt = el?.childNodes.map(n => ('value' in n ? n.value : '')).join('').replace(/\s+/g, ' ').trim();
  return (tt?.split(/\s[—–|-]\s/)[0].trim() || rel.replace(/\.html?$/i, '').replace(/[-_]+/g, ' ')).replace(/^./, c => c.toUpperCase());
}
const escHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** A new page from a layout: the site's style sheet linked, the sections in order. */
export function pageFrom(layout: string, title: string, siteName: string, t: (s: string) => string, lang = 'en', contact = true): string {
  const l = LAYOUTS(t).find(x => x.id === layout) ?? LAYOUTS(t)[0];
  const all = new Map(sections(t, escHtml(siteName)).map(s => [s.id, s.html]));
  /* every page has one main heading: without the big opening, its first heading is the main one */
  let body = l.sections.map(id => `  ${all.get(id) ?? ''}`).join('\n');
  if (!/<h1\b/.test(body)) {
    body = body.replace(/<\/header>/, m => `${m}\n  <section class="site-title"><div class="site-wrap"><h1>${escHtml(title)}</h1></div></section>`);
    /* (a section heading that only says the page's name again goes) */
    body = body.replace(new RegExp(`<h2>${escHtml(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</h2>`), '');
  }
  /* the opening's buttons go only where there is something: the contact page (`contact`), the features further down */
  if (!contact) body = body.replace(/<a class="site-button" href="contact\.html">[^<]*<\/a>/g, '');
  if (!/id="more"/.test(body)) body = body.replace(/<a class="site-button quiet" href="#more">[^<]*<\/a>/g, '');
  body = body.replace(/<div class="site-actions"><\/div>/g, '');
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escHtml(title)} — ${escHtml(siteName)}</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
${body}
</body>
</html>
`;
}

/** A new site: the pages chosen (by layout), its style sheet with the look, and the menu linking the pages. */
export function newSite(name: string, layouts: string[], t: (s: string) => string, look: Look = LOOK, lang = 'en'): Site {
  const s: Site = { name, files: new Map(), changed: new Set() };
  put(s, 'style.css', `${withLook('', look)}\n\n${BASE_CSS}\n\n${sectionsCss(t)}\n`);
  const L = LAYOUTS(t);
  for (const id of layouts) {
    const l = L.find(x => x.id === id); if (!l) continue;
    let file = l.file; for (let n = 2; s.files.has(file); n++) file = l.file.replace(/\.html$/, `-${n}.html`);
    put(s, file, pageFrom(id, l.title, name, t, lang, layouts.includes('contact')));
  }
  syncMenus(s);
  return s;
}

/* a file's name as a link to it (letters of any script as they are) */
const hrefOf = (rel: string) => rel.replace(/[%?#\s"]/g, encodeURIComponent);

/** Each page's menu (<nav data-site-menu>) made to list every page, the page itself marked. Only the menu's inside
 *  changes; a page without such a menu is left as it is. */
export function syncMenus(s: Site) {
  /* (a captured website's menus are its own) */
  if (s.web) return;
  const pages = pagesOf(s);
  const names = new Map(pages.map(p => [p, titleOf(textOf(s, p) ?? '', p)]));
  for (const p of pages) {
    const html = textOf(s, p)!;
    const links = pages.map(q => `<a href="${escHtml(hrefOf(q))}"${q === p ? ' aria-current="page"' : ''}>${escHtml(names.get(q)!)}</a>`).join('');
    const edits: Edit[] = [];
    for (const nav of elements(html)) {
      if (nav.tagName !== 'nav' || attr(nav, 'data-site-menu') === undefined) continue;
      const at = inner(nav); if (at && html.slice(...at) !== links) edits.push([...at, links]);
    }
    if (edits.length) put(s, p, splice(html, edits));
  }
}

/* names Windows keeps for devices: a file called con.html cannot be made there */
const DEVICE = /^(?:con|prn|aux|nul|conin|conout|clock|com[0-9]|lpt[0-9])$/i;
/** A page's file name made from what the person typed ("Our team" → our-team.html), not one the site has. Latin
 *  accents go ("Équipe" → equipe); the vowel signs of Bengali, Hindi and other scripts are part of their words and
 *  stay ("আমাদের দল" was cut into "আম-দ-র-দল"). */
export function fileName(s: Site, typed: string) {
  const base = typed.normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC').toLowerCase().replace(/\.html?$/, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'page';
  /* (Windows and many hosts take About.html and about.html for one file) */
  const have = new Set([...s.files.keys(), ...s.web?.a.index.files.keys() ?? []].map(x => (s.web ? x.split('/').pop()! : x).toLowerCase())), name = DEVICE.test(base) ? `${base}-page` : base;
  let f = `${name}.html`; for (let n = 2; have.has(f.toLowerCase()); n++) f = `${name}-${n}.html`;
  return f;
}

/** The site's files as the editing view can use them (pictures, fonts, the style sheet). */
export function assetsOf(s: Site): Assets {
  const a = new Assets(true);
  for (const [rel, bytes] of s.files) if (!/\.html?$/i.test(rel)) a.add({ name: rel.split('/').pop()!, path: rel, bytes });
  return a;
}

// ---------------------------------------------------------------- the desktop folder
type Invoke = <T>(cmd: string, args?: Record<string, unknown>, body?: Uint8Array, headers?: Record<string, string>) => Promise<T>;
const invoke: Invoke = async (cmd, args, body, headers) => {
  const { invoke } = await import('@tauri-apps/api/core');
  return body ? invoke(cmd, body, { headers: headers ?? {} }) : invoke(cmd, args);
};
export const isDesktop = () => '__TAURI_INTERNALS__' in window;
export const pickFolder = () => invoke<string | null>('pick_site_folder');

interface Listed { path: string; size: number; modified: number }
/** The most a site may hold here: files, and bytes in all. */
export const MAX_FILES = 5000, MAX_BYTES = 200_000_000;
const stamp = (f: Listed) => `${f.size}|${f.modified}`;
const listing = (dir: string) => invoke<Listed[]>('list_site_files', { path: dir });
/** The web files a folder picked for a site has now. */
export const listSite = (dir: string) => listing(dir);

/** A site read from its folder: its web files up to 200 MB in all (the rest are left out and counted). */
export async function readSite(dir: string): Promise<{ site: Site; left: number }> {
  const list = await listing(dir);
  const s: Site = { dir, name: dir.split(/[\\/]/).filter(Boolean).pop() ?? 'site', files: new Map(), changed: new Set(), disk: new Map() };
  /* pages and style sheets first: what is left out of a large site is its pictures and films */
  const first = (f: Listed) => (/\.html?$/i.test(f.path) ? 0 : /\.css$/i.test(f.path) ? 1 : 2);
  let total = 0, left = Math.max(0, list.length - MAX_FILES);
  for (const f of list.sort((a, b) => first(a) - first(b)).slice(0, MAX_FILES)) {
    if (total + f.size > MAX_BYTES) { left++; continue; }
    try {
      const b = new Uint8Array(await invoke<ArrayBuffer>('read_site_file', { path: dir, rel: f.path }));
      /* (it can have grown since the folder was listed) */
      if (total + b.length > MAX_BYTES) { left++; continue; }
      s.files.set(f.path, b); total += b.length; s.disk!.set(f.path, stamp(f));
    } catch { left++; }
  }
  return { site: s, left };
}

/** The files about to be saved that the folder has otherwise than this site last saw them: changed or deleted by another
 *  program, or there without having been read here. */
export async function changedOutside(s: Site): Promise<string[]> {
  const seen = new Map([...s.disk ?? []].map(([k, v]) => [k.toLowerCase(), v])), mine = new Set([...s.changed].filter(k => s.files.has(k)).map(k => k.toLowerCase()));
  const there = await listing(s.dir!), now = new Set(there.map(f => f.path.toLowerCase()));
  return [...there.filter(f => mine.has(f.path.toLowerCase()) && seen.get(f.path.toLowerCase()) !== stamp(f)).map(f => f.path), ...[...s.changed].filter(k => s.files.has(k) && seen.has(k.toLowerCase()) && !now.has(k.toLowerCase()))];
}

/** Writes what changed into the site's folder: every file beside its place first, then all put in place together, so a
 *  save that fails half way (a full disk, a locked file) leaves the site as it was. Returns how many files were written.
 *  Writing a large site takes a while, so the folder is looked at again just before the files go in: what another program
 *  changed since then (but `known`, agreed to already) is asked about (`over`); null when it is not to be saved over. */
export async function writeSite(s: Site, known: string[] = [], over?: (names: string[]) => Promise<boolean>): Promise<number | null> {
  if (!s.dir) throw new Error('no folder');
  for (const rel of [...s.changed]) if (!s.files.has(rel)) s.changed.delete(rel);
  const rels = [...s.changed], sent = new Map(rels.map(r => [r, s.files.get(r)!]));
  if (!rels.length) return 0;
  try {
    for (const [rel, b] of sent) await invoke('write_site_file', undefined, b, { 'x-folder': encodeURIComponent(s.dir), 'x-name': encodeURIComponent(rel) });
    if (over) {
      const ok = new Set([...known].map(k => k.toLowerCase())), mine = new Set(rels.map(r => r.toLowerCase()));
      const late = (await changedOutside(s)).filter(k => mine.has(k.toLowerCase()) && !ok.has(k.toLowerCase()));
      if (late.length && !await over(late)) { await invoke('finish_site_files', { path: s.dir, rels, keep: false }); return null; }
    }
    await invoke('finish_site_files', { path: s.dir, rels, keep: true });
  } catch (e) { await invoke('finish_site_files', { path: s.dir, rels, keep: false }).catch(() => undefined); throw e; }
  /* (a file changed again while the others were written is still to be saved) */
  for (const [rel, b] of sent) if (s.files.get(rel) === b) s.changed.delete(rel);
  const now = new Map((await listing(s.dir).catch(() => [] as Listed[])).map(f => [f.path.toLowerCase(), stamp(f)]));
  s.disk ??= new Map();
  for (const rel of rels) { const v = now.get(rel.toLowerCase()); if (v) s.disk.set(rel, v); }
  return rels.length;
}

export const openInBrowser = (s: Site, rel: string) => invoke('open_site_page', { path: s.dir, rel });

/** The whole site as a .zip (the browser version saves it this way), a file at a time so the window stays awake. */
export async function zipOf(s: Site): Promise<Uint8Array> {
  const { Zip, ZipDeflate, ZipPassThrough } = await import('fflate');
  const parts: Uint8Array[] = [];
  let failed: Error | null = null;
  const zip = new Zip((e, d) => { if (e) failed = e; else parts.push(d); });
  const top = s.name.replace(/[\\/:*?"<>|]+/g, '-') || 'site';
  let at = performance.now();
  for (const [rel, b] of s.files) {
    /* (pictures, films and fonts are packed already) */
    const f = /\.(?:png|jpe?g|gif|webp|avif|woff2?|mp[34]|webm|ogg|pdf)$/i.test(rel) ? new ZipPassThrough(`${top}/${rel}`) : new ZipDeflate(`${top}/${rel}`, { level: 6 });
    zip.add(f);
    for (let i = 0; i < b.length || i === 0; i += 1 << 20) {
      f.push(b.slice(i, i + (1 << 20)), i + (1 << 20) >= b.length);
      if (performance.now() - at > 40) { await new Promise(r => setTimeout(r)); at = performance.now(); }
    }
    if (failed) throw failed;
  }
  zip.end();
  if (failed) throw failed;
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0; for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
}

/** The frame that shows an App Builder app in a page. Sandboxed without allow-same-origin: on the published site the app
 *  file sits beside the page, and its script must not reach the page (its forms, its other content). It can still run,
 *  print, open links and copy. */
export const appFrame = (file: string, title: string, id: string) =>
  `<iframe src="${encodeURIComponent(file)}" title="${escHtml(title)}" data-pbapp="${escHtml(id)}" sandbox="allow-scripts allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-forms" allow="clipboard-write" loading="lazy" style="display:block;width:100%;max-width:760px;height:760px;margin:24px auto;border:1px solid #e3e5e9;border-radius:12px"></iframe>`;

// ---------------------------------------------------------------- the browser version's preview
/** An address on another site. */
const OUTSIDE = /^\s*(?:https?:)?\/\//i;
/** A page made whole for the preview: its style sheets and pictures put in from the site's files. Its scripts are left
 *  out (they cannot run there), and so is a refresh that would leave the page by itself. */
export function standalone(s: Site, rel: string, a: Assets = assetsOf(s)): string {
  const html = textOf(s, rel) ?? '', edits: Edit[] = [];
  const url = (u: string) => { const d = local(u) ? a.url(join(rel, u)) : null; return d && d + viewOf(u); };
  for (const e of elements(html)) {
    const l = e.sourceCodeLocation!;
    if (e.tagName === 'script') { edits.push([l.startOffset, l.endOffset, '']); continue; }
    /* a refresh would take the preview to another page or site by itself, with no click: left out like a script */
    if (e.tagName === 'meta' && (attr(e, 'http-equiv') ?? '').trim().toLowerCase() === 'refresh') { edits.push([l.startOffset, l.endOffset, '']); continue; }
    if (e.tagName === 'link') {
      const kind = (attr(e, 'rel') ?? '').toLowerCase().split(/\s+/), href = attr(e, 'href');
      /* (looking at a page here asks no other site for anything) */
      if (href && OUTSIDE.test(href)) { edits.push([l.startOffset, l.endOffset, '']); continue; }
      if (!kind.includes('stylesheet') || kind.includes('alternate') || attr(e, 'disabled') !== undefined || !href || !local(href)) continue;
      const at = join(href.trim().startsWith('/') ? '' : rel, href), css = a.text(at); if (css === null) continue;
      const media = attr(e, 'media');
      edits.push([l.startOffset, l.endOffset, `<style${media ? ` media="${escHtml(media)}"` : ''}>${withFiles(css, at, a).replace(/<\/style/gi, '<\\/style')}</style>`]);
      continue;
    }
    if (e.tagName === 'style') { const at = inner(e); if (at) edits.push([...at, withFiles(html.slice(...at), rel, a)]); continue; }
    if (/^(iframe|embed|object|frame)$/.test(e.tagName) && [attr(e, 'src'), attr(e, 'data')].some(u => u && OUTSIDE.test(u))) { edits.push([l.startOffset, l.endOffset, '']); continue; }
    for (const k of ['src', 'poster']) { const u = attr(e, k), d = u && url(u); if (d) edits.push(...setAttr(e, k, d)); }
    const set = attr(e, 'srcset');
    if (set) edits.push(...setAttr(e, 'srcset', joinSrcset(splitSrcset(set).map(x => ({ ...x, url: url(x.url) ?? x.url })))));
    const st = attr(e, 'style'); if (st && /url\(/i.test(st)) edits.push(...setAttr(e, 'style', withFiles(st, rel, a)));
  }
  return splice(html, edits);
}

/** Where a link in the preview goes: another page of the site (and the place in it), a place in this page, an address
 *  outside, or a page the site does not have. */
export function follow(s: Site, from: string, href: string): { page: string; hash: string } | { out: string } | { missing: string } {
  const h = href.trim();
  if (!local(h) && !h.startsWith('#')) return { out: h };
  const m = /^([^?#]*)(?:\?[^#]*)?(?:#([\s\S]*))?$/.exec(h)!;
  let hash = m[2] ?? ''; try { hash = decodeURIComponent(hash); } catch { /* as written */ }
  if (!m[1]) return { page: from, hash };
  const want = join(m[1].startsWith('/') ? '' : from.toLowerCase(), m[1]);
  const all = [...s.files.keys()].filter(p => /\.html?$/i.test(p));
  const page = all.find(p => p.toLowerCase() === want) ?? all.find(p => p.toLowerCase() === `${want ? `${want.replace(/\/$/, '')}/` : ''}index.html`);
  return page ? { page, hash } : { missing: m[1] };
}

/** The browser version's "Open in browser": a new tab showing the site, walled off from PDFBrick, with the links between
 *  its pages working. PDFBrick's own rules let no other script run in a tab it opens, so the site's scripts are left out
 *  (the Studio says so) and the links are followed from here. `words`: what the tab says for a page that is not there. */
export function preview(s: Site, rel: string, title: string, words: { missing: (name: string) => string; back: string }) {
  const w = window.open('', '_blank'); if (!w) return false;
  /* (the tab gives no way back to PDFBrick) */
  try { w.opener = null; } catch { /* already none */ }
  const a = assetsOf(s);
  w.document.title = title;
  w.document.body.style.margin = '0';
  const f = w.document.createElement('iframe');
  /* no allow-scripts: nothing in the page can run, so reading it from here gives it nothing */
  f.setAttribute('sandbox', 'allow-same-origin');
  f.style.cssText = 'border:0;width:100vw;height:100vh;display:block';
  let now = rel, place = '', lost = false;
  const jump = (hash: string) => { const d = f.contentDocument; if (!d) return; const to = hash && (d.getElementById(hash) ?? d.getElementsByName(hash)[0]); if (to) to.scrollIntoView(); else if (!hash || hash === 'top') f.contentWindow?.scrollTo(0, 0); };
  const show = (page: string, hash = '') => { now = page; place = hash; lost = false; f.srcdoc = standalone(s, page, a); w.document.title = `${titleOf(textOf(s, page) ?? '', page)} — ${title}`; };
  f.addEventListener('load', () => {
    if (place) jump(place);
    f.contentDocument?.addEventListener('click', e => {
      const link = (e.target as Element | null)?.closest?.('a[href], area[href]'); if (!link) return;
      e.preventDefault();
      const to = follow(s, now, link.getAttribute('href') ?? '');
      if ('out' in to) { if (/^(https?:|\/\/)/i.test(to.out)) w.open(to.out.replace(/^\/\//, 'https://'), '_blank', 'noopener'); else if (/^(mailto|tel|sms):/i.test(to.out)) w.location.href = to.out; return; }
      if ('missing' in to) { f.srcdoc = `<body style="font:16px system-ui;padding:48px"><p>${escHtml(words.missing(to.missing))}</p><p><a href="${escHtml(now.split('/').pop()!)}">${escHtml(words.back)}</a></p>`; place = ''; lost = true; return; }
      if (to.page === now && !lost) jump(to.hash); else show(to.page, to.hash);
    }, true);
  });
  w.document.body.append(f);
  show(rel);
  return true;
}
/** Whether a page of the site has scripts (the browser version's preview leaves them out, and says so). */
export const hasScripts = (s: Site) => [...s.files.keys()].some(p => /\.html?$/i.test(p) && /<script\b/i.test(textOf(s, p) ?? ''));
