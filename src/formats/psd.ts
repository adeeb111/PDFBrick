// Photoshop (.psd, .psb): the flattened picture Photoshop keeps at the end of the file (when "Maximize compatibility"
// was on, which is the default), and the names of the layers. Layers themselves are not drawn one by one.
// 8 and 16 bits per channel; RGB, greyscale and CMYK. Read only.
import { t } from '../i18n/say';
import { MAX_PIXELS, type Pixels } from './pixels';

export interface Psd { w: number; h: number; mode: string; depth: number; layers: string[]; /** its colour profile */ icc?: Uint8Array; rgba: Uint8ClampedArray | null; /** the same row by row, when asked for that way */ rows?: Pixels['rows']; why: string }
const MODES: Record<number, string> = { 0: 'Bitmap', 1: 'Greyscale', 2: 'Indexed', 3: 'RGB', 4: 'CMYK', 7: 'Multichannel', 8: 'Duotone', 9: 'Lab' };

/** `picture` false: only what it says about itself, and why its picture could not be shown; 'rows': the picture row by
 *  row (`rows`), without all of it in memory twice. */
export function readPsd(b: Uint8Array, picture: boolean | 'rows' = true): Psd {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 26 || String.fromCharCode(b[0], b[1], b[2], b[3]) !== '8BPS') throw new Error(t('not a Photoshop file'));
  const ver = d.getUint16(4), big = ver === 2;
  if (ver !== 1 && ver !== 2) throw new Error(t('a Photoshop version this does not read'));
  const ch = d.getUint16(12), h = d.getUint32(14), w = d.getUint32(18), depth = d.getUint16(22), mode = d.getUint16(24);
  let at = 26;
  const u32 = () => { const v = d.getUint32(at); at += 4; return v; };
  const len = () => (big ? (at += 8, Number(d.getBigUint64(at - 8))) : u32());
  at += 4 + d.getUint32(at);                                   /* colour mode data */
  const resEnd = at + 4 + d.getUint32(at); let icc: Uint8Array | undefined;
  /* image resources: each a signature, a number, a name and its data, at even places */
  for (let k = at + 4; k + 12 <= resEnd && resEnd <= b.length;) { const name = (b[k + 6] + 2) & ~1, n = d.getUint32(k + 6 + name), from = k + 10 + name; if (d.getUint16(k + 4) === 1039) icc = b.slice(from, from + n); k = from + n + (n & 1); }
  at = resEnd;
  // layers and masks: the layer names
  const lmEnd = (() => { const n = len(); return at + n; })();
  const layers: string[] = [];
  try {
    if (lmEnd > at) {
      const liLen = len(), liEnd = at + liLen;
      if (liLen > 0) {
        const count = Math.abs(d.getInt16(at)); at += 2;
        for (let i = 0; i < Math.min(count, 20_000) && at < liEnd; i++) {
          at += 16; const nch = d.getUint16(at); at += 2 + nch * (big ? 10 : 6);
          at += 4 + 4 + 4;                                     /* blend signature, key, opacity/clipping/flags/filler */
          const extra = d.getUint32(at); at += 4; const exEnd = at + extra;
          at += 4 + d.getUint32(at);                           /* layer mask */
          at += 4 + d.getUint32(at);                           /* blending ranges */
          const nl = b[at]; let name = new TextDecoder('latin1').decode(b.subarray(at + 1, at + 1 + nl));
          // a Unicode name ("luni") in the additional data wins over the short one
          let k = at + ((nl + 1 + 3) & ~3);
          while (k + 12 <= exEnd) {
            const key = String.fromCharCode(b[k + 4], b[k + 5], b[k + 6], b[k + 7]), L = d.getUint32(k + 8);
            if (key === 'luni' && L >= 4) { const n = d.getUint32(k + 12); let s = ''; for (let j = 0; j < n && k + 16 + j * 2 + 1 < exEnd; j++) s += String.fromCharCode(d.getUint16(k + 16 + j * 2)); name = s || name; }
            k += 12 + L + (L & 1);
          }
          layers.push(name.replace(/\0+$/, '') || t('Layer {n}', { n: i + 1 }));
          at = exEnd;
        }
      }
    }
  } catch { /* names are a nicety: the picture is still read */ }
  at = lmEnd;
  const info = { w, h, mode: MODES[mode] ?? `mode ${mode}`, depth, icc, layers: layers.reverse() };   /* top layer first */
  if (w * h > MAX_PIXELS) return { ...info, rgba: null, why: t('The picture is too big to show here ({w} × {h}).', { w, h }) };
  if (![8, 16].includes(depth) || ![1, 3, 4].includes(mode)) return { ...info, rgba: null, why: t('{mode} at {depth} bits is not shown here; the layer names are listed.', { mode: info.mode, depth }) };
  const comp = at + 2 <= b.length ? d.getUint16(at) : 0; at += 2;
  if (comp > 1) return { ...info, rgba: null, why: t('The picture is stored in a compressed form this does not read; the layer names are listed.') };
  if (!picture) return { ...info, rgba: null, why: '' };
  const bpc = depth / 8, plane = w * h, chans: Uint8Array[] = [];
  const use = Math.min(ch, mode === 3 ? 3 : mode === 4 ? 4 : 1);
  // fewer channels than the colour mode needs (RGB with two): the picture cannot be put together
  if (use < (mode === 3 ? 3 : mode === 4 ? 4 : 1)) throw new Error(t('the picture data is damaged'));
  if (comp === 0) {
    // a file cut short inside the picture is damage, not black rows
    if (at + use * plane * bpc > b.length) throw new Error(t('the file is cut short inside its picture'));
    for (let c = 0; c < use; c++) { const p = new Uint8Array(plane); for (let i = 0; i < plane; i++) p[i] = b[at + (c * plane + i) * bpc]; chans.push(p); }
  } else {
    // PackBits, one line at a time, with a table of each line's packed length first
    const counts: number[] = [], rows = h * ch;
    for (let i = 0; i < rows; i++) { counts.push(big ? d.getUint32(at) : d.getUint16(at)); at += big ? 4 : 2; }
    for (let c = 0; c < use; c++) {
      const p = new Uint8Array(plane * bpc);
      for (let y = 0; y < h; y++) {
        let o = (y * w) * bpc; const end = at + counts[c * h + y];
        if (end > b.length) throw new Error(t('the file is cut short inside its picture'));
        while (at < end) { const n = (b[at] << 24) >> 24; at++;
          if (o + (n >= 0 ? n + 1 : 1 - n) > (y + 1) * w * bpc) throw new Error(t('the picture data is damaged'));
          // a run must take its bytes from its own line's packed length, never from the next line's
          if (n !== -128 && at + (n >= 0 ? n + 1 : 1) > end) throw new Error(t('the picture data is damaged'));
          if (n >= 0) { p.set(b.subarray(at, at + n + 1), o); o += n + 1; at += n + 1; }
          else if (n !== -128) { p.fill(b[at], o, o + 1 - n); o += 1 - n; at++; } }
        // a line that unpacks short is damage too, not black pixels
        if (o !== (y + 1) * w * bpc) throw new Error(t('the picture data is damaged'));
      }
      chans.push(bpc === 1 ? p : p.filter((_, i) => i % 2 === 0));
    }
  }
  const give = (rgba: Uint8ClampedArray, from: number, to: number) => { for (let i = from, o = 0; i < to; i++, o += 4) {
    let r: number, g: number, bl: number;
    if (mode === 1) r = g = bl = chans[0][i];
    else if (mode === 3) { r = chans[0][i]; g = chans[1][i]; bl = chans[2][i]; }
    // Photoshop keeps CMYK inverted (255 is no ink): each colour times the black plate gives the screen colour
    else { r = chans[0][i] * chans[3][i] / 255; g = chans[1][i] * chans[3][i] / 255; bl = chans[2][i] * chans[3][i] / 255; }
    rgba[o] = r; rgba[o + 1] = g; rgba[o + 2] = bl;
    rgba[o + 3] = 255;   /* an extra channel can be a saved selection rather than transparency, so the picture stays solid */
  } };
  if (picture === 'rows') return { ...info, rgba: null, why: '', rows: to => { const row = new Uint8ClampedArray(w * 4); for (let y = 0; y < h; y++) { give(row, y * w, (y + 1) * w); to(y, row); } } };
  const rgba = new Uint8ClampedArray(plane * 4); give(rgba, 0, plane);
  return { ...info, rgba, why: '' };
}
