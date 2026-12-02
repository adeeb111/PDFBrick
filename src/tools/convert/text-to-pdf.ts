import type { ToolContext } from '../types';

/** Text and Markdown files to PDF: Markdown keeps its headings, lists, tables and code as a document you can edit;
 *  plain text (notes, logs, configs) becomes tidy monospaced pages. */
export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('.txt,.text,.log,.md,.markdown,.cfg,.conf,.ini,.csv,.json,.xml,.yaml,.yml', true);
  const { decodeText } = await import('../../formats/registry');
  const { takeMissing, missingSentence } = await import('../../text/line');
  takeMissing();
  for (const f of files) {
    // UTF-16 (Notepad's "Unicode") and Windows-1252 files are read as what they are, not as UTF-8
    const text = decodeText(f.bytes), base = f.name.replace(/\.[^.]+$/, '');
    try {
      if (/\.(md|markdown)$/i.test(f.name)) {
        const { markdownToHtml } = await import('../../office/markdown');
        await (await import('../../office/newfile')).newDocument(undefined, await markdownToHtml(text), `${base}.pdf`);
      } else await ctx.openAsNew(`${base}.pdf`, await (await import('../../workflow/inputs')).textToPdf(f.name, text));
    } catch (e) { ctx.toast(`${f.name}: ${(e as Error).message}`, 'bad'); }
  }
  const md = files.filter(f => /\.(md|markdown)$/i.test(f.name)).length;
  const boxes = missingSentence(takeMissing());
  if (files.length) ctx.toast(`${files.length} file${files.length === 1 ? '' : 's'} opened as PDF${files.length === 1 ? '' : 's'}.${md ? ' Markdown opens as a document you can still edit; Save or Export makes the PDF.' : ''}${boxes ? ` ${boxes}` : ''}`, boxes ? 'bad' : undefined);
}
