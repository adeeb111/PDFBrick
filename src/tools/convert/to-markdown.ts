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
  const v = await ctx.form('Anything to Markdown', [{ k: 'select', id: 'pictures', label: 'Pictures', value: 'none', options: [['none', 'No pictures'], ['keep', 'As they are'], ['small', 'Smaller'], ['gray', '16 greys, 4-bit'], ['bw', 'Black and white, 1-bit']] }]); if (!v) return;
  const list = await M.toMarkdowns(files, undefined, ctx.signal), good = list.filter(m => m.md || m.pics?.length);
  for (const m of list) for (const n of m.notes) ctx.toast(`${m.from}: ${n}`, m.md ? 'warn' : 'bad');
  const { zipSync } = await import('fflate');
  for (const f of await M.withPictures(good, String(v.pictures) as import('../../formats/md-pictures').PicStyle, ctx.signal)) {
    if (f.pictures.length) ctx.download(f.name.replace(/\.md$/, '.zip'), zipSync({ [f.name]: f.bytes, ...Object.fromEntries(f.pictures.map(p => [p.name, p.bytes])) }, { level: 6 }), 'application/zip');
    else ctx.download(f.name, f.bytes, f.type);
  }
}
