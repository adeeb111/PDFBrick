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

/** Where the comments (COM) of a JPEG 2000 codestream between `at` and `end` are, and whether all of it could be
 *  followed. Only comments in a header that was read whole are given. */
function j2kComments(b: Uint8Array, at: number, end: number): { found: [number, number][]; sure: boolean } {
  const found: [number, number][] = [], u16 = (i: number) => (b[i] << 8) | b[i + 1];
  /* one header, up to the marker that ends it; its place, or -1 when it cannot be followed */
  const header = (i: number, stop: number): number => {
    const mine: [number, number][] = [];
    while (i + 4 <= end && b[i] === 0xff) {
      if (b[i + 1] === stop) { found.push(...mine); return i; }
      if (b[i + 1] >= 0x30 && b[i + 1] <= 0x3f) { i += 2; continue; }
      const len = u16(i + 2);
      if (b[i + 1] < 0x50 || b[i + 1] >= 0x90 || len < 2 || i + 2 + len > end) return -1;
      if (b[i + 1] === 0x64 && len > 4) mine.push([i + 6, i + 2 + len]);
      i += 2 + len;
    }
    return -1;
  };
  if (at + 4 > end || u16(at) !== 0xff4f || u16(at + 2) !== 0xff51) return { found, sure: false };
  let i = header(at + 2, 0x90);
  if (i < 0) return { found, sure: false };
  while (i + 12 <= end && u16(i) === 0xff90) {
    const len = ((b[i + 6] << 24) | (b[i + 7] << 16) | u16(i + 8)) >>> 0;
    /* (0: the last part, to the end; one cut short has nothing after it) */
    const next = len ? i + len : end;
    if ((len && len < 14) || header(i + 12, 0x93) < 0) return { found, sure: false };
    if (next >= end) return { found, sure: true };
    i = next;
  }
  /* (a few bytes of filling after the end are nothing) */
  return { found, sure: i + 2 <= end && u16(i) === 0xffd9 && end - i - 2 <= 8 };
}

/** A JPEG 2000 picture (a JP2 file or a bare codestream) without what it says about where, when and with what it was
 *  made: its XMP, EXIF, IPTC and GeoTIFF boxes (uuid), xml boxes, links to such data (uinf), and its comments, which are
 *  written over with spaces so that no length in the picture changes. The picture data stays byte for byte. `out` is the
 *  same array when nothing was taken out; `sure` is false when a part could not be followed and was left as it was. */
export function stripJp2Meta(b: Uint8Array): { out: Uint8Array; sure: boolean } {
  const streams: [number, number][] = [], keep: [number, number][] = [];
  let sure = true, cut = false;
  if (b[0] === 0xff && b[1] === 0x4f) { streams.push([0, b.length]); keep.push([0, b.length]); }
  else {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), type = (i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
    /* the boxes of a file or of a box that holds boxes; null when they cannot be followed */
    const boxes = (at: number, end: number): { type: string; at: number; body: number; end: number }[] | null => {
      const list = [];
      while (end - at >= 8) {
        const l = v.getUint32(at), kind = type(at + 4), body = at + (l === 1 ? 16 : 8);
        if (l === 1 && end - at < 16) return null;
        const len = l === 1 ? v.getUint32(at + 8) * 2 ** 32 + v.getUint32(at + 12) : l;
        /* (0: to the end; picture data cut short is still the picture) */
        const to = l === 0 || (kind === 'jp2c' && at + len > end) ? end : at + len;
        if (to < body || to > end || !/^[\x20-\x7e]{4}$/.test(kind)) return null;
        list.push({ type: kind, at, body, end: to });
        at = to;
      }
      return list;
    };
    const says = (x: { type: string; body: number; end: number }, depth = 0): boolean => ['uuid', 'xml ', 'uinf'].includes(x.type)
      || (x.type === 'asoc' && depth < 20 && (boxes(x.body, x.end) ?? []).some(k => says(k, depth + 1)));
    const all = boxes(0, b.length);
    if (!all || all[0]?.type !== 'jP  ' || !all.some(x => x.type === 'jp2c')) return { out: b, sure: false };
    /* a file that names places in itself by their distance from its start would lose them */
    const fixed = all.some(x => ['ftbl', 'fidx', 'cidx', 'iptr', 'moov', 'moof'].includes(x.type) || (x.type === 'jpch' && (boxes(x.body, x.end) ?? []).some(k => k.type === 'cref')));
    let last = 0;
    for (const x of all) {
      last = x.end;
      if (says(x)) { if (!fixed) { cut = true; continue; } sure = false; }
      /* (a box the picture is read with that holds such data itself) */
      else if (['jp2h', 'jpch', 'jplh'].includes(x.type) && (boxes(x.body, x.end) ?? []).some(k => says(k))) sure = false;
      /* (who holds the rights: kept, as the picture's header says that it is there) */
      if (x.type === 'jp2i') sure = false;
      if (x.type === 'jp2c') streams.push([x.body, x.end]);
      keep.push([x.at, x.end]);
    }
    keep.push([last, b.length]);
  }
  const spans: [number, number][] = [];
  for (const [at, end] of streams) { const r = j2kComments(b, at, end); if (!r.sure) sure = false; spans.push(...r.found.filter(([f, t]) => b.subarray(f, t).some(c => c !== 0x20))); }
  if (!cut && !spans.length) return { out: b, sure };
  const plain = b.slice();
  for (const [f, t] of spans) plain.fill(0x20, f, t);
  const out = new Uint8Array(keep.reduce((n, [f, t]) => n + t - f, 0));
  let o = 0; for (const [f, t] of keep) { out.set(plain.subarray(f, t), o); o += t - f; }
  return { out, sure };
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

/** A JPEG that is damaged inside, put in order so that what comes after the damage is shown too; null when it needs
 *  nothing, or cannot be helped. Its picture data is in short pieces with numbered marks (0 to 7, over and over)
 *  between them: PDFium stops at the first wrong number. A missing piece is left empty, one too many is left out. */
export function mendJpeg(b: Uint8Array): Uint8Array | null {
  let i = 2, every = 0, marks = 0, plain = false;
  for (; i + 4 < b.length && b[i] === 0xFF; i += 2 + ((b[i + 2] << 8) | b[i + 3])) {
    const m = b[i + 1]; if (m === 0xDD) every = (b[i + 4] << 8) | b[i + 5];
    if (m === 0xC0 || m === 0xC1) { plain = true; let x = 1, y = 1; if (b[i + 9] > 1) for (let k = 0; k < b[i + 9]; k++) { x = Math.max(x, b[i + 11 + k * 3] >> 4); y = Math.max(y, b[i + 11 + k * 3] & 15); } marks = Math.ceil(((b[i + 7] << 8) | b[i + 8]) / 8 / x) * Math.ceil(((b[i + 5] << 8) | b[i + 6]) / 8 / y); }
    if (m === 0xDA) break;
  }
  if (!plain || !every || b[i + 1] !== 0xDA) return null;
  const start = i + 2 + ((b[i + 2] << 8) | b[i + 3]), out: Uint8Array[] = [b.subarray(0, start)]; let from = start, next = 0, wrong = false, seen = 0;
  for (i = start; i + 1 < b.length; i++) {
    if (b[i] !== 0xFF) continue; const m = b[i + 1]; if (m === 0 || m === 0xFF) continue;
    if (m >= 0xD0 && m <= 0xD7) {
      const gap = (m - 0xD0 - next) & 7;
      if (gap > 4) { wrong = true; from = i + 2; }
      else { out.push(b.subarray(from, i)); for (let k = 0; k <= gap; k++, seen++, next = (next + 1) & 7) out.push(Uint8Array.of(0xFF, 0xD0 + next)); if (gap) wrong = true; from = i + 2; }
      i++; continue;
    }
    /* (the end, or another run of picture data: not this kind) */
    if (m === 0xDA) return null;
    /* (an end with more of the picture after it is none) */
    if (m === 0xD9 && (seen >= Math.ceil(marks / every) - 1 || !moreAfter(b, i + 2, next))) break;
    wrong = true; out.push(b.subarray(from, i)); from = i + 2; i++;
  }
  if (!wrong) return null;
  out.push(b.subarray(from)); const all = new Uint8Array(out.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of out) { all.set(x, o); o += x.length; } return all;
}
/** Whether the numbered marks go on from here, before any other picture begins. */
function moreAfter(b: Uint8Array, at: number, next: number): boolean {
  for (let i = at; i + 1 < b.length; i++) if (b[i] === 0xFF && b[i + 1] && b[i + 1] !== 0xFF) return b[i + 1] >= 0xD0 && b[i + 1] <= 0xD7 && ((b[i + 1] - 0xD0 - next) & 7) <= 1;
  return false;
}
