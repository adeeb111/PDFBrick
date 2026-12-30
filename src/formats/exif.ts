// Photo details from JPEG files (EXIF in the APP1 segment, TIFF layout): camera, lens, exposure, when and where it was
// taken. Read only; the photo is not changed.
import { readHeif } from './heif';

export interface Exif { [k: string]: string }

const TAGS: Record<number, string> = {
  0x010f: 'Camera make', 0x0110: 'Camera model', 0x0112: 'Orientation', 0x0131: 'Software', 0x0132: 'Changed',
  0x829a: 'Exposure', 0x829d: 'Aperture', 0x8827: 'ISO', 0x9003: 'Taken', 0x9011: 'Time offset',0x920a: 'Focal length', 0xa405: 'Focal length (35 mm)',
  0xa434: 'Lens', 0xa002: 'Width', 0xa003: 'Height', 0x9209: 'Flash',
};

/** Camera details from a TIFF-based file (most camera RAW files: CR2, NEF, ARW, DNG, ORF, PEF ...). */
export function readTiffExif(b: Uint8Array): Exif {
  const ii = b[0] === 0x49 && b[1] === 0x49, mm = b[0] === 0x4d && b[1] === 0x4d;
  if (!ii && !mm) return {};
  try { return tiff(b); } catch { return {}; }
}

export function readExif(b: Uint8Array): Exif {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('not a JPEG');
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    // fill bytes (extra 0xFF before a marker) are allowed by the JPEG standard
    if (b[i + 1] === 0xff) { i++; continue; }
    const mk = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (mk === 0xe1 && String.fromCharCode(...b.subarray(i + 4, i + 10)) === 'Exif\0\0') return tiff(b.subarray(i + 10, i + 2 + len));
    if (mk === 0xda) break;
    i += 2 + len;
  }
  return {};
}

function tiff(t: Uint8Array, gpsRoot = false): Exif {
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength), le = t[0] === 0x49;
  const u16 = (o: number) => v.getUint16(o, le), u32 = (o: number) => v.getUint32(o, le), i32 = (o: number) => v.getInt32(o, le);
  const out: Exif = {}, gps: Record<number, number[] | string> = {};
  const SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  const value = (type: number, count: number, at: number): number[] | string => {
    const sz = (SIZE[type] ?? 1) * count, o = sz > 4 ? u32(at) : at;
    if (o + sz > t.length) return [];
    if (type === 2) return new TextDecoder().decode(t.subarray(o, o + count)).replace(/\0.*$/, '').trim();
    const r: number[] = [];
    for (let k = 0; k < Math.min(count, 16); k++) {
      if (type === 3) r.push(u16(o + 2 * k));
      // 9 and 10 are signed (an exposure bias of -0.3, an altitude below sea level)
      else if (type === 4) r.push(u32(o + 4 * k));
      else if (type === 9) r.push(i32(o + 4 * k));
      else if (type === 5) { const d = u32(o + 8 * k + 4); r.push(d ? u32(o + 8 * k) / d : 0); }
      else if (type === 10) { const d = i32(o + 8 * k + 4); r.push(d ? i32(o + 8 * k) / d : 0); }
      else r.push(t[o + k]);
    }
    return r;
  };
  /* (each list is read once: one that points back at itself would be read for hours) */
  const read = new Set<number>();
  const ifd = (o: number, into: (tag: number, val: number[] | string) => void, depth = 0) => {
    if (o + 2 > t.length || depth > 3 || read.has(o) || read.size > 50) return;
    read.add(o);
    const n = u16(o);
    for (let k = 0; k < Math.min(n, 200); k++) {
      const e = o + 2 + 12 * k;
      if (e + 12 > t.length) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4), val = value(type, count, e + 8);
      if (tag === 0x8769) ifd(u32(e + 8), into, depth + 1);
      else if (tag === 0x8825) ifd(u32(e + 8), (tg, vv) => { gps[tg] = vv; }, depth + 1);
      /* (how cameras say Adobe RGB when they put no colour profile in: by a number, or by the mark R03) */
      else if (tag === 0xa005) ifd(u32(e + 8), (tg, vv) => { if (tg === 1 && String(vv).startsWith('R03')) out['Colour space'] = 'Adobe RGB'; }, depth + 1);
      else if (tag === 0xa001) { if (Array.isArray(val) && val[0] === 2) out['Colour space'] = 'Adobe RGB'; }
      else into(tag, val);
    }
  };
  // Canon CR3 keeps its GPS tags in a TIFF of their own (the CMT4 box): its first IFD is the GPS IFD
  if (gpsRoot) ifd(u32(4), (tg, vv) => { gps[tg] = vv; });
  else ifd(u32(4), (tag, val) => {
    const name = TAGS[tag];
    if (!name) return;
    const n = Array.isArray(val) ? val[0] : undefined;
    out[name] = tag === 0x829a && n ? exposure(n) : tag === 0x829d && n ? `f/${n.toFixed(1)}` : tag === 0x920a && n ? `${Math.round(n)} mm`
      : tag === 0x9209 && n !== undefined ? (n & 1 ? 'fired' : 'did not fire') : typeof val === 'string' ? val : String(n ?? '');
  });
  /* (90 minutes or 75 seconds are no place: the numbers are damaged) */
  const dms = (x: number[] | string | undefined) => (Array.isArray(x) && x.length >= 3 && x[0] >= 0 && x[1] >= 0 && x[1] <= 60 && x[2] >= 0 && x[2] <= 60 ? x[0] + x[1] / 60 + x[2] / 3600 : null);
  const lat = dms(gps[2]), lon = dms(gps[4]);
  /* (a place that does not say north or south, east or west, would be a guess: none is given) */
  if (lat !== null && lon !== null && lat <= 90 && lon <= 180 && /^[ns]/i.test(String(gps[1])) && /^[ew]/i.test(String(gps[3]))) out.Place = `${(/^s/i.test(String(gps[1])) ? -lat : lat).toFixed(6)}, ${(/^w/i.test(String(gps[3])) ? -lon : lon).toFixed(6)}`;
  if (Array.isArray(gps[6]) && gps[6].length) out.Altitude = `${Math.round(gps[5] && Array.isArray(gps[5]) && gps[5][0] === 1 ? -gps[6][0] : gps[6][0])} m`;
  // the GPS clock (UTC), for photos whose camera clock was never set
  if (Array.isArray(gps[7]) && gps[7].length >= 3 && typeof gps[29] === 'string' && /^\d{4}:\d{2}:\d{2}$/.test(gps[29])) out['GPS time'] = `${gps[29].replace(/:/g, '-')} ${gps[7].map(n => String(Math.floor(n)).padStart(2, '0')).join(':')} UTC`;
  const real = (d: RegExpExecArray | null) => !!d && +d[1] >= 1900 && +d[2] >= 1 && +d[2] <= 12 && +d[3] >= 1 && +d[3] <= new Date(Date.UTC(+d[1], +d[2], 0)).getUTCDate() && (d[4] === undefined || (+d[4] <= 23 && +d[5] <= 59 && +d[6] <= 59));
  const CLOCK = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?/;
  if (out['GPS time'] && !(/ \d\d:\d\d:\d\d UTC$/.test(out['GPS time']) && real(CLOCK.exec(out['GPS time'])))) delete out['GPS time'];
  // a camera whose clock was never set writes zeros or spaces: no date, so the GPS time is used where there is one
  // (and a garbage clock: day 32, February 30, 25:61:61)
  for (const k of ['Taken', 'Changed']) {
    if (out[k] === undefined) continue;
    const said = out[k].replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3').replace(/^(\d{4}-\d{2}-\d{2})T/, '$1 ');
    if (!real(CLOCK.exec(said))) delete out[k];
    else if (k === 'Taken') out[k] = said;
  }
  if (out.Orientation !== undefined && !(Number(out.Orientation) >= 1 && Number(out.Orientation) <= 8)) delete out.Orientation;
  if (out['Time offset'] !== undefined && !/^[+-]\d{2}:\d{2}$/.test(out['Time offset'])) delete out['Time offset'];
  return out;
}

/** An exposure time: short ones as the fraction cameras show (1/250 s), longer ones and those that are no simple
 *  fraction as a decimal (0.8 s, not 1/1 s). */
function exposure(n: number) {
  if (n >= 1) return `${+n.toFixed(2)} s`;
  const inv = 1 / n;
  return n < 0.3 || Math.abs(inv - Math.round(inv)) < inv * 0.01 ? `1/${Math.round(inv)} s` : `${+n.toFixed(2)} s`;
}

/** When a photo was taken, in milliseconds UTC, for putting photos from different places in order: the camera's time
 *  less its time zone when it says one, else the GPS time (UTC), else the camera's time as it is. */
export function takenUtc(e: Exif): number | undefined {
  const at = (s: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(s); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : undefined; };
  const local = e.Taken ? at(e.Taken) : undefined, off = /^([+-])(\d{2}):(\d{2})$/.exec(e['Time offset'] ?? '');
  if (local !== undefined && off) return local - (off[1] === '-' ? -1 : 1) * (+off[2] * 60 + +off[3]) * 60000;
  const gps = e['GPS time'] ? at(e['GPS time']) : undefined;
  return gps ?? local;
}

const isTiff = (b: Uint8Array, i: number) => (b[i] === 0x49 && b[i + 1] === 0x49 && b[i + 2] === 0x2a && b[i + 3] === 0) || (b[i] === 0x4d && b[i + 1] === 0x4d && b[i + 2] === 0 && b[i + 3] === 0x2a);
const find = (b: Uint8Array, word: string, from = 0, to = b.length) => {
  const w = [...word].map(c => c.charCodeAt(0));
  outer: for (let i = from; i <= Math.min(to, b.length) - w.length; i++) { for (let k = 0; k < w.length; k++) if (b[i + k] !== w[k]) continue outer; return i; }
  return -1;
};

/** Camera details from any photo: JPEG, TIFF-based RAW (CR2, NEF, ARW, DNG…), Canon CR3, HEIC/HEIF, AVIF, WebP and PNG. Of
 *  the others it reads only the first few megabytes (where cameras put them). Empty when the photo has none. */
export function readPhotoExif(b: Uint8Array): Exif {
  const safe = (f: () => Exif) => { try { return f(); } catch { return {}; } };
  if (b[0] === 0xff && b[1] === 0xd8) return safe(() => readExif(b));
  // (Olympus and Panasonic RAW are TIFF with a mark of their own)
  if (isTiff(b, 0) || (b[0] === 0x49 && b[1] === 0x49 && (b[2] === 0x52 || b[2] === 0x55)) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x4f)) return readTiffExif(b);
  // PNG: chunk by chunk (length, type, data, check), so text that happens to say eXIf is never taken for the chunk,
  // and an eXIf chunk anywhere in the file is found without reading the picture
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let at = 8; at + 12 <= b.length;) {
      const len = v.getUint32(at), type = String.fromCharCode(b[at + 4], b[at + 5], b[at + 6], b[at + 7]);
      if (at + 12 + len > b.length) break;                                   /* a cut-short file: stop here */
      if (type === 'eXIf') { const d = b.subarray(at + 8, at + 8 + len); return isTiff(d, 0) ? safe(() => tiff(d)) : {}; }
      if (type === 'IEND') break;
      at += 12 + len;
    }
    return {};
  }
  // HEIC, HEIF and AVIF say where their block is (some phones put it at the end of the file)
  const inHeif = readHeif(b)?.exif; if (inHeif && isTiff(inHeif, 0)) return readTiffExif(inHeif);
  // WebP: a chunk of its own, with or without the mark JPEG puts before the block
  if (find(b, 'RIFF', 0, 4) === 0 && find(b, 'WEBP', 8, 12) === 8) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let at = 12; at + 16 <= b.length;) { const n = v.getUint32(at + 4, true); if (find(b, 'EXIF', at, at + 4) === at) return readTiffExif(b.subarray(at + (find(b, 'Exif\0\0', at + 8, at + 14) === at + 8 ? 14 : 8), at + 8 + n)); at += 8 + n + (n & 1); }
    return {};
  }
  const head = b.subarray(0, Math.min(b.length, 4 * 1024 * 1024));
  // Canon CR3: CMT1 holds the camera details, CMT4 the GPS
  const c1 = find(head, 'CMT1', 0, 65536);
  if (c1 >= 0 && isTiff(head, c1 + 4)) {
    const out = safe(() => tiff(head.subarray(c1 + 4)));
    const c4 = find(head, 'CMT4', c1, 262144);
    if (c4 >= 0 && isTiff(head, c4 + 4)) Object.assign(out, safe(() => tiff(head.subarray(c4 + 4), true)));
    const c2 = find(head, 'CMT2', c1, 262144);
    if (c2 >= 0 && isTiff(head, c2 + 4)) { const e = safe(() => tiff(head.subarray(c2 + 4))); for (const k in e) out[k] ??= e[k]; }
    return out;
  }
  // others: the EXIF block, wherever it is
  for (let at = find(head, 'Exif\0\0'); at >= 0; at = find(head, 'Exif\0\0', at + 6)) if (isTiff(head, at + 6)) return safe(() => tiff(head.subarray(at + 6)));
  return {};
}
