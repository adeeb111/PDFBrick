// Web Studio's sites: a website as a folder of pages, one style sheet (style.css, with the site's look at the top) and
// its pictures. Pages are edited one at a time in the Studio; the menu that links them (the <nav data-site-menu> in
// each page) is kept in step whenever a page is added, renamed or taken away. On the desktop a site is a folder on the
// PC (written through the app's site-folder commands, which keep to web files inside it); in the browser it is kept
// while the Studio is open and saved as a .zip. "Open in browser" shows the site as a visitor sees it: from its folder
// in the PC's own browser, or (in the browser version) in a new tab where the site runs walled off from PDFBrick.
import { BASE_CSS, LOOK, sectionsCss, sections, LAYOUTS, withLook, type Look } from './sections';
import { Assets, withFiles, local, plain } from './assets';

export interface Site {
  /** the folder on the PC (desktop), once there is one */
  dir?: string;
  name: string;
  /** every file of the site by its path inside it (forward slashes) */
  files: Map<string, Uint8Array>;
  /** files changed since the site was last saved */
  changed: Set<string>;
}

const enc = new TextEncoder(), dec = new TextDecoder();
export const textOf = (s: Site, rel: string) => { const b = s.files.get(rel); return b ? dec.decode(b) : null; };
export const put = (s: Site, rel: string, text: string | Uint8Array) => {
  const b = typeof text === 'string' ? enc.encode(text) : text, was = s.files.get(rel);
  if (was && was.length === b.length && was.every((x, i) => x === b[i])) return;
  s.files.set(rel, b); s.changed.add(rel);
};
/** The site's pages: its web pages in the folder itself (not in subfolders), the home page first. */
export const pagesOf = (s: Site) => [...s.files.keys()].filter(p => /^[^/]+\.html?$/i.test(p)).sort((a, b) => (b === 'index.html' ? 1 : 0) - (a === 'index.html' ? 1 : 0) || a.localeCompare(b));
/** A page's name as its menu shows it: its <title> (before a dash or bar), else its file name. */
export function titleOf(html: string, rel: string) {
  const tt = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1].replace(/\s+/g, ' ').trim();
  return (tt?.split(/\s[—–|-]\s/)[0].trim() || rel.replace(/\.html?$/i, '').replace(/[-_]+/g, ' ')).replace(/^./, c => c.toUpperCase());
}
const escHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** A new page from a layout: the site's style sheet linked, the sections in order. */
export function pageFrom(layout: string, title: string, siteName: string, t: (s: string) => string, lang = 'en'): string {
  const l = LAYOUTS(t).find(x => x.id === layout) ?? LAYOUTS(t)[0];
  const all = new Map(sections(t, escHtml(siteName)).map(s => [s.id, s.html]));
  /* every page has one main heading: without the big opening, its first heading is the main one */
  let body = l.sections.map(id => `  ${all.get(id) ?? ''}`).join('\n');
  if (!/<h1\b/.test(body)) {
    body = body.replace(/(<\/header>)/, `$1\n  <section class="site-title"><div class="site-wrap"><h1>${escHtml(title)}</h1></div></section>`);
    /* (a section heading that only says the page's name again goes) */
    body = body.replace(new RegExp(`<h2>${escHtml(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</h2>`), '');
  }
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
    put(s, file, pageFrom(id, l.title, name, t, lang));
  }
  syncMenus(s);
  return s;
}

/** Each page's menu (<nav data-site-menu>) made to list every page, the page itself marked. Only the menu's inside
 *  changes; a page without such a menu is left as it is. */
export function syncMenus(s: Site) {
  const pages = pagesOf(s);
  const names = new Map(pages.map(p => [p, titleOf(textOf(s, p) ?? '', p)]));
  for (const p of pages) {
    const html = textOf(s, p)!;
    const m = /(<nav\b[^>]*\bdata-site-menu\b[^>]*>)([\s\S]*?)(<\/nav>)/i.exec(html); if (!m) continue;
    const links = pages.map(q => `<a href="${escHtml(q)}"${q === p ? ' aria-current="page"' : ''}>${escHtml(names.get(q)!)}</a>`).join('');
    if (m[2] !== links) put(s, p, html.slice(0, m.index) + m[1] + links + m[3] + html.slice(m.index + m[0].length));
  }
}

/** A page's file name made from what the person typed ("Our team" → our-team.html), not one the site has. */
export function fileName(s: Site, typed: string) {
  const base = typed.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\.html?$/, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'page';
  let f = `${base}.html`; for (let n = 2; s.files.has(f); n++) f = `${base}-${n}.html`;
  return f;
}

/** The links of every other page that point at `from` made to point at `to` (or, with no `to`, left as they are). */
export function relink(s: Site, from: string, to: string) {
  for (const p of pagesOf(s)) {
    const html = textOf(s, p)!, out = html.replace(/(\bhref=")([^"#?]+)([#?][^"]*)?"/g, (all, a, u, rest) => (plain(u) === from.toLowerCase() ? `${a}${to}${rest ?? ''}"` : all));
    if (out !== html) put(s, p, out);
  }
}

/** The site's files as the editing view can use them (pictures, fonts, the style sheet). */
export function assetsOf(s: Site): Assets {
  const a = new Assets();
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

/** A site read from its folder: its web files up to 200 MB in all (the rest are left out and counted). */
export async function readSite(dir: string): Promise<{ site: Site; left: number }> {
  const list = await invoke<{ path: string; size: number }[]>('list_site_files', { path: dir });
  const s: Site = { dir, name: dir.split(/[\\/]/).filter(Boolean).pop() ?? 'site', files: new Map(), changed: new Set() };
  let total = 0, left = 0;
  for (const f of list) {
    if (total + f.size > 200_000_000) { left++; continue; }
    try { s.files.set(f.path, new Uint8Array(await invoke<ArrayBuffer>('read_site_file', { path: dir, rel: f.path }))); total += f.size; } catch { left++; }
  }
  return { site: s, left };
}

/** Writes what changed into the site's folder. Returns how many files were written. */
export async function writeSite(s: Site): Promise<number> {
  if (!s.dir) throw new Error('no folder');
  let n = 0;
  for (const rel of [...s.changed]) {
    const b = s.files.get(rel); if (!b) { s.changed.delete(rel); continue; }
    await invoke('write_site_file', undefined, b, { 'x-folder': encodeURIComponent(s.dir), 'x-name': encodeURIComponent(rel) });
    s.changed.delete(rel); n++;
  }
  return n;
}

export const openInBrowser = (s: Site, rel: string) => invoke('open_site_page', { path: s.dir, rel });

/** The whole site as a .zip (the browser version saves it this way). */
export async function zipOf(s: Site): Promise<Uint8Array> {
  const { zipSync } = await import('fflate');
  const entries: Record<string, Uint8Array> = {};
  for (const [rel, b] of s.files) entries[`${s.name.replace(/[\\/:*?"<>|]+/g, '-') || 'site'}/${rel}`] = b;
  return zipSync(entries, { level: 6 });
}

// ---------------------------------------------------------------- the browser version's preview
/** A page made whole for the preview: its style sheets, pictures and scripts put in from the site's files, and a few
 *  lines that hand a click on a link to another page of the site to the preview (the page itself has no address). */
export function standalone(s: Site, rel: string, a: Assets = assetsOf(s)): string {
  let html = textOf(s, rel) ?? '';
  html = html.replace(/<link\b[^>]*\brel=["']?stylesheet["']?[^>]*>/gi, tag => {
    const href = /\bhref=["']([^"']+)["']/i.exec(tag)?.[1]; if (!href || !local(href)) return tag;
    const css = a.text(href); return css === null ? tag : `<style>${withFiles(css, plain(href), a).replace(/<\/style/gi, '<\\/style')}</style>`;
  });
  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_all, at, css) => `<style${at}>${withFiles(css, '', a)}</style>`);
  html = html.replace(/<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (all, x, src, y) => { if (!local(src)) return all; const js = a.text(src); return js === null ? all : `<script${x}${y}>${js.replace(/<\/script/gi, '<\\/script')}</script>`; });
  html = html.replace(/(\s(?:src|poster)=["'])([^"']+)(["'])/gi, (all, p, u, q) => { if (!local(u)) return all; const d = a.url(u); return d ? `${p}${d}${q}` : all; });
  const hand = `<script>document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a)return;var h=a.getAttribute('href');if(!h||/^(#|[a-z][a-z0-9+.-]*:|\\/\\/)/i.test(h))return;e.preventDefault();parent.postMessage({pbPage:h},'*');},true);</script>`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${hand}</body>`) : html + hand;
}

/** The browser version's "Open in browser": a new tab showing the site, walled off from PDFBrick (its scripts run,
 *  but in a frame of its own with no access to the app), with the site's links between pages working. */
export function preview(s: Site, rel: string, title: string) {
  const w = window.open('', '_blank'); if (!w) return false;
  /* (the tab gives no way back to PDFBrick: the site's frame could otherwise message the app through it) */
  try { w.opener = null; } catch { /* already none */ }
  const a = assetsOf(s);
  w.document.title = title;
  w.document.body.style.margin = '0';
  const f = w.document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts');
  f.style.cssText = 'border:0;width:100vw;height:100vh;display:block';
  const show = (page: string) => { const p = pagesOf(s).find(x => x.toLowerCase() === plain(page)) ?? rel; f.srcdoc = standalone(s, p, a); w.document.title = `${titleOf(textOf(s, p) ?? '', p)} — ${title}`; };
  w.addEventListener('message', e => { if (e.source === f.contentWindow && e.data && typeof e.data.pbPage === 'string') show(e.data.pbPage); });
  w.document.body.append(f);
  show(rel);
  return true;
}
