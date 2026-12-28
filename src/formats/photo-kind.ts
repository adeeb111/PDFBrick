// What kind of photo a file is, by what is in it (never by its ending), and what its header says: its size, which way
// up it is and its colours. Nothing is decoded.
import { readHeif, type Heif } from './heif';
import { pngSize } from './png';
import { jpegSize, jpegsIn } from './raw';
import { dirs, isTiff } from './tiff';
import { iccProfile } from './photo-meta';

export type PhotoKind = 'jpeg' | 'png' | 'webp' | 'gif' | 'heic' | 'avif' | 'tiff' | 'psd' | 'raw';
export const PHOTO_LABELS: Record<PhotoKind, string> = { jpeg: 'Photo (JPEG)', png: 'Picture (PNG)', webp: 'Picture (WebP)', gif: 'Picture (GIF)', heic: 'iPhone photo (HEIC)', avif: 'Picture (AVIF)', tiff: 'Picture (TIFF)', psd: 'Photoshop picture', raw: 'Camera RAW photo' };
const word = (b: Uint8Array, i: number, n = 4) => String.fromCharCode(...b.subarray(i, i + n));

export function photoKind(b: Uint8Array): PhotoKind | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && word(b, 1, 3) === 'PNG') return 'png';
  if (/^GIF8[79]a/.test(word(b, 0, 6))) return 'gif';
  if (word(b, 0) === 'RIFF' && word(b, 8) === 'WEBP') return 'webp';
  if (word(b, 0) === '8BPS') return 'psd';
  if (/^(FUJIFILMCCD-RAW|FOVb|\0MRM)/.test(word(b, 0, 15))) return 'raw';
  if (word(b, 4) === 'ftyp') {
    if (word(b, 8) === 'crx ') return 'raw';
    const f = readHeif(b), of = (r: RegExp) => (f?.brands ?? [word(b, 8)]).some(x => r.test(x));
    return f?.codec === 'av01' || (!f?.codec && of(/^avi[fs]$/)) || (f?.codec === 'grid' && of(/^avif$/)) ? 'avif' : of(/^(hei[cxms]|hev[cxms]|mif[12]|msf1|avif)$/) ? 'heic' : null;
  }
  if (/^II(R[OS]|U\0)|^MMOR/.test(word(b, 0))) return 'raw';
  if (!isTiff(b)) return null;
  /* a RAW file is a TIFF too: it is told by its maker's mark, or by what a sensor's picture is called in it */
  if (b[2] !== 42 && b[3] !== 42) return b[2] === 43 || b[3] === 43 ? 'tiff' : null;
  if (word(b, 8, 2) === 'CR' || word(b, 8) === 'IIII') return 'raw';
  const all = dirs(b, true);
  return (all[0] && !all[0].has(256)) || all.some(d => d.has(50706) || [32803, 34892].includes(d.get(262)?.[0] ?? 0) || [32767, 32769, 32770, 34713, 65535].includes(d.get(259)?.[0] ?? 0)) ? 'raw' : 'tiff';
}

/** `w` and `h` as stored; as shown for HEIC and AVIF, whose decoder turns them. 0 when the header does not say. */
export interface PhotoHead { w: number; h: number; icc?: Uint8Array; heif?: Heif; /** a RAW file's own preview */ jpeg?: Uint8Array; /** the same picture, smaller, smallest first */ smaller?: { w: number; h: number; jpeg: Uint8Array }[] }
export function photoHead(b: Uint8Array, kind: PhotoKind): PhotoHead {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), icc = kind === 'jpeg' || kind === 'png' ? iccProfile(b)?.data : undefined;
  if (kind === 'jpeg') return { ...(jpegSize(b) ?? { w: 0, h: 0 }), icc };
  if (kind === 'png') return { ...pngSize(b), icc };
  if (kind === 'gif') return { w: v.getUint16(6, true), h: v.getUint16(8, true) };
  if (kind === 'psd') return { h: v.getUint32(14), w: v.getUint32(18) };
  if (kind === 'tiff') { const d = dirs(b)[0]; return { w: d?.get(256)?.[0] ?? 0, h: d?.get(257)?.[0] ?? 0 }; }
  if (kind === 'webp') { const c = webpParts(b), x = c.find(p => p.type === 'VP8X'), p = c.find(q => q.type === 'ICCP'); return { ...webpSize(b, x ?? c.find(q => /^VP8[ L]$/.test(q.type))), icc: p ? b.subarray(p.at, p.at + p.n) : undefined }; }
  if (kind === 'raw') {
    /* the largest picture the camera kept in it, by its pixels */
    const all = jpegsIn(b).map(j => { const jpeg = b.subarray(j.at, j.at + j.len); return { jpeg, ...jpegSize(jpeg)! }; }).sort((x, y) => y.w * y.h - x.w * x.h), best = all[0];
    return best ? { smaller: all.slice(1).reverse().filter(s => Math.abs((s.w * best.h) / (s.h * best.w) - 1) < 0.006), w: best.w, h: best.h, jpeg: best.jpeg, icc: iccProfile(best.jpeg)?.data } : { w: 0, h: 0 };
  }
  const heif = readHeif(b) ?? undefined; return { w: heif?.w ?? 0, h: heif?.h ?? 0, icc: heif?.icc, heif };
}

export interface WebpPart { type: string; at: number; n: number }
export function webpParts(b: Uint8Array, at = 12, end = b.length): WebpPart[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out: WebpPart[] = [];
  while (at + 8 <= end && out.length < 10_000) { const n = Math.min(v.getUint32(at + 4, true), end - at - 8); out.push({ type: word(b, at), at: at + 8, n }); at += 8 + n + (n & 1); }
  return out;
}
export function webpSize(b: Uint8Array, p?: WebpPart): { w: number; h: number } {
  if (!p) return { w: 0, h: 0 }; const u24 = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16), i = p.at;
  if (p.type === 'VP8X') return { w: 1 + u24(i + 4), h: 1 + u24(i + 7) };
  if (p.type === 'VP8L') { const n = (b[i + 1] | (b[i + 2] << 8) | (b[i + 3] << 16) | (b[i + 4] << 24)) >>> 0; return { w: 1 + (n & 0x3fff), h: 1 + ((n >>> 14) & 0x3fff) }; }
  return { w: (b[i + 6] | (b[i + 7] << 8)) & 0x3fff, h: (b[i + 8] | (b[i + 9] << 8)) & 0x3fff };
}
