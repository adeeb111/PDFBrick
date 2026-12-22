// The PDF being opened, read once. Opening asks the same file four things (is it damaged, is it locked, has it pages, what
// does it keep of PDFBrick's), and each used to read the whole file again. The reading is only looked at, never changed,
// and is let go of when the opening is over, so it takes no memory after. Outside an opening (drawings read again after a
// change, a comparison, the Terminal) nothing is kept: nobody would let go of it.
import { PDFDocument } from 'pdf-lib';

let opening = 0;
let held: { bytes: Uint8Array; doc: Promise<PDFDocument> } | null = null;
/** The file read, a locked one too (isEncrypted says so). The same bytes asked again give the same reading. */
export function readingOf(bytes: Uint8Array): Promise<PDFDocument> {
  if (held?.bytes === bytes) return held.doc;
  const doc = PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  if (opening) held = { bytes, doc };
  return doc;
}
/** An opening starts, and is over (letReadingGo): several can go on at once. */
export function keepReading() { opening++; }
export function letReadingGo() { if (--opening <= 0) { opening = 0; held = null; } }
