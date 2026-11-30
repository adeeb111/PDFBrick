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
      // a ) belongs to the address when it closes a ( inside it (wiki/Foo_(bar)), not when it closes the sentence
      const trim = (u: string) => { u = u.replace(/[.,;:]+$/, ''); while (u.endsWith(')') && (u.match(/\(/g)?.length ?? 0) < (u.match(/\)/g)?.length ?? 0)) u = u.slice(0, -1).replace(/[.,;:]+$/, ''); return u; };
      for (const m of text.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"'\]]+|\b[\w.+-]+@[\w-]+\.[\w.-]+\b/gi)) rows.push([String(i + 1), m[0].includes('@') && !m[0].startsWith('http') ? 'Email in text' : 'Address in text', trim(m[0]), '']);
    }
  } finally { await ctx.renderer.close(`${id}#links`); }
  // in page order, as the document reads (links and addresses in the text of one page together)
  rows.sort((x, y) => Number(x[0]) - Number(y[0]));
  await ctx.report('Links', ['Page', 'Kind', 'Goes to', 'Note'], rows, 'Nothing here is opened. Check addresses before visiting them.');
}
