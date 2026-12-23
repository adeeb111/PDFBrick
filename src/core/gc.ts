// Drops objects nothing points to any more (left behind by edits, deleted pages, replaced images).
import { PDFDocument, PDFRef, PDFDict, PDFArray, PDFStream, PDFName, type PDFObject } from 'pdf-lib';

/* PDFBrick's list of the art it drew ([page, stream] pairs) points at pages, but must not keep a deleted page in the
   file: pairs for pages no longer in the document go before anything is marked */
export const ART_KEYS = ['PDFBrickArt', 'OrkpdfArt'].map(k => PDFName.of(k));
/* the pages, read from the page tree itself (pdf-lib's own list is not updated when a page is removed) */
function pageRefs(doc: PDFDocument): Set<string> {
  const out = new Set<string>(), seen = new Set<string>(), KIDS = PDFName.of('Kids');
  const walk = (r: PDFObject | undefined) => {
    if (!(r instanceof PDFRef) || seen.has(r.toString())) return;
    seen.add(r.toString());
    const node = doc.context.lookup(r);
    if (!(node instanceof PDFDict)) return;
    const kids = node.lookup(KIDS);
    if (kids instanceof PDFArray) for (const k of kids.asArray()) walk(k); else out.add(r.toString());
  };
  walk(doc.catalog.get(PDFName.of('Pages')));
  return out;
}
function dropArtOfGonePages(doc: PDFDocument) {
  let live: Set<string> | null = null;
  for (const key of ART_KEYS) {
    const arr = doc.catalog.lookup(key);
    if (!(arr instanceof PDFArray)) continue;
    live ??= pageRefs(doc);
    const items = arr.asArray(), keep: PDFObject[] = [];
    for (let k = 0; k + 1 < items.length; k += 2) if (items[k] instanceof PDFRef && live.has(items[k].toString())) keep.push(items[k], items[k + 1]);
    if (keep.length === items.length) continue;
    if (keep.length) doc.catalog.set(key, doc.context.obj(keep)); else doc.catalog.delete(key);
  }
}

/** The objects reachable from the trailer (the catalog, the document info and the encryption dictionary). */
export function reachable(doc: PDFDocument): Set<string> {
  const ctx = doc.context, seen = new Set<string>(), stack: PDFObject[] = [];
  const t = ctx.trailerInfo;
  for (const r of [t.Root, t.Info, t.Encrypt]) if (r) stack.push(r as PDFObject);
  while (stack.length) {
    const o = stack.pop()!;
    if (o instanceof PDFRef) { const k = o.toString(); if (seen.has(k)) continue; seen.add(k); const v = ctx.lookup(o); if (v) stack.push(v); }
    else if (o instanceof PDFDict) for (const [, v] of o.entries()) stack.push(v);
    else if (o instanceof PDFArray) for (const v of o.asArray()) stack.push(v);
    else if (o instanceof PDFStream) for (const [, v] of o.dict.entries()) stack.push(v);
  }
  return seen;
}

export function collectGarbage(doc: PDFDocument): number {
  dropArtOfGonePages(doc);
  const ctx = doc.context, seen = reachable(doc);
  let n = 0;
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!seen.has(ref.toString())) { ctx.delete(ref); n++; }
  return n;
}

/** Whether the document holds a signature (a signature dictionary or a byte range): its bytes must stay as they are. */
function holdsSignatureDict(doc: PDFDocument): boolean {
  const BR = PDFName.of('ByteRange'), TYPE = PDFName.of('Type'), SIG = PDFName.of('Sig'), DTS = PDFName.of('DocTimeStamp'), V = PDFName.of('V');
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    const d = o instanceof PDFDict ? o : o instanceof PDFStream ? o.dict : null;
    if (!d) continue;
    if (d.has(BR)) return true;
    const ty = d.get(TYPE);
    if (ty === SIG || ty === DTS) return true;
    /* (a field's value may be written in the field itself) */
    const v = d.get(V);
    if (v instanceof PDFDict && v.has(BR)) return true;
  }
  return false;
}

/* whether the file's last cross-reference section is a stream (as pdf-lib writes it with object streams) */
function endsWithXrefStream(bytes: Uint8Array): boolean {
  const tail = new TextDecoder('latin1').decode(bytes.subarray(Math.max(0, bytes.length - 1024)));
  const all = [...tail.matchAll(/startxref\s+(\d+)/g)], m = all[all.length - 1];
  if (!m) return true;
  const at = Number(m[1]);
  if (!(at >= 0 && at + 4 <= bytes.length)) return true;
  return new TextDecoder('latin1').decode(bytes.subarray(at, at + 4)) !== 'xref';
}

/**
 * The one tidy every change and every new document goes through before it is kept: objects nothing points to (an old
 * form answer's drawing, a deleted page's content, objects an earlier save of the file had freed) are dropped and the
 * file is written again. Null when there is nothing to drop, or when the file must keep its bytes: a signed file (its
 * signature covers them) or an encrypted one.
 */
export async function withoutUnusedObjects(doc: PDFDocument, bytes: Uint8Array): Promise<Uint8Array | null> {
  if (doc.context.trailerInfo.Encrypt || doc.isEncrypted) return null;
  const seen = reachable(doc);
  let unused = false;
  for (const [ref] of doc.context.enumerateIndirectObjects()) if (!seen.has(ref.toString())) { unused = true; break; }
  if (!unused || holdsSignatureDict(doc)) return null;
  collectGarbage(doc);
  return doc.save({ useObjectStreams: endsWithXrefStream(bytes), updateFieldAppearances: false, addDefaultPage: false });
}
