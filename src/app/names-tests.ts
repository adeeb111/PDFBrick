// Whether a file names tests of its own (PDFBrickTests): looked for once for each version of it, a piece at a time, as the
// status bar and Suggestions ask on every redraw and a file can be large.
const known = new WeakMap<Uint8Array, boolean>();
const NAME = 'PDFBrickTests', PIECE = 1 << 20;

export function namesTests(bytes: Uint8Array): boolean {
  if (bytes.length > 60_000_000) return false;
  let has = known.get(bytes);
  if (has === undefined) {
    has = false;
    const d = new TextDecoder('latin1');
    for (let i = 0; i < bytes.length && !has; i += PIECE) has = d.decode(bytes.subarray(i, i + PIECE + NAME.length)).includes(NAME);
    known.set(bytes, has);
  }
  return has;
}
