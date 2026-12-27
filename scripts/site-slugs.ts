// Each tool's page address on the website (site/tools/<slug>.html), shared by the pages (seo.ts) and the home page's tiles (formats.ts).
/** Addresses people search for; the rest come from the tool's name. Changing one breaks links: add, don't rename. */
const SLUG: Record<string, string> = {
  rotate: 'rotate-pdf', sign: 'sign-pdf', protect: 'password-protect-pdf', unlock: 'remove-pdf-password', ocr: 'ocr-pdf',
  'page-numbers': 'add-page-numbers-to-pdf', watermark: 'add-watermark-to-pdf', 'remove-pages': 'delete-pdf-pages',
  'extract-pages': 'extract-pdf-pages', organize: 'organize-pdf-pages', redact: 'redact-pdf', 'fill-form': 'fill-pdf-form',
  crop: 'crop-pdf', 'header-footer': 'add-header-and-footer-to-pdf', 'remove-blank': 'remove-blank-pages-from-pdf',
};
export const slugOf = (t: { id: string; label: string }) => SLUG[t.id] ?? t.label.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
