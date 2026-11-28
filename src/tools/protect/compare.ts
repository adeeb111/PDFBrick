import type { ToolContext } from '../types';
export async function run(ctx: ToolContext) {
  (await import('../../workspaces/inspect')).openTab('compare');
  if (ctx.controller.list().length < 2) ctx.toast('Open the second PDF too, or compare with an earlier version from Time Machine.');
}
