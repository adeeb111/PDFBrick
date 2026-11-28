import type { ToolContext } from '../types';
export const run = async (ctx: ToolContext) => (await import('../../rebuild/run')).rebuild(ctx, 'word');
