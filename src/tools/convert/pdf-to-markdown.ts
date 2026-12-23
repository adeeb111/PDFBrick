import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { t } from '../../i18n/i18n';

const NO_TEXT = () => t('This PDF has no text to save (it may be a scan). Run Make searchable (OCR) first, then try again.');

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
    const parts = await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
      const parts: string[] = [];
      for (let i = 0; i < rev.pageCount; i++) parts.push(await e.extractText(doc, [i]).toPromise());
      return parts;
    });
    /* (Arabic comes out of the page engine with letters of a joined pair swapped, brackets turned round and Latin words
       moved: those pages are read as PDF to Markdown reads them) */
    const arabic = parts.map((p, i) => (/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFC]/.test(p) ? i : -1)).filter(i => i >= 0);
    if (arabic.length) {
      const [{ extract }, { toPlainText }] = await Promise.all([import('../../rebuild/extract'), import('../../rebuild/markdown')]);
      const d = await extract(ctx.renderer, rev.bytes, { pictures: false, pageImages: false, only: arabic });
      d.pages.forEach((p, k) => { const read = toPlainText(p); if (read.trim()) parts[arabic[k]] = read; });
    }
    const text = parts.join('\n\f\n');
    if (!text.replace(/\s/g, '')) { ctx.toast(NO_TEXT(), 'bad'); return; }
    ctx.download(`${name}.txt`, new TextEncoder().encode(text), 'text/plain');
  } else {
    const [{ extract }, { toMarkdown }] = await Promise.all([import('../../rebuild/extract'), import('../../rebuild/markdown')]);
    const d = await extract(ctx.renderer, rev.bytes, { pictures: false, pageImages: false });
    const md = toMarkdown(d);
    // a file with no text would make a Markdown file holding only its page breaks
    if (!md.replace(/[\s-]/g, '')) { ctx.toast(NO_TEXT(), 'bad'); return; }
    ctx.download(`${name}.md`, new TextEncoder().encode(md), 'text/markdown');
  }
  /* where it went is said for every saved file (actions.ts context) */
  ctx.toast('');
}
