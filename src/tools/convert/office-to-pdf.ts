import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';

const isTauri = () => '__TAURI_INTERNALS__' in window;

/** Converts with Microsoft Office or LibreOffice already on the PC (both run offline). */
export async function convertWithOffice(name: string, bytes: Uint8Array): Promise<Uint8Array> {
  if (!isTauri()) throw new Error(t('Office files are converted by the desktop app, using Microsoft Office or LibreOffice on your PC.'));
  // a web page is made self-contained first, so Office fetches nothing while converting it (no web, no local network,
  // no files on this PC named in the page)
  if (/\.html?$/i.test(name)) bytes = offlineHtml(bytes);
  // the same for Word, PowerPoint and Excel files: a template, picture or linked file on another computer would be
  // fetched while converting (and Windows sends its sign-in to a network share)
  if (/\.(docx|docm|pptx|ppsx|pptm|xlsx|xlsm)$/i.test(name)) bytes = await offlineOoxml(bytes);
  // and for OpenDocument files (a linked picture, section, sheet or object, or a macro named by its address). The old
  // binary formats (.doc, .ppt, .pps, .xls) cannot be changed this way: Word and Excel are told not to update links
  if (/\.(odt|odp|ods)$/i.test(name)) bytes = await offlineOdf(bytes);
  const { invoke } = await import('@tauri-apps/api/core');
  // the file goes as a raw body with its name in a header (a list of numbers was slow for a large file)
  try { return new Uint8Array(await invoke<ArrayBuffer>('office_to_pdf', bytes, { headers: { 'x-name': encodeURIComponent(name) } })); }
  catch (e) { throw new Error(t('{name} was not converted: {why}. Microsoft Office or LibreOffice must be installed.', { name, why: String(e) })); }
}

export async function run(ctx: ToolContext, accept = '.doc,.docx,.rtf,.odt,.txt,.ppt,.pptx,.pps,.ppsx,.odp,.xls,.xlsx,.xlsm,.ods,.csv') {
  // the conversion uses the Office or LibreOffice installed on the PC: say so before any file is picked
  if (!('__TAURI_INTERNALS__' in window)) { ctx.toast(t('Converting Word, PowerPoint, Excel and web pages to PDF needs the PDFBrick desktop app, which uses the Office or LibreOffice on your PC.'), 'bad'); return; }
  const files = await ctx.pickFiles(accept, true);
  if (!files.length) return;
  for (const f of files) {
    ctx.toast(t('Converting {name}…', { name: f.name }));
    try { await ctx.openAsNew(f.name.replace(/\.[^.]+$/, '.pdf'), await convertWithOffice(f.name, f.bytes)); }
    catch (e) { ctx.toast((e as Error).message, 'bad'); }
  }
}

/**
 * A Word, PowerPoint or Excel file whose links to things outside it (an attached template, linked pictures, linked
 * files and data) point nowhere, so converting it fetches nothing. Web and mail links in the text stay: they open
 * nothing by being converted. A file that is not a readable package is returned as it was.
 */
export async function offlineOoxml(bytes: Uint8Array): Promise<Uint8Array> {
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import('fflate');
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes); } catch { return bytes; }
  let changed = false;
  for (const [path, data] of Object.entries(files)) {
    if (!/\.rels$/i.test(path)) continue;
    const xml = strFromU8(data);
    const out = xml.replace(/<Relationship\b[^>]*>/g, rel => {
      if (!/TargetMode\s*=\s*["']External["']/i.test(rel) || /Type\s*=\s*["'][^"']*\/hyperlink["']/i.test(rel)) return rel;
      return rel.replace(/Target\s*=\s*("[^"]*"|'[^']*')/, 'Target="removed-link"');
    });
    if (out !== xml) { files[path] = strToU8(out); changed = true; }
  }
  return changed ? zipSync(files) : bytes;
}

/**
 * An OpenDocument file whose links to things outside it (pictures, sections, sheets, objects, frames, sounds, fonts,
 * macros) point nowhere, so converting it fetches nothing: every link (xlink:href, under any prefix) that is not inside the package (Pictures/…,
 * ./Object 1) and not a hyperlink in the text (text:a, draw:a) is changed. The mimetype entry stays first and
 * uncompressed. A file that is not a readable package is returned as it was.
 */
export async function offlineOdf(bytes: Uint8Array): Promise<Uint8Array> {
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import('fflate');
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes); } catch { return bytes; }
  /* an address with a scheme (http:, file:, vnd.sun.star.script:), a path from the root or a share, or one that leaves
     the package (../); written with character references too */
  const inside = (v: string) => !/^\s*([a-z][a-z0-9+.-]*:|[\\/]|\.\.)/i.test(v.replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n: string) => { const c = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : parseInt(n, 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; }).replace(/&amp;/gi, '&'));
  let changed = false;
  for (const [path, data] of Object.entries(files)) {
    if (!/\.xml$/i.test(path)) continue;
    const xml = strFromU8(data);
    /* a quoted attribute value may hold ">" (allowed in XML), so a tag runs to the first ">" outside quotes, and each
       attribute is read whole, name then value, so an href written inside another value is never mistaken for one */
    const out = xml.replace(/<([\w.-]+:[\w.-]+|[\w.-]+)(\s(?:[^"'>]|"[^"]*"|'[^']*')*)>/g, (tag, el: string, attrs: string) => {
      if (/^(text|draw):a$/.test(el)) return tag;
      const a2 = attrs.replace(/(\s+)([^\s=/>]+)(\s*=\s*)("[^"]*"|'[^']*')/g, (m, sp: string, name: string, eq: string, v: string) =>
        (/^(?:[\w.-]+:)?href$/i.test(name) && !inside(v.slice(1, -1)) ? `${sp}${name}${eq}"removed-link"` : m));
      return a2 === attrs ? tag : `<${el}${a2}>`;
    });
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
  const css = (t: string) => t.replace(/@import[^;]*;?/gi, '').replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (m, _q, u: string) => (inside(u) ? m : 'none'));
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
