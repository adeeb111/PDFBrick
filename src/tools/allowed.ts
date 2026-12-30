// What a tool needs to be allowed on the document it is run on (core/rights.ts). Asked where every tool is loaded
// (registry.ts), so the window, the Terminal, the command line and the AI door all get the same answer. A tool that
// changes the open document is held back by the controller too; this one also covers those that make another file.
import { insist } from '../core/controller';
import { may, rightsOf, type What } from '../core/rights';

const FROM_WORDS: What[] = ['copy'], PAGES_OUT: What[] = ['copy', 'assemble'], PAGES: What[] = ['assemble'];
/* a tool that works on a document and is not named here counts as editing */
const NEEDS: Record<string, What[]> = {
  'word-count': [], 'page-sizes': [], 'check-signatures': [], accessibility: [], organize: [],
  annotate: ['annotate'], 'remove-annotations': ['annotate'],
  'fill-form': ['fill'], 'fill-many': ['fill'], 'sign-cert': ['fill'],
  'pdf-to-word': FROM_WORDS, 'pdf-to-ppt': FROM_WORDS, 'pdf-to-excel': FROM_WORDS, 'tables-to-excel': FROM_WORDS, 'paper-to-data': FROM_WORDS, 'pdf-to-images': FROM_WORDS,
  'pdf-to-markdown': FROM_WORDS, 'to-markdown': ['copy', 'ai'], 'chart-data': FROM_WORDS, 'extract-images': FROM_WORDS, 'extract-attachments': FROM_WORDS, 'list-links': FROM_WORDS,
  split: PAGES_OUT, 'extract-pages': PAGES_OUT, 'split-bookmarks': PAGES_OUT,
  merge: PAGES, rotate: PAGES, 'remove-pages': PAGES, reverse: PAGES, 'remove-blank': PAGES, 'remove-duplicates': PAGES, 'add-blank': PAGES, bookmarks: PAGES,
};

/* tools that write the document to another file or tab, beside those above that need copying anyway: what they write has
   none of its limits any more */
const COPIES = new Set(['protect', 'protect-people', 'cert-lock', 'secure-export', 'grayscale', 'dark-copy', 'pdfa', 'redact', 'fill-many', 'n-up', 'booklet', 'poster', 'one-page', 'factory']);
/* and one that can do either, in a document from a rights server */
const EITHER = new Set(['compress']);

/** Whether what the tool gives back is the document's words or pictures: for an AI app that is reading it. */
export const readsOut = (toolId: string) => toolId === 'form-data' || !!(Object.hasOwn(NEEDS, toolId) && NEEDS[toolId].includes('copy'));

/** Whether the window offers the tool for the document in front. */
export function offered(tool: { id: string; needsDocument?: boolean }, docId: string | null): boolean {
  try { insistTool(tool.id, docId, !!tool.needsDocument); return true; } catch { return false; }
}

/** Throws, with the reason in plain words, when the document does not allow this tool. */
export function insistTool(toolId: string, docId: string | null, needsDocument?: boolean) {
  if (!docId || (!needsDocument && !Object.hasOwn(NEEDS, toolId))) return;
  const { source } = rightsOf(docId);
  if (source !== 'none' && (COPIES.has(toolId) || (source === 'server' && EITHER.has(toolId)))) insist(docId, 'copy');
  /* (answers go in or come out: either is enough to start, and putting them in is checked again) */
  if (toolId === 'form-data') { if (!may(docId, 'copy')) insist(docId, 'fill'); return; }
  insist(docId, ...(Object.hasOwn(NEEDS, toolId) ? NEEDS[toolId] : ['edit'] as What[]));
}
