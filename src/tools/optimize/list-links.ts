import { PdfAnnotationSubtype } from '@embedpdf/models';
import type { ToolContext } from '../types';
import { requireDoc } from '../organize/_shared';

/** Every link in the file: clickable link areas and web addresses written in the text. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), rev = ctx.controller.current(id);
  const rows: string[][] = [];
  await ctx.renderer.withDoc(rev.bytes, async (e, doc) => {
    for (let i = 0; i < rev.pageCount; i++) {
      const annots = await e.getPageAnnotations(doc, doc.pages[i]).toPromise();
      for (const a of annots) {
        if (a.type !== PdfAnnotationSubtype.LINK) continue;
        const t = (a as unknown as { target?: { type: string; action?: { uri?: string; path?: string; destination?: { pageIndex: number } }; destination?: { pageIndex: number } } }).target;
        const where = t?.action?.uri ?? t?.action?.path ?? (t?.action?.destination ? `page ${t.action.destination.pageIndex + 1}` : t?.destination ? `page ${t.destination.pageIndex + 1}` : '(no target)');
        rows.push([String(i + 1), 'Link area', where, t?.action?.path ? 'Opens a file or program' : '']);
      }
    }
  });
  await ctx.renderer.sync(`${id}#links`, rev.id, rev.bytes);
  try {
    for (let i = 0; i < rev.pageCount; i++) {
      const text = await ctx.renderer.pageText(`${id}#links`, i);
      for (const m of text.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"')\]]+|\b[\w.+-]+@[\w-]+\.[\w.-]+\b/gi)) rows.push([String(i + 1), m[0].includes('@') && !m[0].startsWith('http') ? 'Email in text' : 'Address in text', m[0].replace(/[.,;:]+$/, ''), '']);
    }
  } finally { await ctx.renderer.close(`${id}#links`); }
  await ctx.report('Links', ['Page', 'Kind', 'Goes to', 'Note'], rows, 'Nothing here is opened. Check addresses before visiting them.');
}
