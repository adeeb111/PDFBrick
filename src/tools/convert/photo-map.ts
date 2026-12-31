// Photos on a map: where each photo was taken (the GPS the phone or camera saved in it), drawn as a small copy of the
// photo at its place, joined in the order taken. Every kind of photo the kit reads. Photos are only read; nothing goes online.
import type { ToolContext } from '../types';
import { takenUtc } from '../../formats/exif';
import { photoMapClip, type PhotoSpot } from '../../formats/photo-map';
import { PHOTO_ACCEPT } from '../../formats/registry';
import { kit } from '../../core/kit';
import { photoCanvas } from '../../core/photo';
import { t, tn } from '../../i18n/i18n';

const MAX = 300;

/** A small JPEG of the photo (data URL) for the drawing, or nothing when it cannot be read: a camera mark stands in. */
async function thumb(bytes: Uint8Array): Promise<{ src: string; w: number; h: number } | null> {
  try { const { canvas: c } = await photoCanvas(bytes, 192, { paper: true }); return { src: c.toDataURL('image/jpeg', 0.78), w: c.width, h: c.height }; } catch { return null; }
}

export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles(PHOTO_ACCEPT, true);
  if (!files.length) return;
  const spots: PhotoSpot[] = [], missing: string[] = [], unread: string[] = []; let marks = 0;
  const some = files.slice(0, MAX); let done = 0;
  /* (the kit reads two at a time) */
  const read = async (f: (typeof files)[number]) => { const i = await kit.photoInfo(f.bytes), at = i.ok ? i.place : undefined, small = at ? await thumb(f.bytes) : null; ctx.step?.(++done / some.length, t('Photo {n} of {total}', { n: done, total: some.length })); return { f, ok: i.ok && !(!i.place && !Object.keys(i.details).length && i.warnings.some(w => /damaged|cut short/.test(w))), e: i.ok ? i.details : {}, at, t: small }; };
  for (let k = 0; k < some.length; k += 4) for (const { f, ok, e, at, t } of await Promise.all(some.slice(k, k + 4).map(read))) {
    if (!ok) { unread.push(f.name); continue; }
    if (!at) { missing.push(f.name); continue; }
    if (!t) marks++;
    spots.push({ name: f.name, lat: at.lat, lon: at.lon, taken: e.Taken || e['GPS time'], utc: takenUtc(e), alt: e.Altitude, thumb: t?.src, tw: t?.w, th: t?.h });
  }
  // what was placed, what had no place, and what was not read at all (past the limit) are said apart
  const over = Math.max(0, files.length - MAX), overNote = over ? ` ${tn(over, '{n} photo was not read: {max} at a time; pick the rest on their own.', '{n} photos were not read: {max} at a time; pick the rest on their own.', { max: MAX })}` : '', badNote = (unread.length ? ` ${tn(unread.length, '{n} photo could not be read: {names}.', '{n} photos could not be read: {names}.', { names: unread.slice(0, 3).join(', ') + (unread.length > 3 ? '…' : '') })}` : '') + (marks ? ` ${tn(marks, '{n} photo is shown as a camera: its picture could not be read.', '{n} photos are shown as a camera: their pictures could not be read.')}` : '');
  if (!spots.length && !missing.length) { ctx.toast(`${badNote}${overNote}`.trim(), 'bad'); return; }
  if (!spots.length) {
    ctx.toast(`${missing.length === 1 ? t('{name} has no place saved in it.', { name: missing[0] }) : t('None of the {n} photos read has a place saved in it.', { n: missing.length })} ${t('Phones save one when location is on for the camera.')}${badNote}${overNote}`, 'bad');
    return;
  }
  const title = spots.length === 1 ? spots[0].name.replace(/\.[^.]+$/, '') : t('Photos on a map');
  const { clip, note } = photoMapClip(title, spots, missing);
  const { newBlankDrawing, placeClip } = await import('../../workspaces/draw');
  await newBlankDrawing();
  await placeClip(clip, `${note}${badNote}${overNote} ${t('No background map: that would need the internet.')}`);
}
