// The one place a PDF gets a password. What comes out was opened again with it, and could not be opened without it: a lock
// that did not work must be an error, never a file that only looks protected.
import { PdfPermissionFlag as P } from '@embedpdf/models';
import type { Renderer } from '../engine/pdfium';
import { may, refused, rightsOf, type Rights, type What } from '../core/rights';
import { lockForm } from './password';
import { t } from '../i18n/i18n';

const ALL = P.Print | P.PrintHighQuality | P.CopyContents | P.ModifyContents | P.ModifyAnnotations | P.FillForms | P.AssembleDocument;

/** What a document's rights are as a lock's permissions. */
export function flagsOf(r: Readonly<Rights>): number {
  let f: number = P.ExtractForAccessibility;
  if (r.print) f |= r.lowPrint ? P.Print : P.Print | P.PrintHighQuality;
  if (r.copy) f |= P.CopyContents;
  if (r.edit) f |= P.ModifyContents;
  if (r.annotate) f |= P.ModifyAnnotations;
  if (r.fill) f |= P.FillForms;
  if (r.assemble) f |= P.AssembleDocument;
  return f;
}
/** The three choices of a form, as permissions. */
export const flagsFor = (v: { print?: unknown; copy?: unknown; edit?: unknown }): number =>
  P.ExtractForAccessibility | (v.print ? P.Print | P.PrintHighQuality : 0) | (v.copy ? P.CopyContents : 0) | (v.edit ? P.ModifyContents | P.ModifyAnnotations | P.FillForms | P.AssembleDocument : 0);

const CHANGES: What[] = ['edit', 'annotate', 'fill', 'assemble'];
/** Why a copy of this document may not be made with these choices, or '': nobody is given more than its own author allows. */
export function tooMuch(docId: string, v: { print?: unknown; copy?: unknown; edit?: unknown }): string {
  const no = ([...(v.print ? ['print'] : []), ...(v.copy ? ['copy'] : []), ...(v.edit ? CHANGES : [])] as What[]).find(w => !may(docId, w));
  return no ? refused(no, rightsOf(docId)) : '';
}

/** Why a password cannot be used, or ''. */
export function passwordProblem(user: string, owner = '', limited = false): string {
  /* the standard uses only the first 127 bytes of a password (UTF-8): a longer one would open here but not in readers that
     follow it. 127 bytes is about 42 letters in Chinese or Bengali. */
  const bytes = (s: string) => new TextEncoder().encode(lockForm(s)).length;
  if (user.length < 6) return t('Use a password of at least 6 characters; a shorter one can be guessed in moments.');
  /* (the permissions password guards the same file: as short a one would let anyone lift the limits) */
  if (owner && owner.length < 6) return t('Use a permissions password of at least 6 characters too, or leave it empty.');
  if (owner && lockForm(owner) === lockForm(user) && limited) return t('Use another password for the permissions: with the same one, anyone who opens the file could lift the limits.');
  if (bytes(user) > 127 || bytes(owner) > 127) return t('That password is too long for PDF files: at most 127 Latin letters, or about 42 in Chinese or Bengali.');
  return '';
}

/** A locked copy (AES-256, by PDFium). `user`: the password to open it ('' : none, only limits). `owner`: the one that lifts
 *  the limits; without it, a file without limits has one password for both, and a limited one gets a random one that nobody
 *  knows, since opening with it lifts every limit. */
export async function lockWithPassword(renderer: Pick<Renderer, 'withDoc'>, pdf: Uint8Array, { user, owner, flags }: { user: string; owner?: string; flags: number }): Promise<Uint8Array> {
  const failed = () => new Error(t('Encryption failed.')), limited = (flags & ALL) !== ALL;
  /* (normalised as PDF 2.0 asks, so the file opens however the same letters are typed elsewhere) */
  const open = lockForm(user), change = owner ? lockForm(owner) : !limited && open ? open : [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  let pages = 0;
  const out = await renderer.withDoc(pdf, async (e, doc) => {
    pages = doc.pages.length;
    if (!await e.setDocumentEncryption(doc, open, change, flags).toPromise()) throw failed();
    return new Uint8Array(await e.saveAsCopy(doc).toPromise());
  });
  const opens = (pw?: string) => renderer.withDoc(out, async (e, doc) => ({ pages: doc.pages.length, owner: await e.isOwnerUnlocked(doc).toPromise() }), pw).catch(() => null);
  const mine = await opens(open || undefined);
  if (!mine || mine.pages !== pages || (limited && mine.owner) || (open && await opens())) throw failed();
  return out;
}
