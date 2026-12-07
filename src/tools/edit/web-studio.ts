// Tools ▸ Web Studio: opens it on its start screen (open a page, a blank page, or a template).
import type { ToolContext } from '../types';

export async function run(_ctx: ToolContext) {
  await (await import('../../web/studio')).openStudio();
}
