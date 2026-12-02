// Photos on a map: where each photo was taken (the GPS the phone or camera saved in it), drawn as a small copy of the
// photo at its place, joined in the order taken. JPEG, HEIC and camera RAW. Photos are only read; nothing goes online.
import type { ToolContext } from '../types';
import { readPhotoExif, takenUtc } from '../../formats/exif';
import { photoMapClip, placeOf, type PhotoSpot } from '../../formats/photo-map';
import { RAW, jpegsIn } from '../../formats/raw';
import { t, tn } from '../../i18n/i18n';

const MAX = 300;

/** A small JPEG of the photo (data URL) for the drawing, or nothing when this PC cannot show the format. */
async function thumb(bytes: Uint8Array, name: string): Promise<{ src: string; w: number; h: number } | null> {
  let pic = bytes;
  if (RAW.test(name)) {
    // the camera's own preview inside the RAW file: the smallest one big enough
    const js = jpegsIn(bytes, 12).filter(j => j.len > 12000).sort((a, b) => a.len - b.len);
    if (!js.length) return null;
    pic = bytes.subarray(js[0].at, js[0].at + js[0].len);
  }
  try {
    const bmp = await createImageBitmap(new Blob([pic as BlobPart]), { resizeWidth: 192, resizeQuality: 'medium' });
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0); bmp.close();
    return { src: c.toDataURL('image/jpeg', 0.78), w: c.width, h: c.height };
  } catch { return null; }   /* HEIC where Windows cannot open it: a camera mark stands in */
}

export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('image/jpeg,.jpg,.jpeg,.heic,.heif,.png,.tif,.tiff,.cr2,.cr3,.nef,.nrw,.arw,.srf,.sr2,.dng,.orf,.rw2,.raf,.pef,.srw', true);
  if (!files.length) return;
  const spots: PhotoSpot[] = [], missing: string[] = [];
  for (const f of files.slice(0, MAX)) {
    const e = readPhotoExif(f.bytes), at = placeOf(e.Place);
    if (!at) { missing.push(f.name); continue; }
    const t = await thumb(f.bytes, f.name);
    spots.push({ name: f.name, lat: at[0], lon: at[1], taken: e.Taken || e['GPS time'], utc: takenUtc(e), alt: e.Altitude, thumb: t?.src, tw: t?.w, th: t?.h });
    if (spots.length % 10 === 0) await new Promise(r => setTimeout(r));
  }
  // what was placed, what had no place, and what was not read at all (past the limit) are said apart
  const over = Math.max(0, files.length - MAX), overNote = over ? ` ${tn(over, '{n} photo was not read: {max} at a time; pick the rest on their own.', '{n} photos were not read: {max} at a time; pick the rest on their own.', { max: MAX })}` : '';
  if (!spots.length) {
    ctx.toast(`${missing.length === 1 ? t('{name} has no place saved in it.', { name: missing[0] }) : t('None of the {n} photos read has a place saved in it.', { n: missing.length })} ${t('Phones save one when location is on for the camera.')}${overNote}`, 'bad');
    return;
  }
  const title = spots.length === 1 ? spots[0].name.replace(/\.[^.]+$/, '') : t('Photos on a map');
  const { clip, note } = photoMapClip(title, spots, missing);
  const { newBlankDrawing, placeClip } = await import('../../workspaces/draw');
  await newBlankDrawing();
  await placeClip(clip, `${note}${overNote} ${t('No background map: that would need the internet.')}`);
}
