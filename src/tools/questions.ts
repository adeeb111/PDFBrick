// Tools by question: the problem people arrive with, in their words, and the tools that answer it. A tool can answer
// more than one question. No imports, like about.ts.
export const QUESTIONS: { q: string; tools: string[] }[] = [
  { q: 'My file is too big to email or upload', tools: ['compress', 'split', 'extract-pages'] },
  { q: 'I need to put files together, or take one apart', tools: ['merge', 'split', 'extract-pages', 'split-bookmarks', 'divide-pages', 'one-page'] },
  { q: 'The pages are in the wrong order, sideways or not needed', tools: ['organize', 'rotate', 'reverse', 'remove-pages', 'remove-blank', 'remove-duplicates', 'add-blank', 'scale-pages', 'auto-crop'] },
  { q: 'I need to add notes, stamps, page numbers or bookmarks', tools: ['annotate', 'stamp', 'watermark', 'page-numbers', 'header-footer', 'page-labels', 'bookmarks', 'toc', 'bates', 'qr', 'add-picture', 'overlay', 'crop'] },
  { q: 'I have a form to fill in, or need to make one', tools: ['form-studio', 'fill-form', 'make-fillable', 'fill-many', 'compare-forms', 'sign', 'flatten-forms'] },
  { q: 'I need it as Word, Excel, PowerPoint or pictures', tools: ['pdf-to-word', 'pdf-to-excel', 'tables-to-excel', 'pdf-to-ppt', 'pdf-to-images', 'pdf-to-markdown'] },
  { q: 'I have Word, PowerPoint, pictures or a web page and need a PDF', tools: ['office-to-pdf', 'images-to-pdf', 'html-to-pdf', 'text-to-pdf'] },
  { q: 'It is a scan or a photo of paper', tools: ['ocr', 'clean-scans', 'collate', 'divide-pages', 'paper-to-data', 'remove-blank'] },
  { q: 'I need screenshots, or a how-to with steps', tools: ['screenshots'] },
  { q: 'I need to hide or lock what is in it before I send it', tools: ['redact', 'secure-export', 'protect', 'flatten-forms', 'remove-annotations', 'metadata'] },
  { q: 'I need to sign it, or check who signed it', tools: ['sign', 'sign-cert', 'check-signatures', 'stamp'] },
  { q: 'It will not open, or it is broken', tools: ['repair', 'unlock'] },
  { q: 'What is inside this file?', tools: ['word-count', 'list-links', 'extract-images', 'extract-attachments', 'page-sizes', 'metadata', 'photo-details', 'photo-map'] },
  { q: 'It is hard to read on screen', tools: ['dark-copy', 'auto-crop', 'toc'] },
  { q: 'What changed between two versions?', tools: ['compare'] },
  { q: 'I do the same thing to many files', tools: ['workflow', 'factory', 'fill-many', 'print-files', 'bates'] },
  { q: 'I want to print it: on less paper, as a booklet or in black and white', tools: ['print-files', 'n-up', 'booklet', 'poster', 'grayscale', 'scale-pages'] },
  { q: 'It has to be kept for years, with its files', tools: ['pdfa', 'add-attachments'] },
  { q: 'Can everyone read it, including with a screen reader?', tools: ['accessibility'] },
];
