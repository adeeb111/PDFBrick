// Drops objects nothing points to any more (left behind by edits, deleted pages, replaced images).
import { PDFDocument, PDFRef, PDFDict, PDFArray, PDFStream, type PDFObject } from 'pdf-lib';

export function collectGarbage(doc: PDFDocument): number {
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
  let n = 0;
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!seen.has(ref.toString())) { ctx.delete(ref); n++; }
  return n;
}
