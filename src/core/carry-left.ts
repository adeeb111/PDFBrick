// What does not come along when a PDF's pages are copied into another file (carry.ts), in words for the person: the new
// file can look the same without it, a signature above all.
import { PDFArray, PDFDict, PDFName, PDFDocument } from 'pdf-lib';
import { t } from '../i18n/i18n';

const N = (s: string) => PDFName.of(s);
/** One sentence for each. `take`: all of it, all but its attached files, or only some of its pages (fields and files that
 *  stay behind are then as asked). */
export function notCarried(doc: PDFDocument, name: string, take: 'all' | 'nofiles' | 'pages' = 'all'): string[] {
  const out: string[] = [], form = doc.catalog.lookup(N('AcroForm')), seen = new Set<unknown>();
  let signed = false, hidden = false;
  const walk = (list: unknown, kind: string, inValue: boolean) => {
    if (list instanceof PDFArray) for (let i = 0; i < list.size(); i++) {
      const f = list.lookup(i); if (!(f instanceof PDFDict) || seen.has(f)) continue; seen.add(f);
      const ft = f.lookup(N('FT'))?.toString() ?? kind, kids = f.lookup(N('Kids')), value = inValue || !!f.lookup(N('V'));
      if (ft === '/Sig' && value) signed = true;
      /* (the end of a branch that has no box on a page) */
      if (kids instanceof PDFArray && kids.size()) walk(kids, ft, value); else if (ft !== '/Sig' && value && f.lookup(N('Subtype')) !== N('Widget')) hidden = true;
    }
  };
  if (form instanceof PDFDict) walk(form.lookup(N('Fields')), '', false);
  if (signed) out.push(t('{name} is signed: the new file still shows the signature, but it no longer counts.', { name }));
  if (form instanceof PDFDict && form.has(N('XFA'))) out.push(t('{name} has a second form inside it (XFA), which does not come along: check the answers in the new file.', { name }));
  if (take !== 'pages' && hidden) out.push(t('{name} has answers with no box on a page, which do not come along.', { name }));
  if (take === 'all' && doc.catalog.has(N('AF'))) out.push(t('The files attached to {name} come along, but no longer as part of the document (an e-invoice’s data, say).', { name }));
  return out;
}
/** The same for a file whose pages were just taken into new ones (extract, split), as the end of the message. */
export async function leftOfPages(bytes: Uint8Array, name: string): Promise<string> {
  try { return notCarried(await PDFDocument.load(bytes, { updateMetadata: false }), name, 'pages').map(s => ` ${s}`).join(''); } catch { return ''; }
}
