import { extract } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, targetPages, baseName } from './_shared';

/** [0,1,2,4] → "1-3, 5" */
const collapse = (p: number[]) => { const out: string[] = []; for (let i = 0; i < p.length; i++) { let j = i; while (j + 1 < p.length && p[j + 1] === p[j] + 1) j++; out.push(i === j ? `${p[i] + 1}` : `${p[i] + 1}-${p[j] + 1}`); i = j; } return out.join(', '); };

export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx);
  const sel = targetPages(ctx), total = ctx.controller.current(docId).pageCount;
  const v = await ctx.form('Extract pages', [
    { k: 'pages', id: 'pages', label: 'Pages', value: sel.length > 1 || total > 1 ? collapse(sel) : '', total },
  ], 'Extract', 'The pages are copied into a new file; this one is not changed.');
  if (!v) return;
  const { parsePages } = await import('../../app/form');
  const pages = parsePages(String(v.pages), total);
  const bytes = await extract(ctx.controller.current(docId).bytes, pages);
  const name = `${baseName(ctx.controller.get(docId).name)}-pages.pdf`;
  await ctx.openAsNew(name, bytes);
  ctx.toast(`Opened ${pages.length} page${pages.length === 1 ? '' : 's'} as a new file.`);
}
