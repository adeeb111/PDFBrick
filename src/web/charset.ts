// The words of a website's own files, whatever encoding they were written in, and how they are saved once changed: as
// UTF-8, with the place that names the encoding in the file saying so. A file nobody changed keeps its bytes (site.ts).
import { readText } from '../formats/registry';

const isPage = (name: string) => /\.x?html?$/i.test(name), isSheet = (name: string) => /\.css$/i.test(name);
const XML = /^(\s*<\?xml\b[^>]*?\bencoding\s*=\s*["'])([\w.-]+)/i, SHEET = /^@charset\s+["']([^"']*)["'];?/i;
/* an @charset anywhere in a sheet; its comments and quoted words, which may hold the word, are passed over */
const NAMED = /\/\*[\s\S]*?(?:\*\/|$)|@charset\s+["'][^"']*["'];?\r?\n?|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/gi;
/* a letter of UTF-8 longer than one byte, or a byte that is part of none */
const LETTER = /(?:[\xc2-\xdf]|\xe0(?=[\xa0-\xbf])[\x80-\xbf]|[\xe1-\xec\xee\xef][\x80-\xbf]|\xed(?=[\x80-\x9f])[\x80-\xbf]|\xf0(?=[\x90-\xbf])[\x80-\xbf]{2}|[\xf1-\xf3][\x80-\xbf]{2}|\xf4(?=[\x80-\x8f])[\x80-\xbf]{2})[\x80-\xbf]|[\x80-\xff]/g;
const latin = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return s; };
const bytesOf = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));

/** Where a page's own <meta> names its encoding: not one in a comment or a script, nor the word in a description. */
function metaAt(text: string): { from: number; to: number } | undefined {
  for (const m of text.matchAll(/<!--[\s\S]*?(?:-->|$)|<(script|style|title|textarea|noscript)\b[\s\S]*?<\/\1\s*>|<meta\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)) {
    if (m[2] === undefined) continue;
    const attrs = new Map<string, { v: string; at: number }>(), start = m.index + 5;
    for (const a of m[2].matchAll(/([^\s"'=/>]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/g)) { const q = /^["']/.test(a[3]) ? 1 : 0; if (!attrs.has(a[1].toLowerCase())) attrs.set(a[1].toLowerCase(), { v: q ? a[3].slice(1, -1) : a[3], at: start + a.index + a[1].length + a[2].length + q }); }
    const own = attrs.get('charset'), content = /^\s*content-type\s*$/i.test(attrs.get('http-equiv')?.v ?? '') ? attrs.get('content') : undefined;
    const hit = own ? /^(\s*)([\w-]+)/.exec(own.v) : content ? /(charset\s*=\s*["']?\s*)([\w-]+)/i.exec(content.v) : null;
    if (hit) { const from = (own ?? content)!.at + hit.index + hit[1].length; return { from, to: from + hit[2].length }; }
  }
  return undefined;
}
/** The encoding a file names for itself, as far as it is one the browser reads. */
function named(head: string): string | undefined {
  const at = metaAt(head), says = XML.exec(head)?.[2] ?? SHEET.exec(head)?.[1] ?? (at && head.slice(at.from, at.to)); if (!says) return undefined;
  try { return new TextDecoder(says.trim()).encoding; } catch { return undefined; }
}
/** A file's text and the encoding it was read in: valid UTF-8 (or UTF-16) as that; else the encoding the file names; else
 *  Windows-1252. Text that says it is UTF-8 with a few bytes that are not keeps its letters, those bytes read as Windows'. */
export function read(b: Uint8Array): { text: string; enc: string } {
  const got = readText(b), text = got.text.replace(/^\uFEFF/, ''); if (got.enc !== 'windows-1252') return { text, enc: got.enc };
  const says = named(latin(b.subarray(0, 4096)));
  if (says === 'utf-8') { const win = new TextDecoder('windows-1252'), utf = new TextDecoder(); return { text: latin(b).replace(LETTER, x => (x.length > 1 ? utf : win).decode(bytesOf(x))), enc: 'utf-8' }; }
  return says && !says.startsWith('utf-16') ? { text: new TextDecoder(says).decode(b), enc: says } : { text, enc: got.enc };
}
/** A text of an older encoding as it is once saved: the encoding it names is UTF-8, and a page or sheet that named none does. */
export function saysUtf8(text: string, name: string): string {
  if (XML.test(text)) text = text.replace(XML, '$1utf-8');
  if (isSheet(name)) return SHEET.test(text) ? text.replace(SHEET, '@charset "utf-8";') : `@charset "utf-8";\n${text}`;
  if (!isPage(name)) return text;
  const says = metaAt(text); if (says) return `${text.slice(0, says.from)}utf-8${text.slice(says.to)}`;
  const at = /<head\b[^>]*>/i.exec(text) ?? /<html\b[^>]*>/i.exec(text) ?? /^\s*<!doctype[^>]*>/i.exec(text), i = at ? at.index + at[0].length : 0;
  return `${text.slice(0, i)}<meta charset="utf-8">${text.slice(i)}`;
}
/** Whether a file names an encoding, and it is UTF-8. */
export const namesUtf8 = (text: string) => named(text.slice(0, 4096)) === 'utf-8';
/** A changed page or sheet about to be written as UTF-8, made to say so when it has a letter outside plain English and
 *  names another encoding or none: one whose accents were all written as &eacute; reads as UTF-8, but once an accent is
 *  typed into it a browser would go by the old name and show two wrong letters. */
export function agrees(text: string, name: string): string {
  /* (in XML, no name is UTF-8) */
  if (!/[^\x00-\x7f]/.test(text) || namesUtf8(text) || (!isPage(name) && !isSheet(name))) return text;
  if (/\.xhtml?$/i.test(name) && named(text.slice(0, 4096)) === undefined) return text;
  return saysUtf8(isSheet(name) ? text.replace(NAMED, x => (x[0] === '@' ? '' : x)) : text, name);
}
/** A site's file as text, as it will be once saved. */
export const asUtf8 = (b: Uint8Array, name: string): string => { const { text, enc } = read(b); return enc === 'utf-8' ? text : saysUtf8(text, name); };
/** A script or style sheet in UTF-8 that every page reads right, whatever the page itself is written in. */
export function forAnyPage(b: Uint8Array, name: string): Uint8Array {
  const { text, enc } = read(b); if (enc === 'utf-8' && text === new TextDecoder().decode(b)) return b;
  return new TextEncoder().encode(isSheet(name) ? saysUtf8(text, name) : `\uFEFF${text}`);
}
