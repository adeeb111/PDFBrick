// How pdf-lib runs inside PDFBrick, set once for every place that uses it (imported first by main.ts).
//
// Pauses: pdf-lib stops for the browser after every 100 objects it reads and every 50 it writes, and a browser makes
// each stop last about 5 ms. A 3 MB guide with 70,000 objects spent 20 of its 24 seconds opening on that. With more
// objects between stops the window still gets its turn many times a second.
//
// Unpacking: a small stream can unpack to gigabytes. inspect/stream.ts keeps the engines that only look at a file to a
// small ceiling; this is the last one, for every stream pdf-lib unpacks itself (a file's object lists as it opens,
// pictures, fonts): past it the stream is unreadable, as a damaged one is, instead of the window running out of memory.
//
// Drawing: pdf-lib puts q … Q round a page's content before it draws on it. A page that leaves a q of its own open (many
// programs do) still had its scale and place on then, so a stamp, a number or a form's answers landed somewhere else.
import { PDFArray, PDFDocument, PDFContext, PDFName, PDFPageLeaf, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { streamText, tokens } from './content';

const OBJECTS_PER_PAUSE = 1500;
/** As large as the largest file PDFBrick opens. */
export const MAX_UNPACKED = 512 * 1024 * 1024;

type Decoder = { ensureBuffer(n: number): Uint8Array };
const done = Symbol.for('pdfbrick.pdf-lib-limits');
/** How many q a page's content leaves open. */
function leftOpen(leaf: PDFPageLeaf): number {
  const src = streamText({ context: leaf.context } as PDFDocument, leaf.Contents());
  if ((src.match(/\bq\b/g) ?? []).length === (src.match(/\bQ\b/g) ?? []).length) return 0;
  let open = 0;
  for (const k of tokens(src)) if (k.t === 'op') { if (k.v === 'q') open++; else if (k.v === 'Q' && open) open--; }
  return open;
}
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

  const wrap = PDFPageLeaf.prototype.wrapContentStreams;
  PDFPageLeaf.prototype.wrapContentStreams = function (this: PDFPageLeaf, start, end) {
    const open = leftOpen(this), list = this.Contents();
    if (open && list instanceof PDFArray) list.push(this.context.register(this.context.stream('Q\n'.repeat(open))));
    return wrap.call(this, start, end);
  };

  /* a box may name any two opposite corners ([612 792 0 0]); pdf-lib read that one as a page of negative size */
  const rectangle = PDFArray.prototype.asRectangle;
  PDFArray.prototype.asRectangle = function (this: PDFArray) {
    const { x, y, width: w, height: h } = rectangle.call(this);
    return { x: Math.min(x, x + w), y: Math.min(y, y + h), width: Math.abs(w), height: Math.abs(h) };
  };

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
