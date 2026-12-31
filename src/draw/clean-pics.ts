// The pictures of a drawing as they may leave it: without the place, date and camera a photo says about the person who
// took it. A photo is cleaned when it is put in (core/photo.ts toKeep); drawings made before that still hold it whole, so
// every way out of a drawing (its PDF, SVG, draw.io, Visio, PowerPoint) goes through here too. What is on the screen, and
// the file the photo came from, stay as they are.
import { cleanPicture, iccProfile } from '../formats/photo-meta';
import { readPhotoExif } from '../formats/exif';
import type { DPage } from './model';

const DATA = /^data:image\/(png|jpeg|webp|gif);base64,/;
const bytesOf = (src: string) => Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), c => c.charCodeAt(0));
const dataOf = (kind: string, b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return `data:image/${kind};base64,${btoa(s)}`; };
/* (a drawing is saved many times, and its pictures are the same each time) */
const done = new Map<string, string>();

/** A picture's data address, cleaned; the same one when there was nothing to take out. It keeps which way up it is shown. */
export function cleanSrc(src: string): string {
  const kind = DATA.exec(src)?.[1]; if (!kind) return src;
  let out = done.get(src); if (out !== undefined) return out;
  try { const b = bytesOf(src), c = cleanPicture(b); out = c.length === b.length ? src : dataOf(kind, c); } catch { out = src; }
  if (done.size > 60) done.delete(done.keys().next().value!); done.set(src, out); return out;
}
/** A page with its pictures cleaned, those in its text boxes too; the same page when nothing was taken out. */
export function cleanPage(p: DPage): DPage {
  const pics = p.pics?.map(q => { const src = cleanSrc(q.src); return src === q.src ? q : { ...q, src }; });
  const frames = p.frames?.map(f => { if (!f.html.includes(';base64,')) return f; const html = f.html.replace(/data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+/g, cleanSrc); return html === f.html ? f : { ...f, html }; });
  return pics?.some((q, i) => q !== p.pics[i]) || frames?.some((f, i) => f !== p.frames[i]) ? { ...p, pics, frames } : p;
}
export const cleanPages = (pages: Map<number, DPage>): Map<number, DPage> => new Map([...pages].map(([i, p]) => [i, cleanPage(p)]));

/** The same, with every photo that is shown turned (or in colours only its details name) drawn anew the right way up: other
 *  programs do not all turn it. */
export async function uprightPage(p: DPage): Promise<DPage> {
  const pics: DPage['pics'] = []; let any = false;
  for (const q of p.pics) {
    const kind = DATA.exec(q.src)?.[1]; let src = q.src;
    if (kind === 'jpeg' || kind === 'png') try {
      const b = bytesOf(src), { needsRedraw, toKeep } = await import('../core/photo');
      if (needsRedraw(readPhotoExif(b), iccProfile(b))) src = dataOf(kind, new Uint8Array(await (await toKeep(new Blob([b as BlobPart], { type: `image/${kind}` }))).arrayBuffer()));
    } catch { /* cleaned all the same, below */ }
    any ||= src !== q.src; pics.push(src === q.src ? q : { ...q, src });
  }
  return cleanPage(any ? { ...p, pics } : p);
}
