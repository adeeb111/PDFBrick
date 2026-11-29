import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';

/** The text as Markdown (headings, lists, tables) or as plain text, for notes apps, wikis and AI tools. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const v = await ctx.form('PDF to Markdown or text', [
    { k: 'select', id: 'as', label: 'Save as', value: 'md', options: [['md', 'Markdown (.md): headings, lists and tables kept'], ['txt', 'Plain text (.txt)']] },
    { k: 'note', text: 'Scanned pages have no text: run Make searchable (OCR) first.' },
  ], 'Save');
  if (!v) return;
  const name = baseName(ctx.docName());
  if (v.as === 'txt') {
    const text = await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
      const parts: string[] = [];
      for (let i = 0; i < rev.pageCount; i++) parts.push(await e.extractText(doc, [i]).toPromise());
      return parts.join('\n\f\n');
    });
    ctx.download(`${name}.txt`, new TextEncoder().encode(text), 'text/plain');
  } else {
    const [{ extract }, { toMarkdown }] = await Promise.all([import('../../rebuild/extract'), import('../../rebuild/markdown')]);
    const d = await extract(ctx.renderer, rev.bytes, { pictures: false, pageImages: false });
    ctx.download(`${name}.md`, new TextEncoder().encode(toMarkdown(d)), 'text/markdown');
  }
  ctx.toast(`Saved ${name}.${v.as} to your downloads.`);
}
