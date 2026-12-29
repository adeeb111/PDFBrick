// Limits checked before a file runs, in every mode: its size, its pages, its pixels, and for Office files what it
// unpacks to. A file over a limit goes to Review with the reason; it never stalls the queue. Read from the file's own
// headers, without opening it whole.
import { LIMITS } from './safe';
import { t } from '../i18n/i18n';
import { refusedOf } from '../core/pdf-rights';
import type { Item } from './types';

/** Width × height of a PNG, JPEG, GIF, BMP or WebP from its header; null when it cannot tell. */
export function pictureSize(b: Uint8Array): { w: number; h: number } | null {
  const u32 = (i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const u16 = (i: number) => (b[i] << 8) | b[i + 1], le16 = (i: number) => b[i] | (b[i + 1] << 8), le32 = (i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return { w: u32(16), h: u32(20) };
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49) return { w: le16(6), h: le16(8) };
  if (b.length > 26 && b[0] === 0x42 && b[1] === 0x4d) return { w: le32(18), h: Math.abs(le32(22) | 0) };
  if (b.length > 30 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    if (b[15] === 0x20) return { w: le16(26) & 0x3fff, h: le16(28) & 0x3fff };
    if (b[15] === 0x4c) return { w: 1 + (((b[22] & 0x3f) << 8) | b[21]), h: 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6)) };
    if (b[15] === 0x58) return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: u16(i + 7), h: u16(i + 5) };
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      /* the picture itself starts: its size would have come before it */
      if (m === 0xda || m === 0xd9) return null;
      i += 2 + u16(i + 2);
    }
  }
  return null;
}

/** How many pages a PDF has. Counted from the page objects where they are all plain to see; a file that keeps objects
 *  in compressed streams, or is too large to look through, is read to its page tree. Throws when neither can tell. */
export async function pdfPages(b: Uint8Array): Promise<number> {
  const part = 8_000_000, over = 64; /* pieces overlap, so a mark cut in two is seen (and counted once) */
  let seen = 0, packed = b.length > 64_000_000;
  for (let at = 0; !packed && at < b.length; at += part) {
    const s = new TextDecoder('latin1').decode(b.subarray(at, at + part + over));
    packed = /\/ObjStm/.test(s);
    for (const re = /\/Type\s*\/Page(?![a-zA-Z])/g; !packed;) { const m = re.exec(s); if (!m) break; if (m.index < part) seen++; if (seen > LIMITS.pages) break; }
    if (seen > LIMITS.pages) break;
  }
  if (!packed && seen && seen <= LIMITS.pages) return seen;
  const { PDFDocument } = await import('pdf-lib');
  return (await PDFDocument.load(b, { updateMetadata: false, ignoreEncryption: true })).getPageCount();
}

/** What an Office (zip) file unpacks to, from its central directory (zip64 too). Infinity when the directory does not
 *  add up: what cannot be measured is not let through. */
export function unpackedSize(b: Uint8Array): number {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = (i: number) => v.getUint32(i, true), u16 = (i: number) => v.getUint16(i, true), u64 = (i: number) => Number(v.getBigUint64(i, true));
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) if (u32(i) === 0x06054b50) { end = i; break; }
  if (end < 0) return Infinity;
  try {
    let at = u32(end + 16), n = u16(end + 10), total = 0;
    if ((at === 0xffffffff || n === 0xffff) && end >= 20 && u32(end - 20) === 0x07064b50) { const z = u64(end - 12); if (u32(z) !== 0x06064b50) return Infinity; n = u64(z + 32); at = u64(z + 48); }
    for (; n > 0; n--) {
      if (u32(at) !== 0x02014b50) return Infinity;
      const packed = u32(at + 20), name = u16(at + 28), extra = u16(at + 30);
      let size = u32(at + 24);
      if (size === 0xffffffff) { size = Infinity; for (let e = at + 46 + name; e + 4 <= at + 46 + name + extra; e += 4 + u16(e + 2)) if (u16(e) === 1 && u16(e + 2) >= 8) { size = u64(e + 4); break; } }
      total += Math.max(size, packed === 0xffffffff ? 0 : packed);
      at += 46 + name + extra + u16(at + 32);
    }
    return total;
  } catch { return Infinity; }
}

const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;
/** A problem without the file's name in front: what lists it names the file beside it, and two files with the same
 *  problem are then one reason, not two. */
export const unnamed = (name: string, why: string) => (why.startsWith(name) ? why.slice(name.length).replace(/^\s*[:：]\s*/, '') : why);
/** Why this file is over a limit, or ''. Reads it only where its contents decide (`b`: its bytes, when they are here). */
export async function limitProblem(it: Item, b?: Uint8Array): Promise<string> {
  const big = t('{name}: larger than {mb}, the limit', { name: it.name, mb: mb(LIMITS.fileBytes) });
  if (Math.max(it.size, b?.length ?? 0) > LIMITS.fileBytes) return big;
  if (!['pdf', 'image', 'word', 'sheet', 'slides'].includes(it.kind)) return '';
  b ??= await it.read();
  if (b.length > LIMITS.fileBytes) return big;
  if (it.kind === 'pdf') {
    let p: number;
    try { p = await pdfPages(b); } catch (e) { if (/encrypt|password/i.test(String((e as Error)?.message ?? e))) return `${it.name}: ${t('it needs its password to open')}`; return t('{name}: the PDF is damaged, or not really a PDF', { name: it.name }); }
    /* (a flow makes other files out of it) */
    const no = await refusedOf(b, 'copy', 'edit'); if (no) return `${it.name}: ${no}`;
    if (p > LIMITS.pages) return t('{name}: {n} pages, more than the limit of {max}', { name: it.name, n: p, max: LIMITS.pages });
  }
  if (it.kind === 'image') { const s = pictureSize(b); if (s && s.w * s.h > LIMITS.pixels) return t('{name}: {w} × {h} pixels, more than the limit of {max} million', { name: it.name, w: s.w, h: s.h, max: LIMITS.pixels / 1_000_000 }); }
  if (['word', 'sheet', 'slides'].includes(it.kind) && b[0] === 0x50 && b[1] === 0x4b) {
    const u = unpackedSize(b);
    if (u === Infinity) return t('{name}: damaged, or not really an Office file (its list of parts cannot be read)', { name: it.name });
    if (u > LIMITS.unpackedBytes) return t('{name}: unpacks to {mb}, more than the limit of {max}', { name: it.name, mb: mb(u), max: mb(LIMITS.unpackedBytes) });
  }
  return '';
}
