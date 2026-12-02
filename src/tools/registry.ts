// Every tool in PDFBrick, in toolbox order. To add a tool: add a module under
// src/tools/<group>/ that exports `run`, then one entry here.
import type { ToolDef } from './types';
import { state } from '../app/state';
import { t as tr } from '../i18n/i18n';

// the name shows in the chosen language (read each time, so a change of language shows at once); the English name stays
// a search word, so searching in English finds a tool in any language
const t = (d: Omit<ToolDef, 'keywords' | 'needsDocument'> & Partial<Pick<ToolDef, 'keywords' | 'needsDocument'>>): ToolDef => {
  const english = d.label, def: ToolDef = { keywords: [], needsDocument: true, ...d };
  def.keywords = [...def.keywords, english];
  Object.defineProperty(def, 'label', { get: () => tr(english), enumerable: true });
  return def;
};

export const TOOLS: ToolDef[] = [
  // Automate
  t({ id: 'factory', label: 'Document Factory', group: 'automate', icon: 'factory', keywords: ['mail merge', 'letters', 'invoices', 'certificates', 'labels', 'spreadsheet', 'placeholders', 'fill'], load: () => import('./automate/factory') }),
  t({ id: 'form-studio', label: 'Form Studio', group: 'edit', icon: 'fillable', keywords: ['form', 'fields', 'fillable', 'calculate', 'validation', 'conditional', 'xfdf', 'acroform', 'make form'], load: () => import('./forms/studio') }),
  t({ id: 'fill-many', label: 'Fill forms from a spreadsheet', group: 'automate', icon: 'fillForm', keywords: ['batch fill', 'mail merge form', 'excel to form', 'csv', 'many forms'], load: () => import('./forms/fill-many') }),
  t({ id: 'compare-forms', label: 'Compare filled forms', group: 'automate', icon: 'fillForm', keywords: ['form answers', 'submissions', 'differences', 'responses'], needsDocument: false, load: () => import('./forms/compare') }),
  t({ id: 'workflow', label: 'Workflow Studio', group: 'automate', icon: 'workflow', keywords: ['batch', 'automate', 'chain', 'many files', 'action'], needsDocument: false, load: () => import('./automate/workflow') }),
  t({ id: 'screenshots', label: 'Screenshot Studio', group: 'convert', icon: 'camera', keywords: ['screenshot', 'screen capture', 'snip', 'how-to', 'steps', 'tutorial', 'capture screen'], needsDocument: false, load: () => import('./capture/screenshots') }),
  t({ id: 'photo-map', label: 'Photos on a map', group: 'convert', icon: 'pin', keywords: ['gps', 'location', 'where', 'trip', 'raw', 'heic', 'exif', 'places', 'travel'], needsDocument: false, load: () => import('./convert/photo-map') }),
  t({ id: 'photo-details', label: 'Photo details', group: 'convert', icon: 'camera', pack: 'packMedia', keywords: ['exif', 'camera', 'gps', 'metadata', 'when taken', 'lens'], needsDocument: false, load: () => import('./convert/photo-details') }),
  // Organize
  t({ id: 'merge', label: 'Merge PDF', group: 'organize', icon: 'merge', keywords: ['combine', 'join', 'append'], load: () => import('./organize/merge') }),
  t({ id: 'split', label: 'Split PDF', group: 'organize', icon: 'split', keywords: ['separate', 'cut'], load: () => import('./organize/split') }),
  t({ id: 'rotate', label: 'Rotate pages', group: 'organize', icon: 'rotate', keywords: ['turn'], load: () => import('./organize/rotate') }),
  t({ id: 'remove-pages', label: 'Remove pages', group: 'organize', icon: 'trash', keywords: ['delete'], load: () => import('./organize/remove-pages') }),
  t({ id: 'extract-pages', label: 'Extract pages', group: 'organize', icon: 'extract', keywords: ['copy', 'save pages'], load: () => import('./organize/extract-pages') }),
  t({ id: 'reverse', label: 'Reverse page order', group: 'organize', icon: 'reverse', keywords: ['backwards'], load: () => import('./organize/reverse') }),
  t({ id: 'organize', label: 'Organize pages', group: 'organize', icon: 'organize', keywords: ['reorder', 'sort', 'move'], load: () => import('./organize/organize') }),
  t({ id: 'remove-blank', label: 'Remove blank pages', group: 'organize', icon: 'blank', load: () => import('./organize/remove-blank') }),
  t({ id: 'n-up', label: 'Pages per sheet', group: 'organize', icon: 'nup', keywords: ['n-up', 'booklet'], load: () => import('./organize/n-up') }),
  t({ id: 'split-bookmarks', label: 'Split by bookmarks', group: 'organize', icon: 'splitMark', load: () => import('./organize/split-bookmarks') }),
  t({ id: 'print-files', label: 'Print several files', group: 'organize', icon: 'print', keywords: ['batch print', 'print many', 'print queue', 'print all'], needsDocument: false, load: () => import('./organize/print-files') }),
  t({ id: 'booklet', label: 'Booklet', group: 'organize', icon: 'booklet', keywords: ['fold', 'saddle stitch', 'print', 'imposition', 'zine'], load: () => import('./organize/booklet') }),
  t({ id: 'scale-pages', label: 'Fit pages to paper', group: 'organize', icon: 'scale', keywords: ['resize', 'a4', 'letter', 'paper size', 'scale'], load: () => import('./organize/scale-pages') }),
  t({ id: 'add-blank', label: 'Add blank pages', group: 'organize', icon: 'addPage', keywords: ['insert page', 'empty page', 'duplex', 'double sided'], load: () => import('./organize/add-blank') }),
  t({ id: 'collate', label: 'Mix fronts and backs', group: 'organize', icon: 'collate', keywords: ['duplex', 'double sided scan', 'interleave', 'alternate', 'collate'], needsDocument: false, load: () => import('./organize/collate') }),
  t({ id: 'divide-pages', label: 'Divide pages', group: 'organize', icon: 'divide', keywords: ['split page', 'halves', 'book scan', 'spread', 'cut page'], load: () => import('./organize/divide-pages') }),
  t({ id: 'one-page', label: 'All pages on one page', group: 'organize', icon: 'onePage', keywords: ['single page', 'long page', 'combine', 'stack'], load: () => import('./organize/one-page') }),
  t({ id: 'remove-duplicates', label: 'Remove repeated pages', group: 'organize', icon: 'dupes', keywords: ['duplicate', 'scanned twice', 'same page', 'double'], load: () => import('./organize/remove-duplicates') }),
  t({ id: 'poster', label: 'Poster', group: 'organize', icon: 'poster', keywords: ['tile', 'large print', 'banner', 'enlarge'], load: () => import('./organize/poster') }),
  // Edit
  t({ id: 'annotate', label: 'Annotate PDF', group: 'edit', icon: 'annotate', keywords: ['highlight', 'comment'], load: () => import('./edit/annotate') }),
  t({ id: 'fill-form', label: 'Fill in a form', group: 'edit', icon: 'fillForm', keywords: ['form', 'fields', 'fillable', 'application', 'tax form', 'answers'], load: () => import('./edit/fill-form') }),
  t({ id: 'make-fillable', label: 'Make a fillable form', group: 'edit', icon: 'fillable', keywords: ['form', 'fields', 'blanks', 'create form', 'checkbox', 'interactive'], load: () => import('./edit/make-fillable') }),
  t({ id: 'sign', label: 'Sign', group: 'edit', icon: 'signPen', keywords: ['signature', 'draw', 'type name', 'initials', 'e-sign'], load: () => import('./edit/sign') }),
  t({ id: 'stamp', label: 'Add a stamp', group: 'edit', icon: 'stamp', keywords: ['approved', 'paid', 'draft', 'confidential', 'received', 'rubber stamp', 'date'], load: () => import('./edit/stamp') }),
  t({ id: 'watermark', label: 'Add watermark', group: 'edit', icon: 'watermark', load: () => import('./edit/watermark') }),
  t({ id: 'page-numbers', label: 'Add page numbers', group: 'edit', icon: 'numbers', load: () => import('./edit/page-numbers') }),
  t({ id: 'header-footer', label: 'Header and footer', group: 'edit', icon: 'headerFooter', keywords: ['header', 'footer', 'running head', 'date', 'page x of y'], load: () => import('./edit/header-footer') }),
  t({ id: 'page-labels', label: 'Page labels', group: 'edit', icon: 'labels', keywords: ['roman numerals', 'numbering', 'prefix', 'front matter'], load: () => import('./edit/page-labels') }),
  t({ id: 'toc', label: 'Table of contents', group: 'edit', icon: 'toc', keywords: ['contents', 'headings', 'index', 'chapters', 'links'], load: () => import('./edit/toc') }),
  t({ id: 'auto-crop', label: 'Trim white margins', group: 'edit', icon: 'autoCrop', keywords: ['auto crop', 'margins', 'whitespace', 'trim', 'e-reader'], load: () => import('./edit/auto-crop') }),
  t({ id: 'crop', label: 'Crop PDF', group: 'edit', icon: 'crop', load: () => import('./edit/crop') }),
  t({ id: 'bookmarks', label: 'Edit bookmarks', group: 'edit', icon: 'bookmark', load: () => import('./edit/bookmarks') }),
  t({ id: 'metadata', label: 'Edit metadata', group: 'edit', icon: 'info', keywords: ['title', 'author'], load: () => import('./edit/metadata') }),
  t({ id: 'bates', label: 'Bates numbering', group: 'edit', icon: 'bates', needsDocument: false, load: () => import('./edit/bates') }),
  t({ id: 'qr', label: 'Add QR code', group: 'edit', icon: 'qr', load: () => import('./edit/qr') }),
  t({ id: 'add-picture', label: 'Add picture', group: 'edit', icon: 'addPic', keywords: ['logo', 'stamp', 'image', 'signature picture', 'insert image'], load: () => import('./edit/add-picture') }),
  t({ id: 'overlay', label: 'Overlay PDF', group: 'edit', icon: 'overlay', keywords: ['letterhead', 'background', 'stamp', 'template', 'merge onto'], load: () => import('./edit/overlay') }),
  t({ id: 'flatten-forms', label: 'Flatten forms', group: 'edit', icon: 'flatten', keywords: ['form', 'fields', 'lock answers', 'fillable'], load: () => import('./edit/flatten-forms') }),
  t({ id: 'remove-annotations', label: 'Remove comments', group: 'edit', icon: 'noComment', keywords: ['annotations', 'highlights', 'markup', 'clean'], load: () => import('./edit/remove-annotations') }),
  // Convert
  t({ id: 'office-to-pdf', label: 'Word or PowerPoint to PDF', group: 'convert', icon: 'toPdf', needsDocument: false, load: () => import('./convert/office-to-pdf') }),
  t({ id: 'pdf-to-word', label: 'PDF to Word', group: 'convert', icon: 'word', keywords: ['docx'], load: () => import('./convert/pdf-to-word') }),
  t({ id: 'pdf-to-ppt', label: 'PDF to PowerPoint', group: 'convert', icon: 'ppt', keywords: ['pptx', 'slides'], load: () => import('./convert/pdf-to-ppt') }),
  t({ id: 'paper-to-data', label: 'Paper to Data', group: 'convert', icon: 'receipt', keywords: ['receipt', 'scan', 'ocr', 'statement', 'printed table', 'spreadsheet', 'expenses'], load: () => import('./convert/paper-to-data') }),
  t({ id: 'pdf-to-excel', label: 'PDF to Excel', group: 'convert', icon: 'excel', keywords: ['xlsx', 'spreadsheet', 'tables'], load: () => import('./optimize/tables-to-excel') }),
  t({ id: 'images-to-pdf', label: 'Images to PDF', group: 'convert', icon: 'imgToPdf', keywords: ['jpg', 'png', 'photo'], needsDocument: false, load: () => import('./convert/images-to-pdf') }),
  t({ id: 'pdf-to-images', label: 'PDF to images', group: 'convert', icon: 'pdfToImg', keywords: ['jpg', 'png'], load: () => import('./convert/pdf-to-images') }),
  t({ id: 'pdf-to-markdown', label: 'PDF to Markdown or text', group: 'convert', icon: 'markdown', keywords: ['md', 'txt', 'plain text', 'extract text', 'notes', 'wiki'], load: () => import('./convert/pdf-to-markdown') }),
  t({ id: 'text-to-pdf', label: 'Text or Markdown to PDF', group: 'convert', icon: 'textPdf', keywords: ['txt', 'md', 'markdown', 'notes', 'log', 'config', 'readme'], needsDocument: false, load: () => import('./convert/text-to-pdf') }),
  t({ id: 'dark-copy', label: 'Dark reading copy', group: 'convert', icon: 'dark', keywords: ['night', 'dark mode', 'invert', 'eyes', 'reading'], load: () => import('./convert/dark-copy') }),
  t({ id: 'html-to-pdf', label: 'HTML to PDF', group: 'convert', icon: 'html', needsDocument: false, load: () => import('./convert/html-to-pdf') }),
  t({ id: 'pdfa', label: 'PDF/A for archiving', group: 'convert', icon: 'archive', load: () => import('./convert/pdfa') }),
  // Optimize and extract
  t({ id: 'compress', label: 'Compress PDF', group: 'optimize', icon: 'compress', keywords: ['smaller', 'reduce size'], load: () => import('./optimize/compress') }),
  t({ id: 'grayscale', label: 'Grayscale or picture copy', group: 'optimize', icon: 'grayscale', keywords: ['black and white', 'gray', 'grey', 'print', 'monochrome', 'rasterize', 'flatten'], load: () => import('./optimize/grayscale') }),
  t({ id: 'repair', label: 'Repair PDF', group: 'optimize', icon: 'repair', keywords: ['fix', 'broken'], needsDocument: false, load: () => import('./optimize/repair') }),
  t({ id: 'ocr', label: 'Make searchable (OCR)', group: 'optimize', icon: 'ocr', keywords: ['scan', 'text recognition'], load: () => import('./optimize/ocr') }),
  t({ id: 'clean-scans', label: 'Clean up scans', group: 'optimize', icon: 'scan', keywords: ['deskew', 'shadow'], load: () => import('./optimize/clean-scans') }),
  t({ id: 'tables-to-excel', label: 'Tables to Excel', group: 'optimize', icon: 'table', keywords: ['csv', 'xlsx'], load: () => import('./optimize/tables-to-excel') }),
  t({ id: 'extract-images', label: 'Extract images', group: 'optimize', icon: 'imgOut', load: () => import('./optimize/extract-images') }),
  t({ id: 'extract-attachments', label: 'Extract attachments', group: 'optimize', icon: 'clip', load: () => import('./optimize/extract-attachments') }),
  t({ id: 'add-attachments', label: 'Add attachments', group: 'optimize', icon: 'attach', keywords: ['attach', 'embed file', 'include file'], load: () => import('./optimize/add-attachments') }),
  t({ id: 'word-count', label: 'Word count', group: 'optimize', icon: 'count', keywords: ['words', 'characters', 'reading time', 'length', 'statistics'], load: () => import('./optimize/word-count') }),
  t({ id: 'page-sizes', label: 'Page sizes', group: 'optimize', icon: 'ruler', keywords: ['dimensions', 'paper size', 'mm', 'inches'], load: () => import('./optimize/page-sizes') }),
  t({ id: 'list-links', label: 'List links', group: 'optimize', icon: 'link', keywords: ['url'], load: () => import('./optimize/list-links') }),
  // Protect and share
  t({ id: 'redact', label: 'Redact', group: 'protect', icon: 'redact', keywords: ['black out', 'hide', 'remove', 'censor'], load: () => import('./protect/redact') }),
  t({ id: 'protect', label: 'Add password', group: 'protect', icon: 'lock', keywords: ['encrypt'], load: () => import('./protect/protect') }),
  t({ id: 'sign-cert', label: 'Sign with certificate', group: 'protect', icon: 'certSign', keywords: ['digital signature', 'p12', 'pfx', 'certificate', 'pades', 'e-sign'], load: () => import('./protect/sign-cert') }),
  t({ id: 'check-signatures', label: 'Check signatures', group: 'protect', icon: 'certCheck', keywords: ['verify', 'validate', 'digital signature', 'certificate', 'tampered'], load: () => import('./protect/check-signatures') }),
  t({ id: 'accessibility', label: 'Check accessibility', group: 'protect', icon: 'a11y', keywords: ['screen reader', 'tags', 'alt text', 'pdf/ua', 'wcag', 'section 508'], load: () => import('./protect/accessibility') }),
  t({ id: 'unlock', label: 'Remove password', group: 'protect', icon: 'unlock', keywords: ['decrypt'], needsDocument: false, load: () => import('./protect/unlock') }),
  t({ id: 'secure-export', label: 'Secure Export', group: 'protect', icon: 'shield', keywords: ['sanitize', 'clean', 'metadata', 'share safely'], load: () => import('./protect/secure-export') }),
  t({ id: 'compare', label: 'Compare two PDFs', group: 'protect', icon: 'compare', keywords: ['diff', 'difference', 'changes'], needsDocument: false, load: () => import('./protect/compare') }),
];

export const toolById = (id: string) => TOOLS.find(x => x.id === id);

/** Tools of packs that are off are left out everywhere. */
export const visible = (t: ToolDef) => !t.pack || (state.prefs as unknown as Record<string, string>)[t.pack] === 'on';

export function findTools(query: string): ToolDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return TOOLS.filter(visible);
  // best first: the name starting with what was typed, then a word of the name, then anywhere in the name, then a
  // keyword, the tool's id or its group; ties keep the registry's order
  const score = (x: ToolDef) => {
    const l = x.label.toLowerCase();
    if (l.startsWith(q)) return 0;
    if (l.split(/[\s/-]+/).some(w => w.startsWith(q))) return 1;
    if (l.includes(q)) return 2;
    if (x.keywords.some(k => k.toLowerCase().startsWith(q))) return 3;
    if (x.keywords.some(k => k.toLowerCase().includes(q))) return 4;
    if (x.id.includes(q) || x.group.includes(q)) return 5;
    return -1;
  };
  return TOOLS.filter(visible).map(x => ({ x, s: score(x) })).filter(r => r.s >= 0).sort((a, b) => a.s - b.s).map(r => r.x);
}
