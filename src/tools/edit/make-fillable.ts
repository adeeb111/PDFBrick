import { ask } from '../../app/form';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Make a fillable form: blank lines (____) become fields to type in, and ☐ or [ ] become tick boxes. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const { findBlanks, addFields } = await import('../../core/pages-tools');
  const blanks = await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    const out: Awaited<ReturnType<typeof findBlanks>> = [];
    for (let i = 0; i < doc.pages.length; i++) {
      const runs = (await e.getPageTextRuns(doc, doc.pages[i]).toPromise()).runs;
      out.push(...findBlanks(runs.map(r => ({ text: r.text, x: r.rect.origin.x, y: r.rect.origin.y, w: r.rect.size.width, h: r.rect.size.height })), i));
    }
    return out;
  });
  if (!blanks.length) { ctx.toast('No blank lines (____) or tick boxes (☐) found in the text. A scanned form needs Make searchable (OCR) first.', 'bad'); return; }
  const texts = blanks.filter(b => b.kind === 'text').length, checks = blanks.length - texts;
  if (!await ask(`Make ${texts} field${texts === 1 ? '' : 's'} to type in${checks ? ` and ${checks} tick box${checks === 1 ? '' : 'es'}` : ''}?`)) return;
  let n = 0;
  await ctx.controller.apply(id, { kind: 'make-fillable', label: 'Made a fillable form', run: async b => { const r = await addFields(b, blanks); n = r.added; return r.bytes; } });
  ctx.toast(`Added ${n} field${n === 1 ? '' : 's'}. Fill in the form fills them; undo takes them away.`);
}
