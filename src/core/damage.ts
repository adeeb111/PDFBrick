// A damaged PDF is never shown as if it were whole (R1, PB-R1-002). The editor's reader (pdf-lib) skips objects it
// cannot read and quietly opened a 10-page file as 4 blank pages. Here a PDF is first read strictly; when that fails,
// PDFium (the page renderer, which reads damaged files leniently and rebuilds the cross-reference table) makes a
// repaired copy, and whichever reading keeps more pages is opened, as a new unsaved file, with what was found said.
import { PDFDocument, PDFName, PDFNumber, PDFDict } from 'pdf-lib';

export interface Damage {
  /** The bytes to open: the repaired copy, or the file itself when the repair kept no more. */
  bytes: Uint8Array;
  /** Pages that could be read. */
  pages: number;
  /** Pages the file says it has, when it says (null: not readable). */
  declared: number | null;
  repaired: boolean;
}

/** The page count the file's own page tree states. */
function declaredPages(doc: PDFDocument): number | null {
  try {
    const pages = doc.catalog.lookup(PDFName.of('Pages'), PDFDict);
    const n = pages.lookup(PDFName.of('Count'));
    return n instanceof PDFNumber ? n.asNumber() : null;
  } catch { return null; }
}

async function pagesIn(bytes: Uint8Array): Promise<{ n: number; declared: number | null } | null> {
  try {
    const d = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    return { n: d.getPageCount(), declared: declaredPages(d) };
  } catch { return null; }
}

/** True when every object of the file reads cleanly. Encryption is not damage. */
export async function readsCleanly(bytes: Uint8Array): Promise<boolean> {
  // the page tree is read lazily: walking it is part of reading the file (a cut-off file loads, then has no pages)
  try { const d = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: true }); return d.getPageCount() > 0; }
  catch { return false; }
}

/** For a file that does not read cleanly: the best reading of it. `repair` is PDFium's rebuilt copy (null when it
 *  could not read the file either). Null when nothing could read any page. */
export async function bestReading(bytes: Uint8Array, repair: () => Promise<Uint8Array | null>): Promise<Damage | null> {
  const own = await pagesIn(bytes);
  let fixed: Uint8Array | null = null;
  try { fixed = await repair(); } catch { fixed = null; }
  const mended = fixed ? await pagesIn(fixed) : null;
  const declared = [own?.declared, mended?.declared].find(n => typeof n === 'number' && n > 0) ?? null;
  if (mended && mended.n >= 1 && mended.n >= (own?.n ?? 0)) return { bytes: fixed!, pages: mended.n, declared, repaired: true };
  if (own && own.n >= 1) return { bytes, pages: own.n, declared, repaired: false };
  return null;
}
