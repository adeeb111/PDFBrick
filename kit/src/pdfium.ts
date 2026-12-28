// PDFium for the kit: its one program file, read from the disk in Node and fetched in a page or a worker; in the app it
// is the same file the app already has. A file is open only for as long as one call takes.
import wasmUrl from '@embedpdf/pdfium/pdfium.wasm?url';
import { closeFile, dropPdfium, openFile, useWasm } from '../../src/engine/text-read';
import { forgetGlyphs } from '../../src/engine/char-runs';
import { asset } from './asset';
import { Refused } from './types';

useWasm(() => asset(wasmUrl));

export type Opened = Awaited<ReturnType<typeof openFile>> & { key: string };
let seq = 0;
/** Opens a PDF, runs `f` and closes it, so nothing of it stays in memory. */
export async function withPdf<T>(bytes: Uint8Array, f: (o: Opened) => Promise<T>): Promise<T> {
  const key = `kit:${++seq}`;
  try { return await f({ ...(await openFile({ key, bytes })), key }); }
  catch (e) {
    /* (PDFium itself fell over: a fresh one next time) */
    if (e instanceof WebAssembly.RuntimeError) { dropPdfium(); throw new Refused('failed', 'The file stopped the PDF reader.'); }
    const m = String((e as Error)?.message ?? e);
    if (/locked with a password/.test(m)) throw new Refused('locked', 'It is locked with a password.');
    if (/could not be read/.test(m)) throw new Refused('damaged', 'The file is damaged or cut short: it cannot be opened.');
    throw e;
  } finally { await closeFile(key).catch(() => {}); forgetGlyphs(key); }
}
