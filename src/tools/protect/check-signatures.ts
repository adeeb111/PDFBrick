import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { rightsOf } from '../../core/rights';
import { t } from '../../i18n/i18n';

/** Checks every signature in the open PDF, offline, and says plainly what each check means. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { checkSignatures } = await import('../../secure/sign-pdf');
  const { sigRows } = await import('../../secure/sig-words');
  const sigs = await checkSignatures(ctx.controller.current(id).bytes);
  if (!sigs.length) { ctx.toast(t('This PDF has no digital signatures.')); return; }
  await ctx.report(t('Signatures in {name}', { name: ctx.docName() }), [t('Signature'), t('Signed by'), t('Result'), t('What it means')], sigRows(sigs),
    (rightsOf(id).source === 'pdf' ? `${t('This file was locked, and PDFBrick checks its unlocked copy. A signature shown as not valid here can still be intact in the original: check it in the program it was signed with.')} ` : '') + t('Checked on this computer. "Intact" means the signed part is unchanged and the signature belongs to that certificate. It does not mean the signer is trusted: PDFBrick keeps no list of trusted authorities and cannot check revocation offline, so make sure you know who issued the certificate.'));
}
