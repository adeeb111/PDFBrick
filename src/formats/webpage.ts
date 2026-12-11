// A saved web page as text to open in Write: an .html file read in the encoding it says it is in, or a page saved as
// one file (.mhtml, "Save as single file") taken apart, with the pictures it carries put in place of their addresses.
// Nothing here runs the page: this only reads bytes into text, in the background reader (no page, no network).
import { readText } from './registry';
import { t } from '../i18n/i18n';

export interface WebPage {
  /** the page's HTML, still to be cleaned */
  html: string;
  /** a page saved as one file */
  single: boolean;
  /** pictures the saved page carried, put in place */
  inside: number;
}

/** The longest page read: past this a page is not a document anyone edits. */
export const MAX_PAGE = 40 * 1024 * 1024;

const latin1 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return s; };
const decoderFor = (charset: string | undefined) => { if (!charset) return null; try { return new TextDecoder(charset.trim().toLowerCase()); } catch { return null; } };

/** An .html file's text: the encoding its own <meta> names, else UTF-8 (or Windows-1252 when it is not valid UTF-8). */
export function htmlText(b: Uint8Array): string {
  const head = latin1(b.subarray(0, 4096));
  const named = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head)?.[1];
  const dec = b[0] === 0xff || b[0] === 0xfe ? null : decoderFor(named);
  return dec ? dec.decode(b).replace(/^\uFEFF/, '') : readText(b).text;
}

/** A page saved as one file: MIME headers first (only headers before the first blank line), the page and the files it
 *  uses after, each with the address it had. */
/* (blank lines and a mailbox's "From someone@…" line before the headers are not part of them) */
const LEAD = /^(?:\xEF\xBB\xBF)?\s*(?:From [^\r\n]*\r?\n)?/;
function isSingle(b: Uint8Array): boolean {
  const head = latin1(b.subarray(0, 8192)).replace(LEAD, ''), top = head.split(/\r?\n\r?\n/)[0];
  /* (every line a header, or a header's folded go-on: a web page that only mentions MIME in its text is not one) */
  const lines = top.split(/\r?\n/);
  return lines.every(l => /^[A-Za-z][\w-]*\s*:/.test(l) || /^[ \t]/.test(l)) && /^content-type\s*:\s*multipart\//im.test(top) && /\bboundary\s*=/i.test(top);
}

interface Part { type: string; charset?: string; location: string; id: string; bytes: Uint8Array }

function headersOf(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of block.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = line.indexOf(':'); if (i > 0) out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return out;
}
const param = (v: string, name: string) => new RegExp(`${name}\\s*=\\s*"?([^";]+)"?`, 'i').exec(v)?.[1]?.trim();

function quotedPrintable(s: string): Uint8Array {
  const t = s.replace(/=\r?\n/g, ''), out = new Uint8Array(t.length); let n = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    if (c === 61 && /^[0-9A-Fa-f]{2}$/.test(t.substr(i + 1, 2))) { out[n++] = parseInt(t.substr(i + 1, 2), 16); i += 2; } else out[n++] = c & 0xff;
  }
  return out.subarray(0, n);
}
function base64(s: string): Uint8Array {
  /* (padding kept; a last group cut short is completed so atob takes it) */
  let clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  if (clean.length % 4 === 1) clean = clean.slice(0, -1);
  clean += '='.repeat((4 - (clean.length % 4)) % 4);
  try { const bin = atob(clean); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; } catch { return new Uint8Array(0); }
}

function partsOf(b: Uint8Array): Part[] {
  const all = latin1(b).replace(LEAD, '');
  const split = /\r?\n\r?\n/.exec(all); if (!split) return [];
  const top = headersOf(all.slice(0, split.index));
  const boundary = param(top['content-type'] ?? '', 'boundary'); if (!boundary) return [];
  return partsIn(all.slice(split.index), boundary, 0);
}
/** The parts between one boundary, a part that is itself in parts (multipart/alternative) opened too, three deep. */
function partsIn(all: string, boundary: string, depth: number): Part[] {
  const pieces = all.split(`--${boundary}`);
  const out: Part[] = [];
  for (const p of pieces.slice(1)) {
    if (p.startsWith('--')) break;
    const gap = /\r?\n\r?\n/.exec(p); if (!gap) continue;
    const h = headersOf(p.slice(0, gap.index)), body = p.slice(gap.index + gap[0].length).replace(/\r?\n$/, '');
    const enc = (h['content-transfer-encoding'] ?? '').toLowerCase();
    const bytes = enc === 'base64' ? base64(body) : enc === 'quoted-printable' ? quotedPrintable(body) : Uint8Array.from(body, c => c.charCodeAt(0) & 0xff);
    const ct = h['content-type'] ?? '', inner = param(ct, 'boundary');
    if (/^multipart\//i.test(ct) && inner && depth < 3) { out.push(...partsIn(body, inner, depth + 1)); continue; }
    out.push({ type: ct.split(';')[0].trim().toLowerCase(), charset: param(ct, 'charset'), location: h['content-location'] ?? '', id: (h['content-id'] ?? '').replace(/^<|>$/g, ''), bytes });
  }
  return out;
}

const PICTURE = /^image\/(png|jpeg|gif|webp)$/;
function dataUrl(p: Part): string { let bin = ''; for (let i = 0; i < p.bytes.length; i += 32768) bin += String.fromCharCode(...p.bytes.subarray(i, i + 32768)); return `data:${p.type};base64,${btoa(bin)}`; }
const absolute = (src: string, base: string) => { try { return new URL(src, base || undefined).href; } catch { return ''; } };
/* (a name with a bare % in it, "50%.png", is taken as written) */
const lastName = (u: string) => { const n = u.split(/[?#]/)[0].split(/[\\/]/).pop() ?? ''; try { return decodeURIComponent(n).toLowerCase(); } catch { return n.toLowerCase(); } };
const unescape = (v: string) => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** A web page, saved as .html or as one file. */
export function readWebPage(b: Uint8Array): WebPage {
  if (b.length > MAX_PAGE) throw new Error(t('the page is larger than 40 MB'));
  if (!isSingle(b)) return { html: htmlText(b), single: false, inside: 0 };
  const parts = partsOf(b);
  const page = parts.find(p => p.type === 'text/html');
  if (!page) throw new Error(t('there is no page in it'));
  /* the charset the part names, else the one the page itself names */
  const named = decoderFor(page.charset);
  let html = named ? named.decode(page.bytes) : htmlText(page.bytes);
  /* the pictures the file carries, by the address each had: in full, by cid:, and by file name when only one has it
     (Word and old Internet Explorer pages say src="Report_files/image002.png" for file:///C:/…/image002.png) */
  const byAddr = new Map<string, Part>(), byName = new Map<string, Part | null>();
  for (const p of parts) {
    if (!PICTURE.test(p.type) || !p.bytes.length) continue;
    if (p.location) { byAddr.set(p.location, p); const n = lastName(p.location); if (n) byName.set(n, byName.has(n) ? null : p); }
    if (p.id) byAddr.set(`cid:${p.id}`, p);
  }
  const urls = new Map<Part, string>(), placed = new Set<Part>();
  if (byAddr.size) {
    /* one pass over the page: each src="…" looked up, so a gallery of a thousand pictures takes no longer than one */
    const inline = (raw: string) => {
      const v = unescape(raw.trim());
      const part = byAddr.get(v) ?? byAddr.get(absolute(v, page.location)) ?? byName.get(lastName(v)) ?? undefined;
      if (!part) return null;
      let url = urls.get(part); if (!url) { url = dataUrl(part); urls.set(part, url); }
      placed.add(part);
      return url;
    };
    html = html.replace(/(\ssrc\s*=\s*)(["'])([^"']*)\2/gi, (m, pre: string, q: string, raw: string) => {
      const url = inline(raw);
      return url ? `${pre}${q}${url}${q}` : m;
    });
    /* a picture named only in srcset ("a.png 1x, b.png 2x") is carried in too, each address of the set */
    html = html.replace(/(\ssrcset\s*=\s*)(["'])([^"']*)\2/gi, (m, pre: string, q: string, raw: string) => {
      let hit = false;
      const set = raw.split(',').map(c => { const [u, ...d] = c.trim().split(/\s+/); const url = u ? inline(u) : null; if (url) hit = true; return [url ?? u, ...d].join(' '); });
      return hit ? `${pre}${q}${set.join(', ')}${q}` : m;
    });
  }
  return { html, single: true, inside: placed.size };
}

/** A picture's size from its first bytes (PNG, JPEG, GIF, WebP), without drawing it; null when it cannot be told. */
export function pictureSize(dataUrl: string, chars = 131072): { w: number; h: number } | null {
  const m = /^data:image\/(png|jpeg|gif|webp);base64,/.exec(dataUrl); if (!m) return null;
  /* the first 96 KB is enough, or 3 MB for a JPEG whose size comes after long camera details */
  let b64 = dataUrl.slice(m[0].length, m[0].length + chars).replace(/[^A-Za-z0-9+/]/g, '');
  b64 = b64.slice(0, b64.length - (b64.length % 4));
  let bin: string; try { bin = atob(b64); } catch { return null; }
  const u8 = (i: number) => bin.charCodeAt(i), be16 = (i: number) => (u8(i) << 8) | u8(i + 1), le16 = (i: number) => u8(i) | (u8(i + 1) << 8);
  const ok = (w: number, h: number) => (w > 0 && h > 0 ? { w, h } : null);
  if (m[1] === 'png') return bin.length >= 24 && bin.slice(12, 16) === 'IHDR' ? ok(be16(16) * 65536 + be16(18), be16(20) * 65536 + be16(22)) : null;
  if (m[1] === 'gif') return bin.length >= 10 && bin.startsWith('GIF') ? ok(le16(6), le16(8)) : null;
  if (m[1] === 'webp') {
    if (bin.length < 30 || bin.slice(0, 4) !== 'RIFF' || bin.slice(8, 12) !== 'WEBP') return null;
    const chunk = bin.slice(12, 16);
    if (chunk === 'VP8 ') return ok(le16(26) & 0x3fff, le16(28) & 0x3fff);
    if (chunk === 'VP8L') { const b0 = u8(21), b1 = u8(22), b2 = u8(23), b3 = u8(24); return ok(1 + (((b1 & 0x3f) << 8) | b0), 1 + (((b3 & 0xf) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))); }
    if (chunk === 'VP8X') return ok(1 + (u8(24) | (u8(25) << 8) | (u8(26) << 16)), 1 + (u8(27) | (u8(28) << 8) | (u8(29) << 16)));
    return null;
  }
  /* JPEG: the frame marker (SOF) carries height then width */
  if (u8(0) !== 0xff || u8(1) !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bin.length) {
    if (u8(i) !== 0xff) { i++; continue; }
    const mk = u8(i + 1);
    if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7) || mk === 0xff) { i += mk === 0xff ? 1 : 2; continue; }
    if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return ok(be16(i + 7), be16(i + 5));
    i += 2 + be16(i + 2);
  }
  return chars < 4_000_000 && dataUrl.length > m[0].length + chars ? pictureSize(dataUrl, 4_000_000) : null;
}
