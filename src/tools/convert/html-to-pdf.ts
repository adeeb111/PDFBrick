import type { ToolContext } from '../types';
import { run as office } from './office-to-pdf';
export const run = (ctx: ToolContext) => office(ctx, '.html,.htm');
