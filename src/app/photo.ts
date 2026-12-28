// Photos on the page: any kind (HEIC, TIFF, RAW, AVIF…) opened by the kit, the right way up and in screen colours, and
// put on a canvas. What a page needs of a photo goes through here, so each kind opens the same everywhere.
import { kit } from './kit';
import { t } from '../i18n/i18n';
import { photoKind } from '../formats/photo-kind';
import type { KitError } from '../../kit/src/types';

/** What the kit said, in the chosen language. */
export function photoError(e: KitError): Error {
  return new Error(e.code === 'too-large' ? t('the picture is larger than 100 million pixels') : e.code === 'timeout' ? t('reading it took longer than {n} seconds, so it was stopped (the file may be damaged)', { n: 30 })
    : e.code === 'unsupported' ? /^There is no preview/.test(e.message) ? t('there is no preview picture in this RAW photo') : /^It is /.test(e.message) ? t('it is a kind of picture that cannot be shown here') : t(e.message) : e.code === 'empty' ? t('the file is empty') : e.code === 'damaged' ? t('the picture is damaged or cut short') : t('the picture could not be read'));
}
export interface OnCanvas { canvas: HTMLCanvasElement; /** the whole photo's size, the right way up */ w: number; h: number }
/** A photo on a canvas, at most `maxWidth` wide; `paper` puts white behind what can be seen through. */
export async function photoCanvas(bytes: Uint8Array, maxWidth?: number, o: { signal?: AbortSignal; paper?: boolean } = {}): Promise<OnCanvas> {
  const r = await kit.openPhoto(bytes, maxWidth, { as: 'rgba', signal: o.signal });
  if (!r.ok) { if (r.error.code === 'cancelled') throw new (await import('./progress')).Cancelled(); throw photoError(r.error); }
  const c = document.createElement('canvas'), g = (c.width = r.width, c.height = r.height, c.getContext('2d')!);
  g.putImageData(new ImageData(r.rgba as Uint8ClampedArray<ArrayBuffer>, r.width, r.height), 0, 0);
  if (o.paper) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; }
  return { canvas: c, w: r.fullWidth, h: r.fullHeight };
}
/** A photo as a JPEG file, on white. */
export async function photoJpeg(bytes: Uint8Array, maxWidth?: number, quality = 0.92): Promise<Uint8Array> {
  const { canvas } = await photoCanvas(bytes, maxWidth, { paper: true }), b = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', quality)); canvas.width = canvas.height = 0;
  if (!b) throw new Error(t('the picture could not be read')); return new Uint8Array(await b.arrayBuffer());
}
/** A picture somebody chose, as one a page can show: a kind browsers do not all know becomes a JPEG, others stay. */
export async function forPage(f: Blob, maxWidth?: number): Promise<Blob> {
  const kind = photoKind(new Uint8Array(await f.slice(0, 65536).arrayBuffer()));
  return kind && !['jpeg', 'png', 'webp', 'gif'].includes(kind) ? new Blob([await photoJpeg(new Uint8Array(await f.arrayBuffer()), maxWidth) as BlobPart], { type: 'image/jpeg' }) : f;
}
