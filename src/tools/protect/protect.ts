import { PdfPermissionFlag as P } from '@embedpdf/models';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t } from '../../i18n/i18n';

/** Saves an encrypted copy (AES, by PDFium). The open file stays unlocked so you can keep working. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const v = await ctx.form('Add password', [
    { k: 'text', id: 'user', label: 'Password to open the file', value: '', password: true, required: true },
    { k: 'text', id: 'again', label: 'Type it again', value: '', password: true, required: true },
    { k: 'text', id: 'owner', label: 'Separate password to change permissions (optional)', value: '', password: true },
    { k: 'check', id: 'print', label: 'Allow printing', value: true },
    { k: 'check', id: 'copy', label: 'Allow copying text and pictures', value: true },
    { k: 'check', id: 'edit', label: 'Allow changes (editing, comments, forms, pages)', value: false },
    { k: 'note', text: 'Write the password down. Nobody, including PDFBrick, can open the file without it.' },
  ], 'Save protected copy');
  if (!v) return;
  if (v.user !== v.again) { ctx.toast(t('The two passwords are different. Nothing was saved.'), 'bad'); return; }
  if (String(v.user).length < 6) { ctx.toast(t('Use a password of at least 6 characters; a shorter one can be guessed in moments. Nothing was saved.'), 'bad'); return; }
  // the permissions password guards the same file: as short a one would let anyone lift the limits
  if (String(v.owner) && String(v.owner).length < 6) { ctx.toast(t('Use a permissions password of at least 6 characters too, or leave it empty. Nothing was saved.'), 'bad'); return; }
  // the standard uses only the first 127 bytes of a password (UTF-8): a longer one would open here but not in readers
  // that follow it. 127 bytes is about 42 letters in Chinese or Bengali.
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  if (bytes(String(v.user)) > 127 || bytes(String(v.owner)) > 127) { ctx.toast(t('That password is too long for PDF files: at most 127 Latin letters, or about 42 in Chinese or Bengali. Nothing was saved.'), 'bad'); return; }
  let flags = P.ExtractForAccessibility;
  if (v.print) flags |= P.Print | P.PrintHighQuality;
  if (v.copy) flags |= P.CopyContents;
  if (v.edit) flags |= P.ModifyContents | P.ModifyAnnotations | P.FillForms | P.AssembleDocument;
  // no permissions password given: with every permission allowed the open password serves for both; with a limit, a
  // random one nobody knows, since opening with the permissions password lifts every limit
  const limited = !v.print || !v.copy || !v.edit;
  const random = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  const owner = String(v.owner) || (limited ? random() : String(v.user));
  const out = await ctx.renderer.withDoc(ctx.controller.current(id).bytes, async (e, doc) => {
    const ok = await e.setDocumentEncryption(doc, String(v.user), owner, flags).toPromise();
    if (!ok) throw new Error(t('Encryption failed.'));
    return new Uint8Array(await e.saveAsCopy(doc).toPromise());
  });
  ctx.download(`${baseName(ctx.docName())}-protected.pdf`, out);
  ctx.toast(t('Protected copy saved to your downloads. The file open here is unchanged.'));
}
