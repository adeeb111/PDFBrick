// Where the whole fonts are read from that a PDF's cut-down ones were made of (glyph-map.ts names a PDF's letters with
// them). The host says: the app's page (app-fonts.ts), its kit's worker (core/kit-fonts.ts); without one there are none.
export type Fetch = (file: string) => Promise<Uint8Array | null>;
export const fontFiles: { /** PDFBrick's own, by its file's name */ own: Fetch; /** one installed on this computer, by the name in the PDF */ installed: Fetch } = { own: async () => null, installed: async () => null };
export const useOwnFonts = (f: Fetch) => { fontFiles.own = f; };
