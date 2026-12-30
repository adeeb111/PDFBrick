// DICOM (medical images): the header read into named fields, and an uncompressed picture (8 or 16 bit, grey or
// colour) turned into pixels with its window (brightness and contrast). Compressed pictures (JPEG, JPEG 2000, RLE)
// are not decoded: the fields are still shown. For looking at, not for diagnosis.
import { t } from '../i18n/i18n';

export interface DicomTag { tag: string; name: string; vr: string; value: string; patient: boolean }
export interface DicomImage { w: number; h: number; frames: number; spp: number; bits: number; signed: boolean; data: Uint8Array | Int16Array | Uint16Array;
  slope: number; intercept: number; center: number; width: number; mono1: boolean; planar: boolean;
  /** its colours are written as brightness and two differences (YBR) */ ybr?: boolean; /** its values name colours of this list: red, green and blue of each, the first for the value `first` */ palette?: { first: number; rgb: Uint8Array } }
export interface Dicom { tags: DicomTag[]; image: DicomImage | null; why: string; /** set when the file ends part-way: what is missing */ cut?: string }

// the fields people look for; anything else is listed by its number
const NAMES: Record<string, string> = {
  '00020010': 'Transfer syntax', '00080016': 'SOP class', '00080020': 'Study date', '00080030': 'Study time', '00080060': 'Modality', '00080070': 'Manufacturer',
  '00080080': 'Institution', '00080090': 'Referring physician', '00081030': 'Study description', '0008103E': 'Series description', '00081090': 'Model',
  '00100010': 'Patient name', '00100020': 'Patient ID', '00100030': 'Patient birth date', '00100040': 'Patient sex', '00101010': 'Patient age', '00101020': 'Patient size', '00101030': 'Patient weight',
  '00180050': 'Slice thickness', '00180015': 'Body part', '00181030': 'Protocol', '0020000D': 'Study UID', '0020000E': 'Series UID', '00200011': 'Series number', '00200013': 'Instance number',
  '00200032': 'Image position', '00200037': 'Image orientation', '00280002': 'Samples per pixel', '00280004': 'Photometric interpretation', '00280006': 'Planar configuration', '00280008': 'Number of frames',
  '00280010': 'Rows', '00280011': 'Columns', '00280030': 'Pixel spacing', '00280100': 'Bits allocated', '00280101': 'Bits stored', '00280103': 'Pixel representation',
  '00281050': 'Window center', '00281051': 'Window width', '00281052': 'Rescale intercept', '00281053': 'Rescale slope', '00080018': 'SOP instance UID',
};
const SYNTAX: Record<string, string> = { '1.2.840.10008.1.2': 'Implicit VR little endian', '1.2.840.10008.1.2.1': 'Explicit VR little endian', '1.2.840.10008.1.2.2': 'Explicit VR big endian',
  '1.2.840.10008.1.2.4.50': 'JPEG baseline', '1.2.840.10008.1.2.4.70': 'JPEG lossless', '1.2.840.10008.1.2.4.90': 'JPEG 2000 lossless', '1.2.840.10008.1.2.4.91': 'JPEG 2000', '1.2.840.10008.1.2.5': 'RLE' };
/** Group 0010 is the patient; these others name people or places that can identify them too. */
const PERSONAL = new Set(['00080080', '00080090', '00080081', '00081040', '00081048', '00081050', '00081070', '00321032', '00380010', '00102160', '00101040']);
const LONG = new Set(['OB', 'OW', 'OF', 'OD', 'OL', 'SQ', 'UC', 'UR', 'UT', 'UN', 'OV', 'SV', 'UV']);
// implicit VR files carry no types: the ones needed to read values right
const IMPLICIT: Record<string, string> = { '00280010': 'US', '00280011': 'US', '00280002': 'US', '00280100': 'US', '00280101': 'US', '00280102': 'US', '00280103': 'US', '00280006': 'US', '7FE00010': 'OW' };

export function readDicom(b: Uint8Array): Dicom {
  if (b.length < 132 || String.fromCharCode(...b.subarray(128, 132)) !== 'DICM') throw new Error(t('not a DICOM file (no DICM marker)'));
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), tags: DicomTag[] = [], raw = new Map<string, { vr: string; off: number; len: number; le: boolean }>();
  let cut: string | undefined;
  let at = 132, explicit = true, le = true, syntax = '';
  // the text's character set: Latin-1 unless the file names UTF-8 (Specific character set ISO_IR 192)
  let charset = 'latin1';
  const txt = (o: number, n: number) => new TextDecoder(charset).decode(b.subarray(o, o + n)).replace(/[\0 ]+$/, '');
  while (at + 8 <= b.length) {
    // the file meta (group 0002) is always explicit little endian; after it, the transfer syntax decides
    const g0 = dv.getUint16(at, true);
    if (g0 !== 2 && syntax) { explicit = syntax !== '1.2.840.10008.1.2'; le = syntax !== '1.2.840.10008.1.2.2'; }
    const g = dv.getUint16(at, le), e = dv.getUint16(at + 2, le), key = (g.toString(16).padStart(4, '0') + e.toString(16).padStart(4, '0')).toUpperCase();
    let vr = '', len = 0, off = 0, guess = false;
    if (g === 0xFFFE) { at += 8; continue; }                       /* item markers inside sequences */
    const vr2 = String.fromCharCode(b[at + 4], b[at + 5]);
    if (explicit && /^[A-Z]{2}$/.test(vr2)) {
      vr = vr2;
      if (LONG.has(vr)) {
        if (at + 12 > b.length) { cut = t('the file ends part-way through field ({field}); it and any fields after it are missing', { field: `${key.slice(0, 4)},${key.slice(4)}` }); break; }
        len = dv.getUint32(at + 8, le); off = at + 12;
      } else { len = dv.getUint16(at + 6, le); off = at + 8; }
    } else {
      // implicit VR (the default syntax) names no types: a group length is a number, the rest are shown as text when
      // they read as text (names, dates, modality), as a byte count when not
      vr = IMPLICIT[key] ?? (e === 0 ? 'UL' : 'UN'); guess = !(key in IMPLICIT) && e !== 0;
      len = dv.getUint32(at + 4, le); off = at + 8;
    }
    if (len === 0xFFFFFFFF) {
      // undefined length: a sequence (skipped to its end) or encapsulated (compressed) pixel data
      if (key === '7FE00010') { raw.set(key, { vr, off, len: b.length - off, le }); break; }
      // (walked item by item, so a sequence inside it ends at its own end marker, not this one's)
      const k = skipSequence(off, 0);
      if (k < 0) { cut = t('the file ends inside a sequence of fields; the fields after it are missing'); break; }
      at = k; continue;
    }
    if (off + len > b.length) { cut = t('the file ends part-way through field ({field}); it and any fields after it are missing', { field: `${key.slice(0, 4)},${key.slice(4)}` }); break; }
    raw.set(key, { vr, off, len, le });
    if (key === '00020010') syntax = txt(off, len);
    if (key === '00080005' && /ISO_IR 192/.test(txt(off, len))) charset = 'utf-8';
    if (tags.length >= 100_000) throw new Error(t('it holds more than 100,000 fields: damaged or not a real scan'));
    if (key !== '7FE00010' && vr !== 'SQ' && !(g & 1)) tags.push({ tag: `(${key.slice(0, 4)},${key.slice(4)})`, name: NAMES[key] ?? '', vr, value: guess ? asText(off, len) : show(vr, off, len, le), patient: g === 0x0010 || PERSONAL.has(key) });
    at = off + len;
  }
  /** Where an undefined-length sequence starting at `k` ends (after its end marker), or -1 when the file ends first. */
  function skipSequence(k: number, depth: number): number {
    if (depth > 40) return -1;
    while (k + 8 <= b.length) {
      const g = dv.getUint16(k, le), e = dv.getUint16(k + 2, le);
      if (g === 0xFFFE) {
        if (e === 0xE0DD) return k + 8;
        const L = dv.getUint32(k + 4, le);
        /* an item of known length is passed whole; one of undefined length is walked, up to its own end marker */
        k += 8 + (e === 0xE000 && L !== 0xFFFFFFFF ? L : 0);
        continue;
      }
      const v2 = String.fromCharCode(b[k + 4], b[k + 5]);
      let L: number, o: number;
      if (explicit && /^[A-Z]{2}$/.test(v2)) {
        if (LONG.has(v2)) { if (k + 12 > b.length) return -1; L = dv.getUint32(k + 8, le); o = k + 12; } else { L = dv.getUint16(k + 6, le); o = k + 8; }
      } else { L = dv.getUint32(k + 4, le); o = k + 8; }
      if (L === 0xFFFFFFFF) { k = skipSequence(o, depth + 1); if (k < 0) return -1; } else k = o + L;
    }
    return -1;
  }
  function show(vr: string, o: number, n: number, l: boolean): string {
    const d = new DataView(b.buffer, b.byteOffset + o, n);
    if (vr === 'US') return Array.from({ length: n / 2 }, (_, i) => d.getUint16(i * 2, l)).join('\\');
    if (vr === 'SS') return Array.from({ length: n / 2 }, (_, i) => d.getInt16(i * 2, l)).join('\\');
    if (vr === 'UL') return Array.from({ length: n / 4 }, (_, i) => d.getUint32(i * 4, l)).join('\\');
    if (vr === 'SL') return Array.from({ length: n / 4 }, (_, i) => d.getInt32(i * 4, l)).join('\\');
    if (vr === 'FL') return Array.from({ length: n / 4 }, (_, i) => +d.getFloat32(i * 4, l).toPrecision(6)).join('\\');
    if (vr === 'FD') return Array.from({ length: n / 8 }, (_, i) => +d.getFloat64(i * 8, l).toPrecision(8)).join('\\');
    if (/^(O[BWFDLV]|UN)$/.test(vr)) return `${n} bytes`;
    const s = txt(o, Math.min(n, 512));
    return /[\x00-\x08\x0E-\x1F]/.test(s) ? `${n} bytes` : s + (n > 512 ? '…' : '');
  }
  function asText(o: number, n: number): string {
    const s = txt(o, Math.min(n, 512));
    return /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFD]/.test(s) ? `${n} bytes` : s + (n > 512 ? '…' : '');
  }
  const get = (k: string) => tags.find(t => t.tag === `(${k.slice(0, 4)},${k.slice(4)})`)?.value ?? '';
  const n = (k: string, d = 0) => { const v = parseFloat(get(k).split('\\')[0]); return Number.isFinite(v) ? v : d; };
  /** The list of colours of a PALETTE COLOR picture: for each of the three how many, for which value the first is, and
   *  how many bits; the brighter byte of each is used. */
  function colours(): DicomImage['palette'] {
    const lists = ['1', '2', '3'].map(c => {
      const d = raw.get(`0028110${c}`), l = raw.get(`0028120${c}`); if (!d || !l || d.len < 6) return null;
      const count = dv.getUint16(d.off, d.le) || 65536, first = n('00280103') === 1 ? dv.getInt16(d.off + 2, d.le) : dv.getUint16(d.off + 2, d.le), bits = dv.getUint16(d.off + 4, d.le);
      /* (8 bits: one byte each, or, as many write it, each in two) */
      const two = l.len >= count * 2; if (!two && (bits !== 8 || l.len < count)) return null;
      return { first, of: Uint8Array.from({ length: count }, (_, i) => (two ? dv.getUint16(l.off + i * 2, l.le) >> (bits === 8 ? 0 : 8) : b[l.off + i])) };
    });
    const [r, g, c] = lists; if (!r || !g || !c || r.of.length !== g.of.length || r.of.length !== c.of.length) return undefined;
    const rgb = new Uint8Array(r.of.length * 3); for (let i = 0; i < r.of.length; i++) rgb.set([r.of[i], g.of[i], c.of[i]], i * 3);
    return { first: r.first, rgb };
  }
  const syn = tags.find(t => t.tag === '(0002,0010)'); if (syn) syn.value = `${SYNTAX[syn.value] ?? syn.value}`;
  const px = raw.get('7FE00010');
  let image: DicomImage | null = null, why = '';
  if (!px) why = t('There is no picture in this file.');
  else if (syntax && !/^1\.2\.840\.10008\.1\.2(\.1|\.2)?$/.test(syntax)) why = t('The picture is compressed ({how}); only its fields are shown.', { how: SYNTAX[syntax] ?? syntax });
  else {
    const w = n('00280011'), h = n('00280010'), bits = n('00280100', 16), spp = n('00280002', 1), frames = Math.max(1, n('00280008', 1));
    const need = w * h * spp * (bits / 8);
    /* (colours in another order or fewer of them than pixels, and a list of colours that is not there, would show as wrong ones) */
    const kind = get('00280004').trim(), palette = kind === 'PALETTE COLOR' ? colours() : undefined;
    const known = spp === 1 ? kind !== 'PALETTE COLOR' || !!palette : spp === 3 && (!kind || kind === 'RGB' || (kind === 'YBR_FULL' && bits === 8));
    if (!w || !h || ![8, 16].includes(bits) || px.len < need || !known) why = t('The picture is in a form this does not read.');
    else {
      const signed = n('00280103') === 1, slice = b.slice(px.off, px.off + Math.min(px.len, need * frames));
      let data: Uint8Array | Int16Array | Uint16Array = slice;
      if (bits === 16) {
        const c = slice.length >> 1, d2 = new DataView(slice.buffer); const arr = signed ? new Int16Array(c) : new Uint16Array(c);
        // a value can use fewer bits than the 16 it is kept in (12 for CT, up to High Bit): only those bits are read,
        // and a signed value takes its sign from the top one of them
        const stored = n('00280101', 16), shift = Math.max(0, n('00280102', stored - 1) + 1 - stored);
        if (stored > 0 && stored < 16) {
          const mask = (1 << stored) - 1, top = 1 << (stored - 1);
          for (let i = 0; i < c; i++) { const v = (d2.getUint16(i * 2, px.le) >> shift) & mask; arr[i] = signed && v & top ? v - (1 << stored) : v; }
        } else for (let i = 0; i < c; i++) arr[i] = signed ? d2.getInt16(i * 2, px.le) : d2.getUint16(i * 2, px.le);
        data = arr;
      }
      let center = n('00281050', NaN), width = n('00281051', NaN);
      const slope = n('00281053', 1) || 1, intercept = n('00281052', 0);
      if (!Number.isFinite(center) || !Number.isFinite(width) || width <= 0) {
        // no window in the file: the first frame's own range
        let lo = Infinity, hi = -Infinity; for (let i = 0; i < w * h * spp; i++) { const v = data[i] * slope + intercept; if (v < lo) lo = v; if (v > hi) hi = v; }
        center = (lo + hi) / 2; width = Math.max(1, hi - lo);
      }
      image = { w, h, frames: Math.max(1, Math.min(frames, Math.floor(data.length / (w * h * spp)))), spp, bits, signed, data, slope, intercept, center, width,
        mono1: get('00280004').trim() === 'MONOCHROME1', planar: n('00280006') === 1, ...(kind === 'YBR_FULL' && spp === 3 ? { ybr: true } : {}), ...(palette ? { palette } : {}) };
    }
  }
  return { tags, image, why, cut };
}

/** One frame as RGBA pixels, through the window (center and width in the image's own units, as radiology uses them). */
export function dicomPixels(im: DicomImage, frame = 0, center = im.center, width = im.width): Uint8ClampedArray {
  const { w, h, spp } = im, out = new Uint8ClampedArray(w * h * 4), base = frame * w * h * spp;
  const lo = center - width / 2, k = 255 / Math.max(1e-9, width);
  for (let i = 0; i < w * h; i++) {
    if (spp >= 3) {
      // 8-bit colour is shown as it is; deeper colour goes through the scale and window as grey does (instead of
      // turning white)
      for (let c = 0; c < 3; c++) { const raw = im.data[base + (im.planar ? c * w * h + i : i * spp + c)]; out[i * 4 + c] = im.bits <= 8 ? raw : (raw * im.slope + im.intercept - lo) * k; }
      if (im.ybr) { const j = im.planar ? [0, 1, 2].map(c => im.data[base + c * w * h + i]) : [0, 1, 2].map(c => im.data[base + i * spp + c]), [y, cb, cr] = [j[0], j[1] - 128, j[2] - 128]; out[i * 4] = y + 1.402 * cr; out[i * 4 + 1] = y - 0.344136 * cb - 0.714136 * cr; out[i * 4 + 2] = y + 1.772 * cb; }
    } else if (im.palette) {
      /* (a value before the first colour or after the last has that one) */
      const { first, rgb } = im.palette, at = 3 * Math.max(0, Math.min(rgb.length / 3 - 1, im.data[base + i] - first));
      out[i * 4] = rgb[at]; out[i * 4 + 1] = rgb[at + 1]; out[i * 4 + 2] = rgb[at + 2];
    } else {
      let v = (im.data[base + i] * im.slope + im.intercept - lo) * k;
      if (im.mono1) v = 255 - v;
      out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v;
    }
    out[i * 4 + 3] = 255;
  }
  return out;
}
