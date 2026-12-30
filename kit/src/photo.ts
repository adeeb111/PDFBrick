// Photos: what one says about itself, and any of them as a picture that can be shown: the right way up, in screen
// colours, as small as asked for. By what is in the file, never by its ending; the file is only read. One decoder for
// each kind, loaded when such a photo comes: libheif for HEIC (a file of its own), PDFium, which is here already, for
// JPEG, the browsers' own decoders for WebP and AVIF; PNG, GIF, TIFF and Photoshop are read by the app's own code.
import { photoHead, photoKind, PHOTO_LABELS, webpParts, type PhotoHead, type PhotoKind } from '../../src/formats/photo-kind';
import { MAX_PIXELS, show, type Pixels } from '../../src/formats/pixels';
import { adobeRgb, fromIcc, fromNclx, type Colours } from '../../src/formats/colour';
import { readPhotoExif, type Exif } from '../../src/formats/exif';
import { iccTorn, mendJpeg, turnsSideways } from '../../src/formats/photo-meta';
import { Refused, type Ops } from './types';

const KINDS = 'JPEG, PNG, WebP, GIF, HEIC, AVIF, TIFF, Photoshop and camera RAW';
const turnOf = (e: Exif) => { const o = Number(e.Orientation); return o >= 1 && o <= 8 ? Math.round(o) : 0; };
function look(bytes: Uint8Array): { kind: PhotoKind; head: PhotoHead; exif: Exif } {
  const kind = photoKind(bytes); if (!kind) throw new Refused('unsupported', `It is not a photo that can be read here (${KINDS}).`);
  /* (a file cut off inside its header still says what it is) */
  let head: PhotoHead = { w: 0, h: 0 }; try { head = photoHead(bytes, kind); } catch { /* no size, then */ }
  return { kind, head, exif: kind === 'gif' || kind === 'psd' ? {} : readPhotoExif(bytes) };
}
/** A RAW file's preview says itself how it is turned, or the RAW file does. */
const turn = (kind: PhotoKind, head: PhotoHead, exif: Exif) => (kind === 'raw' && head.jpeg ? turnOf(readPhotoExif(head.jpeg)) : 0) || turnOf(exif) || 1;

/** A photo's size, the right way up. */
export function sizeOf(bytes: Uint8Array): { w: number; h: number } { const { kind, head, exif } = look(bytes), side = kind !== 'heic' && kind !== 'avif' && turnsSideways(turn(kind, head, exif)); return { w: side ? head.h : head.w, h: side ? head.w : head.h }; }
export async function photoInfo({ bytes }: Ops['photoInfo']['in']): Promise<Ops['photoInfo']['out']> {
  const { kind, head, exif } = look(bytes), warnings: string[] = [], details: Record<string, string> = { ...exif }, heic = kind === 'heic' || kind === 'avif';
  /* (HEIC and AVIF are turned by the file's own words, not the camera's; the header's size is as shown already) */
  const o = heic ? head.heif?.turn ?? 1 : turn(kind, head, exif), side = !heic && turnsSideways(o), at = /^(-?[\d.]+), (-?[\d.]+)$/.exec(exif.Place ?? '');
  if (kind === 'psd') try { const p = (await import('../../src/formats/psd')).readPsd(bytes, false); Object.assign(details, { Colour: p.mode, Depth: String(p.depth), Layers: p.layers.join('\n') }); if (p.why && head.w * head.h <= MAX_PIXELS) warnings.push(p.why); } catch { warnings.push(CUT); }
  if (kind === 'raw' && !head.jpeg) warnings.push('There is no preview picture in this RAW photo.');
  if (!head.w || !head.h) { if (kind !== 'raw') warnings.push('Its size cannot be read: it may be damaged.'); }
  else if (head.w * head.h > MAX_PIXELS) warnings.push(tooBig(head));
  if (kind === 'tiff' && head.w * head.h <= MAX_PIXELS) try { const p = (await import('../../src/formats/tiff')).readTiff(bytes, async () => new Uint8Array()); if (typeof p === 'string') warnings.push(p); else if (p.pages > 1) warnings.push(manyPages(p.pages)); } catch { warnings.push(HURT); }
  if (await animated(kind, bytes, head)) warnings.push(FIRST);
  if ((await import('./look')).ended(kind, bytes) === false) { if (!warnings.includes(CUT)) warnings.push(CUT); } else if (head.w * head.h <= MAX_PIXELS && await hurt(kind, bytes)) warnings.push(HURT);
  const make = exif['Camera make'] ?? '', model = exif['Camera model'] ?? '', camera = model.toLowerCase().startsWith(make.toLowerCase().split(' ')[0]) ? model : `${make} ${model}`.trim();
  return {
    kind, label: PHOTO_LABELS[kind], others: head.heif?.others ?? 0, width: side ? head.h : head.w, height: side ? head.w : head.h, orientation: o, size: bytes.length, details, warnings, ...(head.heif?.gain ? { gain: true as const } : {}),
    ...(exif.Taken ? { date: exif.Taken } : {}), ...(camera ? { camera } : {}), ...(at && (+at[1] || +at[2]) && Math.abs(+at[1]) <= 90 && Math.abs(+at[2]) <= 180 ? { place: { lat: +at[1], lon: +at[2] } } : {}),
  };
}

const tooBig = (h: { w: number; h: number }) => `The picture is larger than 120 million pixels (${h.w} × ${h.h}).`;
const manyPages = (n: number) => `It has ${n} pages: this is the first.`;
/** Whether there is more than one picture to be played one after the other. */
async function animated(kind: PhotoKind, b: Uint8Array, head: PhotoHead): Promise<boolean> {
  if (kind === 'gif' || kind === 'png') return (await import('../../src/text/animated')).isAnimated(b);
  if (kind === 'webp') return webpParts(b).filter(p => p.type === 'ANMF').length > 1;
  return /^(avis|msf1|hevc|hevs)$/.test(head.heif?.brands[0] ?? '');
}
/** Whether it is damaged, as far as can be told without decoding it. */
async function hurt(kind: PhotoKind, b: Uint8Array): Promise<boolean> {
  if (kind === 'jpeg') return !!mendJpeg(b);
  if (kind === 'gif') return (await import('../../src/formats/gif')).firstOutside(b);
  if (kind === 'png') try { return !!(await import('../../src/formats/png')).readPng(b).hurt; } catch { return true; }
  return false;
}
/** A picture this large is written to its PNG row by row. */
const LARGE = 16_000_000;
export async function openPhoto({ bytes, maxWidth: width, as = 'png', ownColours }: Ops['openPhoto']['in']): Promise<Ops['openPhoto']['out']> {
  const maxWidth = width ?? 0;
  if (typeof maxWidth !== 'number' || !(maxWidth === 0 || maxWidth >= 1)) throw new Refused('bad-input', 'The width must be a number of pixels, 1 or more.');
  if (as !== 'png' && as !== 'rgba') throw new Refused('bad-input', 'The picture can be given as png or rgba.');
  const { kind, head, exif } = look(bytes), notes: string[] = [];
  if (kind === 'raw' && !head.jpeg) throw new Refused('unsupported', 'There is no preview picture in this RAW photo.');
  /* (a small one can be made of the small copy in it, however large the photo is) */
  if (head.w * head.h > MAX_PIXELS && !(maxWidth > 0 && kind === 'heic' && head.heif?.smaller.some(s => s.w >= maxWidth))) throw new Refused('too-large', tooBig(head));
  if ((!head.w || !head.h) && !head.heif && kind !== 'tiff') throw new Refused('damaged', 'The picture is damaged: its size cannot be read.');
  /* (libheif turns the picture itself) */
  const o = kind === 'heic' ? 1 : kind === 'avif' ? head.heif?.turn ?? 1 : turn(kind, head, exif);
  /* a small one is made from the small copy in the file, when it is large enough. (Not a JPEG's: it may be of the photo as
     it was before somebody changed it) */
  const side = turnsSideways(o), enough = (s?: { w: number }) => maxWidth > 0 && !!s && s.w >= maxWidth, small = kind === 'raw' ? head.smaller?.find(s => enough({ w: side ? s.h : s.w })) : undefined;
  /* (the width asked for, of the picture as it is stored) */
  const stored = maxWidth && side ? Math.ceil(maxWidth * head.w / head.h) : maxWidth;
  const say = (n: string) => { if (!notes.includes(n)) notes.push(n); }, cut = (await import('./look')).ended(kind, bytes) === false, png = () => import('../../src/formats/png');
  if (await animated(kind, bytes, head)) say(FIRST);
  /* (what is made of pixels is let go by its decoder when this returns) */
  const done = async (p: Pixels, icc: Uint8Array | null | undefined = head.icc) => {
    if (p.w * p.h > MAX_PIXELS) throw new Refused('too-large', tooBig(p));
    let c: Colours | null | 'unread' = icc ? fromIcc(icc) : head.heif?.nclx ? fromNclx(head.heif.nclx.primaries, head.heif.nclx.transfer) : exif['Colour space'] === 'Adobe RGB' && kind !== 'raw' && icc !== null ? adobeRgb() : null;
    /* (any profile of red, green and blue will do then, also one that is not read here) */
    const own = ownColours && c && icc && String.fromCharCode(...icc.subarray(16, 20)) === 'RGB ' ? icc.slice() : undefined; if (own) c = null;
    if (c === 'unread') { say(UNREAD); c = null; }
    if (c?.hdr) say('It is an HDR photo: its brightest parts are brought down to what an ordinary screen shows.');
    const full = p.w < head.w && !['avif', 'gif', 'webp', 'psd', 'tiff'].includes(kind) ? head : p, facts = { kind, fullWidth: side ? full.h : full.w, fullHeight: side ? full.w : full.h, notes, ...(own ? { icc: own } : {}) };
    const way = o === 1 ? p : p.turned?.(o);
    if (as === 'png' && way && way.w * way.h > LARGE && !(maxWidth > 0 && way.w > maxWidth)) {
      const made = await (await png()).pngOfRows(way, c ? row => c.toScreen(row, 0, way.w * 4) : undefined); if (p.hurt) say(HURT);
      return { ...facts, width: way.w, height: way.h, png: made };
    }
    const s = await show(p, o, Math.floor(maxWidth), c); if (p.hurt) say(HURT);
    return { ...facts, width: s.w, height: s.h, rgba: s.rgba };
  };
  const { rgba, ...out }: Omit<Ops['openPhoto']['out'], 'rgba'> & { rgba?: Uint8ClampedArray } = await (async () => {
    switch (kind) {
      case 'heic': return (await import('./photo-heif')).withHeif(bytes, done, head.heif?.smaller.find(enough)?.id);
      case 'avif': return done(await avif(bytes, head.heif?.crop));
      case 'raw': notes.push('It is the preview the camera kept in the RAW photo.'); return (await import('./photo-jpeg')).withJpeg(small?.jpeg ?? head.jpeg!, done, '', stored);
      case 'jpeg': {
        const J = await import('./photo-jpeg'), mended = mendJpeg(bytes); if (mended && !cut) say(HURT); if (iccTorn(bytes)) say(UNREAD);
        return J.withJpeg(mended ?? bytes, (p, icc) => done(lit(p, bytes.length), icc), '', stored);
      }
      case 'webp': return done(await webp(bytes));
      case 'png': { const p = (await png()).readPng(bytes, stored); if (p.odd) say(UNREAD); return done(p); }
      case 'gif': return done((await import('../../src/formats/gif')).readGif(bytes));
      case 'psd': { const p = (await import('../../src/formats/psd')).readPsd(bytes, 'rows'); if (!p.rows) throw new Refused('unsupported', p.why); return done({ w: p.w, h: p.h, alpha: false, rows: p.rows }, p.icc); }
      case 'tiff': {
        const J = await import('./photo-jpeg'), p = (await import('../../src/formats/tiff')).readTiff(bytes, J.tiffPart); if (typeof p === 'string') throw new Refused('unsupported', p);
        if (p.pages > 1) say(manyPages(p.pages)); return done(p, p.icc);
      }
    }
  })();
  if (cut) say(CUT);
  if (as === 'rgba' || !rgba) return rgba ? { ...out, rgba } : out;
  return { ...out, png: await (await png()).pngOf(rgba, out.width, out.height) };
}
const HURT = 'The file is damaged: a part of the picture may be wrong or missing.';
const CUT = 'The file is cut short: a part of the picture is missing.';
const FIRST = 'It is an animated picture: this is its first one.';
const UNREAD = 'Its colour profile is of a kind that is not read here: its colours may look a little different.';
const whole = (w: number, h: number, px: Uint8Array | Uint8ClampedArray, alpha: boolean): Pixels => ({ w, h, alpha, rows: give => { for (let y = 0; y < h; y++) give(y, px.subarray(y * w * 4, (y + 1) * w * 4)); } });
/** The same picture; damaged when it comes out black all over although the file has much more in it than that takes. */
function lit(p: Pixels, size: number): Pixels {
  if (size < p.w * p.h / 32 + 1500) return p;
  const watch = (q: Pixels): Pixels => { const out: Pixels = { ...q, turned: q.turned && (o => { const r = watch(q.turned!(o)), was = r.rows; return { ...r, rows: async give => { await was(give); if (r.hurt) out.hurt = true; } }; }), rows: async give => { let any = false; await q.rows((y, row) => { for (let i = 0; !any && i < q.w * 4; i += 4) any = !!(row[i] | row[i + 1] | row[i + 2]); give(y, row); }); if (!any) out.hurt = true; } }; return out; };
  return watch(p);
}

/** AVIF: the decoder is strict about how the file is put together, so one it refuses is given to it again, put in order. */
async function avif(b: Uint8Array, crop?: { x: number; y: number; w: number; h: number }): Promise<Pixels> {
  const { decodeWeb } = await import('./photo-web');
  const p = await decodeWeb('avif', b).catch(async e => { const tidy = (await import('./avif-tidy')).tidyAvif(b); if (!tidy) throw e; return decodeWeb('avif', tidy); });
  if (!crop || crop.x + crop.w > p.width || crop.y + crop.h > p.height) return whole(p.width, p.height, p.data, true);
  return { w: crop.w, h: crop.h, alpha: true, rows: give => { for (let y = 0; y < crop.h; y++) { const at = ((y + crop.y) * p.width + crop.x) * 4; give(y, p.data.subarray(at, at + crop.w * 4)); } } };
}

async function webp(b: Uint8Array): Promise<Pixels> {
  const { decodeWeb } = await import('./photo-web'), parts = webpParts(b), x = parts.find(p => p.type === 'VP8X'), first = parts.find(p => p.type === 'ANMF');
  if (!first) { const p = await decodeWeb('webp', b); return whole(p.width, p.height, p.data, parts.some(q => q.type === 'ALPH' || q.type === 'VP8L')); }
  /* an animated one: its first picture as a file of its own, put in its place */
  const u24 = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16), a = first.at, x0 = 2 * u24(a), y0 = 2 * u24(a + 3), size = b.subarray(a + 6, a + 12), inner = b.subarray(a + 16, a + first.n);
  const own = new Uint8Array(30 + inner.length), v = new DataView(own.buffer), put = (at: number, s: string) => { for (let i = 0; i < s.length; i++) own[at + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); v.setUint32(4, own.length - 8, true); put(8, 'WEBPVP8X'); v.setUint32(16, 10, true); own[20] = webpParts(b, a + 16, a + first.n).some(p => p.type === 'ALPH' || p.type === 'VP8L') ? 16 : 0; own.set(size, 24); own.set(inner, 30);
  const p = await decodeWeb('webp', own), w = 1 + u24(x!.at + 4), h = 1 + u24(x!.at + 7), out = new Uint8Array(w * 4);
  /* (one that lies wholly outside: nothing of it shows) */
  const off = x0 >= w || y0 >= h;
  return { w, h, alpha: true, hurt: off, rows: give => { for (let y = 0; y < h; y++) { out.fill(0); if (!off && y >= y0 && y < y0 + p.height) out.set(p.data.subarray((y - y0) * p.width * 4, ((y - y0) * p.width + Math.min(p.width, w - x0)) * 4), x0 * 4); give(y, out); } } };
}
