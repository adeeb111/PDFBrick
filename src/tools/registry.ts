// Every tool in orkpdf, in toolbox order. To add a tool: add a module under
// src/tools/<group>/ that exports `run`, then one entry here.
import type { ToolDef } from './types';

const t = (d: Omit<ToolDef, 'keywords' | 'needsDocument'> & Partial<Pick<ToolDef, 'keywords' | 'needsDocument'>>): ToolDef =>
  ({ keywords: [], needsDocument: true, ...d });

export const TOOLS: ToolDef[] = [
  // Organize
  t({ id: 'merge', label: 'Merge PDF', group: 'organize', icon: 'merge', keywords: ['combine', 'join', 'append'], load: () => import('./organize/merge') }),
  t({ id: 'split', label: 'Split PDF', group: 'organize', icon: 'split', keywords: ['separate', 'cut'], load: () => import('./organize/split') }),
  t({ id: 'rotate', label: 'Rotate pages', group: 'organize', icon: 'rotate', keywords: ['turn'], load: () => import('./organize/rotate') }),
  t({ id: 'remove-pages', label: 'Remove pages', group: 'organize', icon: 'trash', keywords: ['delete'], load: () => import('./organize/remove-pages') }),
  t({ id: 'extract-pages', label: 'Extract pages', group: 'organize', icon: 'extract', keywords: ['copy', 'save pages'], load: () => import('./organize/extract-pages') }),
  t({ id: 'reverse', label: 'Reverse page order', group: 'organize', icon: 'reverse', keywords: ['backwards'], load: () => import('./organize/reverse') }),
  t({ id: 'organize', label: 'Organize pages', group: 'organize', icon: 'organize', keywords: ['reorder', 'sort', 'move'], milestone: 2 }),
  t({ id: 'remove-blank', label: 'Remove blank pages', group: 'organize', icon: 'blank', milestone: 4 }),
  t({ id: 'n-up', label: 'Pages per sheet', group: 'organize', icon: 'nup', keywords: ['n-up', 'booklet'], milestone: 4 }),
  t({ id: 'split-bookmarks', label: 'Split by bookmarks', group: 'organize', icon: 'bookmark', milestone: 4 }),
  // Edit
  t({ id: 'annotate', label: 'Annotate PDF', group: 'edit', icon: 'annotate', keywords: ['highlight', 'comment'], milestone: 2 }),
  t({ id: 'watermark', label: 'Add watermark', group: 'edit', icon: 'watermark', milestone: 2 }),
  t({ id: 'page-numbers', label: 'Add page numbers', group: 'edit', icon: 'numbers', milestone: 2 }),
  t({ id: 'crop', label: 'Crop PDF', group: 'edit', icon: 'crop', milestone: 2 }),
  t({ id: 'bookmarks', label: 'Edit bookmarks', group: 'edit', icon: 'bookmark', milestone: 2 }),
  t({ id: 'metadata', label: 'Edit metadata', group: 'edit', icon: 'info', keywords: ['title', 'author'], milestone: 2 }),
  t({ id: 'bates', label: 'Bates numbering', group: 'edit', icon: 'bates', milestone: 4 }),
  t({ id: 'qr', label: 'Add QR code', group: 'edit', icon: 'qr', milestone: 4 }),
  // Convert
  t({ id: 'office-to-pdf', label: 'Word or PowerPoint to PDF', group: 'convert', icon: 'toPdf', needsDocument: false, milestone: 4 }),
  t({ id: 'pdf-to-word', label: 'PDF to Word', group: 'convert', icon: 'word', keywords: ['docx'], milestone: 4 }),
  t({ id: 'pdf-to-ppt', label: 'PDF to PowerPoint', group: 'convert', icon: 'ppt', keywords: ['pptx', 'slides'], milestone: 4 }),
  t({ id: 'images-to-pdf', label: 'Images to PDF', group: 'convert', icon: 'images', keywords: ['jpg', 'png', 'photo'], needsDocument: false, milestone: 2 }),
  t({ id: 'pdf-to-images', label: 'PDF to images', group: 'convert', icon: 'images', keywords: ['jpg', 'png'], milestone: 4 }),
  t({ id: 'html-to-pdf', label: 'HTML to PDF', group: 'convert', icon: 'html', needsDocument: false, milestone: 4 }),
  t({ id: 'pdfa', label: 'PDF/A for archiving', group: 'convert', icon: 'archive', milestone: 4 }),
  // Optimize and extract
  t({ id: 'compress', label: 'Compress PDF', group: 'optimize', icon: 'compress', keywords: ['smaller', 'reduce size'], milestone: 2 }),
  t({ id: 'repair', label: 'Repair PDF', group: 'optimize', icon: 'repair', keywords: ['fix', 'broken'], milestone: 4 }),
  t({ id: 'ocr', label: 'Make searchable (OCR)', group: 'optimize', icon: 'ocr', keywords: ['scan', 'text recognition'], milestone: 4 }),
  t({ id: 'clean-scans', label: 'Clean up scans', group: 'optimize', icon: 'scan', keywords: ['deskew', 'shadow'], milestone: 4 }),
  t({ id: 'tables-to-excel', label: 'Tables to Excel', group: 'optimize', icon: 'table', keywords: ['csv', 'xlsx'], milestone: 4 }),
  t({ id: 'extract-images', label: 'Extract images', group: 'optimize', icon: 'images', milestone: 4 }),
  t({ id: 'extract-attachments', label: 'Extract attachments', group: 'optimize', icon: 'clip', milestone: 4 }),
  t({ id: 'list-links', label: 'List links', group: 'optimize', icon: 'link', keywords: ['url'], milestone: 4 }),
  // Protect and share
  t({ id: 'redact', label: 'Redact', group: 'protect', icon: 'redact', keywords: ['black out', 'hide'], milestone: 5 }),
  t({ id: 'protect', label: 'Add password', group: 'protect', icon: 'lock', keywords: ['encrypt'], milestone: 2 }),
  t({ id: 'unlock', label: 'Remove password', group: 'protect', icon: 'unlock', keywords: ['decrypt'], milestone: 2 }),
  t({ id: 'secure-export', label: 'Secure Export', group: 'protect', icon: 'shield', keywords: ['sanitize', 'clean'], milestone: 5 }),
  t({ id: 'compare', label: 'Compare two PDFs', group: 'protect', icon: 'compare', keywords: ['diff', 'difference'], milestone: 4 }),
];

export const toolById = (id: string) => TOOLS.find(x => x.id === id);

export function findTools(query: string): ToolDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return TOOLS;
  return TOOLS.filter(x => [x.label, ...x.keywords].some(s => s.toLowerCase().includes(q)));
}
