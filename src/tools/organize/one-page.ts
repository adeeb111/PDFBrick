import type { ToolContext } from '../types';
import { requireDoc, baseName } from './_shared';

/** Every page one under the other on a single long page. Opens as a new file. */
export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx);
  const { combineToOne } = await import('../../core/pages-more');
  try { await ctx.openAsNew(`${baseName(ctx.docName())}-one-page.pdf`, await combineToOne(ctx.controller.current(id).bytes)); }
  catch (e) { ctx.toast(`${(e as Error).message}.`, 'bad'); return; }
  ctx.toast('Made one long page. It opened as a new tab.');
}
