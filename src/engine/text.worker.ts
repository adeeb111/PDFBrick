// A PDF's text letter by letter, read in a worker of its own with PDFium: for each letter its character, whether
// PDFium made it up (a space it put between words), whether the file's table could not turn it into a character,
// its exact box, its true size (the font size times the text's scale), its font and colour, and which text object
// drew it. The page view's engine gives only words in whole points, without these; editing a PDF's text and turning
// a PDF into Word or PowerPoint need them (Bangla, Hindi, Thai, Arabic, sizes in Chrome's PDFs).
import wasmUrl from '@embedpdf/pdfium/pdfium.wasm?url';
import { readPage, closeFile, useWasm, type Req } from './text-read';
export type { Rule, Flat, PageChars, Char, FontRef } from './text-read';

useWasm(async () => new Uint8Array(await (await fetch(wasmUrl)).arrayBuffer()));

self.onmessage = async (e: MessageEvent<Req>) => {
  /* a file closed: let go of it */
  if (e.data.close) { await closeFile(e.data.key); return; }
  try { const res = await readPage(e.data); (self as unknown as Worker).postMessage({ id: e.data.id, ...res }); }
  catch (err) { (self as unknown as Worker).postMessage({ id: e.data.id, error: (err as Error).message }); }
};
