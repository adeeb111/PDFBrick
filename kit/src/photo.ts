// Photos: what one says about itself, and any of them as a picture that can be shown: the right way up, in screen
// colours, as small as asked for. By what is in the file, never by its ending; the file is only read. One decoder for
// each kind, loaded when such a photo comes: libheif for HEIC (a file of its own), PDFium, which is here already, for
// JPEG, the browsers' own decoders for WebP and AVIF; PNG, GIF, TIFF and Photoshop are read by the app's own code.
import { photoHead, photoKind, PHOTO_LABELS, webpParts, type PhotoHead, type PhotoKind } from '../../src/formats/photo-kind';
import { MAX_PIXELS, show, type Pixels } from '../../src/formats/pixels';
import { fromIcc, fromNclx, type Colours } from '../../src/formats/colour';
import { readPhotoExif, type Exif } from '../../src/formats/exif';
import { mendJpeg, turnsSideways } from '../../src/formats/photo-meta';
import { Refused, type Ops } from './types';

const KINDS = 'JPEG, PNG, WebP, GIF, HEIC, AVIF, TIFF, Photoshop and camera RAW';
const turnOf = (e: Exif) => { const o = Number(e.Orientation); return o >= 1 && o <= 8 ? Math.round(o) : 0; };
function look(bytes: Uint8Array): { kind: PhotoKind; head: PhotoHead; exif: Exif } {
  const kind = photoKind(bytes); if (!kind) throw new Refused('unsupported', `It is not a photo that can be read here (${KINDS}).`);
  return { kind, head: photoHead(bytes, kind), exif: kind === 'gif' || kind === 'psd' ? {} : readPhotoExif(bytes) };
}
/** A RAW file's preview says itself how it is turned, or the RAW file does. */
const turn = (kind: PhotoKind, head: PhotoHead, exif: Exif) => (kind === 'raw' && head.jpeg ? turnOf(readPhotoExif(head.jpeg)) : 0) || turnOf(exif) || 1;

export async function photoInfo({ bytes }: Ops['photoInfo']['in']): Promise<Ops['photoInfo']['out']> {
  const { kind, head, exif } = look(bytes), warnings: string[] = [], details: Record<string, string> = { ...exif }, heic = kind === 'heic' || kind === 'avif';
  /* (HEIC and AVIF are turned by the file's own words, not the camera's; the header's size is as shown already) */
  const o = heic ? head.heif?.turn ?? 1 : turn(kind, head, exif), side = !heic && turnsSideways(o), at = /^(-?[\d.]+), (-?[\d.]+)$/.exec(exif.Place ?? '');
  if (kind === 'psd') { const p = (await import('../../src/formats/psd')).readPsd(bytes, false); Object.assign(details, { Colour: p.mode, Depth: String(p.depth), Layers: p.layers.join('\n') }); }
  if (kind === 'raw' && !head.jpeg) warnings.push('There is no preview picture in this RAW photo.');
  if (!head.w || !head.h) { if (kind !== 'raw') warnings.push('Its size cannot be read: it may be damaged.'); }
  else if (head.w * head.h > MAX_PIXELS) warnings.push(tooBig(head));
  if ((await import('./look')).ended(kind, bytes) === false) warnings.push(CUT); else if (kind === 'jpeg' && mendJpeg(bytes)) warnings.push(HURT);
  const make = exif['Camera make'] ?? '', model = exif['Camera model'] ?? '', camera = model.toLowerCase().startsWith(make.toLowerCase().split(' ')[0]) ? model : `${make} ${model}`.trim();
  return {
    kind, label: PHOTO_LABELS[kind], others: head.heif?.others ?? 0, width: side ? head.h : head.w, height: side ? head.w : head.h, orientation: o, size: bytes.length, details, warnings,
    ...(exif.Taken ? { date: exif.Taken } : {}), ...(camera ? { camera } : {}), ...(at && (+at[1] || +at[2]) && Math.abs(+at[1]) <= 90 && Math.abs(+at[2]) <= 180 ? { place: { lat: +at[1], lon: +at[2] } } : {}),
  };
}

const tooBig = (h: { w: number; h: number }) => `The picture is larger than 100 million pixels (${h.w} × ${h.h}).`;
export async function openPhoto({ bytes, maxWidth = 0, as = 'png' }: Ops['openPhoto']['in']): Promise<Ops['openPhoto']['out']> {
  const { kind, head, exif } = look(bytes), notes: string[] = [];
  if (!(maxWidth >= 0)) throw new Refused('bad-input', 'The width must be a number of pixels.');
  if (kind === 'raw' && !head.jpeg) throw new Refused('unsupported', 'There is no preview picture in this RAW photo.');
  if (head.w * head.h > MAX_PIXELS) throw new Refused('too-large', tooBig(head));
  if ((!head.w || !head.h) && !head.heif && kind !== 'tiff') throw new Refused('damaged', 'The picture is damaged: its size cannot be read.');
  /* (libheif turns the picture itself) */
  const o = kind === 'heic' ? 1 : kind === 'avif' ? head.heif?.turn ?? 1 : turn(kind, head, exif);
  /* a small one is made from the small copy in the file, when it is large enough */
  const side = turnsSideways(o), enough = (s?: { w: number }) => maxWidth > 0 && !!s && s.w >= maxWidth, small = kind === 'raw' ? head.smaller?.find(s => enough({ w: side ? s.h : s.w })) : undefined;
  /* (what is made of pixels is let go by its decoder when this returns) */
  const done = async (p: Pixels, icc: Uint8Array | null | undefined = head.icc) => {
    if (p.w * p.h > MAX_PIXELS) throw new Refused('too-large', tooBig(p));
    let c: Colours | null | 'unread' = icc ? fromIcc(icc) : head.heif?.nclx ? fromNclx(head.heif.nclx.primaries, head.heif.nclx.transfer) : null;
    const say = (n: string) => { if (!notes.includes(n)) notes.push(n); };
    if (c === 'unread') { say('Its colour profile is of a kind that is not read here: its colours may look a little different.'); c = null; }
    if (c?.hdr) say('It is an HDR photo: its brightest parts are brought down to what an ordinary screen shows.');
    const s = await show(p, o, Math.floor(maxWidth), c), full = p.w < head.w && (kind === 'heic' || small) ? head : p;
    return { kind, width: s.w, height: s.h, fullWidth: side ? full.h : full.w, fullHeight: side ? full.w : full.h, notes, rgba: s.rgba };
  };
  const { rgba, ...out } = await (async () => {
    switch (kind) {
      case 'heic': return (await import('./photo-heif')).withHeif(bytes, done, head.heif?.smaller.find(enough)?.id);
      case 'avif': return done(await avif(bytes, head.heif?.crop));
      case 'raw': notes.push('It is the preview the camera kept in the RAW photo.'); return (await import('./photo-jpeg')).withJpeg(small?.jpeg ?? head.jpeg!, done);
      case 'jpeg': { const J = await import('./photo-jpeg'), mended = mendJpeg(bytes); if (mended) notes.push(HURT); return J.withJpeg(mended ?? bytes, done); }
      case 'webp': return done(await webp(bytes, notes));
      case 'png': return done((await import('../../src/formats/png')).readPng(bytes));
      case 'gif': { const p = (await import('../../src/formats/gif')).readGif(bytes); if (p.frames) notes.push(FIRST); return done(p); }
      case 'psd': { const p = (await import('../../src/formats/psd')).readPsd(bytes); if (!p.rgba) throw new Refused('unsupported', p.why); return done(whole(p.w, p.h, p.rgba, false), p.icc); }
      case 'tiff': {
        const J = await import('./photo-jpeg'), p = (await import('../../src/formats/tiff')).readTiff(bytes, J.tiffPart); if (typeof p === 'string') throw new Refused('unsupported', p);
        if (p.pages > 1) notes.push(`It has ${p.pages} pages: this is the first.`); return done(p, p.icc);
      }
    }
  })();
  if ((await import('./look')).ended(kind, bytes) === false) notes.push(CUT);
  return as === 'rgba' ? { ...out, rgba } : { ...out, png: await (await import('../../src/formats/png')).pngOf(rgba, out.width, out.height) };
}
const HURT = 'The file is damaged: a part of the picture may be wrong or missing.';
const CUT = 'The file is cut short: a part of the picture is missing.';
const FIRST = 'It is an animated picture: this is its first one.';
const whole = (w: number, h: number, px: Uint8Array | Uint8ClampedArray, alpha: boolean): Pixels => ({ w, h, alpha, rows: give => { for (let y = 0; y < h; y++) give(y, px.subarray(y * w * 4, (y + 1) * w * 4)); } });

/** AVIF: the decoder is strict about how the file is put together, so one it refuses is given to it again, put in order. */
async function avif(b: Uint8Array, crop?: { x: number; y: number; w: number; h: number }): Promise<Pixels> {
  const { decodeWeb } = await import('./photo-web');
  const p = await decodeWeb('avif', b).catch(async e => { const tidy = (await import('./avif-tidy')).tidyAvif(b); if (!tidy) throw e; return decodeWeb('avif', tidy); });
  if (!crop || crop.x + crop.w > p.width || crop.y + crop.h > p.height) return whole(p.width, p.height, p.data, true);
  return { w: crop.w, h: crop.h, alpha: true, rows: give => { for (let y = 0; y < crop.h; y++) { const at = ((y + crop.y) * p.width + crop.x) * 4; give(y, p.data.subarray(at, at + crop.w * 4)); } } };
}

async function webp(b: Uint8Array, notes: string[]): Promise<Pixels> {
  const { decodeWeb } = await import('./photo-web'), parts = webpParts(b), x = parts.find(p => p.type === 'VP8X'), first = parts.find(p => p.type === 'ANMF');
  if (!first) { const p = await decodeWeb('webp', b); return whole(p.width, p.height, p.data, parts.some(q => q.type === 'ALPH' || q.type === 'VP8L')); }
  /* an animated one: its first picture as a file of its own, put in its place */
  if (parts.filter(p => p.type === 'ANMF').length > 1) notes.push(FIRST);
  const u24 = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16), a = first.at, x0 = 2 * u24(a), y0 = 2 * u24(a + 3), size = b.subarray(a + 6, a + 12), inner = b.subarray(a + 16, a + first.n);
  const own = new Uint8Array(30 + inner.length), v = new DataView(own.buffer), put = (at: number, s: string) => { for (let i = 0; i < s.length; i++) own[at + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); v.setUint32(4, own.length - 8, true); put(8, 'WEBPVP8X'); v.setUint32(16, 10, true); own[20] = webpParts(b, a + 16, a + first.n).some(p => p.type === 'ALPH' || p.type === 'VP8L') ? 16 : 0; own.set(size, 24); own.set(inner, 30);
  const p = await decodeWeb('webp', own), w = 1 + u24(x!.at + 4), h = 1 + u24(x!.at + 7), out = new Uint8Array(w * 4);
  return { w, h, alpha: true, rows: give => { for (let y = 0; y < h; y++) { out.fill(0); if (y >= y0 && y < y0 + p.height) out.set(p.data.subarray((y - y0) * p.width * 4, ((y - y0) * p.width + Math.min(p.width, w - x0)) * 4), x0 * 4); give(y, out); } } };
}
