// A damaged PDF is never shown as if it were whole (R1, PB-R1-002). The editor's reader (pdf-lib) skips objects it
// cannot read and quietly opened a 10-page file as 4 blank pages. A file counts as damaged only when pages are lost:
// it cannot be read at all, or fewer pages are found than its own page tree states. A stray unreadable object that
// costs nothing (common in sloppy but readable files) is not damage, and an encrypted file is left to the password
// step (its objects cannot be read before it is unlocked). For a damaged file PDFium (the page renderer, which reads
// leniently and rebuilds the cross-reference table) makes a repaired copy, and whichever reading keeps more pages is
// opened, as a new unsaved file, with what was found said.
import { PDFArray, PDFDocument, PDFName, PDFNumber, PDFDict, PDFRawStream, PDFRef } from 'pdf-lib';
import { readingOf } from './reading';

export interface Damage {
  /** The bytes to open: the repaired copy, or the file itself when the repair kept no more. */
  bytes: Uint8Array;
  /** Pages that could be read. */
  pages: number;
  /** Pages the file says it has, when it says (null: not readable). */
  declared: number | null;
  repaired: boolean;
  /** Both readers find the same pages, fewer than the file states: most often only its stated count is wrong. It opens
   *  under its own name with the count said, not called damaged; Save still asks where to save, since pages the file
   *  states could be beyond both readers, and the original is never written over (round 1, CODE-2). */
  countOnly: boolean;
}

/** The file from its header on, when more than 1 KB stands before it (an e-mail's or a printer's own lines): the page
 *  renderer looks no further than that, and showed the file blank. */
export function fromHeader(b: Uint8Array): Uint8Array {
  const at = new TextDecoder('latin1').decode(b.subarray(0, 64 * 1024)).indexOf('%PDF-');
  return at > 1019 ? b.slice(at) : b;
}

/** The page count the file's own page tree states. */
function declaredPages(doc: PDFDocument): number | null {
  try {
    const pages = doc.catalog.lookup(PDFName.of('Pages'), PDFDict);
    const n = pages.lookup(PDFName.of('Count'));
    return n instanceof PDFNumber ? n.asNumber() : null;
  } catch { return null; }
}

async function pagesIn(bytes: Uint8Array): Promise<{ n: number; drawn: number; declared: number | null } | null> {
  try {
    const d = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    return { n: d.getPageCount(), drawn: d.getPages().filter(p => { try { return !!p.node.Contents(); } catch { return false; } }).length, declared: declaredPages(d) };
  } catch { return null; }
}

/** 'ok' (whole, or encrypted: the password step decides), or 'damaged' (unreadable, or pages lost). */
export async function checkPdf(bytes: Uint8Array): Promise<'ok' | 'damaged'> {
  let d: PDFDocument;
  try { d = await readingOf(bytes); }
  catch { return 'damaged'; }
  if (d.isEncrypted) return 'ok';
  let n: number;
  /* the page tree is read lazily: a file cut short loads, then fails on its pages */
  try { n = d.getPageCount(); } catch { return 'damaged'; }
  const declared = declaredPages(d);
  return declared !== null && n < declared ? 'damaged' : 'ok';
}

/** Pages (from 1) whose content the file names but does not hold, or holds cut short: they open, and show nothing or only
 *  their first lines. About 32 MB of drawing is looked at, a little at a time, so the window goes on answering. */
export async function cutPages(bytes: Uint8Array): Promise<number[]> {
  let d: PDFDocument; try { d = await readingOf(bytes); } catch { return []; }
  if (d.isEncrypted) return [];
  const out: number[] = [], { Inflate } = await import('fflate'); let left = 32 * 1024 * 1024, since = performance.now();
  const breathe = async () => { if (performance.now() - since > 25) { await new Promise(r => setTimeout(r)); since = performance.now(); } };
  /* (read without its two first bytes and its checksum: a stream that lacks only the checksum, or only says at its end that
     more could follow, is read in full by every reader) */
  const whole = async (s: PDFRawStream) => {
    const f = d.context.lookup(s.dict.get(PDFName.of('Filter'))), c = s.contents, end = c.length;
    if (!(f === PDFName.of('FlateDecode') || (f instanceof PDFArray && f.size() === 1 && f.lookup(0) === PDFName.of('FlateDecode'))) || left <= 0 || end < 3) return true;
    let ended = false;
    try {
      const u = new Inflate((x, last) => { left -= x.length; if (last) ended = true; });
      for (let at = 2; at < end && !ended && left > 0; at += 65536) { u.push(c.subarray(at, Math.min(end, at + 65536)), at + 65536 >= end); await breathe(); }
    } catch { ended = false; }
    const tail = (k: number) => c[end - k - 4] === 0 && c[end - k - 3] === 0 && c[end - k - 2] === 0xff && c[end - k - 1] === 0xff;
    return ended || left <= 0 || tail(0) || tail(4) || tail(1);
  };
  const pages = d.getPages();
  for (let i = 0; i < pages.length; i++) {
    await breathe();
    try {
      const raw = pages[i].node.get(PDFName.of('Contents')), c = raw instanceof PDFRef ? d.context.lookup(raw) : raw, parts = c instanceof PDFArray ? c.asArray() : raw ? [raw] : [];
      for (const x of parts) { const o = x instanceof PDFRef ? d.context.lookup(x) : x; if (o === undefined || (o instanceof PDFRawStream && !await whole(o))) { out.push(i + 1); break; } }
    } catch { out.push(i + 1); }
  }
  return out;
}

/** For a damaged file: the best reading of it. `repair` is PDFium's rebuilt copy (null when it could not read the
 *  file either). Null when nothing could read any page. */
export async function bestReading(bytes: Uint8Array, repair: () => Promise<Uint8Array | null>): Promise<Damage | null> {
  const own = await pagesIn(bytes);
  let fixed: Uint8Array | null = null;
  try { fixed = await repair(); } catch { fixed = null; }
  const mended = fixed ? await pagesIn(fixed) : null;
  const declared = [own?.declared, mended?.declared].find(n => typeof n === 'number' && n > 0) ?? null;
  if (own && own.n >= 1 && mended && mended.n === own.n && mended.drawn <= own.drawn) return { bytes, pages: own.n, declared, repaired: false, countOnly: true };
  /* (more pages, but fewer with anything on them, is not the better reading) */
  if (mended && mended.n >= 1 && mended.n >= (own?.n ?? 0) && mended.drawn >= (own?.drawn ?? 0)) return { bytes: fixed!, pages: mended.n, declared, repaired: true, countOnly: false };
  /* (the page renderer reads nothing of it: only its page count is wrong, so a copy with the right one is what opens) */
  if (own && own.n >= 1 && !mended) {
    try {
      const d = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      d.catalog.lookup(PDFName.of('Pages'), PDFDict).set(PDFName.of('Count'), PDFNumber.of(own.n));
      return { bytes: await d.save({ useObjectStreams: false }), pages: own.n, declared, repaired: true, countOnly: false };
    } catch { /* as it is, below */ }
  }
  if (own && own.n >= 1) return { bytes, pages: own.n, declared, repaired: false, countOnly: false };
  return null;
}
