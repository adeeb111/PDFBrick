// MOBI and AZW ebooks (Kindle's older format) as a document, like EPUB: the book's text and headings, in Write's
// styles. Books locked with DRM are refused, as they must be. Pictures are left out.
import { t } from '../i18n/i18n';

export interface MobiBook { title: string; html: string; cut: boolean; /** the text is shorter than the header says: the file is cut short */ short?: boolean }
const MAX_TEXT = 8 * 1024 * 1024;

export function readMobi(b: Uint8Array): MobiBook {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), dec = new TextDecoder('latin1');
  if (b.length < 86) throw new Error(t('not an ebook'));
  const kind = dec.decode(b.subarray(60, 68));
  if (kind !== 'BOOKMOBI' && kind !== 'TEXtREAd') throw new Error(t('not a MOBI ebook'));
  const n = d.getUint16(76), off = (i: number) => d.getUint32(78 + i * 8);
  if (n < 2) throw new Error(t('the book is empty'));
  const r0 = off(0), end = (i: number) => (i + 1 < n ? off(i + 1) : b.length);
  const comp = d.getUint16(r0), textLen = d.getUint32(r0 + 4), count = d.getUint16(r0 + 8), enc = d.getUint16(r0 + 12);
  if (enc !== 0) throw new Error(t('this book is locked (DRM); it can only be read in the store\'s own app'));
  if (comp === 17480) throw new Error(t('this book uses Kindle\'s HUFF/CDIC packing, which is not read here'));
  if (comp !== 1 && comp !== 2) throw new Error(t('this book is packed in a way that is not read here'));
  let title = dec.decode(b.subarray(0, 32)).replace(/\0.*$/s, '').replace(/_/g, ' ');
  let utf8 = false, extra = 0;
  if (dec.decode(b.subarray(r0 + 16, r0 + 20)) === 'MOBI') {
    const hl = d.getUint32(r0 + 20);
    utf8 = d.getUint32(r0 + 28) === 65001;
    const nameOff = d.getUint32(r0 + 0x54), nameLen = d.getUint32(r0 + 0x58);
    if (nameLen > 0 && nameLen < 1024) title = new TextDecoder(utf8 ? 'utf-8' : 'windows-1252').decode(b.subarray(r0 + nameOff, r0 + nameOff + nameLen)) || title;
    if (hl >= 0xE4) extra = d.getUint16(r0 + 16 + 0xE2);
  }
  // each text record may end with extra entries (indexes, overlaps): their sizes are read from the end
  const strip = (rec: Uint8Array) => {
    let size = rec.length;
    for (let bit = 15; bit >= 1; bit--) if (extra & (1 << bit)) {
      let v = 0, shift = 0;
      for (let k = size - 1, steps = 0; k >= 0 && steps < 4; k--, steps++) { v |= (rec[k] & 0x7F) << shift; shift += 7; if (rec[k] & 0x80) break; }
      size -= Math.min(size, v);
    }
    if (extra & 1) size -= (rec[size - 1] & 3) + 1;
    return rec.subarray(0, Math.max(0, size));
  };
  const parts: Uint8Array[] = []; let total = 0, cut = false;
  for (let i = 1; i <= Math.min(count, n - 1); i++) {
    const rec = strip(b.subarray(off(i), end(i)));
    const out = comp === 2 ? palmdoc(rec) : rec;
    parts.push(out); total += out.length;
    if (total > MAX_TEXT) { cut = true; break; }
  }
  const all = new Uint8Array(Math.min(total, Math.max(textLen, total))); let p = 0;
  for (const x of parts) { all.set(x.subarray(0, all.length - p), p); p += x.length; if (p >= all.length) break; }
  const html = new TextDecoder(utf8 ? 'utf-8' : 'windows-1252').decode(all)
    .replace(/<mbp:pagebreak\s*\/?>/gi, '').replace(/<\/?mbp:[^>]*>/gi, '').replace(/<(img|guide|reference)[^>]*>/gi, '');
  if (!html.replace(/<[^>]+>/g, '').trim()) throw new Error(t('no text in it'));
  return { title: title.trim() || 'Book', html, cut, ...(!cut && total < textLen ? { short: true } : {}) };
}

/** PalmDOC's simple packing (a byte-wise LZ77). */
export function palmdoc(src: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < src.length;) {
    // a text record unpacks to 4 KB; far more means a damaged or crafted record, stopped before it grows
    if (out.length > 65536) throw new Error(t('a text record is damaged'));
    const c = src[i++];
    if (c === 0 || (c >= 0x09 && c <= 0x7F)) out.push(c);
    else if (c <= 0x08) { for (let k = 0; k < c && i < src.length; k++) out.push(src[i++]); }
    else if (c >= 0xC0) out.push(0x20, c ^ 0x80);
    else { const n = ((c << 8) | src[i++]) & 0x3FFF, dist = n >> 3, len = (n & 7) + 3; for (let k = 0; k < len; k++) out.push(out[out.length - dist] ?? 32); }
  }
  return Uint8Array.from(out);
}
