import { ask } from '../../app/form';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

/** Make a fillable form: blank lines (____) become fields to type in, and ☐ or [ ] become tick boxes. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const { findBlanks, addFields } = await import('../../core/pages-tools');
  // (a line on a hidden layer is no blank to fill in: nobody sees it)
  const { withoutHiddenLayers } = await import('../../secure/clean');
  const blanks = await ctx.renderer.withDoc(await withoutHiddenLayers(rev.bytes), async (e, doc) => {
    const out: Awaited<ReturnType<typeof findBlanks>> = [];
    for (let i = 0; i < doc.pages.length; i++) {
      const runs = (await e.getPageTextRuns(doc, doc.pages[i]).toPromise()).runs;
      out.push(...findBlanks(runs.map(r => ({ text: r.text, x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height })), i));
    }
    return out;
  });
  if (!blanks.length) { ctx.toast(t('No blank lines (____) or tick boxes (☐) found in the text. A scanned form needs Make searchable (OCR) first.'), 'bad'); return; }
  const texts = blanks.filter(b => b.kind === 'text').length, checks = blanks.length - texts;
  if (!await ask(tn(texts, 'Make {n} field to type in{boxes}?', 'Make {n} fields to type in{boxes}?', { boxes: checks ? tn(checks, ' and {n} tick box', ' and {n} tick boxes') : '' }))) return;
  let n = 0;
  await ctx.controller.apply(id, { kind: 'make-fillable', label: t('Made a fillable form'), run: async b => { const r = await addFields(b, blanks); n = r.added; return r.bytes; } });
  ctx.toast(tn(n, 'Added {n} field. Fill in the form fills them; undo takes them away.', 'Added {n} fields. Fill in the form fills them; undo takes them away.'));
}
