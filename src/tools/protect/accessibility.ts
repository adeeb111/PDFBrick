import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

/** Checks what screen readers and other assistive tools need, and says what to do about each gap. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const lengths = await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    const n: number[] = [];
    for (let i = 0; i < rev.pageCount; i++) n.push((await e.extractText(doc, [i]).toPromise()).trim().length);
    return n;
  });
  const { accessibility } = await import('../../inspect/a11y');
  const items = await accessibility(rev.bytes, lengths);
  const word = { ok: t('Passed'), warn: t('Needs attention'), fail: t('Failed'), manual: t('Check yourself') };
  const fails = items.filter(i => i.level === 'fail').length;
  const manual = items.filter(i => i.level === 'manual').length;
  await ctx.report(t('Accessibility of {name}', { name: ctx.docName() }), [t('Check'), t('Result'), t('Found'), t('What to do')], items.map(i => [i.check, word[i.level], i.found, i.fix]),
    `${fails ? tn(fails, '{n} check failed; most are fixed best where the file was made.', '{n} checks failed; most are fixed best where the file was made.') : t('No automatic check failed.')} ${tn(manual, '{n} needs a person to judge.', '{n} need a person to judge.')} ${t('This is a check for common problems, not a PDF/UA or WCAG certification.')}`);
}
