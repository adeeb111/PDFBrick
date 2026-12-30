import { flagsFor, flagsOf, tooMuch } from '../../secure/lock';
import { limited, rightsOf } from '../../core/rights';
import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t } from '../../i18n/i18n';

/** A copy only certain people can open, each with their own certificate, in any reader that knows this standard lock.
 *  Their public certificate files are enough; nothing is sent anywhere. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), { lockForCertificates, recipientOf, signsOnly } = await import('../../secure/cert-lock');
  const files = ctx.describing ? [] : await ctx.pickFiles('.cer,.crt,.pem,.der,.p7b,.p7c', true); if (!files.length && !ctx.describing) return;
  const people: string[] = [], signers: string[] = [];
  for (const f of files) try { const c = recipientOf(f.bytes); people.push(c.subject); if (signsOnly(c)) signers.push(c.subject); } catch (e) { ctx.toast(`${f.name}: ${(e as Error).message}. ${t('Nothing was saved.')}`, 'bad'); return; }
  const signed = await (await import('../../inspect/doc-tests')).isSigned(ctx.controller.current(id).bytes);
  const v = await ctx.form('Lock for certificates', [
    { k: 'note', text: t('It will open for: {people}', { people: [...new Set(people)].join('; ') }) },
    ...(signers.length ? [{ k: 'note' as const, text: t('This certificate is made for signing only, so some PDF readers may not open the copy with it: {people}', { people: [...new Set(signers)].join('; ') }) }] : []),
    ...(signed ? [{ k: 'note' as const, text: 'This document is signed. Its signatures will not count in the copy.' }] : []),
    { k: 'check', id: 'print', label: 'Allow printing', value: true },
    { k: 'check', id: 'copy', label: 'Allow copying text and pictures', value: true },
    { k: 'check', id: 'edit', label: 'Allow changes (editing, comments, forms, pages)', value: false },
    { k: 'note', text: 'Only these people can open the copy, each with their own certificate. Choose your own certificate too if you want to open it.' },
  ], 'Save protected copy');
  if (!v) return;
  const over = tooMuch(id, v), r = rightsOf(id), flags = flagsFor(v) & (limited(r) ? flagsOf(r) : -1);
  if (over) { ctx.toast(`${over} ${t('Nothing was saved.')}`, 'bad'); return; }
  try { ctx.download(`${baseName(ctx.docName())}-protected.pdf`, await lockForCertificates(ctx.controller.current(id).bytes, files.map(f => f.bytes), v.print && v.copy && v.edit ? -1 : flags)); }
  catch (e) { ctx.toast(`${(e as Error).message}. ${t('Nothing was saved.')}`, 'bad'); return; }
  ctx.toast(t('The file open here is unchanged.'));
}
