// Tools by question: the problem people arrive with, in their words, and the tools that answer it. A tool can answer
// more than one question. Each question is read when shown, so it is in the chosen language.
import { t } from '../i18n/i18n';
export const QUESTIONS: { q: string; tools: string[] }[] = [
  { get q() { return t('My file is too big to email or upload'); }, tools: ['compress', 'split', 'extract-pages'] },
  { get q() { return t('I need to put files together, or take one apart'); }, tools: ['merge', 'split', 'extract-pages', 'split-bookmarks', 'divide-pages', 'one-page'] },
  { get q() { return t('The pages are in the wrong order, sideways or not needed'); }, tools: ['organize', 'rotate', 'reverse', 'remove-pages', 'remove-blank', 'remove-duplicates', 'add-blank', 'scale-pages', 'auto-crop'] },
  { get q() { return t('I need to add notes, stamps, page numbers or bookmarks'); }, tools: ['annotate', 'stamp', 'watermark', 'page-numbers', 'header-footer', 'page-labels', 'bookmarks', 'toc', 'bates', 'qr', 'add-picture', 'overlay', 'crop'] },
  { get q() { return t('I have a form to fill in, or need to make one'); }, tools: ['form-studio', 'fill-form', 'form-data', 'make-fillable', 'fill-many', 'compare-forms', 'sign', 'flatten-forms'] },
  { get q() { return t('I need it as Word, Excel, PowerPoint or pictures'); }, tools: ['pdf-to-word', 'pdf-to-excel', 'tables-to-excel', 'pdf-to-ppt', 'pdf-to-images', 'pdf-to-markdown'] },
  { get q() { return t('I want to give files to an AI tool'); }, tools: ['to-markdown'] },
  { get q() { return t('I have Word, PowerPoint, pictures or a web page and need a PDF'); }, tools: ['office-to-pdf', 'images-to-pdf', 'html-to-pdf', 'text-to-pdf'] },
  { get q() { return t('It is a scan or a photo of paper'); }, tools: ['ocr', 'clean-scans', 'collate', 'divide-pages', 'paper-to-data', 'remove-blank'] },
  { get q() { return t('I need screenshots, or a how-to with steps'); }, tools: ['screenshots'] },
  { get q() { return t('I need to hide or lock what is in it before I send it'); }, tools: ['redact', 'secure-export', 'protect', 'cert-lock', 'protect-people', 'flatten-forms', 'remove-annotations', 'metadata'] },
  { get q() { return t('I need to sign it, or check who signed it'); }, tools: ['sign', 'sign-cert', 'check-signatures', 'stamp'] },
  { get q() { return t('It will not open, or it is broken'); }, tools: ['repair', 'unlock'] },
  { get q() { return t('What is inside this file?'); }, tools: ['collect', 'chart-data', 'word-count', 'list-links', 'extract-images', 'extract-attachments', 'page-sizes', 'metadata', 'photo-details', 'photo-map'] },
  { get q() { return t('It is hard to read on screen'); }, tools: ['dark-copy', 'auto-crop', 'toc'] },
  { get q() { return t('What changed between two versions?'); }, tools: ['compare'] },
  { get q() { return t('I do the same thing to many files'); }, tools: ['workflow', 'factory', 'fill-many', 'collect', 'print-files', 'bates'] },
  { get q() { return t('I want to make or change a web page'); }, tools: ['web-studio', 'html-to-pdf'] },
  { get q() { return t('I want to print it: on less paper, as a booklet or in black and white'); }, tools: ['print-files', 'n-up', 'booklet', 'poster', 'grayscale', 'scale-pages'] },
  { get q() { return t('It has to be kept for years, with its files'); }, tools: ['pdfa', 'add-attachments'] },
  { get q() { return t('Can everyone read it, including with a screen reader?'); }, tools: ['accessibility'] },
];
