import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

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
  const word = { ok: 'Passed', warn: 'Needs attention', fail: 'Failed', manual: 'Check yourself' };
  const fails = items.filter(i => i.level === 'fail').length;
  const manual = items.filter(i => i.level === 'manual').length;
  await ctx.report(`Accessibility of ${ctx.docName()}`, ['Check', 'Result', 'Found', 'What to do'], items.map(i => [i.check, word[i.level], i.found, i.fix]),
    `${fails ? `${fails} check${fails === 1 ? '' : 's'} failed; most are fixed best where the file was made. ` : 'No automatic check failed. '}${manual} need${manual === 1 ? 's' : ''} a person to judge. This is a check for common problems, not a PDF/UA or WCAG certification.`);
}
