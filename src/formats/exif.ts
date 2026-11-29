// Photo details from JPEG files (EXIF in the APP1 segment, TIFF layout): camera, lens, exposure, when and where it was
// taken. Read only; the photo is not changed.

export interface Exif { [k: string]: string }

const TAGS: Record<number, string> = {
  0x010f: 'Camera make', 0x0110: 'Camera model', 0x0112: 'Orientation', 0x0131: 'Software', 0x0132: 'Changed',
  0x829a: 'Exposure', 0x829d: 'Aperture', 0x8827: 'ISO', 0x9003: 'Taken', 0x920a: 'Focal length', 0xa405: 'Focal length (35 mm)',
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
    const mk = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (mk === 0xe1 && String.fromCharCode(...b.subarray(i + 4, i + 10)) === 'Exif\0\0') return tiff(b.subarray(i + 10, i + 2 + len));
    if (mk === 0xda) break;
    i += 2 + len;
  }
  return {};
}

function tiff(t: Uint8Array): Exif {
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength), le = t[0] === 0x49;
  const u16 = (o: number) => v.getUint16(o, le), u32 = (o: number) => v.getUint32(o, le);
  const out: Exif = {}, gps: Record<number, number[] | string> = {};
  const SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  const value = (type: number, count: number, at: number): number[] | string => {
    const sz = (SIZE[type] ?? 1) * count, o = sz > 4 ? u32(at) : at;
    if (o + sz > t.length) return [];
    if (type === 2) return new TextDecoder().decode(t.subarray(o, o + count)).replace(/\0.*$/, '').trim();
    const r: number[] = [];
    for (let k = 0; k < Math.min(count, 16); k++) {
      if (type === 3) r.push(u16(o + 2 * k));
      else if (type === 4 || type === 9) r.push(u32(o + 4 * k));
      else if (type === 5 || type === 10) { const d = u32(o + 8 * k + 4); r.push(d ? u32(o + 8 * k) / d : 0); }
      else r.push(t[o + k]);
    }
    return r;
  };
  const ifd = (o: number, into: (tag: number, val: number[] | string) => void, depth = 0) => {
    if (o + 2 > t.length || depth > 3) return;
    const n = u16(o);
    for (let k = 0; k < Math.min(n, 200); k++) {
      const e = o + 2 + 12 * k;
      if (e + 12 > t.length) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4), val = value(type, count, e + 8);
      if (tag === 0x8769) ifd(u32(e + 8), into, depth + 1);
      else if (tag === 0x8825) ifd(u32(e + 8), (tg, vv) => { gps[tg] = vv; }, depth + 1);
      else into(tag, val);
    }
  };
  ifd(u32(4), (tag, val) => {
    const name = TAGS[tag];
    if (!name) return;
    const n = Array.isArray(val) ? val[0] : undefined;
    out[name] = tag === 0x829a && n ? (n < 1 ? `1/${Math.round(1 / n)} s` : `${n} s`) : tag === 0x829d && n ? `f/${n.toFixed(1)}` : tag === 0x920a && n ? `${Math.round(n)} mm`
      : tag === 0x9209 && n !== undefined ? (n & 1 ? 'fired' : 'did not fire') : typeof val === 'string' ? val : String(n ?? '');
  });
  const dms = (x: number[] | string | undefined) => (Array.isArray(x) && x.length >= 3 ? x[0] + x[1] / 60 + x[2] / 3600 : null);
  const lat = dms(gps[2]), lon = dms(gps[4]);
  if (lat !== null && lon !== null) out.Place = `${(gps[1] === 'S' ? -lat : lat).toFixed(6)}, ${(gps[3] === 'W' ? -lon : lon).toFixed(6)}`;
  if (Array.isArray(gps[6]) && gps[6].length) out.Altitude = `${Math.round(gps[6][0])} m`;
  if (out.Taken) out.Taken = out.Taken.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
  return out;
}
