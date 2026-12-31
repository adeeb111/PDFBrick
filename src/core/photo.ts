// Photos on the page: any kind (HEIC, TIFF, RAW, AVIF…) opened by the kit, the right way up and in screen colours, and
// put on a canvas. What a page needs of a photo goes through here, so each kind opens the same everywhere.
import { kit } from './kit';
import { Cancelled } from './cancelled';
import { t, tn } from '../i18n/i18n';
import { photoKind } from '../formats/photo-kind';
import { cleanPicture, iccProfile } from '../formats/photo-meta';
import { readPhotoExif, type Exif } from '../formats/exif';
import type { KitError } from '../../kit/src/types';

/** What the kit said, in the chosen language; when the person pressed Cancel, that. */
export function photoError(e: KitError): Error {
  if (e.code === 'cancelled') return new Cancelled();
  return new Error(e.code === 'too-large' ? t('the picture is larger than 120 million pixels') : e.code === 'timeout' ? t('reading it took longer than {n} seconds, so it was stopped (the file may be damaged)', { n: 30 })
    : e.code === 'unsupported' ? /^There is no preview/.test(e.message) ? t('there is no preview picture in this RAW photo') : /^It is /.test(e.message) ? t('it is a kind of picture that cannot be shown here') : t(e.message) : e.code === 'empty' ? t('the file is empty') : e.code === 'damaged' ? t('the picture is damaged or cut short') : t('the picture could not be read'));
}
/** What the kit's notes and warnings on a photo come to for the person, in the chosen language: '' when all is well. */
export function photoSaid(notes: string[]): string {
  const one = (n: string) => { const pages = /^It has (\d+) pages/.exec(n); return /cut short/.test(n) ? t('Part of the picture is missing: its file is cut short.') : /damaged/.test(n) ? t('The picture is damaged: a part of it may be wrong.') : /animated/.test(n) ? t('That picture is animated: its first frame is kept here.')
    : pages ? tn(Number(pages[1]), 'The file has {n} page: only the first is used.', 'The file has {n} pages: only the first is used.') : /HDR/.test(n) ? t('It is an HDR photo: its brightest parts are darker here.') : /colour profile/.test(n) ? t('Its colours may look a little different here.') : ''; };
  return [...new Set(notes.map(one))].filter(Boolean).join(' ');
}
/** Told what `photoSaid` gives, when that is something. */
export type Say = (said: string) => void;
export interface OnCanvas { canvas: HTMLCanvasElement; /** the whole photo's size, the right way up */ w: number; h: number; /** what to tell the person about it */ said: string }
/** A photo on a canvas, at most `maxWidth` wide; `paper` puts white behind what can be seen through. */
export async function photoCanvas(bytes: Uint8Array, maxWidth?: number, o: { signal?: AbortSignal; paper?: boolean } = {}): Promise<OnCanvas> {
  const r = await kit.openPhoto(bytes, maxWidth, { as: 'rgba', signal: o.signal });
  if (!r.ok) throw photoError(r.error);
  const c = document.createElement('canvas'), g = (c.width = r.width, c.height = r.height, c.getContext('2d')); if (!g) throw new Error(t('the picture could not be read'));
  g.putImageData(new ImageData(r.rgba as Uint8ClampedArray<ArrayBuffer>, r.width, r.height), 0, 0);
  if (o.paper) onWhite(c);
  return { canvas: c, w: r.fullWidth, h: r.fullHeight, said: photoSaid(r.notes) };
}
/** Whether any of it can be seen through. Every pixel is looked at, a strip at a time: a small hole in a large picture
 *  does not show in a smaller copy. */
export function seenThrough(c: HTMLCanvasElement): boolean {
  const g = c.getContext('2d')!;
  for (let y = 0; y < c.height; y += 256) { const p = g.getImageData(0, y, c.width, Math.min(256, c.height - y)).data; for (let i = 3; i < p.length; i += 4) if (p[i] < 250) return true; }
  return false;
}
/** With white behind what can be seen through. */
export function onWhite(c: HTMLCanvasElement): HTMLCanvasElement { const g = c.getContext('2d')!; g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; return c; }
/** A canvas as a file, let go of afterwards. */
async function fileOf(canvas: HTMLCanvasElement, type: 'image/jpeg' | 'image/png', quality = 0.92): Promise<Uint8Array> {
  const b = await new Promise<Blob | null>(r => canvas.toBlob(r, type, quality)); canvas.width = canvas.height = 0;
  if (!b) throw new Error(t('the picture could not be read')); return new Uint8Array(await b.arrayBuffer());
}
/** A photo as a JPEG file, on white. */
export async function photoJpeg(bytes: Uint8Array, maxWidth?: number, quality = 0.92, say?: Say): Promise<Uint8Array> {
  const { canvas, said } = await photoCanvas(bytes, maxWidth, { paper: true }); if (said) say?.(said);
  return fileOf(canvas, 'image/jpeg', quality);
}
/** The same for a page that keeps colours by a profile (a PDF): in the photo's own colours, with their profile. */
export async function photoJpegAsStored(bytes: Uint8Array, say?: Say): Promise<{ bytes: Uint8Array; icc?: Uint8Array }> {
  const r = await kit.openPhoto(bytes, undefined, { as: 'rgba', ownColours: true }); if (!r.ok) throw photoError(r.error);
  const said = photoSaid(r.notes); if (said) say?.(said);
  const c = document.createElement('canvas'), g = (c.width = r.width, c.height = r.height, c.getContext('2d')); if (!g) throw new Error(t('the picture could not be read'));
  g.putImageData(new ImageData(r.rgba as Uint8ClampedArray<ArrayBuffer>, r.width, r.height), 0, 0);
  return { bytes: await fileOf(onWhite(c), 'image/jpeg'), icc: r.icc };
}
/** A picture somebody chose, as one a page can show: a kind browsers do not all know becomes a JPEG, others stay. */
export async function forPage(f: Blob, maxWidth?: number, say?: Say): Promise<Blob> {
  const head = new Uint8Array(await f.slice(0, 65536).arrayBuffer()), box = String.fromCharCode(...head.subarray(4, 8)) === 'ftyp';
  /* (an AVIF or HEIC may say only at its end which of the two it is) */
  const kind = photoKind(box ? new Uint8Array(await f.arrayBuffer()) : head); if (!kind) return f;
  if (!['jpeg', 'png', 'webp', 'gif'].includes(kind)) return new Blob([await photoJpeg(new Uint8Array(await f.arrayBuffer()), maxWidth, 0.92, say) as BlobPart], { type: 'image/jpeg' });
  const b = new Uint8Array(await f.arrayBuffer()), i = await kit.photoInfo(b), said = i.ok ? photoSaid(i.warnings) : ''; if (said) say?.(said);
  /* (browsers give up on one that is damaged: the kit shows what there is of it) */
  if (i.ok && i.warnings.some(w => /cut short|damaged/.test(w))) { const { canvas } = await photoCanvas(b, maxWidth), type = seenThrough(canvas) ? 'image/png' : 'image/jpeg'; return new Blob([await fileOf(canvas, type) as BlobPart], { type }); }
  return f;
}
/** A picture as a document may keep it and pass it on: without the place, the camera and the rest it says about the
 *  person who took it, and its pixels stored the right way up, as not every program turns them. Its colour profile stays.
 *  The file it came from is only read. */
export async function toKeep(f: Blob, maxWidth?: number, say?: Say): Promise<Blob> {
  const given = await forPage(f, maxWidth, say), b = new Uint8Array(await given.arrayBuffer()), kind = photoKind(b); if (!kind) return given;
  const e = readPhotoExif(b);
  if (!(kind === 'webp' ? Number(e.Orientation ?? 1) > 1 : (kind === 'jpeg' || kind === 'png') && needsRedraw(e, iccProfile(b)))) return new Blob([cleanPicture(b) as BlobPart], { type: `image/${kind}` });
  const { canvas } = await photoCanvas(b, 4000), type = kind === 'jpeg' || (kind === 'webp' && !seenThrough(canvas)) ? 'image/jpeg' : 'image/png';
  return new Blob([await fileOf(canvas, type) as BlobPart], { type });
}
/** A picture for a PDF's page, which takes PNG and JPEG: any other photo made one of them. */
export async function pngOrJpeg(b: Uint8Array): Promise<Uint8Array> {
  const kind = photoKind(b); if (!kind || kind === 'png' || kind === 'jpeg') return b;
  const { canvas } = await photoCanvas(b, 4000); return seenThrough(canvas) ? fileOf(canvas, 'image/png') : fileOf(canvas, 'image/jpeg');
}
/** Turned by its camera details, or in colours only they name: without them it would look different. */
export const needsRedraw = (e: Exif, icc: unknown) => Number(e.Orientation ?? 1) > 1 || (!icc && e['Colour space'] === 'Adobe RGB');
