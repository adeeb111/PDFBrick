import type { ToolContext } from '../types';

/** Pages to act on: the selection, else the page in view. */
export function targetPages(ctx: ToolContext): number[] {
  return ctx.selection.length ? [...ctx.selection].sort((a, b) => a - b) : [ctx.currentPage];
}

export function requireDoc(ctx: ToolContext): string {
  if (!ctx.docId) throw new Error('Open a PDF first.');
  return ctx.docId;
}

export const baseName = (name: string) => name.replace(/\.pdf$/i, '');
