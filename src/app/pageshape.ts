/** Tools that move, remove, turn or crop pages (a drawing's place counts from the page's visible corner). Drawings are kept per page, so these wait until drawings are flattened or
 *  they would land on the wrong pages: the window asks first (actions.ts), the Terminal refuses without --yes. */
export const PAGE_SHAPE_TOOLS: ReadonlySet<string> = new Set(['rotate', 'remove-pages', 'reverse', 'organize', 'add-blank', 'remove-blank', 'remove-duplicates', 'divide-pages', 'scale-pages', 'toc', 'crop', 'auto-crop']);
