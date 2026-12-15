/** Whether a picture's file holds more than one frame: an animated GIF, WebP or PNG (a page keeps the first). */
export function isAnimated(b: Uint8Array): boolean {
  const s = (at: number, w: string) => [...w].every((c, i) => b[at + i] === c.charCodeAt(0));
  if (s(0, 'GIF8')) {
    /* past the screen's size and colours, then block by block */
    let i = 13 + (b[10] & 0x80 ? 3 << ((b[10] & 7) + 1) : 0), frames = 0;
    const skip = () => { while (i < b.length && b[i]) i += b[i] + 1; i++; };
    while (i < b.length) {
      const k = b[i++];
      if (k === 0x21) { i++; skip(); }
      else if (k === 0x2c) { if (++frames > 1) return true; i += 9 + (b[i + 8] & 0x80 ? 3 << ((b[i + 8] & 7) + 1) : 0); i++; skip(); }
      else return false;
    }
    return false;
  }
  if (s(0, 'RIFF') && s(8, 'WEBPVP8X')) return !!(b[20] & 2);
  if (b[0] === 0x89 && s(1, 'PNG')) for (let i = 8; i + 8 < b.length;) { if (s(i + 4, 'acTL')) return true; if (s(i + 4, 'IDAT')) return false; i += 12 + ((b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0); }
  return false;
}
