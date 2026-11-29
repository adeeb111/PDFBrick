// Tools by question: the problem people arrive with, in their words, and the tools that answer it. A tool can answer
// more than one question. No imports, like about.ts.
export const QUESTIONS: { q: string; tools: string[] }[] = [
  { q: 'My file is too big to email or upload', tools: ['compress', 'split', 'extract-pages'] },
  { q: 'I need to put files together, or take one apart', tools: ['merge', 'split', 'extract-pages', 'split-bookmarks'] },
  { q: 'The pages are in the wrong order, sideways or not needed', tools: ['organize', 'rotate', 'reverse', 'remove-pages', 'remove-blank'] },
  { q: 'I need to add notes, stamps, page numbers or bookmarks', tools: ['annotate', 'watermark', 'page-numbers', 'bookmarks', 'bates', 'qr', 'crop'] },
  { q: 'I need it as Word, Excel, PowerPoint or pictures', tools: ['pdf-to-word', 'pdf-to-excel', 'tables-to-excel', 'pdf-to-ppt', 'pdf-to-images'] },
  { q: 'I have Word, PowerPoint, pictures or a web page and need a PDF', tools: ['office-to-pdf', 'images-to-pdf', 'html-to-pdf'] },
  { q: 'It is a scan or a photo of paper', tools: ['ocr', 'clean-scans', 'paper-to-data', 'remove-blank'] },
  { q: 'I need to hide or lock what is in it before I send it', tools: ['redact', 'secure-export', 'protect', 'metadata'] },
  { q: 'It will not open, or it is broken', tools: ['repair', 'unlock'] },
  { q: 'What is inside this file?', tools: ['list-links', 'extract-images', 'extract-attachments', 'metadata', 'photo-details'] },
  { q: 'What changed between two versions?', tools: ['compare'] },
  { q: 'I do the same thing to many files', tools: ['workflow', 'factory', 'bates'] },
  { q: 'I want to print it on less paper', tools: ['n-up'] },
  { q: 'It has to be kept for years', tools: ['pdfa'] },
];
