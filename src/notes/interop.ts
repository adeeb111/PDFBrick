// BrickNote and other note apps: notebooks come in from Evernote (.enex), from Markdown and HTML exports (Notion,
// Obsidian, Joplin, Bear, Standard Notes and others, as files or a .zip of folders), from Google Keep (Takeout), and
// from Word files (OneNote's own Export ▸ Word document); they go out as .bricknote, as Markdown (a .zip of folders
// that Obsidian, Notion and Joplin open) and as Evernote's .enex (which Evernote, Joplin and OneNote's importer read).
// Everything coming in is untrusted: it is cleaned, and its size is checked before it is read.
import { strToU8, strFromU8, zipSync } from 'fflate';
import { sanitizeHtml, dropHandlers } from '../text/sanitize';
import { parseSafeXml } from '../formats/zip';
import { safeUnzip } from '../formats/zip';
import { readText } from '../formats/registry';
import { htmlText } from '../formats/webpage';
import { t } from '../i18n/i18n';
import { hrefTo } from './links';
import { newPage, uid, LIMITS, type Notebook, type NSection, type NPage } from './store';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const base = (n: string) => (n.split('/').pop() ?? n).replace(/\.[^.]+$/, '');
const MAX_IN = 512 * 1024 * 1024;
const IMG = /\.(png|jpe?g|gif|webp)$/i;

/** A notebook made from other apps' files, the files to keep with its pages, and what could not come in. */
export interface Imported { notebook: Notebook; files: Map<string, Uint8Array>; notes: string[] }

// ---------------------------------------------------------------- MD5 (Evernote names its pictures by it)
export function md5(b: Uint8Array): string {
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const n = (((b.length + 8) >>> 6) + 1) * 16, w = new Uint32Array(n);
  for (let i = 0; i < b.length; i++) w[i >> 2] |= b[i] << ((i % 4) * 8);
  w[b.length >> 2] |= 0x80 << ((b.length % 4) * 8);
  w[n - 2] = (b.length * 8) >>> 0; w[n - 1] = Math.floor(b.length / 0x20000000);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let o = 0; o < n; o += 16) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16) { F = (B & C) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; } else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; } else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      const tmp = D; D = C; C = B;
      const x = (A + F + K[i] + w[o + g]) >>> 0, s = S[(i >> 4) * 4 + (i % 4)];
      B = (B + ((x << s) | (x >>> (32 - s)))) >>> 0; A = tmp;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  return [a0, b0, c0, d0].map(v => Array.from({ length: 4 }, (_, i) => ((v >>> (i * 8)) & 255).toString(16).padStart(2, '0')).join('')).join('');
}

const dataUrl = (bytes: Uint8Array, mime: string) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return `data:${mime};base64,${btoa(s)}`; };
const mimeOf = (name: string) => (/\.png$/i.test(name) ? 'image/png' : /\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.gif$/i.test(name) ? 'image/gif' : /\.webp$/i.test(name) ? 'image/webp' : 'application/octet-stream');
/** Only PNG and JPEG stay in a page as they are (others are kept as files). */
const keepsInPage = (mime: string) => mime === 'image/png' || mime === 'image/jpeg';

/** Checklists as the page keeps them: a list whose items start with ☐/☑ (or [ ]/[x]) marks, or Evernote's own. */
function checklists(root: ParentNode) {
  /* Notion's to-dos: a list with a ticked or empty box in each item */
  for (const ul of [...root.querySelectorAll<HTMLElement>('ul.to-do-list')]) {
    ul.setAttribute('data-check', '1');
    for (const li of [...ul.children] as HTMLElement[]) { li.setAttribute('data-check', li.querySelector('.checkbox-on') ? '1' : '0'); li.querySelectorAll('.checkbox').forEach(x => x.remove()); }
  }
  for (const ul of [...root.querySelectorAll<HTMLElement>('ul:not([data-check])')]) {
    const lis = [...ul.children].filter(c => c.tagName === 'LI') as HTMLElement[];
    if (!lis.length) continue;
    const mark = (li: HTMLElement) => /^\s*(☐|☑|☒|\[ \]|\[[xX]\])\s*/.exec(li.textContent ?? '');
    const ev = /--en-todo:\s*true/.test(ul.getAttribute('style') ?? '');
    if (!ev && !lis.every(mark)) continue;
    ul.setAttribute('data-check', '1');
    for (const li of lis) {
      const m = mark(li), on = ev ? /--en-checked:\s*true/.test(li.getAttribute('style') ?? '') : !!m && /☑|☒|x/i.test(m[1]);
      li.setAttribute('data-check', on ? '1' : '0');
      if (m) { let left = m[0].length; const trim = (n: Node) => { for (const c of [...n.childNodes]) { if (left <= 0) return; if (c.nodeType === 3) { const tx = c as Text, cut = Math.min(left, tx.data.length); tx.data = tx.data.slice(cut); left -= cut; } else trim(c); } }; trim(li); }
    }
  }
}

function pageOf(title: string, html: string, at?: number, plain = false): NPage {
  const d = new DOMParser().parseFromString(`<body>${dropHandlers(html)}</body>`, 'text/html');
  checklists(d.body);
  /* Write's print look (11 px text, blue headings) from a Word or Markdown reader is left out: a note looks like a note */
  /* (underline, highlight, alignment and a table's own look stay) */
  if (plain) for (const e of [...d.body.querySelectorAll<HTMLElement>('[style], [data-style], [data-pstyle]')]) {
    e.removeAttribute('data-style'); e.removeAttribute('data-pstyle');
    for (const k of ['font-family', 'font-size', 'line-height', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right', ...(/^H[1-6]$/.test(e.tagName) ? ['color', 'font-weight'] : [])]) e.style.removeProperty(k);
    /* the reader's ink colour is the page's own: not kept */
    if (/^(#16181d|rgb\(22, 24, 29\))$/i.test(e.style.color)) e.style.removeProperty('color');
    if (!e.getAttribute('style')?.trim()) e.removeAttribute('style');
  }
  const clean = sanitizeHtml(d.body.innerHTML, true);
  return { ...newPage(title.replace(/\s+[0-9a-f]{32}$/i, '').slice(0, LIMITS.name)), html: clean || '<p><br></p>', ...(at && Number.isFinite(at) ? { at } : {}) };
}

// ---------------------------------------------------------------- Evernote .enex
const enDate = (s: string | null | undefined) => { const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s ?? ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : undefined; };
const b64 = (s: string) => { const bin = atob(s.replace(/\s+/g, '')); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };

export function fromEnex(text: string, name: string, files: Map<string, Uint8Array>, notes: string[], room = LIMITS.pages): NSection {
  /* (each note's text written out of its CDATA section as plain escaped text: the same XML, read the same everywhere) */
  const plain = text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_m, c: string) => c.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  const x = parseSafeXml(plain);
  if (!x.querySelector('en-export')) throw new Error(t('it is not an Evernote export'));
  const pages: NPage[] = [];
  let skipped = 0;
  let over = 0;
  for (const n of [...x.getElementsByTagName('note')]) {
    if (pages.length >= room) { over++; continue; }
    const title = n.getElementsByTagName('title')[0]?.textContent ?? '';
    const shownIn = new Set<string>();
    const res = new Map<string, { bytes: Uint8Array; mime: string; name: string }>(), kept: { id: string; name: string; size: number }[] = [];
    for (const r of [...n.getElementsByTagName('resource')]) {
      try {
        const data = r.getElementsByTagName('data')[0]?.textContent ?? '';
        if (data.length * 0.7 > LIMITS.fileBytes) { skipped++; continue; }
        const bytes = b64(data), mime = r.getElementsByTagName('mime')[0]?.textContent ?? 'application/octet-stream';
        const fname = r.getElementsByTagName('file-name')[0]?.textContent || `file.${mime.split('/')[1] ?? 'bin'}`;
        res.set(md5(bytes), { bytes, mime, name: fname });
      } catch { skipped++; }
    }
    /* the note's own text: XHTML inside, its pictures named by their MD5 */
    const content = n.getElementsByTagName('content')[0]?.textContent ?? '';
    let enml: Document;
    try { enml = parseSafeXml(content.replace(/<!DOCTYPE[^>]*>/i, '')); } catch { skipped++; continue; }
    /* the note is read in a document of its own: nothing in it loads or runs while it is cleaned */
    const own = new DOMParser().parseFromString('<body><div></div></body>', 'text/html'), body = own.body.firstElementChild as HTMLElement;
    const root = enml.querySelector('en-note');
    /* (XML's <en-todo/> closed in place, as HTML would not read it: the words after it would go inside) */
    if (root) body.innerHTML = dropHandlers(new XMLSerializer().serializeToString(root).replace(/^<en-note[^>]*>|<\/en-note>$/g, '').replace(/\sxmlns="[^"]*"/g, '').replace(/<(?!(?:br|hr|img|input|col|area|wbr)\b)([a-zA-Z][\w-]*)(\s[^<>]*?)?\s*\/>/g, '<$1$2></$1>'));
    for (const m of [...body.querySelectorAll('en-media')]) {
      const r = res.get(m.getAttribute('hash') ?? '');
      if (r && keepsInPage(r.mime) && r.bytes.length < 20 * 1024 * 1024) { const img = own.createElement('img'); img.src = dataUrl(r.bytes, r.mime); img.alt = r.name; m.replaceWith(img); shownIn.add(m.getAttribute('hash')!); }
      else m.remove();
    }
    /* Evernote's older to-dos: a box at the start of a line */
    const todoLines = [...body.querySelectorAll('en-todo')].map(td => { const line = td.closest('div, p') ?? td.parentElement; const on = td.getAttribute('checked') === 'true'; td.replaceWith(on ? '☑ ' : '☐ '); return line; }).filter(Boolean) as Element[];
    for (const line of todoLines) { if (!line.parentNode || line.tagName === 'LI') continue; const li = own.createElement('li'); li.innerHTML = line.innerHTML; const prev = line.previousElementSibling; if (prev?.tagName === 'UL' && prev.hasAttribute('data-todo')) { prev.append(li); line.remove(); } else { const ul = own.createElement('ul'); ul.setAttribute('data-todo', '1'); ul.append(li); line.replaceWith(ul); } }
    body.querySelectorAll('ul[data-todo]').forEach(u => u.removeAttribute('data-todo'));
    for (const [h, r] of res) { if (shownIn.has(h)) continue; if (r.bytes.length > LIMITS.fileBytes) { skipped++; continue; } const id = uid('nf'); files.set(id, r.bytes); kept.push({ id, name: r.name.replace(/[\\/]/g, '_').slice(0, LIMITS.name), size: r.bytes.length }); }
    const p = pageOf(title, body.innerHTML, enDate(n.getElementsByTagName('updated')[0]?.textContent) ?? enDate(n.getElementsByTagName('created')[0]?.textContent));
    if (kept.length) p.files = kept;
    pages.push(p);
  }
  if (skipped) notes.push(t('{name}: some notes or attachments could not be read and were left out.', { name }));
  if (over) notes.push(t('A notebook holds up to {n} pages; the rest were left out.', { n: LIMITS.pages }));
  return { id: uid('sc'), name: base(name).slice(0, LIMITS.name) || 'Evernote', pages: pages.length || over ? pages : [newPage()] };
}

// ---------------------------------------------------------------- Markdown, HTML, Keep, Word
/** Markdown with its local pictures (relative links, or Obsidian's ![[name]]) put into the page. */
/** What stands where a picture that did not come with the page was: its words, or its file's name. */
const noPicture = (alt: string, ref: string) => `[${t('Picture not found: {name}', { name: alt.trim() || (/^data:/i.test(ref) ? '' : decode(ref.split(/[?#]/)[0]).split(/[\\/]/).pop() ?? '').slice(0, 80) || '?' })}]`;
const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
async function fromMarkdown(md: string, picture: (ref: string) => string | null, attach?: (ref: string) => boolean): Promise<string> {
  const pics: string[] = [];
  md = md.replace(/\r\n?/g, '\n');
  /* links to files kept beside the page (a PDF, a sheet) become the page's own files; the link stays its words */
  if (attach) md = md.replace(/(?<!!)\[([^\]]*)\]\(<?([^)\s>]+)>?\)/g, (all, words: string, ref: string) => (!/^[a-z][\w+.-]*:|^#/i.test(ref) && attach(decode(ref.split(/[?#]/)[0])) ? words : all));
  const keep = (ref: string, alt: string) => { const url = picture(decode(ref.split(/[?#]/)[0])); if (!url) return `*${noPicture(alt, ref)}*`; pics.push(`<img src="${url}" alt="${esc(alt)}">`); return `PBPIC${pics.length - 1}PBPIC`; };
  md = md.replace(/!\[([^\]]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g, (_m, alt: string, ref: string) => keep(ref, alt))
    .replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (_m, ref: string) => keep(ref, ''))
    /* front matter (Joplin, Obsidian, Bear): not text */
    .replace(/^---\n(?=[\w -]+:)[\s\S]*?\n---\n/, '').replace(/^(?:[ \t]*\n)+---\n(?=[\w -]+:)[\s\S]*?\n---(?:\n|$)/, '')
    /* task lists: kept as checklists */
    .replace(/^(\s*[-*+]\s+)\[( |x|X)\]\s+/gm, (_m, lead: string, on: string) => `${lead}${on === ' ' ? '☐' : '☑'} `);
  /* a [[Page name]] is a name, not Markdown: kept as written (relink() makes it a link) */
  const pagesNamed: string[] = []; md = md.replace(/\[\[([^[\]\n]+)\]\]/g, all => { pagesNamed.push(all.replace(/\\\|/g, '|')); return `PBPAGE${pagesNamed.length - 1}PBPAGE`; });
  const { markdownToHtml } = await import('../office/markdown');
  const html = await markdownToHtml(md);
  return html.replace(/PBPAGE(\d+)PBPAGE/g, (_m, i: string) => esc(pagesNamed[Number(i)] ?? '')).replace(/PBPIC(\d+)PBPIC/g, (_m, i: string) => pics[Number(i)] ?? '');
}

/** An HTML page's body (Notion, OneNote saved as a web page, any exporter) with its local pictures. */
function fromHtml(html: string, picture: (ref: string) => string | null): { title: string; html: string } {
  const d = new DOMParser().parseFromString(html, 'text/html');
  for (const img of [...d.querySelectorAll('img')]) { const url = picture(decode((img.getAttribute('src') ?? '').split(/[?#]/)[0])); if (url) img.setAttribute('src', url); else img.replaceWith(noPicture(img.getAttribute('alt') ?? '', img.getAttribute('src') ?? '')); }
  /* a title the page shows on its own (Notion's) is the page's title, not its first line */
  const h = d.querySelector('header h1, h1.page-title') ?? null, title = (d.title || h?.textContent || '').trim();
  h?.remove();
  return { title, html: d.body.innerHTML };
}

/** Google Keep (Takeout): a note as JSON, its list items as a checklist. */
function fromKeep(json: unknown, picture: (ref: string) => string | null = () => null): { title: string; html: string; at?: number } | null {
  const k = json as { title?: unknown; textContent?: unknown; listContent?: { text?: unknown; isChecked?: unknown }[]; userEditedTimestampUsec?: unknown; isTrashed?: unknown; attachments?: { filePath?: unknown }[] };
  if (!k || typeof k !== 'object' || (k.textContent === undefined && !Array.isArray(k.listContent)) || k.isTrashed === true) return null;
  const text = typeof k.textContent === 'string' ? k.textContent.split('\n').map(l => `<p>${esc(l) || '<br>'}</p>`).join('') : '';
  const list = Array.isArray(k.listContent) ? `<ul data-check="1">${k.listContent.map(i => `<li data-check="${i.isChecked ? 1 : 0}">${esc(String(i.text ?? ''))}</li>`).join('')}</ul>` : '';
  const at = typeof k.userEditedTimestampUsec === 'number' ? Math.round(k.userEditedTimestampUsec / 1000) : undefined;
  /* the note's pictures, in the note */
  const pics = (Array.isArray(k.attachments) ? k.attachments : []).map(a => (typeof a?.filePath === 'string' ? picture(a.filePath) : null)).filter(Boolean).map(u => `<p><img src="${u}" alt=""></p>`).join('');
  return { title: typeof k.title === 'string' ? k.title : '', html: text + list + pics, at };
}

const textHtml = (s: string) => s.split(/\r?\n/).map(l => `<p>${esc(l) || '<br>'}</p>`).join('');

/** One file as a page (or, for a picture or any other file, kept on a page of its own). */
/** A page's title from its first heading, when the text starts with one (it is then not said twice). */
function titled(fallback: string, html: string): { title: string; html: string } {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'), first = d.body.firstElementChild;
  if (first?.tagName === 'H1' && (first.textContent ?? '').trim() && !first.querySelector('img')) { const title = (first.textContent ?? '').trim(); first.remove(); return { title, html: d.body.innerHTML }; }
  return { title: fallback, html };
}
async function onePage(name: string, bytes: Uint8Array, picture: (ref: string) => string | null, files: Map<string, Uint8Array>, attach?: (ref: string) => boolean): Promise<NPage | null> {
  const ext = (/\.([^.]+)$/.exec(name)?.[1] ?? '').toLowerCase();
  if (bytes.length > LIMITS.fileBytes) return null;
  const text = () => readText(bytes).text;
  if (ext === 'md' || ext === 'markdown') { const tt = titled(base(name), await fromMarkdown(text(), picture, attach)); return pageOf(tt.title, tt.html, undefined, true); }
  if (ext === 'html' || ext === 'htm') { const h = fromHtml(htmlText(bytes), picture); return pageOf(h.title || base(name), h.html); }
  if (ext === 'txt') return pageOf(base(name), textHtml(text()));
  if (ext === 'json') { try { const k = fromKeep(JSON.parse(text()), picture); return k ? pageOf(k.title || base(name), k.html, k.at) : null; } catch { return null; } }
  if (ext === 'docx') { await (await import('../office/shown-pictures')).readyPictures(bytes); const { docxToHtml } = await import('../office/docx-io'); return pageOf(base(name), docxToHtml(bytes).html, undefined, true); }
  if (files.size >= LIMITS.files) return null;
  /* anything else (a PDF, a sheet, a picture) is kept as a file on a page named after it */
  const id = uid('nf'); files.set(id, bytes);
  const p = pageOf(base(name), IMG.test(name) && keepsInPage(mimeOf(name)) && bytes.length < 20 * 1024 * 1024 ? `<p><img src="${dataUrl(bytes, mimeOf(name))}" alt="${esc(name)}"></p>` : '<p><br></p>');
  p.files = [{ id, name: name.split('/').pop()!.slice(0, LIMITS.name), size: bytes.length }];
  return p;
}

/** Notes from other apps as one notebook: each file a page; a .zip's folders become sections; .enex files become a
 *  section each. A string says why nothing could be read. */
/** [[Page]] and [[Page|words]], as other note apps link their notes, made links again where the page came in too. */
function relink(pages: NPage[], known: Map<string, NPage>) {
  const byTitle = new Map(pages.map(p => [p.title.trim().toLowerCase(), p])), here = new Set(pages);
  for (const p of pages) {
    if (!p.html.includes('[[')) continue;
    const d = new DOMParser().parseFromString(`<body>${p.html}</body>`, 'text/html'), w = d.createTreeWalker(d.body, 4), all: Text[] = []; while (w.nextNode()) all.push(w.currentNode as Text);
    let n = 0;
    for (const x of all) {
      if (!x.data.includes('[[') || x.parentElement?.closest('a,pre,code')) continue;
      const html = esc(x.data).replace(/\[\[([^[\]|#]+)(?:#[^[\]|]*)?(?:\|([^[\]]+))?\]\]/g, (m, name: string, words?: string) => { const k = plainOf(name).trim().toLowerCase(), q = known.get(k.split('/').pop()!) ?? byTitle.get(k); if (!q || !here.has(q)) return m; n++; return `<a href="${hrefTo(q.id)}">${(words ?? name).trim()}</a>`; });
      const s = d.createElement('span'); s.innerHTML = html; x.replaceWith(...s.childNodes);
    }
    if (n) p.html = sanitizeHtml(d.body.innerHTML, true);
  }
}
const plainOf = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

export async function importNotes(list: { name: string; bytes: Uint8Array }[], notebookName: string): Promise<Imported | string> {
  const files = new Map<string, Uint8Array>(), notes: string[] = [], sections = new Map<string, NSection>();
  const sectionFor = (name: string) => { let s = sections.get(name); if (!s) { s = { id: uid('sc'), name: name.slice(0, LIMITS.name) || t('Imported'), pages: [] }; sections.set(name, s); } return s; };
  const total = list.reduce((n, f) => n + f.bytes.length, 0);
  if (total > MAX_IN) return t('those files are too big to import at once (512 MB at most)');
  /* the pages by their file's name, as links between them name each other */
  const known = new Map<string, NPage>();
  let pages = 0, refused = 0, top: string | null | undefined;
  const room = () => LIMITS.pages - pages;
  /* a page past the limit is left out with its files: they are taken back out of what will be kept */
  const add = (sec: string, p: NPage | null) => { if (!p) return; if (pages >= LIMITS.pages) { refused++; for (const f of p.files ?? []) files.delete(f.id); return; } pages++; sectionFor(sec).pages.push(p); };
  const enex = (text: string, name: string) => { const s = fromEnex(text, name, files, notes, room()); pages += s.pages.length; sections.set(`enex:${uid('x')}`, s); };
  const failed = (name: string, e: unknown) => notes.push(t('{name} could not be read: {reason}.', { name, reason: String((e as Error)?.message ?? e).replace(/\.$/, '') }));
  for (const f of list) {
    const lower = f.name.toLowerCase();
    try {
      if (/\.(one|onepkg|onetoc2)$/.test(lower)) { notes.push(t('{name}: OneNote\'s own files cannot be read. In OneNote, use File ▸ Export ▸ Word document or PDF, then import those.', { name: f.name })); continue; }
      if (lower.endsWith('.enex')) { enex(strFromU8(f.bytes), f.name); continue; }
      if (lower.endsWith('.zip')) {
        const z = safeUnzip(f.bytes);
        /* what exporters add that is not a note: Keep's label list and its archive page, a vault's settings */
        const names = Object.keys(z).filter(n => !n.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(n) && !/(^|\/)(Labels\.txt|archive_browser\.html)$/i.test(n));
        /* a zip holding one folder is that folder's notebook: it is named after it */
        const tops = new Set(names.map(n => (n.includes('/') ? n.split('/')[0] : '')));
        if (tops.size === 1 && !tops.has('') && top === undefined) top = [...tops][0]; else top = null;
        const used = new Set<string>(), keepNotes = new Set<string>();
        const resolve = (dir: string, ref: string) => {
          const want = (dir ? `${dir}/${ref}` : ref).split('/').reduce<string[]>((a, part) => (part === '..' ? a.slice(0, -1) : part === '.' || !part ? a : [...a, part]), []).join('/');
          return z[want] ? want : names.find(x => x.split('/').pop() === ref.split('/').pop());
        };
        /* Keep's notes come as JSON with an HTML twin: the twin is left out only when its JSON is a Keep note */
        for (const n of names.filter(x => /\.json$/i.test(x))) { try {
          const k = JSON.parse(strFromU8(z[n])) as { isTrashed?: unknown; attachments?: { filePath?: unknown }[] }, binned = k?.isTrashed === true;
          if (binned || fromKeep(k)) keepNotes.add(n.replace(/\.json$/i, '.html').toLowerCase());
          /* (a note in Keep's bin stays out whole: its page, and the pictures no other note shows) */
          if (binned && Array.isArray(k.attachments)) for (const a of k.attachments) { const hit = typeof a?.filePath === 'string' ? resolve(n.includes('/') ? n.slice(0, n.lastIndexOf('/')) : '', a.filePath) : undefined; if (hit) used.add(hit); }
        } catch { /* not Keep */ } }
        for (const n of names) {
          if (keepNotes.has(n.toLowerCase())) continue;
          try {
            if (/\.enex$/i.test(n)) { enex(strFromU8(z[n]), n); continue; }
            if (!/\.(md|markdown|html?|txt|json|docx)$/i.test(n)) continue;
            const dir = n.includes('/') ? n.slice(0, n.lastIndexOf('/')) : '';
            const picture = (ref: string) => {
              const hit = resolve(dir, ref);
              if (!hit || !IMG.test(hit) || !keepsInPage(mimeOf(hit)) || z[hit].length > 20 * 1024 * 1024) return null;
              used.add(hit); return dataUrl(z[hit], mimeOf(hit));
            };
            const mine: { id: string; name: string; size: number }[] = [];
            const attach = (ref: string) => {
              const hit = resolve(dir, ref);
              if (!hit || /\.(md|markdown|html?|txt|json|docx|enex)$/i.test(hit) || z[hit].length > LIMITS.fileBytes || files.size >= LIMITS.files) return false;
              used.add(hit); const id = uid('nf'); files.set(id, z[hit]); mine.push({ id, name: hit.split('/').pop()!.slice(0, LIMITS.name), size: z[hit].length }); return true;
            };
            /* the top folder is the notebook; the folder under it is the section */
            const parts = dir.split('/').filter(Boolean), sec = parts.length > 1 ? parts[1] : parts[0] ?? base(f.name);
            const p = await onePage(n, z[n], picture, files, attach);
            if (p && mine.length) p.files = [...(p.files ?? []), ...mine];
            add(sec, p); if (p) known.set(base(n).toLowerCase(), p);
          } catch (e) { failed(n, e); }
        }
        /* files no page used (PDFs, sheets, pictures not shown in a note) are kept, each on a page of its own */
        for (const n of names) if (!used.has(n) && !/\.(md|markdown|html?|txt|json|docx|enex)$/i.test(n)) { try { const parts = n.split('/'); add(parts.length > 2 ? parts[1] : t('Files'), await onePage(n, z[n], () => null, files)); } catch (e) { failed(n, e); } }
        continue;
      }
      top = null;
      const one = await onePage(f.name, f.bytes, () => null, files);
      if (one) { add(t('Imported'), one); known.set(base(f.name).toLowerCase(), one); } else failed(f.name, new Error(t('it is not a note PDFBrick can read, or it is too big')));
    } catch (e) { failed(f.name, e); }
  }
  if (refused) notes.push(t('A notebook holds up to {n} pages; the rest were left out.', { n: LIMITS.pages }));
  const all = [...sections.values()].filter(s => s.pages.length);
  if (all.length > LIMITS.sections) { notes.push(t('A notebook holds up to {n} sections; the rest were left out.', { n: LIMITS.sections })); for (const s of all.slice(LIMITS.sections)) for (const p of s.pages) for (const x of p.files ?? []) files.delete(x.id); }
  const secs = all.slice(0, LIMITS.sections);
  relink(secs.flatMap(s => s.pages), known);
  if (!secs.length) return notes[0] ?? t('no notes were found in those files');
  return { notebook: { id: uid('nb'), name: (top || notebookName).slice(0, LIMITS.name) || t('Imported notes'), at: Date.now(), sections: secs }, files, notes };
}

// ---------------------------------------------------------------- going out
/** A page's HTML as Markdown: headings, emphasis, lists and checklists, tables, links, pictures (as files beside it). */
/** page: how a link to another page of the notebook is written ([[words]] when not said). */
export function toMarkdown(html: string, picture: (dataUrl: string) => string, page?: (id: string, words: string, plain: string) => string): string {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const inline = (n: Node): string => {
    /* (text as text: Markdown's own marks and HTML's angle brackets are written so they show as typed) */
    if (n.nodeType === 3) return (n.textContent ?? '').replace(/([\\*_`[\]])/g, '\\$1').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\s+/g, ' ');
    if (n.nodeType !== 1) return '';
    const e = n as HTMLElement, inner = () => joined([...e.childNodes]);
    switch (e.tagName) {
      case 'B': case 'STRONG': return `**${inner()}**`;
      case 'I': case 'EM': return `*${inner()}*`;
      case 'S': case 'DEL': case 'STRIKE': return `~~${inner()}~~`;
      /* (a code span holding backticks is fenced with one more than its longest run of them) */
      case 'CODE': { const c = codeOf(e).replace(/\n/g, ' '), f = '`'.repeat(Math.max(0, ...(c.match(/`+/g) ?? []).map(m => m.length)) + 1), pad = /^`|`$/.test(c) ? ' ' : ''; return `${f}${pad}${c}${pad}${f}`; }
      case 'BR': return '  \n';
      /* a link with spaces or brackets in it is written in <…>, so it stays one link */
      /* (a link to another page of the notebook, as other note apps write it) */
      case 'A': { const h = e.getAttribute('href') ?? ''; if (h.startsWith('#note-')) return page ? page(h.slice(6), inner(), (e.textContent ?? '').replace(/\s+/g, ' ').trim()) : `[[${inner()}]]`; return `[${inner()}](${/[\s()<>]/.test(h) ? `<${h.replace(/[<>\s]/g, encodeURIComponent)}>` : h})`; }
      case 'IMG': { const src = e.getAttribute('src') ?? ''; return src.startsWith('data:') ? `![${e.getAttribute('alt') ?? ''}](${picture(src)})` : ''; }
      default: return inner();
    }
  };
  /* (parts that stand on lines of their own keep them, inside a list's item or a cell too) */
  const BLOCK = /^(P|DIV|LI|TR|H[1-6]|UL|OL|TABLE|PRE|BLOCKQUOTE)$/, isBlock = (n: Node | undefined) => !!n && BLOCK.test(n.nodeName);
  const joined = (nodes: Node[]) => nodes.filter(n => n.nodeType !== 3 || n.textContent!.trim() || !nodes.some(isBlock)).reduce((s, n, i, all) => {
    const x = inline(n); return s + (x && s.trim() && !/\n$/.test(s) && (isBlock(n) || isBlock(all[i - 1])) ? '  \n' : x && /^T[DH]$/.test(n.nodeName) && s ? ' ' : '') + x;
  }, '');
  /* code as it is typed: a line ends at a <br> or at a part on a line of its own */
  const codeOf = (n: Node): string => (n.nodeType === 3 ? n.textContent ?? '' : n.nodeName === 'BR' ? '\n' : [...n.childNodes].reduce((s, c) => s + (s && !s.endsWith('\n') && isBlock(c) ? '\n' : '') + codeOf(c), ''));
  /* a paragraph that starts like a heading, a quote or a list item is said to be text */
  const para = (nodes: Node[]) => { const text = joined(nodes).trim().replace(/^(#{1,6}\s|>|[-+*]\s)/, '\\$1').replace(/^(\d+)([.)])(\s)/, '$1\\$2$3'); return text ? `${text}\n\n` : ''; };
  /* what is inside a page, a quote or a box: its parts, and words that stand between them in none */
  const flow = (e: Element, indent = ''): string => {
    let out = '', loose: Node[] = [];
    for (const n of e.childNodes) if (isBlock(n)) { out += para(loose) + block(n as Element, indent); loose = []; } else loose.push(n);
    return out + para(loose);
  };
  /* (indent: where a nested list starts, under the text of its item: past "1. ", "10. " or "- ") */
  const block = (e: Element, indent = ''): string => {
    const tag = e.tagName;
    if (/^H[1-6]$/.test(tag)) return `${'#'.repeat(Number(tag[1]))} ${inline(e).trim()}\n\n`;
    if (tag === 'UL' || tag === 'OL') {
      const check = e.hasAttribute('data-check');
      return [...e.children].filter(c => c.tagName === 'LI').map((li, i) => {
        const subs = [...li.children].filter(c => c.tagName === 'UL' || c.tagName === 'OL');
                const lead = check ? `- [${li.getAttribute('data-check') === '1' ? 'x' : ' '}] ` : tag === 'OL' ? `${i + (Number(e.getAttribute('start') ?? 1) || 1)}. ` : '- ', under = indent + ' '.repeat(check ? 2 : lead.length);
        const own = joined([...li.childNodes].filter(c => !subs.includes(c as Element))).trim().replace(/\n/g, () => `\n${under}`);
        return `${indent}${lead}${own}\n${subs.map(s => block(s, under)).join('')}`;
      }).join('') + (indent ? '' : '\n');
    }
    if (tag === 'TABLE') {
      const rows = [...e.querySelectorAll('tr')].map(r => [...r.children].map(c => inline(c).trim().replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|')));
      if (!rows.length) return '';
      const w = Math.max(...rows.map(r => r.length)), pad = (r: string[]) => `| ${[...r, ...Array(w - r.length).fill('')].join(' | ')} |`;
      return `${pad(rows[0])}\n|${' --- |'.repeat(w)}\n${rows.slice(1).map(pad).join('\n')}\n\n`;
    }
    /* (fenced with more backticks than any run in the code, so a ``` in it does not end it) */
    if (tag === 'PRE') { const c = codeOf(e).replace(/\n$/, ''), f = '`'.repeat(Math.max(3, ...(c.match(/`+/g) ?? []).map(m => m.length + 1))); return `${f}\n${c}\n${f}\n\n`; }
    if (tag === 'BLOCKQUOTE') return `${flow(e).trim().split('\n').map(l => `> ${l}`).join('\n')}\n\n`;
    return flow(e, indent);
  };
  return flow(d.body).replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/** A kept file's type by its ending, as Evernote shows it. */
const fileMime = (n: string) => ({ pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt: 'text/plain', csv: 'text/csv', zip: 'application/zip' } as Record<string, string>)[(/\.([^.]+)$/.exec(n)?.[1] ?? '').toLowerCase()] ?? 'application/octet-stream';
/** A file's path as a link to it: a # or a bracket in its name is part of the name. */
const address = (path: string) => path.split('/').map(encodeURIComponent).join('/').replace(/\(/g, '%28').replace(/\)/g, '%29');
const safeName = (s: string, fallback: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(0, 120) || fallback;
const pageTitle = (p: NPage, i: number) => p.title.trim() || `${t('Untitled page')} ${i + 1}`;

/** What was drawn by hand on a page, as a picture of its own (none: nothing was). */
function inkSvg(p: NPage): Uint8Array | null {
  if (!p.ink?.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const k of p.ink) { const at = (k.d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number); for (let i = 0; i + 1 < at.length; i += 2) { x0 = Math.min(x0, at[i]); x1 = Math.max(x1, at[i]); y0 = Math.min(y0, at[i + 1]); y1 = Math.max(y1, at[i + 1]); } }
  if (!(x1 >= x0)) return null;
  const q = (v: string) => v.replace(/[&<>"]/g, ''), w = Math.ceil(x1 - x0) + 8, h = Math.ceil(y1 - y0) + 8;
  return strToU8(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${Math.floor(x0) - 4} ${Math.floor(y0) - 4} ${w} ${h}">${p.ink.map(k => `<path d="${q(k.d)}" fill="none" stroke="${q(k.c)}" stroke-width="${Number(k.w) || 2}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`);
}

/** The notebook as Markdown: a folder per section, a .md file per page; pictures and kept files in each section's
 *  _resources folder, linked from the page. */
export async function exportMarkdown(nb: Notebook, file: (id: string) => Promise<Uint8Array | null>): Promise<Uint8Array> {
  const out: Record<string, Uint8Array> = {}, top = safeName(nb.name, 'Notebook');
  /* (Windows takes Todo.md and TODO.md for one file) */
  const used = new Set<string>(), unique = (want: string) => { let n = want, k = 2; while (used.has(n.toLowerCase())) n = want.replace(/(\.[^.]+)?$/, ` (${k++})$1`); used.add(n.toLowerCase()); return n; };
  /* each page's file, known before the first is written: the pages link to each other */
  const files = new Map<string, string>(), names = new Map<string, number>(), taken = new Set<string>();
  for (const s of nb.sections) for (const [i, p] of s.pages.entries()) { const want = `${top}/${safeName(s.name, 'Section')}/${safeName(pageTitle(p, i), 'page')}`; let n = want, k = 2; while (taken.has(n.toLowerCase())) n = `${want} (${k++})`; taken.add(n.toLowerCase()); files.set(p.id, `${n}.md`); const b = n.split('/').pop()!.toLowerCase(); names.set(b, (names.get(b) ?? 0) + 1); }
  /* (by its name when no other page has it, as other note apps do; else by its place) */
  const link = (from: string) => (id: string, words: string, plain: string) => {
    const f = files.get(id); if (!f) return words; const b = f.split('/').pop()!.slice(0, -3);
    if (names.get(b.toLowerCase()) === 1 && !/[[\]#^|]/.test(b + plain)) return b === plain ? `[[${b}]]` : `[[${b}|${plain}]]`;
    const [, dir, file] = f.slice(top.length).split('/'); return `[${words}](${address(from === `${top}/${dir}` ? file : `../${dir}/${file}`)})`;
  };
  for (const s of nb.sections) {
    const dir = `${top}/${safeName(s.name, 'Section')}`;
    for (const [i, p] of s.pages.entries()) {
      let pic = 0;
      const picture = (url: string) => {
        const m = /^data:image\/(png|jpeg|gif|webp|bmp);base64,(.*)$/s.exec(url); if (!m) return '';
        /* a damaged picture is left out; the rest of the notebook is still exported */
        let bytes: Uint8Array;
        try { bytes = b64(m[2]); } catch { return ''; }
        const name = unique(`${dir}/_resources/${safeName(pageTitle(p, i), 'page')}-${++pic}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`);
        out[name] = bytes; return address(name.slice(dir.length + 1));
      };
      let md = `# ${pageTitle(p, i).replace(/([\\*_`[\]])/g, '\\$1').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}\n\n${toMarkdown(p.html, picture, link(dir))}`;
      const ink = inkSvg(p);
      if (ink) { const name = unique(`${dir}/_resources/${safeName(pageTitle(p, i), 'page')}-drawing.svg`); out[name] = ink; md += `\n![${t('Drawing')}](${address(name.slice(dir.length + 1))})\n`; }
      for (const f of p.files ?? []) {
        const b = await file(f.id); if (!b) continue;
        const name = unique(`${dir}/_resources/${safeName(f.name, 'file')}`); out[name] = b;
        md += `\n[${f.name.replace(/[[\]]/g, '')}](${address(name.slice(dir.length + 1))})\n`;
      }
      out[files.get(p.id)!] = strToU8(md);
    }
  }
  return zipSync(out, { level: 6 });
}

/** The notebook as an Evernote export (.enex): each page a note, its pictures and kept files as attachments. */
export async function exportEnex(nb: Notebook, file: (id: string) => Promise<Uint8Array | null>): Promise<Uint8Array> {
  const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const enc = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
  const xmlEsc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
  const parts: string[] = [];
  for (const s of nb.sections) for (const [i, p] of s.pages.entries()) {
    const res: string[] = [];
    const hashes = new Set<string>();
    const resource = (bytes: Uint8Array, mime: string, name: string) => { const h = md5(bytes); if (hashes.has(h)) return h; hashes.add(h); res.push(`<resource><data encoding="base64">${enc(bytes)}</data><mime>${xmlEsc(mime)}</mime><resource-attributes><file-name>${xmlEsc(name)}</file-name></resource-attributes></resource>`); return h; };
    const d = new DOMParser().parseFromString(`<body>${p.html}</body>`, 'text/html');
    for (const img of [...d.querySelectorAll('img')]) {
      const m = /^data:(image\/(?:png|jpeg|gif|webp|bmp));base64,(.*)$/s.exec(img.getAttribute('src') ?? '');
      /* a damaged picture is said in its place, as one of another kind is; the rest of the notebook is still exported */
      let bytes: Uint8Array | null = null;
      if (m) try { bytes = b64(m[2]); } catch { bytes = null; }
      if (!m || !bytes) { img.replaceWith(noPicture(img.getAttribute('alt') ?? '', '')); continue; }
      const media = d.createElement('en-media'); media.setAttribute('type', m[1]); media.setAttribute('hash', resource(bytes, m[1], img.getAttribute('alt') || 'picture'));
      img.replaceWith(media);
    }
    /* checklists as Evernote's own */
    for (const ul of [...d.querySelectorAll('ul[data-check]')]) { ul.removeAttribute('data-check'); ul.setAttribute('style', '--en-todo:true;'); for (const li of [...ul.children]) { li.setAttribute('style', `--en-checked:${li.getAttribute('data-check') === '1'};`); li.removeAttribute('data-check'); } }
    const ink = inkSvg(p);
    if (ink) { const media = d.createElement('en-media'); media.setAttribute('type', 'image/svg+xml'); media.setAttribute('hash', resource(ink, 'image/svg+xml', `${safeName(pageTitle(p, i), 'page')}-drawing.svg`)); d.body.append(media); }
    for (const f of p.files ?? []) { const b = await file(f.id); if (!b) continue; const mime = fileMime(f.name); const media = d.createElement('en-media'); media.setAttribute('type', mime); media.setAttribute('hash', resource(b, mime, f.name)); d.body.append(media); }
    /* ENML is XHTML: written by the XML writer, every element closed */
    /* only what ENML allows stays on each element (Evernote turns down a note with anything else) */
    const ANY = new Set(['style', 'title', 'dir', 'lang']);
    const BY: Record<string, string[]> = { a: ['href'], td: ['colspan', 'rowspan', 'width', 'height', 'align', 'valign'], th: ['colspan', 'rowspan', 'width', 'height', 'align', 'valign'], table: ['width', 'border', 'cellpadding', 'cellspacing', 'align'], ol: ['start', 'type'], ul: ['type'], 'en-media': ['type', 'hash', 'width', 'height'], col: ['width'], colgroup: ['width'], hr: ['width'], pre: ['width'] };
    for (const e of [...d.body.querySelectorAll('*')]) { const own = BY[e.tagName.toLowerCase()] ?? []; for (const a of [...e.attributes]) { const n = a.name.toLowerCase(); if (!(ANY.has(n) || own.includes(n)) || (n === 'href' && !/^(https?:|mailto:)/i.test(a.value))) e.removeAttribute(a.name); } }
    const xs = new XMLSerializer();
    const enml = `<en-note>${[...d.body.childNodes].map(c => xs.serializeToString(c)).join('').replace(/\sxmlns="[^"]*"/g, '')}</en-note>`.replace(/]]>/g, ']]&gt;');
    parts.push(`<note><title>${xmlEsc(pageTitle(p, i))}</title><content><![CDATA[<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd">${enml}]]></content><created>${stamp(p.at)}</created><updated>${stamp(p.at)}</updated><tag>${xmlEsc(s.name.replace(/,/g, ' ').trim().slice(0, 100) || 'Notes')}</tag>${res.join('')}</note>`);
  }
  return strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd">\n<en-export export-date="${stamp(Date.now())}" application="PDFBrick" version="1">${parts.join('')}</en-export>\n`);
}
