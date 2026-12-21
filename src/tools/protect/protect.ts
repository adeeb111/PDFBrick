import { lockForm } from '../../secure/password';
import { PdfPermissionFlag as P } from '@embedpdf/models';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t } from '../../i18n/i18n';

/** Saves an encrypted copy (AES, by PDFium). The open file stays unlocked so you can keep working. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  /* a password that does not pass is said in the form, which opens again with the choices kept, so nothing typed is
     lost to a closed dialog (round 2, WEBTOOLS-1) */
  let said: string | undefined, kept = { print: true, copy: true, edit: false };
  let v: Awaited<ReturnType<typeof ctx.form>>, before = '';
  for (;;) {
    v = await ctx.form('Add password', [
      { k: 'text', id: 'user', label: 'Password to open the file', value: '', password: true, required: true },
      /* (typed twice only by a person at the form: the command line and an agent give it once, and the agent's run is
         shown to the person, password hidden, before anything is written) */
      ...(ctx.unattended ? [] : [{ k: 'text' as const, id: 'again', label: 'Type it again', value: '', password: true, required: true }]),
      { k: 'text', id: 'owner', label: 'Separate password to change permissions (optional)', value: '', password: true },
      { k: 'check', id: 'print', label: 'Allow printing', value: kept.print },
      { k: 'check', id: 'copy', label: 'Allow copying text and pictures', value: kept.copy },
      { k: 'check', id: 'edit', label: 'Allow changes (editing, comments, forms, pages)', value: kept.edit },
      { k: 'note', text: 'Write the password down. Nobody, including PDFBrick, can open the file without it.' },
    ], 'Save protected copy', said);
    if (!v) return;
    kept = { print: !!v.print, copy: !!v.copy, edit: !!v.edit };
    // the permissions password guards the same file: as short a one would let anyone lift the limits
    // the standard uses only the first 127 bytes of a password (UTF-8): a longer one would open here but not in readers
    // that follow it. 127 bytes is about 42 letters in Chinese or Bengali.
    const bytes = (s: string) => new TextEncoder().encode(s).length;
    said = !ctx.unattended && v.user !== v.again ? t('The two passwords are different. Type them again.')
      : String(v.user).length < 6 ? t('Use a password of at least 6 characters; a shorter one can be guessed in moments.')
      : String(v.owner) && String(v.owner).length < 6 ? t('Use a permissions password of at least 6 characters too, or leave it empty.')
      : bytes(String(v.user)) > 127 || bytes(String(v.owner)) > 127 ? t('That password is too long for PDF files: at most 127 Latin letters, or about 42 in Chinese or Bengali.')
      : undefined;
    if (!said) break;
    /* the command line, a workflow's saved answers or anything else that answers the same again is told once and stops */
    const now = JSON.stringify(v);
    if (ctx.unattended || now === before) { ctx.toast(`${said} ${t('Nothing was saved.')}`, 'bad'); return; }
    before = now;
  }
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
    /* normalised (NFKC) as PDF 2.0 asks, so the file opens however the same letters are typed elsewhere */
    const ok = await e.setDocumentEncryption(doc, lockForm(String(v.user)), lockForm(owner), flags).toPromise();
    if (!ok) throw new Error(t('Encryption failed.'));
    return new Uint8Array(await e.saveAsCopy(doc).toPromise());
  });
  ctx.download(`${baseName(ctx.docName())}-protected.pdf`, out);
  ctx.toast(t('The file open here is unchanged.'));
}
