// Limits checked before a file runs, in every mode: its size, its pages, its pixels, and for Office files what it
// unpacks to. A file over a limit goes to Review with the reason; it never stalls the queue. Read from the file's own
// headers, without opening it whole.
import { LIMITS } from './safe';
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
      i += 2 + u16(i + 2);
    }
  }
  return null;
}

/** How many pages a PDF has: its page objects counted where they are plain to see, else (pages kept in compressed
 *  object streams) read from the file's page tree. */
export async function pdfPages(b: Uint8Array): Promise<number> {
  const s = new TextDecoder('latin1').decode(b.length > 64_000_000 ? b.subarray(0, 64_000_000) : b);
  const seen = (s.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
  if (seen) return seen;
  try { const { PDFDocument } = await import('pdf-lib'); return (await PDFDocument.load(b, { updateMetadata: false, ignoreEncryption: true })).getPageCount(); }
  catch { return 0; }
}

/** What an Office (zip) file unpacks to, from its central directory. */
export function unpackedSize(b: Uint8Array): number {
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 5 && b[i + 3] === 6) { end = i; break; }
  if (end < 0) return 0;
  const le32 = (i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0, le16 = (i: number) => b[i] | (b[i + 1] << 8);
  let at = le32(end + 16), n = le16(end + 10), total = 0;
  while (n-- > 0 && at + 46 <= b.length && le32(at) === 0x02014b50) {
    total += le32(at + 24);
    at += 46 + le16(at + 28) + le16(at + 30) + le16(at + 32);
  }
  return total;
}

/** Why this file is over a limit, or ''. */
export async function limitProblem(it: Item, b: Uint8Array): Promise<string> {
  const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;
  if (b.length > LIMITS.fileBytes) return `${it.name}: larger than ${mb(LIMITS.fileBytes)}`;
  if (it.kind === 'pdf') { const p = await pdfPages(b); if (p > LIMITS.pages) return `${it.name}: ${p} pages, more than the limit of ${LIMITS.pages}`; }
  if (it.kind === 'image') { const s = pictureSize(b); if (s && s.w * s.h > LIMITS.pixels) return `${it.name}: ${s.w} × ${s.h} pixels, more than the limit of ${LIMITS.pixels / 1_000_000} million`; }
  if (['word', 'sheet', 'slides'].includes(it.kind) && b[0] === 0x50 && b[1] === 0x4b) { const u = unpackedSize(b); if (u > LIMITS.unpackedBytes) return `${it.name}: unpacks to ${mb(u)}, more than the limit of ${mb(LIMITS.unpackedBytes)}`; }
  return '';
}
