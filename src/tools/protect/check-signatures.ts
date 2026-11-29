import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Checks every signature in the open PDF, offline, and says plainly what each check means. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { checkSignatures } = await import('../../secure/sign-pdf');
  const { sigRows } = await import('../../secure/sig-words');
  const sigs = await checkSignatures(ctx.controller.current(id).bytes);
  if (!sigs.length) { ctx.toast('This PDF has no digital signatures.'); return; }
  await ctx.report(`Signatures in ${ctx.docName()}`, ['Signature', 'Signed by', 'Result', 'What it means'], sigRows(sigs),
    'Checked on this computer. "Intact" means the signed part is unchanged and the signature belongs to that certificate. It does not mean the signer is trusted: PDFBrick keeps no list of trusted authorities and cannot check revocation offline, so make sure you know who issued the certificate.');
}
