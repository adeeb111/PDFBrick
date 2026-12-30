// What a photo carries besides its picture, for putting photos into PDFs: which way up it is meant to be shown (EXIF
// orientation), its colour profile (ICC), and taking out what it says about the person who took it (EXIF: place,
// camera serial number, date; XMP; thumbnails) without decoding the picture again.
import { unzlibUpTo } from './unzlib';
import { readPhotoExif } from './exif';
import { pngChunk } from './png';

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
function segments(b: Uint8Array, start = 2): { marker: number; at: number; end: number }[] | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const out: { marker: number; at: number; end: number }[] = [];
  let i = start;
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

/** The end of a JPEG's picture data that begins at `sos`: after the first end marker behind the scans (inside them a
 *  0xFF is followed by 0 or a restart marker; between the scans of a progressive one come tables, each with its length).
 *  -1 when it has none: the file is cut short. */
function pictureEnd(b: Uint8Array, sos: number): number {
  for (let i = b.indexOf(0xff, sos + 2 + ((b[sos + 2] << 8) | b[sos + 3])); i >= 0 && i + 1 < b.length;) {
    const m = b[i + 1];
    if (m === 0xd9) return i + 2;
    i = b.indexOf(0xff, m === 0 || m === 0xff || (m >= 0xd0 && m <= 0xd7) ? i + 1 : i + 2 + ((b[i + 2] << 8) | b[i + 3]));
  }
  return -1;
}
/** Whether a JPEG's own picture has its end: a small copy inside it, or what a phone keeps behind it, does not count. */
export function jpegEnded(b: Uint8Array): boolean { const segs = segments(b); return !!segs && pictureEnd(b, segs[segs.length - 1].at) > 0; }

/** The parts of the largest picture in a damaged JPEG (the small copy in its details is one too), from its tables on. */
function pictureIn(b: Uint8Array) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let best: ReturnType<typeof segments> = null, most = 0, tried = 0;
  for (let i = b.indexOf(0xff, 2); i >= 0 && i + 4 < b.length && tried < 1000; i = b.indexOf(0xff, i + 1)) {
    if (![0xdb, 0xc0, 0xc1, 0xc2, 0xc4].includes(b[i + 1])) continue;
    tried++; const l = segments(b, i), f = l?.find(s => s.marker >= 0xc0 && s.marker <= 0xc2), size = f ? ((b[f.at + 5] << 8) | b[f.at + 6]) * ((b[f.at + 7] << 8) | b[f.at + 8]) : 0;
    if (size > most) { most = size; best = l; }
  }
  return best;
}
/** The JPEG without what it says about where, when and with what it was taken: EXIF (with its thumbnail and GPS),
 *  XMP, Photoshop/IPTC data, comments, maker segments, and pictures stored after the end (phones keep depth maps and
 *  second shots there). The picture data, its colour profile (ICC) and the APP14 colour marker stay byte for byte.
 *  One that cannot be followed from its start (a part with a wrong length) is taken from where its picture begins. The
 *  same array back when there was nothing to take out, or no picture is found in it. */
export function stripJpegMeta(b: Uint8Array): Uint8Array {
  const segs = segments(b) ?? pictureIn(b);
  if (!segs) return b;
  const keep = (s: { marker: number; at: number }) => {
    const m = s.marker, at = s.at + 4;
    if (m < 0xe0 || m > 0xef) return s.marker !== 0xfe;
    if (m === 0xe0) return startsWith(b, at, 'JFIF\0');
    if (m === 0xe2) return startsWith(b, at, 'ICC_PROFILE\0');
    if (m === 0xee) return startsWith(b, at, 'Adobe');
    return false;
  };
  const sos = segs[segs.length - 1], eoi = pictureEnd(b, sos.at), end = eoi < 0 ? b.length : eoi;
  /* (the small copy a JFIF part may hold goes too: it can be of the photo as it was before it was changed) */
  const small = (s: { marker: number; at: number; end: number }) => s.marker === 0xe0 && s.end - s.at > 18;
  const kept = segs.slice(0, -1).filter(keep);
  if (segs[0].at === 2 && kept.length === segs.length - 1 && end === b.length && !kept.some(small)) return b;
  const parts = [b.subarray(0, 2), ...kept.map(s => { if (!small(s)) return b.subarray(s.at, s.end); const p = b.slice(s.at, s.at + 18); p.set([0, 16], 2); p.set([0, 0], 16); return p; }), b.subarray(sos.at, end)];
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

/** The parts of a JPEG's colour profile, in order: which one each says it is, and of how many. */
const iccParts = (b: Uint8Array) => (segments(b) ?? []).filter(s => s.marker === 0xe2 && startsWith(b, s.at + 4, 'ICC_PROFILE\0')).map(s => ({ seq: b[s.at + 16], of: b[s.at + 17], d: b.subarray(s.at + 18, s.end) })).sort((p, q) => p.seq - q.seq);
/* (one is there twice, or missing: put together they would be another profile) */
const torn = (parts: { seq: number; of: number }[]) => parts.some((p, i) => p.seq !== parts[0].seq + i || p.of > parts.length);
/** Whether a JPEG's colour profile cannot be used, as its parts do not make a whole one. */
export const iccTorn = (b: Uint8Array) => torn(iccParts(b));
/** The ICC colour profile a JPEG (APP2 ICC_PROFILE, possibly in several parts) or PNG (iCCP) carries, with the number
 *  of colour channels it is for (1 grey, 3 RGB, 4 CMYK); null when it has none or it cannot be read. */
export function iccProfile(b: Uint8Array): { data: Uint8Array; n: number } | null {
  let data: Uint8Array | null = null;
  try {
    if (b[0] === 0xff && b[1] === 0xd8) {
      const parts = iccParts(b);
      if (parts.length) {
        if (torn(parts)) return null;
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

/** Camera details with nothing in them but which way up the picture is. */
const turnOnly = (turn: number) => Uint8Array.of(0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0);
/** The parts a PNG is shown by, beside those every reader must know (they begin with a capital): its colours, what can be
 *  seen through, its size on paper, its frames. Any other may say anything. */
const SHOWS = new Set(['cHRM', 'cICP', 'gAMA', 'iCCP', 'mDCV', 'cLLI', 'mDCv', 'cLLi', 'sBIT', 'sRGB', 'bKGD', 'hIST', 'tRNS', 'pHYs', 'sPLT', 'sTER', 'acTL', 'fcTL', 'fdAT']);
/** Any picture for a page that will be passed on, without what it says about the person, place and camera. The picture
 *  itself is not decoded; a photo meant to be shown turned keeps that one fact. */
export function cleanPicture(b: Uint8Array): Uint8Array {
  const joined = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  if (b[0] === 0xff && b[1] === 0xd8) {
    const turn = jpegOrientation(b), plain = stripJpegMeta(b);
    if (turn === 1 || plain === b) return plain;
    /* an EXIF block with the orientation alone */
    return joined([plain.subarray(0, 2), Uint8Array.of(0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0), turnOnly(turn), plain.subarray(2)]);
  }
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), word = (i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (b[0] === 0x89 && b[1] === 0x50) {
    const turn = turnOf(b), keep = [b.subarray(0, 8)], said = (type: string) => /^[a-z]/.test(type) && !SHOWS.has(type);
    let i = 8;
    for (; i + 12 <= b.length;) {
      const end = i + 12 + v.getUint32(i), type = word(i + 4);
      // a damaged file is still cleaned: a cut-short part with words in it goes, a cut-short picture part stays as it is
      if (end > b.length) { if (!said(type)) keep.push(b.subarray(i)); return joined(keep); }
      if (!said(type)) keep.push(b.subarray(i, end));
      if (type === 'IHDR' && turn > 1) keep.push(pngChunk('eXIf', turnOnly(turn)));
      i = end;
      if (type === 'IEND') return joined(keep);
    }
    return joined([...keep, b.subarray(i)]);
  }
  if (b.length > 30 && word(0) === 'RIFF' && word(8) === 'WEBP') {
    const turn = turnOf(b), keep: Uint8Array[] = [];
    for (let i = 12; i + 8 <= b.length;) {
      const n = v.getUint32(i + 4, true), end = Math.min(b.length, i + 8 + n + (n & 1)), part = b.slice(i, end), type = word(i);
      if (type === 'VP8X') part[8] = (part[8] & ~0x0c) | (turn > 1 ? 8 : 0); /* it no longer has XMP, and EXIF only for its turn */
      if (type !== 'EXIF' && type !== 'XMP ') keep.push(part);
      i = end;
    }
    if (turn > 1) { const e = turnOnly(turn), head = new Uint8Array(8); head.set([0x45, 0x58, 0x49, 0x46, e.length]); keep.push(head, e); }
    const out = joined([b.slice(0, 12), ...keep]);
    new DataView(out.buffer).setUint32(4, out.length - 8, true);
    return out;
  }
  if (b.length > 13 && word(0) === 'GIF8') {
    /* comments, words to be written over it (no browser shows them) and what other programs keep in it go; how often it is played stays */
    const keep: Uint8Array[] = []; let i = 13 + (b[10] & 0x80 ? 3 * (2 << (b[10] & 7)) : 0); keep.push(b.subarray(0, i));
    while (i < b.length && (b[i] === 0x21 || b[i] === 0x2c)) {
      const from = i, ext = b[i] === 0x21, app = ext && b[i + 1] === 0xff ? String.fromCharCode(...b.subarray(i + 3, i + 14)) : '';
      i += ext ? 2 : 11 + (b[i + 9] & 0x80 ? 3 * (2 << (b[i + 9] & 7)) : 0);
      while (i < b.length && b[i]) i += b[i] + 1; i++;
      /* (how such words were to be shown is not how the next picture is) */
      if (ext && b[from + 1] === 0x01 && keep[keep.length - 1][0] === 0x21 && keep[keep.length - 1][1] === 0xf9) keep.pop();
      if (!ext || b[from + 1] === 0xf9 || /^(NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(app)) keep.push(b.subarray(from, i));
    }
    /* (its end; what is behind that, or behind damage, is no part of it) */
    if (i < b.length) keep.push(Uint8Array.of(0x3b));
    return joined(keep);
  }
  return b;
}
const turnOf = (b: Uint8Array) => { const o = Number(readPhotoExif(b).Orientation); return o >= 1 && o <= 8 ? Math.round(o) : 1; };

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
  if (!plain) return mendScans(b);
  if (!every || b[i + 1] !== 0xDA) return null;
  const start = i + 2 + ((b[i + 2] << 8) | b[i + 3]), out: Uint8Array[] = [b.subarray(0, start)]; let from = start, next = 0, wrong = false, seen = 0;
  for (i = start; i + 1 < b.length; i++) {
    if (b[i] !== 0xFF) continue; const m = b[i + 1]; if (m === 0 || m === 0xFF) continue;
    if (m >= 0xD0 && m <= 0xD7) {
      const gap = (m - 0xD0 - next) & 7;
      if (gap > 4) { wrong = true; from = i + 2; }
      else { out.push(b.subarray(from, i)); for (let k = 0; k <= gap; k++, seen++, next = (next + 1) & 7) out.push(Uint8Array.of(0xFF, 0xD0 + next)); if (gap) wrong = true; from = i + 2; }
      i++; continue;
    }
    /* (another run of picture data: one colour after the other) */
    if (m === 0xDA) return mendScans(b);
    /* (an end with more of the picture after it is none) */
    if (m === 0xD9 && (seen >= Math.ceil(marks / every) - 1 || !moreAfter(b, i + 2, next))) break;
    wrong = true; out.push(b.subarray(from, i)); from = i + 2; i++;
  }
  if (!wrong) return null;
  out.push(b.subarray(from)); const all = new Uint8Array(out.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of out) { all.set(x, o); o += x.length; } return all;
}
/** The same for a JPEG in several runs (scans): a progressive one, or one that keeps its colours apart. PDFium gives a
 *  black picture for one with a wrong mark, or without its end. */
function mendScans(b: Uint8Array): Uint8Array | null {
  const u16 = (i: number) => (b[i] << 8) | b[i + 1], out: Uint8Array[] = [], mark = (m: number) => out.push(Uint8Array.of(0xFF, m));
  let i = 2, from = 0, wrong = false, ended = false, every = 0, scans = 0, w = 0, h = 0, hx = 1, hy = 1; const part = new Map<number, [number, number]>();
  const upTo = (to: number, next: number) => { if (to > from) out.push(b.subarray(from, to)); from = next; };
  /* a mark of another kind counts when what it names is whole: damage makes marks too */
  const real = (at: number) => { const m = b[at + 1], n = u16(at + 2), to = at + 2 + n; if (m === 0xD9) return true; if (!(m === 0xC4 || m === 0xDA || m === 0xDB || m === 0xDD || m >= 0xE0 && m <= 0xEF || m === 0xFE)) return false; if (n < 2 || to > b.length) return false; return m === 0xDA ? b[at + 4] >= 1 && b[at + 4] <= 4 && n === 6 + 2 * b[at + 4] : to === b.length || b[to] === 0xFF; };
  while (i + 1 < b.length) {
    if (b[i] !== 0xFF) { const to = b.indexOf(0xFF, i); if (!scans || to < 0) break; wrong = true; upTo(i, to); i = to; continue; }
    const m = b[i + 1]; if (m === 0xFF) { i++; continue; }
    if (m === 0xD9) { ended = true; break; }
    if (m === 0 || m === 1 || (m >= 0xD0 && m <= 0xD8)) { wrong = true; upTo(i, i + 2); i += 2; continue; }
    const to = i + 2 + u16(i + 2); if (to > b.length) { upTo(i, b.length); i = b.length; break; }
    if (m === 0xDD) every = u16(i + 4);
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      if (m > 0xC2) return null; h = u16(i + 5); w = u16(i + 7); if (!w || !h) return null;
      for (let k = 0; k < b[i + 9]; k++) { const s = b[i + 11 + k * 3]; part.set(b[i + 10 + k * 3], [s >> 4, s & 15]); hx = Math.max(hx, s >> 4); hy = Math.max(hy, s & 15); }
    }
    if (m !== 0xDA) { i = to; continue; }
    if (!w) return null; scans++;
    const n = b[i + 4], one = n === 1 ? part.get(b[i + 5]) : undefined, across = one ? Math.ceil(Math.ceil(w * one[0] / hx) / 8) : Math.ceil(w / 8 / hx), down = one ? Math.ceil(Math.ceil(h * one[1] / hy) / 8) : Math.ceil(h / 8 / hy);
    const need = every ? Math.ceil(across * down / every) - 1 : 0; let seen = 0, k = b.indexOf(0xFF, to);
    for (; k >= 0 && k + 1 < b.length; k = b.indexOf(0xFF, k)) {
      const x = b[k + 1]; if (x === 0) { k += 2; continue; } if (x === 0xFF) { k++; continue; }
      if (x >= 0xD0 && x <= 0xD7) {
        const gap = (x - 0xD0 - seen) & 7;
        if (!every || seen + gap >= need) { wrong = true; upTo(k, k + 2); }
        /* (a piece that was there already is left out) */
        else if (gap > 4) { wrong = true; from = k + 2; }
        else { upTo(k, k + 2); if (gap) wrong = true; for (let g = 0; g <= gap; g++, seen++) mark(0xD0 + (seen & 7)); }
        k += 2; continue;
      }
      if (real(k) && !(seen < need && moreAfter(b, k + 2, seen & 7))) break;
      wrong = true; upTo(k, k + 2); k += 2;
    }
    if (k < 0 || k + 1 >= b.length) k = b.length;
    if (seen < need) { wrong = true; upTo(k, k); for (; seen < need; seen++) mark(0xD0 + (seen & 7)); }
    i = k;
  }
  if (!scans) return null;
  if (!ended) { wrong = true; upTo(b.length, b.length); mark(0xD9); }
  if (!wrong) return null;
  upTo(b.length, b.length); const all = new Uint8Array(out.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of out) { all.set(x, o); o += x.length; } return all;
}
/** Whether the numbered marks go on from here, before any other picture begins. */
function moreAfter(b: Uint8Array, at: number, next: number): boolean {
  for (let i = at; i + 1 < b.length; i++) if (b[i] === 0xFF && b[i + 1] && b[i + 1] !== 0xFF) return b[i + 1] >= 0xD0 && b[i + 1] <= 0xD7 && ((b[i + 1] - 0xD0 - next) & 7) <= 1;
  return false;
}
