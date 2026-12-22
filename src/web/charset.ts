// The words of a website's own files, whatever encoding they were written in, and how they are saved once changed: as
// UTF-8, with the place that names the encoding in the file saying so. A file nobody changed keeps its bytes (site.ts).
import { readText } from '../formats/registry';

const isPage = (name: string) => /\.x?html?$/i.test(name), isSheet = (name: string) => /\.css$/i.test(name);
const META = /(<meta\b[^>]*charset\s*=\s*["']?\s*)([\w-]+)/i, XML = /^(\s*<\?xml\b[^>]*?\bencoding\s*=\s*["'])([\w.-]+)/i, SHEET = /^@charset\s+["']([^"']*)["'];?/i;
/* a letter of UTF-8 longer than one byte, or a byte that is part of none */
const LETTER = /(?:[\xc2-\xdf]|\xe0(?=[\xa0-\xbf])[\x80-\xbf]|[\xe1-\xec\xee\xef][\x80-\xbf]|\xed(?=[\x80-\x9f])[\x80-\xbf]|\xf0(?=[\x90-\xbf])[\x80-\xbf]{2}|[\xf1-\xf3][\x80-\xbf]{2}|\xf4(?=[\x80-\x8f])[\x80-\xbf]{2})[\x80-\xbf]|[\x80-\xff]/g;
const latin = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return s; };
const bytesOf = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));

/** The encoding a file names for itself, as far as it is one the browser reads. */
function named(head: string): string | undefined {
  const says = XML.exec(head)?.[2] ?? SHEET.exec(head)?.[1] ?? META.exec(head)?.[2]; if (!says) return undefined;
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
  if (META.test(text)) return text.replace(META, '$1utf-8');
  const at = /<head\b[^>]*>/i.exec(text) ?? /<html\b[^>]*>/i.exec(text) ?? /^\s*<!doctype[^>]*>/i.exec(text), i = at ? at.index + at[0].length : 0;
  return `${text.slice(0, i)}<meta charset="utf-8">${text.slice(i)}`;
}
/** A site's file as text, as it will be once saved. */
export const asUtf8 = (b: Uint8Array, name: string): string => { const { text, enc } = read(b); return enc === 'utf-8' ? text : saysUtf8(text, name); };
/** A script or style sheet in UTF-8 that every page reads right, whatever the page itself is written in. */
export function forAnyPage(b: Uint8Array, name: string): Uint8Array {
  const { text, enc } = read(b); if (enc === 'utf-8' && text === new TextDecoder().decode(b)) return b;
  return new TextEncoder().encode(isSheet(name) ? saysUtf8(text, name) : `\uFEFF${text}`);
}
