import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';
import { t, tn } from '../../i18n/i18n';

/** A contents page from the headings (text clearly larger than the body), each linked to its page. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const { findHeadings, addToc, tocPages } = await import('../../core/pages-tools');
  // (text on a hidden layer is no heading: nobody sees it)
  const { withoutHiddenLayers } = await import('../../secure/clean');
  const { pages, body } = await ctx.renderer.withDoc(await withoutHiddenLayers(rev.bytes), async (e, doc) => {
    const pages: { size: number; text: string; y: number }[][] = [], sizes: number[] = [];
    for (const pg of doc.pages) {
      const runs = (await e.getPageTextRuns(doc, pg).toPromise()).runs.filter(r => r.text.trim()).sort((a, b) => a.rect.origin.y - b.rect.origin.y || a.rect.origin.x - b.rect.origin.x);
      const lines: { size: number; text: string; y: number; most: number }[] = [];
      for (const r of runs) {
        const l = lines.find(x => Math.abs(x.y - r.rect.origin.y) < r.rect.size.height * 0.5);
        /* (a line is as large as most of its letters: a watermark's letter beside it made every line a heading) */
        if (l && r.text.trim().length > 1) { l.text += ` ${r.text}`; if (r.text.length > l.most) { l.size = r.fontSize; l.most = r.text.length; } }
        else if (l && Math.abs(l.size - r.fontSize) < l.size * 0.2) l.text += ` ${r.text}`;
        else if (!l) lines.push({ size: r.fontSize, text: r.text, y: r.rect.origin.y, most: r.text.length });
        sizes.push(...Array(Math.min(40, r.text.length)).fill(Math.round(r.fontSize)));
      }
      /* a turned watermark comes letter by letter: no line of single letters is a heading */
      pages.push(lines.filter(l => !/^\s*[A-Za-z\d](\s+[A-Za-z\d])*\s*$/.test(l.text)));
    }
    const f = new Map<number, number>(); sizes.forEach(s => f.set(s, (f.get(s) ?? 0) + 1));
    return { pages, body: [...f].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11 };
  });
  // the contents pages added before are replaced, so their lines are not headings
  const old = new Set(await tocPages(rev.bytes));
  /* the same large words on most pages (a watermark, a running title) are no headings */
  const times = new Map<string, Set<number>>(); for (const e of findHeadings(pages, body)) times.set(e.title, (times.get(e.title) ?? new Set()).add(e.page));
  const found = findHeadings(pages, body).filter(e => !old.has(e.page) && !(pages.length > 2 && times.get(e.title)!.size > pages.length / 2));
  if (!found.length) { ctx.toast(t('No headings found (lines in larger text than the rest). A scan needs Make searchable (OCR) first.'), 'bad'); return; }
  const v = await ctx.form('Table of contents', [
    { k: 'text', id: 'title', label: 'Title', value: 'Contents' },
    { k: 'select', id: 'depth', label: 'Levels', value: '2', options: [['1', 'Main headings only'], ['2', 'Two levels'], ['3', 'Three levels']] },
    { k: 'note', text: tn(found.length, '{n} heading found, such as “{title}”.', '{n} headings found, such as “{title}”.', { title: found[0].title }) },
  ], 'Add contents');
  if (!v) return;
  const wanted = found.filter(e => e.level < Number(v.depth)), entries = wanted.slice(0, 400);
  await ctx.controller.apply(id, { kind: 'toc', label: t('Added a table of contents'), run: b => addToc(b, entries, String(v.title).trim() || 'Contents') });
  ctx.toast(`${tn(entries.length, 'Contents added at the start with {n} entry; click one to go there.', 'Contents added at the start with {n} entries; click one to go there.')}${wanted.length > 400 ? ` ${t('Only the first 400 of {n} headings fit; choose fewer levels for the rest.', { n: wanted.length })}` : ''}`);
}
