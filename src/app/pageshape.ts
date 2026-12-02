/** Tools that move, remove or turn pages. Drawings are kept per page, so these wait until drawings are flattened or
 *  they would land on the wrong pages: the window asks first (actions.ts), the Terminal refuses without --yes. */
export const PAGE_SHAPE_TOOLS: ReadonlySet<string> = new Set(['rotate', 'remove-pages', 'reverse', 'organize', 'add-blank', 'remove-blank', 'remove-duplicates', 'divide-pages', 'scale-pages', 'toc']);
