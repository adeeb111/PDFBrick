import type { ToolContext } from '../types';
import { requireDoc, baseName } from './_shared';

/** Every page one under the other on a single long page. Opens as a new file. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { combineToOne } = await import('../../core/pages-more');
  let scale = 1;
  try { await ctx.openAsNew(`${baseName(ctx.docName())}-one-page.pdf`, await combineToOne(ctx.controller.current(id).bytes, 12, k => { scale = k; })); }
  catch (e) { ctx.toast(`${(e as Error).message}.`, 'bad'); return; }
  // a PDF page can be at most 508 cm long: many pages are made smaller to fit, and the person is told
  ctx.toast(scale < 1 ? `Made one long page, with the pages at ${Math.round(scale * 100)}% of their size to fit the 508 cm a PDF page can be. It opened as a new tab.` : 'Made one long page. It opened as a new tab.');
}
