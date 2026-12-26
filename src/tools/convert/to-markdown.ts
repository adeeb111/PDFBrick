import type { ToolContext } from '../types';

/** Any files as Markdown: a window with the text to copy or save; from the command line, a .md file for each. */
export async function run(ctx: ToolContext) {
  const M = await import('../../formats/to-markdown');
  if (!ctx.unattended) {
    const files = await ctx.pickFiles(M.ACCEPT, true); if (!files.length) return;
    await (await import('../../formats/markdown-window')).markdownWindow(files); return;
  }
  /* (a PDF named on the command line is the document it runs on; every other file is one it picks) */
  const files = ctx.docId ? [{ name: ctx.docName(), bytes: ctx.controller.current(ctx.docId).bytes }] : await ctx.pickFiles(M.ACCEPT, true);
  const list = await M.toMarkdowns(files, undefined, ctx.signal), good = list.filter(m => m.md);
  for (const m of list) for (const n of m.notes) ctx.toast(`${m.from}: ${n}`, m.md ? 'warn' : 'bad');
  for (const f of M.named(good)) ctx.download(f.name, f.bytes, f.type);
}
