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

/** Why the page renderer could not open a file, in plain words. Its errors carry a code (PDFium's FPDF_ERR_*): 2 the
 *  file, 3 not a PDF or damaged, 4 a password, 5 an unsupported lock. Anything else is passed on as it came. */
export function whyNotOpened(e: unknown): { password: boolean; text: string } {
  const msg = String((e as Error)?.message ?? (e as { message?: string })?.message ?? e);
  const code = Number(/"code"\s*:\s*(\d+)/.exec(msg)?.[1] ?? (e as { code?: number })?.code);
  if (code === 4 || /password/i.test(msg)) return { password: true, text: 'it needs its password to open' };
  if (code === 3) return { password: false, text: 'it is too damaged to read (parts of the file, often its end, are missing or broken)' };
  if (code === 2) return { password: false, text: 'the file could not be read' };
  if (code === 5) return { password: false, text: 'it is locked in a way PDFBrick cannot open' };
  return { password: false, text: msg };
}
