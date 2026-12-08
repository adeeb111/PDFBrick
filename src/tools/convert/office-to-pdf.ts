import type { ToolContext } from '../types';
import { FETCHES } from '../../bricks/workbook';
import { t } from '../../i18n/i18n';

const isTauri = () => '__TAURI_INTERNALS__' in window;

/** Converts with Microsoft Office or LibreOffice already on the PC (both run offline). */
export async function convertWithOffice(name: string, bytes: Uint8Array): Promise<Uint8Array> {
  if (!isTauri()) throw new Error(t('Office files are converted by the desktop app, using Microsoft Office or LibreOffice on your PC.'));
  // a web page is made self-contained first, so Office fetches nothing while converting it (no web, no local network,
  // no files on this PC named in the page)
  if (/\.html?$/i.test(name)) bytes = offlineHtml(bytes);
  /* the clean-up follows what the file is, not its name: a .docx renamed .doc, or an .odt renamed, is still cleaned,
     and RTF loses its template and linked fields (round 3, SAFETY-1) */
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (/^\{\\rtf/.test(new TextDecoder('latin1').decode(bytes.subarray(0, 8)))) bytes = offlineRtf(bytes);
  // the same for Word, PowerPoint and Excel files: a template, picture or linked file on another computer would be
  // fetched while converting (and Windows sends its sign-in to a network share)
  /* any package goes through both clean-ups, whatever its first bytes say (final review P1-3): each touches only its
     own kind of part */
  if (zip) bytes = await offlineOoxml(bytes);
  // and for OpenDocument files (a linked picture, section, sheet or object, or a macro named by its address). The old
  // binary formats (.doc, .ppt, .pps, .xls) cannot be changed this way: Word and Excel are told not to update links
  if (zip) bytes = await offlineOdf(bytes);
  const { invoke } = await import('@tauri-apps/api/core');
  // the file goes as a raw body with its name in a header (a list of numbers was slow for a large file)
  try { return new Uint8Array(await invoke<ArrayBuffer>('office_to_pdf', bytes, { headers: { 'x-name': encodeURIComponent(name) } })); }
  catch (e) { throw new Error(t('{name} was not converted: {why}. Microsoft Office or LibreOffice must be installed.', { name, why: String(e) })); }
}

export async function run(ctx: ToolContext, accept = '.doc,.docx,.rtf,.odt,.txt,.ppt,.pptx,.pps,.ppsx,.odp,.xls,.xlsx,.xlsm,.ods,.csv') {
  /* Office or LibreOffice on the PC makes the PDF where it is installed; without them (and in the web and phone apps)
     PDFBrick lays out Word, PowerPoint and Excel files itself (office/own-pdf.ts) */
  const desktop = '__TAURI_INTERNALS__' in window;
  // web pages are only made into PDFs by Office (HTML to PDF runs this with its own list)
  if (!desktop && /\.html?\b/.test(accept)) { ctx.toast(t('This one needs the PDFBrick Windows app, which uses Word or LibreOffice on your PC.'), 'bad'); return; }
  const { toPdf } = await import('../../office/own-pdf');
  const files = await ctx.pickFiles(desktop ? accept : '.docx,.pptx,.xlsx,.xlsm,.csv,.tsv', true);
  if (!files.length) return;
  for (const f of files) {
    ctx.toast(t('Converting {name}…', { name: f.name }));
    try {
      const out = await toPdf(f.name, f.bytes);
      await ctx.openAsNew(f.name.replace(/\.[^.]+$/, '.pdf'), out.bytes);
      if (out.note) ctx.toast(out.note, out.warn ? 'bad' : undefined);
    } catch (e) { ctx.toast(t('{name} could not be converted: {reason}', { name: f.name, reason: (e as Error).message }), 'bad'); }
  }
}

/**
 * A Word, PowerPoint or Excel file whose links to things outside it (an attached template, linked pictures, linked
 * files and data) point nowhere, so converting it fetches nothing. Web and mail links in the text stay: they open
 * nothing by being converted. A file that is not a readable package is returned as it was.
 */
export async function offlineOoxml(bytes: Uint8Array): Promise<Uint8Array> {
  const { zipSync, strFromU8, strToU8 } = await import('fflate'), { safeUnzip, TooBig } = await import('../../formats/zip');
  let files: Record<string, Uint8Array>;
  try { files = safeUnzip(bytes); } catch (e) { if (e instanceof TooBig) throw e; return bytes; }
  let changed = false;
  for (const [path, data] of Object.entries(files)) {
    if (/^xl\/.*\.xml$/i.test(path)) {
      if (data.subarray(0, 64).includes(0)) throw new Error(t('it has a part this cannot check for outside links, so it was not converted'));
      const was = strFromU8(data, true), now = offlineBook(was);
      if (now !== was) { files[path] = strToU8(now, true); changed = true; }
      continue;
    }
    if (!/\.rels$/i.test(path)) continue;
    if ((data[0] === 0xfe && data[1] === 0xff) || (data[0] === 0xff && data[1] === 0xfe) || data.subarray(0, 64).includes(0)) throw new Error(t('it has a part this cannot check for outside links, so it was not converted'));
    const xml = strFromU8(data);
    if (/<!(DOCTYPE|ENTITY)/i.test(xml)) throw new Error(t('it has a part this cannot check for outside links, so it was not converted'));
    /* each attribute is read whole, name then quoted value, so a ">" or another attribute's name inside a value never
       hides the target (final review P1-1); a relationship to anything outside the package loses its address, except
       a hyperlink, which opens nothing by being converted */
    const out = xml.replace(/<Relationship\b((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*\/?>/g, (rel, attrs: string) => {
      const a = new Map<string, string>();
      for (const m of attrs.matchAll(/\s+([^\s=/>]+)\s*=\s*("[^"]*"|'[^']*')/g)) a.set(m[1].toLowerCase(), m[2].slice(1, -1));
      const external = /^\s*external\s*$/i.test(a.get('targetmode') ?? '') || /^\s*([a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(a.get('target') ?? '');
      if (!external || /\/hyperlink\s*$/i.test(a.get('type') ?? '')) return rel;
      return rel.replace(/(\s+Target\s*=\s*)("[^"]*"|'[^']*')/i, '$1"removed-link"');
    });
    if (out !== xml) { files[path] = strToU8(out); changed = true; }
  }
  return changed ? zipSync(files) : bytes;
}

/** A part of an Excel workbook that fetches nothing when opened: data connections and pivot tables do not refresh by
 *  themselves, and a cell whose formula gets something from the web or another program keeps its last value only. */
export function offlineBook(xml: string): string {
  const plain = (s: string) => s.replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n: string) => String.fromCharCode(n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : parseInt(n, 10)));
  let out = xml.replace(/(\s(?:refreshOnLoad|refreshOnOpen)\s*=\s*)("[^"]*"|'[^']*')/gi, '$1"0"');
  /* (cells that share a removed formula lose it too: without the first one Excel calls the file damaged) */
  const shared = new Set<string>(), si = (tag: string) => /\ssi\s*=\s*["'](\d+)/.exec(tag)?.[1];
  out = out.replace(/<((?:\w+:)?f)\b([^<>]*[^<>/])?>([^<]*)<\/\1>/g, (whole, _n, attrs: string | undefined, f: string) => {
    if (!FETCHES.test(plain(f))) return whole;
    const id = si(attrs ?? '');
    if (id) shared.add(id);
    return '';
  });
  if (shared.size) out = out.replace(/<((?:\w+:)?f)\b([^<>]*)(?:\/>|>[^<]*<\/\1>)/g, (whole, _n, attrs: string) => (shared.has(si(attrs) ?? '') ? '' : whole));
  return out;
}

/**
 * An OpenDocument file whose links to things outside it (pictures, sections, sheets, objects, frames, sounds, fonts,
 * macros) point nowhere, so converting it fetches nothing: every link (xlink:href, under any prefix) that is not inside the package (Pictures/…,
 * ./Object 1) and not a hyperlink in the text (text:a, draw:a) is changed. The mimetype entry stays first and
 * uncompressed. A file that is not a readable package is returned as it was.
 */
/**
 * RTF with nothing that reaches outside. Read as groups (braces, with \{ \} \\ and \'hh escapes understood), not as
 * words, so a split or escaped name cannot slip through (final review P1-2):
 * - every field's instruction group ({\*\fldinst …}) goes and its shown result stays as plain text, so no field
 *   (INCLUDEPICTURE, INCLUDE, INCLUDETEXT, LINK, DDE, IMPORT, HYPERLINK, …) can fetch anything; the text it showed is kept
 * - the attached template group ({\*\template …}) goes
 * - a linked object ({\object\objautlink or \objlink …}) is replaced by its shown result
 */
export function offlineRtf(bytes: Uint8Array, deep = 0): Uint8Array {
  const text = new TextDecoder('latin1').decode(bytes);
  /* the end of the group that opens at `at` (a "{"), or the end of the text */
  const close = (at: number) => {
    let depth = 0;
    for (let i = at; i < text.length; i++) {
      const c = text[i];
      if (c === '\\') { i++; continue; }
      if (c === '{') depth++;
      else if (c === '}' && --depth === 0) return i + 1;
    }
    return text.length;
  };
  /* the control word that starts a group, with \* skipped: {\*\fldinst → "fldinst"; {\object → "object" */
  const head = (at: number) => /^\{(?:\\\*)?\s*\\([a-zA-Z]+)/.exec(text.slice(at, at + 40))?.[1].toLowerCase() ?? '';
  let out = '', i = 0, changed = false;
  while (i < text.length) {
    const c = text[i];
    if (c === '\\') { out += text.slice(i, i + 2); i += 2; continue; }
    if (c !== '{') { out += c; i++; continue; }
    const word = head(i);
    if (word === 'fldinst' || word === 'template') { i = close(i); changed = true; continue; }
    if (word === 'object') {
      const end = close(i), group = text.slice(i, end);
      if (/\\objautlink|\\objlink|\\linkself/i.test(group)) {
        const r = group.search(/\{\\result\b/);
        /* (objects within objects past any real file's depth are left out) */
        out += r >= 0 && deep < 20 ? offlineRtfText(group.slice(r, r + closeIn(group, r)), deep + 1) : '';
        i = end; changed = true; continue;
      }
    }
    out += c; i++;
  }
  if (!changed) return bytes;
  return Uint8Array.from(out, ch => ch.charCodeAt(0) & 0xff);
}
/* a group's end inside a piece of text (used for an object's result) */
function closeIn(s: string, at: number): number {
  let depth = 0;
  for (let i = at; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return i + 1 - at;
  }
  return s.length - at;
}
/* an object's shown result, itself cleaned (it could hold a field) */
function offlineRtfText(s: string, deep: number): string {
  return new TextDecoder('latin1').decode(offlineRtf(Uint8Array.from(s, ch => ch.charCodeAt(0) & 0xff), deep));
}

/**
 * Every link attribute (an href under any prefix, and xml:base) in an XML part whose address is not `inside` the
 * package is changed to "removed-link"; text:a and draw:a hyperlinks stay. A single pass over the text, so a crafted
 * part cannot make it slow; a quoted value may hold ">" (allowed in XML), and each attribute is read whole, name then
 * value, so an href written inside another value is never mistaken for one (round 1 and 2, CODE-1/3/4).
 */
const outside = (v: string) => /^\s*([a-z][a-z0-9+.-]*:\/\/|\\\\|file:|vnd\.sun\.star|ftp:|smb:)/i.test(v.replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n: string) => String.fromCodePoint(n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : parseInt(n, 10))).replace(/[\u0000-\u001f\u007f]/g, ''));
export function cleanLinks(xml: string, inside: (v: string) => boolean): string {
  let out = '', i = 0;
  const n = xml.length, space = (c: string) => c === ' ' || c === '\t' || c === '\n' || c === '\r';
  while (i < n) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) { out += xml.slice(i); break; }
    out += xml.slice(i, lt);
    const c = xml[lt + 1];
    /* comments, processing instructions, CDATA and end tags are copied as they are */
    if (c === undefined || c === '/' || c === '!' || c === '?') {
      const end = c === '!' && xml.startsWith('<!--', lt) ? xml.indexOf('-->', lt + 4) + 2 : c === '!' && xml.startsWith('<![CDATA[', lt) ? xml.indexOf(']]>', lt + 9) + 2 : xml.indexOf('>', lt + 1);
      const to = end < lt ? n : end + 1;
      out += xml.slice(lt, to); i = to; continue;
    }
    let j = lt + 1;
    while (j < n && !space(xml[j]) && xml[j] !== '>' && xml[j] !== '/') j++;
    const el = xml.slice(lt + 1, j), keep = /^(text|draw):a$/.test(el);
    out += xml.slice(lt, j);
    /* attributes, to the ">" outside quotes */
    while (j < n && xml[j] !== '>') {
      if (space(xml[j]) || xml[j] === '/') { out += xml[j++]; continue; }
      const ns = j;
      while (j < n && !space(xml[j]) && xml[j] !== '=' && xml[j] !== '>' && xml[j] !== '/') j++;
      const name = xml.slice(ns, j);
      let k = j;
      while (k < n && space(xml[k])) k++;
      if (xml[k] !== '=') { out += xml.slice(ns, k); j = k; continue; }
      k++;
      while (k < n && space(xml[k])) k++;
      const q = xml[k];
      if (q !== '"' && q !== "'") { out += xml.slice(ns, k); j = k; continue; }
      const close = xml.indexOf(q, k + 1), ve = close < 0 ? n : close;
      const value = xml.slice(k + 1, ve);
      /* an href or xml:base anywhere, and any other attribute (form:image-data, office:dde-topic, …) whose value is an
         outside address; namespace names (xmlns) are only names, never fetched (round 3, SAFETY-2) */
      const link = /(^|:)href$/i.test(name) || /^xml:base$/i.test(name) || (!/^xmlns(:|$)/i.test(name) && outside(value));
      out += link && !keep && !inside(value) ? `${name}="removed-link"` : xml.slice(ns, Math.min(n, ve + 1));
      j = Math.min(n, ve + 1);
    }
    if (j < n) out += '>';
    i = j + 1;
  }
  return out;
}

export async function offlineOdf(bytes: Uint8Array): Promise<Uint8Array> {
  const { zipSync, strFromU8, strToU8 } = await import('fflate'), { safeUnzip, TooBig } = await import('../../formats/zip');
  let files: Record<string, Uint8Array>;
  try { files = safeUnzip(bytes); } catch (e) { if (e instanceof TooBig) throw e; return bytes; }
  /* an address with a scheme (http:, file:, vnd.sun.star.script:), a path from the root or a share, or one that leaves
     the package (../); written with character references too, and with tabs or line ends inside, which address
     readers drop (round 2, CODE-3) */
  const inside = (v: string) => !/^\s*([a-z][a-z0-9+.-]*:|[\\/]|\.\.)|(^|[\\/])\.\.([\\/]|$)/i.test(v.replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n: string) => { const c = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : parseInt(n, 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; }).replace(/&amp;/gi, '&').replace(/[\u0000-\u001f\u007f]/g, ''));
  let changed = false;
  for (const [path, data] of Object.entries(files)) {
    if (!/\.xml$/i.test(path)) continue;
    /* a part not in UTF-8 (UTF-16 has a byte-order mark or zero bytes) or one with a DTD (entities can spell a link
       this does not see) is not converted at all: ODF never needs either (round 2, CODE-3) */
    if ((data[0] === 0xfe && data[1] === 0xff) || (data[0] === 0xff && data[1] === 0xfe) || data.subarray(0, 64).includes(0)) throw new Error(t('it has a part this cannot check for outside links, so it was not converted'));
    const xml = strFromU8(data);
    if (/<!(DOCTYPE|ENTITY)/i.test(xml)) throw new Error(t('it has a part this cannot check for outside links, so it was not converted'));
    const out = cleanLinks(xml, inside);
    if (out !== xml) { files[path] = strToU8(out); changed = true; }
  }
  if (!changed) return bytes;
  const { mimetype, ...rest } = files;
  return zipSync(mimetype ? { mimetype: [mimetype, { level: 0 }], ...rest } : rest);
}

/**
 * A web page with everything that would make Office reach out taken away: scripts, frames, linked styles and fonts,
 * pictures from the web or from file paths (their alt text is kept), redirects, forms, CSS url() and @import. Pictures
 * already inside the page (data:) stay. Links stay as links when they are web or mail links; they open nothing by
 * being converted.
 */
export function offlineHtml(bytes: Uint8Array): Uint8Array {
  const text = new TextDecoder().decode(bytes);
  const doc = new DOMParser().parseFromString(text, 'text/html');
  doc.querySelectorAll('script, noscript, iframe, frame, frameset, object, embed, applet, link, base, form, portal, meta[http-equiv]').forEach(e => e.remove());
  const inside = (v: string) => /^\s*data:image\/(png|jpe?g|gif|webp|svg\+xml|bmp);/i.test(v) || /^\s*#/.test(v);
  /* url(), and image-set() or any other function given a quoted address (round 3, SAFETY-4) */
  const css = (t: string) => t.replace(/@import[^;]*;?/gi, '').replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (m, _q, u: string) => (inside(u) ? m : 'none'))
    .replace(/(['"])([^'"]*)\1/g, (m, _q, u: string) => (/^\s*([a-z][a-z0-9+.-]*:|\/\/|\\)/i.test(u) && !inside(u) ? '""' : m));
  for (const el of doc.querySelectorAll<HTMLElement>('*')) {
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase(), v = a.value;
      if (n.startsWith('on')) { el.removeAttribute(a.name); continue; }
      if (n === 'style') { el.setAttribute('style', css(v)); continue; }
      if (n === 'href' && el.tagName === 'A') { if (!/^\s*(https?:|mailto:|#)/i.test(v)) el.removeAttribute(a.name); continue; }
      // a srcset is a list of pictures: every one must be inside the page, not only the first (a data: picture
      // first and a web address after it would still be fetched). An unusual comma inside a data: picture only
      // makes it look remote, so the list is dropped: the safe side.
      if (n === 'srcset' || n === 'imagesrcset') { if (!v.split(/,\s+/).every(inside)) el.removeAttribute(a.name); continue; }
      if (['src', 'href', 'background', 'poster', 'data', 'xlink:href', 'action', 'formaction', 'lowsrc', 'dynsrc', 'longdesc', 'cite'].includes(n) && !inside(v)) {
        if (el.tagName === 'IMG' && n === 'src') el.replaceWith(doc.createTextNode(el.getAttribute('alt') ?? ''));
        else el.removeAttribute(a.name);
      }
    }
  }
  doc.querySelectorAll('style').forEach(st => { st.textContent = css(st.textContent ?? ''); });
  return new TextEncoder().encode(`<!DOCTYPE html>\n${doc.documentElement.outerHTML}`);
}
