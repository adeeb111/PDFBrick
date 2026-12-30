import { flagsFor, flagsOf, lockWithPassword, passwordProblem, tooMuch } from '../../secure/lock';
import { limited, rightsOf } from '../../core/rights';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t } from '../../i18n/i18n';

/** Saves an encrypted copy (AES, by PDFium). The open file stays unlocked so you can keep working. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const signed = await (await import('../../inspect/doc-tests')).isSigned(ctx.controller.current(id).bytes);
  /* a password that does not pass is said in the form, which opens again with the choices kept, so nothing typed is
     lost to a closed dialog (round 2, WEBTOOLS-1) */
  let said: string | undefined, kept = { print: true, copy: true, edit: false };
  let v: Awaited<ReturnType<typeof ctx.form>>, before = '';
  for (;;) {
    v = await ctx.form('Add password', [
      { k: 'text', id: 'user', label: 'Password to open the file', value: '', password: true, required: true },
      { k: 'text', id: 'again', label: 'Type it again', value: '', password: true, required: true },
      { k: 'text', id: 'owner', label: 'Separate password to change permissions (optional)', value: '', password: true },
      { k: 'check', id: 'print', label: 'Allow printing', value: kept.print },
      { k: 'check', id: 'copy', label: 'Allow copying text and pictures', value: kept.copy },
      { k: 'check', id: 'edit', label: 'Allow changes (editing, comments, forms, pages)', value: kept.edit },
      ...(signed ? [{ k: 'note' as const, text: 'This document is signed. Its signatures will not count in the copy.' }] : []),
      { k: 'note', text: 'Write the password down. Nobody, including PDFBrick, can open the file without it.' },
    ], 'Save protected copy', said);
    if (!v) return;
    kept = { print: !!v.print, copy: !!v.copy, edit: !!v.edit };
    said = v.user !== v.again ? t('The two passwords are different. Type them again.')
      : passwordProblem(String(v.user), String(v.owner), !(v.print && v.copy && v.edit)) || tooMuch(id, v)
      || (String(v.owner) && limited(rightsOf(id)) ? t('The author of this PDF limits what may be done with it, so a copy cannot have a password of yours that lifts those limits. Leave it empty.') : undefined);
    if (!said) break;
    /* the command line, a workflow's saved answers or anything else that answers the same again is told once and stops */
    const now = JSON.stringify(v);
    if (ctx.unattended || now === before) { ctx.toast(`${said} ${t('Nothing was saved.')}`, 'bad'); return; }
    before = now;
  }
  const out = await lockWithPassword(ctx.renderer, ctx.controller.current(id).bytes, { user: String(v.user), owner: String(v.owner), flags: flagsFor(v) & (limited(rightsOf(id)) ? flagsOf(rightsOf(id)) : -1) });
  ctx.download(`${baseName(ctx.docName())}-protected.pdf`, out);
  ctx.toast(t('The file open here is unchanged.'));
}
