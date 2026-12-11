// What a photo carries besides its picture, for putting photos into PDFs: which way up it is meant to be shown (EXIF
// orientation), its colour profile (ICC), and taking out what it says about the person who took it (EXIF: place,
// camera serial number, date; XMP; thumbnails) without decoding the picture again.
import { unzlibUpTo } from './unzlib';
import { readPhotoExif } from './exif';

/** The EXIF orientation of a JPEG (1 to 8; 1 is upright as stored), 1 when it has none. */
export function jpegOrientation(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  const o = Number(readPhotoExif(b.subarray(0, Math.min(b.length, 256 * 1024))).Orientation);
  return o >= 1 && o <= 8 ? Math.round(o) : 1;
}

/** Orientations 5 to 8 turn the picture a quarter: shown, its width and height swap. */
export const turnsSideways = (o: number) => o >= 5 && o <= 8;

/** The PDF matrix that draws an image XObject (the unit square, its first row at the top) turned and mirrored as its
 *  EXIF orientation says, filling the box at x, y (PDF space, y up) of width w and height h as shown. */
export function orientMatrix(o: number, x: number, y: number, w: number, h: number): [number, number, number, number, number, number] {
  // where each point of the stored picture (u across, v up) lands in the shown picture (nx across, ny down, 0 to 1):
  // nx = a0 + au u + av v, ny = b0 + bu u + bv v
  const T: Record<number, number[]> = {
    1: [0, 1, 0, 1, 0, -1], 2: [1, -1, 0, 1, 0, -1], 3: [1, -1, 0, 0, 0, 1], 4: [0, 1, 0, 0, 0, 1],
    5: [1, 0, -1, 0, 1, 0], 6: [0, 0, 1, 0, 1, 0], 7: [0, 0, 1, 1, -1, 0], 8: [1, 0, -1, 1, -1, 0],
  };
  const [a0, au, av, b0, bu, bv] = T[o] ?? T[1];
  return [w * au, -h * bu, w * av, -h * bv, x + w * a0, y + h * (1 - b0)];
}

/** Walks a JPEG's header segments (up to the picture data). Fill bytes (extra 0xFF) before a marker are allowed. */
function segments(b: Uint8Array): { marker: number; at: number; end: number }[] | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const out: { marker: number; at: number; end: number }[] = [];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    while (b[i + 1] === 0xff && i + 2 < b.length) i++;
    const marker = b[i + 1];
    if (marker === 0xda) { out.push({ marker, at: i, end: b.length }); return out; }
    if (marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    out.push({ marker, at: i, end: i + 2 + len });
    i += 2 + len;
  }
  return null;
}

const startsWith = (b: Uint8Array, at: number, word: string) => [...word].every((c, k) => b[at + k] === c.charCodeAt(0));

/** The JPEG without what it says about where, when and with what it was taken: EXIF (with its thumbnail and GPS),
 *  XMP, Photoshop/IPTC data, comments, maker segments, and pictures stored after the end (phones keep depth maps and
 *  second shots there). The picture data, its colour profile (ICC) and the APP14 colour marker stay byte for byte.
 *  The same array back when there was nothing to take out, or when the file cannot be followed. */
export function stripJpegMeta(b: Uint8Array): Uint8Array {
  const segs = segments(b);
  if (!segs) return b;
  const keep = (s: { marker: number; at: number }) => {
    const m = s.marker, at = s.at + 4;
    if (m < 0xe0 || m > 0xef) return s.marker !== 0xfe;
    if (m === 0xe0) return startsWith(b, at, 'JFIF\0');
    if (m === 0xe2) return startsWith(b, at, 'ICC_PROFILE\0');
    if (m === 0xee) return startsWith(b, at, 'Adobe');
    return false;
  };
  // the end of the picture data: the first EOI marker after the scans (inside them a 0xFF is followed by 0 or a
  // restart marker; between the scans of a progressive JPEG come tables, each with its length)
  const sos = segs[segs.length - 1];
  let end = b.length;
  for (let i = sos.at + 2 + ((b[sos.at + 2] << 8) | b[sos.at + 3]); i + 1 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0 || m === 0xff || (m >= 0xd0 && m <= 0xd7)) { i++; continue; }
    if (m === 0xd9) { end = i + 2; break; }
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  const kept = segs.slice(0, -1).filter(keep);
  if (kept.length === segs.length - 1 && end === b.length) return b;
  const parts = [b.subarray(0, 2), ...kept.map(s => b.subarray(s.at, s.end)), b.subarray(sos.at, end)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** The ICC colour profile a JPEG (APP2 ICC_PROFILE, possibly in several parts) or PNG (iCCP) carries, with the number
 *  of colour channels it is for (1 grey, 3 RGB, 4 CMYK); null when it has none or it cannot be read. */
export function iccProfile(b: Uint8Array): { data: Uint8Array; n: number } | null {
  let data: Uint8Array | null = null;
  try {
    if (b[0] === 0xff && b[1] === 0xd8) {
      const parts: { seq: number; d: Uint8Array }[] = [];
      for (const s of segments(b) ?? []) if (s.marker === 0xe2 && startsWith(b, s.at + 4, 'ICC_PROFILE\0')) parts.push({ seq: b[s.at + 16], d: b.subarray(s.at + 18, s.end) });
      if (parts.length) {
        parts.sort((p, q) => p.seq - q.seq);
        data = new Uint8Array(parts.reduce((n, p) => n + p.d.length, 0));
        let o = 0; for (const p of parts) { data.set(p.d, o); o += p.d.length; }
      }
    } else if (b[0] === 0x89 && b[1] === 0x50) {
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      for (let at = 8; at + 12 <= b.length;) {
        const len = v.getUint32(at), type = String.fromCharCode(b[at + 4], b[at + 5], b[at + 6], b[at + 7]);
        if (at + 12 + len > b.length || type === 'IDAT' || type === 'IEND') break;
        if (type === 'iCCP') {
          const d = b.subarray(at + 8, at + 8 + len), z = d.indexOf(0);
          if (z > 0 && d[z + 1] === 0) {
            /* (a colour profile is a few KB, at most a few MB; one past 16 MB is not used) */
            const icc = unzlibUpTo(d.subarray(z + 2), (16 << 20) + 1);
            if (icc.length <= 16 << 20) data = icc;
          }
          break;
        }
        at += 12 + len;
      }
    }
  } catch { return null; }
  if (!data || data.length < 128) return null;
  const space = String.fromCharCode(data[16], data[17], data[18], data[19]);
  const n = space === 'RGB ' ? 3 : space === 'GRAY' ? 1 : space === 'CMYK' ? 4 : 0;
  return n ? { data, n } : null;
}

/** Any picture for a page that will be passed on, without what it says about the person, place and camera. The picture
 *  itself is not decoded; a photo meant to be shown turned keeps that one fact. */
export function cleanPicture(b: Uint8Array): Uint8Array {
  const joined = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  if (b[0] === 0xff && b[1] === 0xd8) {
    const turn = jpegOrientation(b), plain = stripJpegMeta(b);
    if (turn === 1 || plain === b) return plain;
    /* an EXIF block with the orientation alone */
    const exif = Uint8Array.of(0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0);
    return joined([plain.subarray(0, 2), exif, plain.subarray(2)]);
  }
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), word = (i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (b[0] === 0x89 && b[1] === 0x50) {
    const keep = [b.subarray(0, 8)], said = (type: string) => ['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'].includes(type);
    let i = 8;
    for (; i + 12 <= b.length;) {
      const end = i + 12 + v.getUint32(i), type = word(i + 4);
      // a damaged file is still cleaned: a cut-short part with words in it goes, a cut-short picture part stays as it is
      if (end > b.length) { if (!said(type)) keep.push(b.subarray(i)); return joined(keep); }
      if (!said(type)) keep.push(b.subarray(i, end));
      i = end;
      if (type === 'IEND') return joined(keep);
    }
    return joined([...keep, b.subarray(i)]);
  }
  if (b.length > 30 && word(0) === 'RIFF' && word(8) === 'WEBP') {
    const keep: Uint8Array[] = [];
    for (let i = 12; i + 8 <= b.length;) {
      const n = v.getUint32(i + 4, true), end = Math.min(b.length, i + 8 + n + (n & 1)), part = b.slice(i, end), type = word(i);
      if (type === 'VP8X') part[8] &= ~0x0c; /* it no longer has EXIF or XMP */
      if (type !== 'EXIF' && type !== 'XMP ') keep.push(part);
      i = end;
    }
    const out = joined([b.slice(0, 12), ...keep]);
    new DataView(out.buffer).setUint32(4, out.length - 8, true);
    return out;
  }
  return b;
}
