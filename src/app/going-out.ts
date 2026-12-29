// What is written when an open document leaves PDFBrick as a PDF. One from a rights server stays protected; one whose
// author limits what may be done with it keeps those limits, so saving is not a way round them; any other goes as it is.
import { PdfPermissionFlag as P } from '@embedpdf/models';
import { rightsOf, type Rights } from '../core/rights';
import { renderer } from './state';
import { t } from '../i18n/i18n';

/** Whether something is not allowed with it. */
export const limited = (r: Readonly<Rights>) => r.source !== 'none' && !(r.print && !r.lowPrint && r.copy && r.edit && r.annotate && r.fill && r.assemble);
function flagsOf(r: Readonly<Rights>): number {
  let f: number = P.ExtractForAccessibility;
  if (r.print) f |= r.lowPrint ? P.Print : P.Print | P.PrintHighQuality;
  if (r.copy) f |= P.CopyContents;
  if (r.edit) f |= P.ModifyContents;
  if (r.annotate) f |= P.ModifyAnnotations;
  if (r.fill) f |= P.FillForms;
  if (r.assemble) f |= P.AssembleDocument;
  return f;
}

/** The PDF as it goes out. Opens without a password; the one that would lift the limits is made here and kept nowhere
 *  (the author's own, in the original file, is not known). */
export async function goingOut(docId: string, pdf: Uint8Array): Promise<Uint8Array> {
  const r = rightsOf(docId);
  if (r.source === 'server') return (await import('./rights-window')).forSaving(docId, pdf);
  if (!limited(r)) return pdf;
  const nobodys = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  return renderer.withDoc(pdf, async (e, doc) => {
    if (!await e.setDocumentEncryption(doc, '', nobodys, flagsOf(r)).toPromise()) throw new Error(t('Encryption failed.'));
    return new Uint8Array(await e.saveAsCopy(doc).toPromise());
  });
}
/** Whether it may be kept somewhere as plain bytes (a project, for one). */
export const plainAllowed = (docId: string) => { const r = rightsOf(docId); return r.source !== 'server' && !limited(r); };
