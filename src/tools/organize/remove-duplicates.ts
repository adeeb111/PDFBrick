import { ask } from '../../app/form';
import { deletePages } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc } from './_shared';

/** Finds pages that repeat an earlier one (same text, same look), such as a page scanned twice, and removes them. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const { fingerprint, repeats } = await import('../../core/pages-tools');
  const pages = await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    const out: { text: string; print: number[] }[] = [];
    for (let i = 0; i < doc.pages.length; i++) {
      const text = (await e.getPageTextRuns(doc, doc.pages[i]).toPromise()).runs.map(r => r.text).join(' ');
      out.push({ text, print: fingerprint(await ctx.renderer.pixels(e, doc, i, 0.25)) });
    }
    return out;
  });
  const pairs = repeats(pages);
  if (!pairs.length) { ctx.toast('No repeated pages found.'); return; }
  if (!await ask(`Remove ${pairs.length} repeated page${pairs.length === 1 ? '' : 's'}?\n\n${pairs.slice(0, 12).map(([a, b]) => `Page ${a + 1} repeats page ${b + 1}`).join('\n')}${pairs.length > 12 ? '\n…' : ''}`)) return;
  await ctx.controller.apply(id, deletePages(pairs.map(p => p[0])));
  const { showResult } = await import('../../ui/result'), all = pages.length, left = all - pairs.length;
  showResult(`${pairs.length} repeated page${pairs.length === 1 ? '' : 's'} removed`, [{ label: 'Before', value: all, text: `${all} pages`, tone: 'ghost' }, { label: 'After', value: left, text: `${left} page${left === 1 ? '' : 's'}` }], 'Undo brings them back.');
}
