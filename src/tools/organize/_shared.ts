import type { Operation } from '../../core/controller';
import type { ToolContext } from '../types';
import { t } from '../../i18n/i18n';

/** Pages to act on: the selection, else the page in view. */
export function targetPages(ctx: ToolContext): number[] {
  return ctx.selection.length ? [...ctx.selection].sort((a, b) => a - b) : [ctx.currentPage];
}

/** [0,1,2,4] → "1-3, 5" */
export const collapse = (p: number[]) => { const out: string[] = []; for (let i = 0; i < p.length; i++) { let j = i; while (j + 1 < p.length && p[j + 1] === p[j] + 1) j++; out.push(i === j ? `${p[i] + 1}` : `${p[i] + 1}-${p[j] + 1}`); i = j; } return out.join(', '); };

/** Pages for a Pages box: empty (all pages) when they are every page, else "1-3, 5". */
export const pageList = (p: number[], total: number) => (p.length >= total ? '' : collapse(p));

export function requireDoc(ctx: ToolContext): string {
  if (!ctx.docId) throw new Error(t('Open a PDF first.'));
  return ctx.docId;
}

export const baseName = (name: string) => name.replace(/\.pdf$/i, '');

/** What to add to the message of a layout made again (booklet, pages per sheet, poster, one long page, fit to paper,
 *  a picture copy) when the file is tagged for screen readers: each page is placed whole as a picture-like object,
 *  where the marked content its tags point at cannot be reached, so the new file is not tagged. Empty otherwise. */
export async function untaggedNote(bytes: Uint8Array): Promise<string> {
  try {
    const { PDFDocument, PDFName } = await import('pdf-lib');
    const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false });
    return taggedNote(doc.catalog.has(PDFName.of('StructTreeRoot')));
  } catch { return ''; }
}

/** The same, for a tool that has already read the file and knows whether it is tagged: not read a second time. */
export const taggedNote = (tagged: boolean) => tagged ? ` ${t('The original is tagged for screen readers; the new file is not, as tags cannot follow pages laid out again.')}` : '';

/** Why the page renderer could not open a file, in plain words. Its errors carry a code (PDFium's FPDF_ERR_*): 2 the
 *  file, 3 not a PDF or damaged, 4 a password, 5 an unsupported lock. Anything else is passed on as it came. */
export function whyNotOpened(e: unknown): { password: boolean; why: string; damaged?: true } {
  const msg = String((e as Error)?.message ?? (e as { message?: string })?.message ?? e);
  const code = Number(/"code"\s*:\s*(\d+)/.exec(msg)?.[1] ?? (e as { code?: number })?.code);
  if (code === 4 || /password/i.test(msg)) return { password: true, why: t('it needs its password to open') };
  if (code === 3) return { password: false, damaged: true, why: t('it is too damaged to read (parts of the file, often its end, are missing or broken)') };
  if (code === 2) return { password: false, why: t('the file could not be read') };
  if (code === 5) return { password: false, why: t('it is locked in a way PDFBrick cannot open') };
  return { password: false, why: msg };
}

/** Applies a change that only removes or reorders pages: drawings and text boxes go with their pages (still
 *  editable) rather than being flattened first. */
export async function applyPages(ctx: ToolContext, docId: string, op: Operation) {
  if (!op.pageMap) { await ctx.controller.apply(docId, op); return; }
  const { movePages } = await import('../../draw/commit');
  /* (through the tool's own context, so Cancel reaches it) */
  await movePages(docId, op, op.pageMap, (d, o) => ctx.controller.apply(d, o));
}
