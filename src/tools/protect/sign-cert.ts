import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Signs with a certificate file (.p12 / .pfx). The signature is added as an update to the file, so earlier
 *  signatures stay valid. Offline: the certificate and its password never leave this computer. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const [file] = await ctx.pickFiles('.p12,.pfx,application/x-pkcs12', false);
  if (!file) return;
  const v = await ctx.form(`Sign with ${file.name}`, [
    { k: 'text', id: 'pass', label: 'Certificate password', value: '', password: true },
    { k: 'text', id: 'reason', label: 'Reason (optional)', value: '', placeholder: 'Approved' },
    { k: 'text', id: 'location', label: 'Place (optional)', value: '', placeholder: 'Ottawa' },
    { k: 'select', id: 'show', label: 'Show it on the page', value: 'bottom-right', options: [['bottom-right', 'A box at the bottom right of the last page'], ['bottom-left', 'A box at the bottom left of the last page'], ['none', 'Not shown (the signature is still in the file)']] },
    { k: 'note', text: 'Sign last: any change after signing shows as a change to the signed file. The password is used here once and is not kept.' },
  ], 'Sign');
  if (!v) return;
  const { readIdentity } = await import('../../secure/certs');
  let who;
  try { who = readIdentity(file.bytes, String(v.pass)); }
  catch (e) { ctx.toast(`Not signed: ${(e as Error).message}.`, 'bad'); return; }
  const now = new Date();
  if (now < who.info.notBefore || now > who.info.notAfter) {
    ctx.toast(`Not signed: the certificate for ${who.info.subject} is valid ${who.info.notBefore.toLocaleDateString()} to ${who.info.notAfter.toLocaleDateString()}, not today.`, 'bad');
    return;
  }
  // drawings still being edited are saved into the file first, so they are part of what is signed
  const [{ drawings }, { commitDrawings }] = await Promise.all([import('../../draw/store'), import('../../draw/commit')]);
  if (drawings.isDirty(id) && !(await commitDrawings(id, 'editable', true))) { ctx.toast('Not signed: the drawings and text boxes could not be put into the PDF first.', 'bad'); return; }
  const { signPdf } = await import('../../secure/sign-pdf');
  try {
    await ctx.controller.apply(id, {
      kind: 'sign', label: `Signed by ${who.info.subject}`,
      run: b => signPdf(b, who, { reason: String(v.reason).trim(), location: String(v.location).trim(), visible: v.show as 'none' | 'bottom-right' | 'bottom-left', when: now }),
    });
  } catch (e) { ctx.toast(`Not signed: ${(e as Error).message}.`, 'bad'); return; }
  ctx.toast(`Signed by ${who.info.subject}. Save it now: a change after this would show as a change to the signed file.`);
}
