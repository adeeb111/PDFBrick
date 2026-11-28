import type { ToolContext } from '../types';
export async function run(_ctx: ToolContext) { (await import('../../workspaces/redact')).openRedact(); }
