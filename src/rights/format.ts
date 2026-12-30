// A PDF protected with a rights server. Outside it is an ordinary one-page PDF that says where to open it, so any reader
// shows something sensible; inside, as an attachment, is the real document, encrypted on this computer with AES-256-GCM
// under a key of its own. The key is never in the file: only the server has it. What stands readable beside it (the
// server, the document's number there, the key that checks licences) is bound to it, so changing any of it is found out.
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNull, PDFRawStream, PDFString, StandardFonts, rgb } from 'pdf-lib';
import { readingOf } from '../core/reading';

export interface Header { v: 1; server: string; doc: string; /** the server's licence key (SPKI, base64) */ signKey: string }
export interface Sealed { header: Header; head: Uint8Array; iv: Uint8Array; body: Uint8Array }

const MARK = new TextEncoder().encode('PBRIGHTS1\n'), ENTRY = PDFName.of('PDFBrickRights');
export const b64 = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), c => c.charCodeAt(0));

const aes = (raw: Uint8Array<ArrayBuffer>, use: 'encrypt' | 'decrypt') => { if (raw.length !== 32) throw new Error('The key is not a 256-bit key.'); return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [use]); };

/** `words`: what the page outside says (Latin letters; the standard fonts have no others). */
export async function seal(pdf: Uint8Array, header: Header, key: Uint8Array<ArrayBuffer>, words: { title: string; text: string }): Promise<Uint8Array> {
  const head = new TextEncoder().encode(JSON.stringify(header)), iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: head }, await aes(key, 'encrypt'), pdf as Uint8Array<ArrayBuffer>));
  const all = new Uint8Array(MARK.length + 4 + head.length + iv.length + body.length);
  all.set(MARK); new DataView(all.buffer).setUint32(MARK.length, head.length);
  all.set(head, MARK.length + 4); all.set(iv, MARK.length + 4 + head.length); all.set(body, MARK.length + 4 + head.length + 12);
  const d = await PDFDocument.create({ updateMetadata: false });
  const page = d.addPage([595, 842]), bold = await d.embedFont(StandardFonts.HelveticaBold), plain = await d.embedFont(StandardFonts.Helvetica);
  page.drawText(words.title, { x: 60, y: 720, size: 22, font: bold, color: rgb(0.12, 0.12, 0.11) });
  page.drawText(words.text, { x: 60, y: 685, size: 12, lineHeight: 18, maxWidth: 475, font: plain, color: rgb(0.3, 0.3, 0.28) });
  /* (not packed: encrypted bytes do not get smaller) */
  const file = d.context.register(d.context.stream(all, { Type: 'EmbeddedFile' }));
  const spec = d.context.register(d.context.obj({ Type: 'Filespec', F: PDFString.of('protected.bin'), EF: { F: file }, AFRelationship: 'EncryptedPayload' }));
  d.catalog.set(ENTRY, spec);
  return d.save({ useObjectStreams: false });
}

/** An address written the one way it can be: what the person is shown is then where their password goes. */
export function plainOrigin(server: string): boolean {
  try { const u = new URL(server); return u.origin === server && (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))); } catch { return false; }
}

function parse(all: Uint8Array): Sealed | null {
  if (all.length < MARK.length + 4 + 2 + 12 + 16 || MARK.some((x, i) => all[i] !== x)) return null;
  const n = new DataView(all.buffer, all.byteOffset).getUint32(MARK.length), from = MARK.length + 4;
  if (n > 4096 || all.length < from + n + 28) return null;
  const head = all.slice(from, from + n);
  try {
    const h = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(head)) as Header;
    if (h.v !== 1 || typeof h.server !== 'string' || h.server.length > 300 || !plainOrigin(h.server) || !/^[0-9a-f-]{36}$/.test(h.doc) || typeof h.signKey !== 'string') return null;
    return { header: { v: 1, server: h.server, doc: h.doc, signKey: h.signKey }, head, iv: all.slice(from + n, from + n + 12), body: all.subarray(from + n + 12) };
  } catch { return null; }
}

/** Unpacked, when another program packed it as it saved the file. Encrypted bytes hardly get smaller, so one that grows is no rights file. */
async function unpacked(s: PDFRawStream): Promise<Uint8Array | null> {
  /* (one filter may be written alone or as a list of one) */
  const alone = (k: string) => { const v = s.dict.lookup(PDFName.of(k)); return v instanceof PDFArray && v.size() < 2 ? (v.size() ? v.lookup(0) : undefined) : v; };
  const f = alone('Filter'), parms = alone('DecodeParms'); if (!f) return s.contents;
  const most = s.contents.length * 2 + 65_536, parts: Uint8Array[] = []; let n = 0;
  if (String(f) !== '/FlateDecode' || (parms && parms !== PDFNull)) return null;
  const r = new Blob([s.contents as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > most) { void r.cancel(); return null; } parts.push(value); }
  const all = new Uint8Array(n); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

/** What a rights file holds, or null for any other PDF. */
export async function sealedIn(bytes: Uint8Array): Promise<Sealed | null> {
  try {
    const d = await readingOf(bytes), spec = d.catalog.lookup(ENTRY); if (!(spec instanceof PDFDict)) return null;
    const ef = spec.lookupMaybe(PDFName.of('EF'), PDFDict), s = ef?.lookup(PDFName.of('F')) ?? ef?.lookup(PDFName.of('UF'));
    const all = s instanceof PDFRawStream ? await unpacked(s) : null;
    return all && parse(all);
  } catch { return null; }
}

/** The real document. Fails when the key is another one, or any byte of the file or its header was changed. */
export async function unseal(s: Sealed, key: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.iv as Uint8Array<ArrayBuffer>, additionalData: s.head as Uint8Array<ArrayBuffer> }, await aes(key, 'decrypt'), s.body as Uint8Array<ArrayBuffer>));
}
