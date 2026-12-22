import type { ToolContext } from '../types';
import { t, tn } from '../../i18n/i18n';

/** Text and Markdown files to PDF: Markdown keeps its headings, lists, tables and code as a document you can edit;
 *  plain text (notes, logs, configs) becomes tidy monospaced pages. */
export async function run(ctx: ToolContext) {
  const files = await ctx.pickFiles('.txt,.text,.log,.md,.markdown,.cfg,.conf,.ini,.csv,.json,.xml,.yaml,.yml', true);
  const { decodeText } = await import('../../formats/registry');
  const { paperSize } = await import('../../office/paper');
  const { takeMissing, missingSentence } = await import('../../text/line');
  takeMissing();
  for (const f of files) {
    // UTF-16 (Notepad's "Unicode") and Windows-1252 files are read as what they are, not as UTF-8
    const text = decodeText(f.bytes), base = f.name.replace(/\.[^.]+$/, '');
    try {
      if (/\.(md|markdown)$/i.test(f.name)) {
        const { markdownToHtml } = await import('../../office/markdown');
        const { newDocument, wordPages, layOut } = await import('../../office/newfile'), html = await markdownToHtml(text);
        if (ctx.unattended) {
          /* (no window to go on editing in: the finished PDF, as Export makes it) */
          const [w, h] = paperSize(), p = await wordPages(html, { w, h, margin: 72 });
          await ctx.openAsNew(`${base}.pdf`, await layOut(new Map([[0, p.page]]), p.pdf, 'flatten'));
        } else await newDocument(undefined, html, `${base}.pdf`);
      } else await ctx.openAsNew(`${base}.pdf`, await (await import('../../workflow/inputs')).textToPdf(f.name, text));
    } catch (e) { ctx.toast(t('{name}: {why}', { name: f.name, why: (e as Error).message }), 'bad'); }
  }
  const md = ctx.unattended ? 0 : files.filter(f => /\.(md|markdown)$/i.test(f.name)).length;
  const boxes = missingSentence(takeMissing());
  if (files.length) ctx.toast(`${tn(files.length, '{n} file opened as PDF.', '{n} files opened as PDFs.')}${md ? ` ${t('Markdown opens as a document you can still edit; Save or Export makes the PDF.')}` : ''}${boxes ? ` ${boxes}` : ''}`, boxes ? 'bad' : undefined);
}
