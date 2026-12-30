import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { limited, rightsOf } from '../../core/rights';
import { forgetLock, lockOf } from '../../core/kept-lock';
import { signPlaces } from '../choices';
import { t, currentLang } from '../../i18n/i18n';

/** Signs with a certificate file (.p12 / .pfx). The signature is added as an update to the file, so earlier
 *  signatures stay valid. Offline: the certificate and its password never leave this computer. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  /* (its limits are put back when it is saved, which writes the file anew after it was signed) */
  if (rightsOf(id).source === 'pdf' && limited(rightsOf(id))) { ctx.toast(t('The author of this PDF limits what may be done with it. PDFBrick keeps those limits when it saves, and that would break your signature, so it cannot sign this file yet.'), 'bad'); return; }
  const [file] = await ctx.pickFiles('.p12,.pfx,application/x-pkcs12', false);
  if (!file) return;
  const v = await ctx.form(t('Sign with {name}', { name: file.name }), [
    { k: 'text', id: 'pass', label: 'Certificate password', value: '', password: true },
    { k: 'text', id: 'reason', label: 'Reason (optional)', value: '', placeholder: 'Approved' },
    { k: 'text', id: 'location', label: 'Place (optional)', value: '', placeholder: 'Ottawa' },
    { k: 'select', id: 'show', label: 'Show it on the page', value: 'bottom-right', options: signPlaces() },
    ...(lockOf(id) ? [{ k: 'note' as const, text: 'This file was opened from a locked one. The signed file is saved without that lock, because putting it back would break the signature.' }] : []),
    { k: 'note', text: 'Sign last: any change after signing shows as a change to the signed file. The password is used here once and is not kept.' },
  ], 'Sign');
  if (!v) return;
  const { readIdentity } = await import('../../secure/certs');
  let who;
  try { who = readIdentity(file.bytes, String(v.pass)); }
  catch (e) { ctx.toast(t('Not signed: {why}.', { why: (e as Error).message }), 'bad'); return; }
  const now = new Date();
  if (now < who.info.notBefore || now > who.info.notAfter) {
    ctx.toast(t('Not signed: the certificate for {who} is valid {from} to {to}, not today.', { who: who.info.subject, from: who.info.notBefore.toLocaleDateString(currentLang()), to: who.info.notAfter.toLocaleDateString(currentLang()) }), 'bad');
    return;
  }
  // drawings still being edited are saved into the file first, so they are part of what is signed
  const [{ drawings }, { commitDrawings }] = await Promise.all([import('../../draw/store'), import('../../draw/commit')]);
  if (drawings.isDirty(id) && !(await commitDrawings(id, 'editable', true))) { ctx.toast(t('Not signed: the drawings and text boxes could not be put into the PDF first.'), 'bad'); return; }
  const { signPdf } = await import('../../secure/sign-pdf');
  try {
    await ctx.controller.apply(id, {
      kind: 'sign', label: t('Signed by {who}', { who: who.info.subject }),
      run: b => signPdf(b, who, { reason: String(v.reason).trim(), location: String(v.location).trim(), visible: v.show as 'none' | 'bottom-right' | 'bottom-left', when: now }),
    });
  } catch (e) { ctx.toast(t('Not signed: {why}.', { why: (e as Error).message }), 'bad'); return; }
  forgetLock(id);
  ctx.toast(t('Signed by {who}. Save it now: a change after this would show as a change to the signed file.', { who: who.info.subject }));
}
