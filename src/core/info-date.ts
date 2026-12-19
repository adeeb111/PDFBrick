// The dates in a PDF's information, which many programs write in forms of their own (2023-01-15 instead of
// D:20230115): the document opens all the same, so a date that cannot be read never stops what is done with its pages.
import { PDFDict, PDFHexString, PDFName, PDFString, type PDFDocument } from 'pdf-lib';

export function infoDate(doc: PDFDocument, key: 'CreationDate' | 'ModDate'): Date | undefined {
  try { const d = key === 'CreationDate' ? doc.getCreationDate() : doc.getModificationDate(); if (d && !Number.isNaN(+d)) return d; } catch { /* not a PDF date: read below */ }
  const info = doc.context.lookup(doc.context.trailerInfo.Info), v = info instanceof PDFDict ? info.lookup(PDFName.of(key)) : undefined;
  if (!(v instanceof PDFString || v instanceof PDFHexString)) return undefined;
  const d = new Date(v.decodeText().trim());
  return Number.isNaN(+d) ? undefined : d;
}
/** A text of the PDF's information (title, author…); one written as something other than text is left out. */
export function infoText(read: () => string | undefined): string | undefined { try { return read(); } catch { return undefined; } }

/** A web address as a PDF keeps it: 7-bit text, with the marks that end or nest a string escaped. */
export const uriString = (u: string) => PDFString.of(u.replace(/[^\x20-\x7e]+/gu, c => { try { return encodeURIComponent(c); } catch { return ''; } }).replace(/[\\()]/g, c => `\\${c}`));
