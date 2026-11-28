import { rotate } from '../../core/ops';
import type { ToolContext } from '../types';
import { requireDoc, targetPages } from './_shared';

export async function run(ctx: ToolContext) {
  await ctx.controller.apply(requireDoc(ctx), rotate(targetPages(ctx), 90));
}
