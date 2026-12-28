// Camera RAW files (.cr2, .cr3, .nef, .arw, .dng, .orf, .rw2, .raf, .pef, .srw): the JPEG preview every camera saves
// inside the RAW file, the largest one, with its camera details. This is not RAW development (no demosaicing or
// white balance): it is the picture the camera itself showed on its screen.
import { dirs } from './tiff';

export const RAW = /\.(cr2|cr3|nef|nrw|arw|srf|sr2|dng|orf|rw2|raf|pef|srw|3fr|iiq|erf|kdc|mrw|x3f)$/i;

/** Every complete JPEG picture inside the file, largest first (offset and length). The sensor's own data, which some
 *  cameras keep as a JPEG no viewer shows (lossless), is none of them. */
export function jpegsIn(b: Uint8Array, max = 12): { at: number; len: number }[] {
  const out: { at: number; len: number }[] = [];
  /* where the file's directories say one is, then any other found in it */
  for (const d of dirs(b, true)) for (const [a, l] of [[513, 514], ...([6, 7].includes(d.get(259)?.[0] ?? 0) && d.get(273)?.length === 1 ? [[273, 279]] : [])]) { const at = d.get(a)?.[0] ?? 0, len = d.get(l)?.[0] ?? 0; if (at && len && at + len <= b.length && b[at] === 0xFF && b[at + 1] === 0xD8 && jpegSize(b.subarray(at, at + len)) && !out.some(j => j.at === at)) out.push({ at, len }); }
  /* (a large preview the directories name is the camera's own: the sensor's data, tens of megabytes, is not searched) */
  const named = out.some(j => { const s = jpegSize(b.subarray(j.at, j.at + j.len))!; return s.w * s.h > 1_500_000; });
  for (let i = named ? -1 : b.indexOf(0xFF); i >= 0 && i + 4 < b.length && out.length < 64; i = b.indexOf(0xFF, i + 1)) {
    if (b[i + 1] !== 0xD8 || b[i + 2] !== 0xFF) continue;
    const known = out.find(j => j.at === i); if (known) { i += known.len - 1; continue; }
    const end = jpegEnd(b, i);
    if (end > 0) { if (jpegSize(b.subarray(i, end))) out.push({ at: i, len: end - i }); i = end - 1; }
  }
  // thumbnails are skipped in favour of the big preview, unless a thumbnail is all there is
  const big = out.filter(j => j.len > 2048);
  return (big.length ? big : out).sort((a, c) => c.len - a.len).slice(0, max);
}

/** A JPEG's size as stored and its number of colours, or null when it is not one that can be shown. */
export function jpegSize(b: Uint8Array): { w: number; h: number; n: number } | null {
  for (let i = 2; i + 9 < b.length && b[i] === 0xFF;) {
    const m = b[i + 1]; if (m === 0xFF) { i++; continue; }
    if (m === 0x01 || (m >= 0xD0 && m <= 0xD8)) { i += 2; continue; }
    if (m === 0xD9 || m === 0xDA) return null;
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) { const h = (b[i + 5] << 8) | b[i + 6], w = (b[i + 7] << 8) | b[i + 8]; return m <= 0xC2 && b[i + 4] === 8 && w && h ? { w, h, n: b[i + 9] } : null; }
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return null;
}

// a JPEG's end: walk its segments to the picture data, then the data to the end marker (FF D9)
function jpegEnd(b: Uint8Array, at: number): number {
  let i = at + 2;
  while (i + 2 <= b.length) {
    if (b[i] !== 0xFF) return -1;
    const m = b[i + 1];
    if (m === 0xD9) return i + 2;
    if (m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    const L = (b[i + 2] << 8) | b[i + 3];
    if (L < 2) return -1;
    i += 2 + L;
    if (m === 0xDA) {
      // entropy-coded data: FF 00 and restart markers belong to it; any other marker ends it
      while (i + 1 < b.length) {
        if (b[i] === 0xFF && b[i + 1] !== 0x00 && !(b[i + 1] >= 0xD0 && b[i + 1] <= 0xD7) && b[i + 1] !== 0xFF) break;
        i++;
      }
    }
  }
  return -1;
}
