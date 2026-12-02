// A QR code for any text. Text goes in as UTF-8 (the library's default keeps one byte of each character, so Japanese
// text came out as other characters and "café" as "caf?" on phones), and a code is drawn as one filled path.
import qrcode from 'qrcode-generator';
import { PDFOperator, PDFNumber, setFillingRgbColor, fill, type PDFPage } from 'pdf-lib';

qrcode.stringToBytes = (s: string) => Array.from(new TextEncoder().encode(s));

/** The code for text (error correction M unless said); throws when the text is too long for any QR code. */
export function qrFor(text: string, level: 'L' | 'M' | 'Q' | 'H' = 'M') {
  const qr = qrcode(0, level);
  qr.addData(text, 'Byte');
  qr.make();
  return qr;
}

/** The quiet zone the QR standard asks for round a code, in modules. */
export const QUIET = 4;

/** The smallest module a phone camera reads reliably: about 0.3 mm, in points. */
export const MIN_MODULE = (0.3 * 72) / 25.4;

/** The dark modules of a code as one filled path (each row's runs of dark modules one rectangle), in the current
 *  space, from x, y with modules m wide and rows going the way y grows. A few kilobytes, where a rectangle each
 *  took megabytes for a long text. */
export function drawQrModules(page: PDFPage, qr: ReturnType<typeof qrFor>, x: number, y: number, m: number) {
  const n = qr.getModuleCount(), r3 = (v: number) => PDFNumber.of(Math.round(v * 1000) / 1000), ops: PDFOperator[] = [setFillingRgbColor(0, 0, 0)];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!qr.isDark(r, c)) continue;
    let e = c; while (e + 1 < n && qr.isDark(r, e + 1)) e++;
    /* a hair taller than a module, so no light line shows between rows */
    ops.push(PDFOperator.of('re' as never, [r3(x + c * m), r3(y + r * m), r3((e - c + 1) * m), r3(m + 0.05)]));
    c = e;
  }
  ops.push(fill());
  page.pushOperators(...ops);
}
