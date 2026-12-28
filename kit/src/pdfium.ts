// PDFium for the kit: its one program file, read from the disk in Node and fetched in a page or a worker; in the app it
// is the same file the app already has. A file is open only for as long as one call takes.
import wasmUrl from '@embedpdf/pdfium/pdfium.wasm?url';
import { closeFile, dropPdfium, openFile, pdfiumRoom, useWasm, wasRefused } from '../../src/engine/text-read';
import { forgetGlyphs } from '../../src/engine/char-runs';
import { asset } from './asset';
import { Refused } from './types';

useWasm(() => asset(wasmUrl));

export type Opened = Awaited<ReturnType<typeof openFile>> & { key: string };
const FULL = 'It needs more memory than there is.';
/** What PDFium may take for a file besides the file itself and the picture made. */
const ROOM = 700 * 1024 * 1024;
let seq = 0;
/** Opens a PDF, runs `f` and closes it, so nothing of it stays in memory. */
export async function withPdf<T>(bytes: Uint8Array, f: (o: Opened & { /** a picture of this many bytes is made besides */ more(bytes: number): void }) => Promise<T>): Promise<T> {
  const key = `kit:${++seq}`;
  const more = (n: number) => pdfiumRoom(ROOM + bytes.length + n); more(0);
  try {
    const got = await f({ ...(await openFile({ key, bytes })), key, more });
    /* (it went without what it was refused: something is missing) */
    if (wasRefused()) throw new Refused('failed', FULL); return got;
  } catch (e) {
    if (wasRefused()) { dropPdfium(); throw new Refused('failed', FULL); }
    /* (PDFium itself fell over: a fresh one next time) */
    if (e instanceof WebAssembly.RuntimeError) { dropPdfium(); throw new Refused('failed', 'The file stopped the PDF reader.'); }
    const m = String((e as Error)?.message ?? e);
    if (/locked with a password/.test(m)) throw new Refused('locked', 'It is locked with a password.');
    if (/could not be read/.test(m)) throw new Refused('damaged', 'The file is damaged or cut short: it cannot be opened.');
    throw e;
  } finally { await closeFile(key).catch(() => {}); forgetGlyphs(key); }
}
