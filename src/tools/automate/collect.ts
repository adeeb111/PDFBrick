// Tools ▸ Collect values from files: opens Inspect ▸ Collect, where the files, columns and table are.
import type { ToolContext } from '../types';

export async function run(_ctx: ToolContext) {
  (await import('../../workspaces/inspect')).openTab('collect');
}
