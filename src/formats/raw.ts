// Camera RAW files (.cr2, .cr3, .nef, .arw, .dng, .orf, .rw2, .raf, .pef, .srw): the JPEG preview every camera saves
// inside the RAW file, the largest one, with its camera details. This is not RAW development (no demosaicing or
// white balance): it is the picture the camera itself showed on its screen.

export const RAW = /\.(cr2|cr3|nef|nrw|arw|srf|sr2|dng|orf|rw2|raf|pef|srw|3fr|iiq|erf|kdc|mrw|x3f)$/i;

/** Every complete JPEG inside the file, largest first (offset and length). */
export function jpegsIn(b: Uint8Array, max = 12): { at: number; len: number }[] {
  const out: { at: number; len: number }[] = [];
  for (let i = 0; i + 4 < b.length && out.length < 64; i++) {
    if (b[i] !== 0xFF || b[i + 1] !== 0xD8 || b[i + 2] !== 0xFF) continue;
    const end = jpegEnd(b, i);
    if (end > 0) { out.push({ at: i, len: end - i }); i = end - 1; }
  }
  // thumbnails are skipped in favour of the big preview, unless a thumbnail is all there is
  const big = out.filter(j => j.len > 2048);
  return (big.length ? big : out).sort((a, c) => c.len - a.len).slice(0, max);
}

// a JPEG's end: walk its segments to the picture data, then the data to the end marker (FF D9)
function jpegEnd(b: Uint8Array, at: number): number {
  let i = at + 2;
  while (i + 4 <= b.length) {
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
