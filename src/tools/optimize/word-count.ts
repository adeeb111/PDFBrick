import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Words, characters and pages, how long it takes to read, and the words on each page. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const { countText } = await import('../../core/pages-tools');
  const texts = await ctx.renderer.withDoc(rev.bytes, async (e, doc) => { const out: string[] = []; for (const pg of doc.pages) out.push((await e.getPageTextRuns(doc, pg).toPromise()).runs.map(r => r.text).join(' ')); return out; });
  const c = countText(texts);
  const rows = [['Pages', String(c.pages)], ['Words', c.words.toLocaleString()], ['Characters (without spaces)', c.chars.toLocaleString()], ['Reading time', c.words ? `about ${c.minutes} min` : '—'],
    ...(c.empty ? [['Pages with no text', `${c.empty} (pictures or scans: Make searchable (OCR) reads them)`]] : []),
    ...c.perPage.map((n, i) => [`Page ${i + 1}`, `${n.toLocaleString()} words`])];
  await ctx.report('Word count', ['What', 'Count'], rows);
}
