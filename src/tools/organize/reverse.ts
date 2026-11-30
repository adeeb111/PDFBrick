import { ask } from '../../app/form';
import { reverse } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc } from './_shared';

export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx), n = ctx.controller.current(docId).pageCount;
  if (n < 2) { ctx.toast('This file has one page, so there is no order to reverse.'); return; }
  if (!await ask(`Put all ${n} pages in the opposite order (page ${n} first)? Ctrl+Z undoes it.`)) return;
  await ctx.controller.apply(docId, reverse(ctx.controller.current(docId).pageCount));
}
