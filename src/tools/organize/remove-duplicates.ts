import { ask } from '../../app/form';
import { deletePages } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc } from './_shared';
import { t, tn } from '../../i18n/i18n';

/** Finds pages that repeat an earlier one (same text, same look), such as a page scanned twice, and removes them. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const { fingerprint, repeats, samePage } = await import('../../core/pages-tools');
  const { pages, pairs } = await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    const out: { text: string; print: number[] }[] = [];
    for (let i = 0; i < doc.pages.length; i++) {
      const text = (await e.getPageTextRuns(doc, doc.pages[i]).toPromise()).runs.map(r => r.text).join(' ');
      out.push({ text, print: fingerprint(await ctx.renderer.pixels(e, doc, i, 0.25)) });
    }
    /* two pages that look alike small are looked at closely, in colour (the page repeated is kept for the next one) */
    type Px = Awaited<ReturnType<typeof ctx.renderer.pixels>>;
    let last: { j: number; px: Px } | null = null;
    const pairs = await repeats(out, 6, async (i, j) => (await samePage(k => ctx.renderer.pixels(e, doc, i, k), async k => {
      if (k !== 1) return ctx.renderer.pixels(e, doc, j, k);
      if (last?.j !== j) last = { j, px: await ctx.renderer.pixels(e, doc, j, 1) };
      return last.px;
    })).same);
    return { pages: out, pairs };
  });
  if (!pairs.length) { ctx.toast(t('No repeated pages found.')); return; }
  if (!await ask(`${tn(pairs.length, 'Remove {n} repeated page?', 'Remove {n} repeated pages?')}\n\n${pairs.slice(0, 12).map(([a, b]) => t('Page {a} repeats page {b}', { a: a + 1, b: b + 1 })).join('\n')}${pairs.length > 12 ? '\n…' : ''}`)) return;
  await ctx.controller.apply(id, deletePages(pairs.map(p => p[0])));
  const { showResult } = await import('../../ui/result'), all = pages.length, left = all - pairs.length;
  showResult(tn(pairs.length, '{n} repeated page removed', '{n} repeated pages removed'), [{ label: t('Before'), value: all, text: tn(all, '{n} page', '{n} pages'), tone: 'ghost' }, { label: t('After'), value: left, text: tn(left, '{n} page', '{n} pages') }], t('Undo brings them back.'));
}
