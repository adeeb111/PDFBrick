import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** A contents page from the headings (text clearly larger than the body), each linked to its page. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const { findHeadings, addToc, tocPages } = await import('../../core/pages-tools');
  const { pages, body } = await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    const pages: { size: number; text: string; y: number }[][] = [], sizes: number[] = [];
    for (const pg of doc.pages) {
      const runs = (await e.getPageTextRuns(doc, pg).toPromise()).runs.filter(r => r.text.trim()).sort((a, b) => a.rect.origin.y - b.rect.origin.y || a.rect.origin.x - b.rect.origin.x);
      const lines: { size: number; text: string; y: number }[] = [];
      for (const r of runs) {
        const l = lines.find(x => Math.abs(x.y - r.rect.origin.y) < r.rect.size.height * 0.5);
        if (l) { l.text += ` ${r.text}`; l.size = Math.max(l.size, r.fontSize); } else lines.push({ size: r.fontSize, text: r.text, y: r.rect.origin.y });
        sizes.push(...Array(Math.min(40, r.text.length)).fill(Math.round(r.fontSize)));
      }
      pages.push(lines);
    }
    const f = new Map<number, number>(); sizes.forEach(s => f.set(s, (f.get(s) ?? 0) + 1));
    return { pages, body: [...f].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11 };
  });
  // the contents pages added before are replaced, so their lines are not headings
  const old = new Set(await tocPages(rev.bytes));
  const found = findHeadings(pages, body).filter(e => !old.has(e.page));
  if (!found.length) { ctx.toast('No headings found (lines in larger text than the rest). A scan needs Make searchable (OCR) first.', 'bad'); return; }
  const v = await ctx.form('Table of contents', [
    { k: 'text', id: 'title', label: 'Title', value: 'Contents' },
    { k: 'select', id: 'depth', label: 'Levels', value: '2', options: [['1', 'Main headings only'], ['2', 'Two levels'], ['3', 'Three levels']] },
    { k: 'note', text: `${found.length} heading${found.length === 1 ? '' : 's'} found, such as “${found[0].title}”.` },
  ], 'Add contents');
  if (!v) return;
  const wanted = found.filter(e => e.level < Number(v.depth)), entries = wanted.slice(0, 400);
  await ctx.controller.apply(id, { kind: 'toc', label: 'Added a table of contents', run: b => addToc(b, entries, String(v.title).trim() || 'Contents') });
  ctx.toast(`Contents added at the start with ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}; click one to go there.${wanted.length > 400 ? ` Only the first 400 of ${wanted.length} headings fit; choose fewer levels for the rest.` : ''}`);
}
