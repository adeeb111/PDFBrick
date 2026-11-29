// Every tool in PDFBrick, in toolbox order. To add a tool: add a module under
// src/tools/<group>/ that exports `run`, then one entry here.
import type { ToolDef } from './types';
import { state } from '../app/state';

const t = (d: Omit<ToolDef, 'keywords' | 'needsDocument'> & Partial<Pick<ToolDef, 'keywords' | 'needsDocument'>>): ToolDef =>
  ({ keywords: [], needsDocument: true, ...d });

export const TOOLS: ToolDef[] = [
  // Automate
  t({ id: 'factory', label: 'Document Factory', group: 'automate', icon: 'factory', keywords: ['mail merge', 'letters', 'invoices', 'certificates', 'labels', 'spreadsheet', 'placeholders', 'fill'], load: () => import('./automate/factory') }),
  t({ id: 'workflow', label: 'Workflow Studio', group: 'automate', icon: 'workflow', keywords: ['batch', 'automate', 'chain', 'many files', 'action'], needsDocument: false, load: () => import('./automate/workflow') }),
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
  // Edit
  t({ id: 'annotate', label: 'Annotate PDF', group: 'edit', icon: 'annotate', keywords: ['highlight', 'comment'], load: () => import('./edit/annotate') }),
  t({ id: 'watermark', label: 'Add watermark', group: 'edit', icon: 'watermark', load: () => import('./edit/watermark') }),
  t({ id: 'page-numbers', label: 'Add page numbers', group: 'edit', icon: 'numbers', load: () => import('./edit/page-numbers') }),
  t({ id: 'crop', label: 'Crop PDF', group: 'edit', icon: 'crop', load: () => import('./edit/crop') }),
  t({ id: 'bookmarks', label: 'Edit bookmarks', group: 'edit', icon: 'bookmark', load: () => import('./edit/bookmarks') }),
  t({ id: 'metadata', label: 'Edit metadata', group: 'edit', icon: 'info', keywords: ['title', 'author'], load: () => import('./edit/metadata') }),
  t({ id: 'bates', label: 'Bates numbering', group: 'edit', icon: 'bates', needsDocument: false, load: () => import('./edit/bates') }),
  t({ id: 'qr', label: 'Add QR code', group: 'edit', icon: 'qr', load: () => import('./edit/qr') }),
  // Convert
  t({ id: 'office-to-pdf', label: 'Word or PowerPoint to PDF', group: 'convert', icon: 'toPdf', needsDocument: false, load: () => import('./convert/office-to-pdf') }),
  t({ id: 'pdf-to-word', label: 'PDF to Word', group: 'convert', icon: 'word', keywords: ['docx'], load: () => import('./convert/pdf-to-word') }),
  t({ id: 'pdf-to-ppt', label: 'PDF to PowerPoint', group: 'convert', icon: 'ppt', keywords: ['pptx', 'slides'], load: () => import('./convert/pdf-to-ppt') }),
  t({ id: 'paper-to-data', label: 'Paper to Data', group: 'convert', icon: 'receipt', keywords: ['receipt', 'scan', 'ocr', 'statement', 'printed table', 'spreadsheet', 'expenses'], load: () => import('./convert/paper-to-data') }),
  t({ id: 'pdf-to-excel', label: 'PDF to Excel', group: 'convert', icon: 'excel', keywords: ['xlsx', 'spreadsheet', 'tables'], load: () => import('./optimize/tables-to-excel') }),
  t({ id: 'images-to-pdf', label: 'Images to PDF', group: 'convert', icon: 'imgToPdf', keywords: ['jpg', 'png', 'photo'], needsDocument: false, load: () => import('./convert/images-to-pdf') }),
  t({ id: 'pdf-to-images', label: 'PDF to images', group: 'convert', icon: 'pdfToImg', keywords: ['jpg', 'png'], load: () => import('./convert/pdf-to-images') }),
  t({ id: 'html-to-pdf', label: 'HTML to PDF', group: 'convert', icon: 'html', needsDocument: false, load: () => import('./convert/html-to-pdf') }),
  t({ id: 'pdfa', label: 'PDF/A for archiving', group: 'convert', icon: 'archive', load: () => import('./convert/pdfa') }),
  // Optimize and extract
  t({ id: 'compress', label: 'Compress PDF', group: 'optimize', icon: 'compress', keywords: ['smaller', 'reduce size'], load: () => import('./optimize/compress') }),
  t({ id: 'repair', label: 'Repair PDF', group: 'optimize', icon: 'repair', keywords: ['fix', 'broken'], needsDocument: false, load: () => import('./optimize/repair') }),
  t({ id: 'ocr', label: 'Make searchable (OCR)', group: 'optimize', icon: 'ocr', keywords: ['scan', 'text recognition'], load: () => import('./optimize/ocr') }),
  t({ id: 'clean-scans', label: 'Clean up scans', group: 'optimize', icon: 'scan', keywords: ['deskew', 'shadow'], load: () => import('./optimize/clean-scans') }),
  t({ id: 'tables-to-excel', label: 'Tables to Excel', group: 'optimize', icon: 'table', keywords: ['csv', 'xlsx'], load: () => import('./optimize/tables-to-excel') }),
  t({ id: 'extract-images', label: 'Extract images', group: 'optimize', icon: 'imgOut', load: () => import('./optimize/extract-images') }),
  t({ id: 'extract-attachments', label: 'Extract attachments', group: 'optimize', icon: 'clip', load: () => import('./optimize/extract-attachments') }),
  t({ id: 'list-links', label: 'List links', group: 'optimize', icon: 'link', keywords: ['url'], load: () => import('./optimize/list-links') }),
  // Protect and share
  t({ id: 'redact', label: 'Redact', group: 'protect', icon: 'redact', keywords: ['black out', 'hide', 'remove', 'censor'], load: () => import('./protect/redact') }),
  t({ id: 'protect', label: 'Add password', group: 'protect', icon: 'lock', keywords: ['encrypt'], load: () => import('./protect/protect') }),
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
  return TOOLS.filter(visible).filter(x => [x.label, ...x.keywords].some(s => s.toLowerCase().includes(q)));
}
