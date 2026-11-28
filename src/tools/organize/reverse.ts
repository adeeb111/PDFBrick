import { reverse } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc } from './_shared';

export async function run(ctx: ToolContext) {
  const docId = requireDoc(ctx);
  await ctx.controller.apply(docId, reverse(ctx.controller.current(docId).pageCount));
}
