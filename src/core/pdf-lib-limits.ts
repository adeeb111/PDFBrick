// How pdf-lib runs inside PDFBrick, set once for every place that uses it (imported first by main.ts).
//
// Pauses: pdf-lib stops for the browser after every 100 objects it reads and every 50 it writes, and a browser makes
// each stop last about 5 ms. A 3 MB guide with 70,000 objects spent 20 of its 24 seconds opening on that. With more
// objects between stops the window still gets its turn many times a second.
//
// Unpacking: a small stream can unpack to gigabytes. inspect/stream.ts keeps the engines that only look at a file to a
// small ceiling; this is the last one, for every stream pdf-lib unpacks itself (a file's object lists as it opens,
// pictures, fonts): past it the stream is unreadable, as a damaged one is, instead of the window running out of memory.
import { PDFDocument, PDFContext, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';

const OBJECTS_PER_PAUSE = 1500;
/** As large as the largest file PDFBrick opens. */
export const MAX_UNPACKED = 512 * 1024 * 1024;

type Decoder = { ensureBuffer(n: number): Uint8Array };
const done = Symbol.for('pdfbrick.pdf-lib-limits');
const marked = PDFDocument as unknown as Record<symbol, boolean>;

if (!marked[done]) {
  marked[done] = true;
  const load = PDFDocument.load;
  PDFDocument.load = (pdf, options) => load.call(PDFDocument, pdf, { parseSpeed: OBJECTS_PER_PAUSE, ...options });
  const save = PDFDocument.prototype.save;
  PDFDocument.prototype.save = function (this: PDFDocument, options) { return save.call(this, { objectsPerTick: OBJECTS_PER_PAUSE, ...options }); };

  /* a picture that is a slice of a larger buffer: pdf-lib reads a JPEG from the buffer's start, so it is given a copy */
  const jpg = PDFDocument.prototype.embedJpg;
  PDFDocument.prototype.embedJpg = function (this: PDFDocument, b) { return jpg.call(this, b instanceof Uint8Array && (b.byteOffset || b.byteLength !== b.buffer.byteLength) ? new Uint8Array(b) : b); };

  /* every decoder grows its buffer through ensureBuffer, on the class they share (which pdf-lib does not export) */
  const ctx = PDFContext.create();
  let p: object | null = decodePDFRawStream(PDFRawStream.of(ctx.obj({ Filter: PDFName.of('ASCIIHexDecode') }), new Uint8Array([0x3e])));
  while (p && !Object.prototype.hasOwnProperty.call(p, 'ensureBuffer')) p = Object.getPrototypeOf(p) as object | null;
  if (p) {
    const proto = p as Decoder, grow = proto.ensureBuffer;
    proto.ensureBuffer = function (this: Decoder, n: number) {
      if (n > MAX_UNPACKED) throw new Error('a part of this PDF unpacks to more than 512 MB');
      return grow.call(this, n);
    };
  }
}
