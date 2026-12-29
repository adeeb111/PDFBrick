// Every tool in PDFBrick, in toolbox order. To add a tool: add a module under
// src/tools/<group>/ that exports `run`, then one entry here.
import type { ToolDef } from './types';
import { state } from '../app/state';
import { t as tr } from '../i18n/i18n';
import { useWords } from './about';
import { aboutWords } from './about-words';
import { insistTool } from './allowed';

// the one-line tool descriptions (about.ts has no imports) are read through t() too
useWords(aboutWords);

// the name shows in the chosen language (read each time, so a change of language shows at once); the English name stays
// a search word, so searching in English finds a tool in any language
const t = (d: Omit<ToolDef, 'keywords' | 'needsDocument'> & Partial<Pick<ToolDef, 'keywords' | 'needsDocument'>>): ToolDef => {
  const english = d.label, def: ToolDef = { keywords: [], needsDocument: true, ...d };
  def.keywords = [...def.keywords, english];
  Object.defineProperty(def, 'label', { get: () => tr(english), enumerable: true });
  /* whoever runs it, it starts only on a document that allows it */
  const load = d.load;
  if (load) def.load = async () => { const m = await load(); return { run: async ctx => { insistTool(def.id, ctx.docId, def.needsDocument); await m.run(ctx); } }; };
  return def;
};

export const TOOLS: ToolDef[] = [
  // Automate
  t({ id: 'web-studio', label: 'Web Studio', group: 'edit', icon: 'code', keywords: ['html', 'css', 'website', 'web page', 'landing page', 'portfolio', 'menu', 'edit html'], needsDocument: false, load: () => import('./edit/web-studio') }),
  t({ id: 'collect', label: 'Collect values from files', group: 'automate', icon: 'collect', keywords: ['extract', 'invoices', 'data', 'fields', 'gather', 'spreadsheet', 'summary', 'document intelligence'], needsDocument: false, load: () => import('./automate/collect') }),
  t({ id: 'factory', label: 'Document Factory', group: 'automate', icon: 'factory', keywords: ['mail merge', 'letters', 'invoices', 'certificates', 'labels', 'spreadsheet', 'placeholders', 'fill'], load: () => import('./automate/factory') }),
  t({ id: 'form-studio', label: 'Form Studio', group: 'edit', icon: 'fillable', keywords: ['form', 'fields', 'fillable', 'calculate', 'validation', 'conditional', 'xfdf', 'acroform', 'make form'], load: () => import('./forms/studio') }),
  t({ id: 'fill-many', label: 'Fill forms from a spreadsheet', group: 'automate', icon: 'fillForm', keywords: ['batch fill', 'mail merge form', 'excel to form', 'csv', 'many forms'], load: () => import('./forms/fill-many') }),
  t({ id: 'form-data', label: 'Form answers in and out', group: 'edit', icon: 'fillForm', keywords: ['form data', 'xfdf', 'fdf', 'json', 'csv', 'export answers', 'import answers', 'xfa'], load: () => import('./forms/form-data') }),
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
  t({ id: 'sign', label: 'Sign', group: 'edit', icon: 'signPen', keywords: ['signature', 'draw', 'type name', 'initials', 'e-sign', 'esign'], load: () => import('./edit/sign') }),
  t({ id: 'stamp', label: 'Add a stamp', group: 'edit', icon: 'stamp', keywords: ['approved', 'paid', 'draft', 'confidential', 'received', 'rubber stamp', 'date'], load: () => import('./edit/stamp') }),
  t({ id: 'watermark', label: 'Add watermark', group: 'edit', icon: 'watermark', load: () => import('./edit/watermark') }),
  t({ id: 'page-numbers', label: 'Add page numbers', group: 'edit', icon: 'numbers', load: () => import('./edit/page-numbers') }),
  t({ id: 'header-footer', label: 'Header and footer', group: 'edit', icon: 'headerFooter', keywords: ['header', 'footer', 'running head', 'date', 'page x of y'], load: () => import('./edit/header-footer') }),
  t({ id: 'page-labels', label: 'Page labels', group: 'edit', icon: 'labels', keywords: ['roman numerals', 'numbering', 'prefix', 'front matter'], load: () => import('./edit/page-labels') }),
  t({ id: 'toc', label: 'Table of contents', group: 'edit', icon: 'toc', keywords: ['contents', 'headings', 'index', 'chapters', 'links'], load: () => import('./edit/toc') }),
  t({ id: 'auto-crop', label: 'Trim white margins', group: 'edit', icon: 'autoCrop', keywords: ['auto crop', 'margins', 'whitespace', 'trim', 'e-reader'], load: () => import('./edit/auto-crop') }),
  t({ id: 'crop', label: 'Crop PDF', group: 'edit', icon: 'crop', load: () => import('./edit/crop') }),
  t({ id: 'bookmarks', label: 'Edit bookmarks', group: 'edit', icon: 'bookmark', load: () => import('./edit/bookmarks') }),
  t({ id: 'metadata', label: 'Edit metadata', group: 'edit', icon: 'info', keywords: ['title', 'author', 'properties', 'subject', 'keywords'], load: () => import('./edit/metadata') }),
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
  t({ id: 'images-to-pdf', label: 'Images to PDF', group: 'convert', icon: 'imgToPdf', keywords: ['heic', 'iphone', 'jpg', 'jpeg', 'png', 'photo', 'picture', 'webp', 'gif', 'bmp'], needsDocument: false, load: () => import('./convert/images-to-pdf') }),
  t({ id: 'pdf-to-images', label: 'PDF to images', group: 'convert', icon: 'pdfToImg', keywords: ['jpg', 'jpeg', 'png', 'picture'], load: () => import('./convert/pdf-to-images') }),
  t({ id: 'pdf-to-markdown', label: 'PDF to Markdown or text', group: 'convert', icon: 'markdown', keywords: ['md', 'txt', 'plain text', 'extract text', 'notes', 'wiki'], load: () => import('./convert/pdf-to-markdown') }),
  t({ id: 'to-markdown', label: 'Anything to Markdown', group: 'convert', icon: 'markdown', keywords: ['md', 'word', 'docx', 'excel', 'xlsx', 'powerpoint', 'pptx', 'epub', 'zip', 'video', 'mp4', 'ai', 'chatgpt', 'claude', 'llm', 'prompt', 'text', 'notes'], needsDocument: false, load: () => import('./convert/to-markdown') }),
  t({ id: 'text-to-pdf', label: 'Text or Markdown to PDF', group: 'convert', icon: 'textPdf', keywords: ['txt', 'md', 'markdown', 'notes', 'log', 'config', 'readme'], needsDocument: false, load: () => import('./convert/text-to-pdf') }),
  t({ id: 'dark-copy', label: 'Dark reading copy', group: 'convert', icon: 'dark', keywords: ['night', 'dark mode', 'invert', 'eyes', 'reading'], load: () => import('./convert/dark-copy') }),
  t({ id: 'html-to-pdf', label: 'HTML to PDF', group: 'convert', icon: 'html', needsDocument: false, load: () => import('./convert/html-to-pdf') }),
  t({ id: 'pdfa', label: 'PDF/A for archiving', group: 'convert', icon: 'archive', keywords: ['archive', 'long term', 'pdfa'], load: () => import('./convert/pdfa') }),
  // Optimize and extract
  t({ id: 'compress', label: 'Compress PDF', group: 'optimize', icon: 'compress', keywords: ['smaller', 'reduce size', 'shrink', 'make smaller'], load: () => import('./optimize/compress') }),
  t({ id: 'grayscale', label: 'Grayscale or picture copy', group: 'optimize', icon: 'grayscale', keywords: ['black and white', 'gray', 'grey', 'print', 'monochrome', 'rasterize', 'flatten'], load: () => import('./optimize/grayscale') }),
  t({ id: 'repair', label: 'Repair PDF', group: 'optimize', icon: 'repair', keywords: ['fix', 'broken'], needsDocument: false, load: () => import('./optimize/repair') }),
  t({ id: 'ocr', label: 'Make searchable (OCR)', group: 'optimize', icon: 'ocr', keywords: ['scan', 'text recognition'], load: () => import('./optimize/ocr') }),
  t({ id: 'clean-scans', label: 'Clean up scans', group: 'optimize', icon: 'scan', keywords: ['deskew', 'shadow'], load: () => import('./optimize/clean-scans') }),
  t({ id: 'chart-data', label: 'Chart to table', group: 'optimize', icon: 'chart', keywords: ['graph', 'bar chart', 'line chart', 'csv', 'values'], load: () => import('./optimize/chart-data') }),
  t({ id: 'tables-to-excel', label: 'Tables to Excel', group: 'optimize', icon: 'table', keywords: ['csv', 'xlsx'], load: () => import('./optimize/tables-to-excel') }),
  t({ id: 'extract-images', label: 'Extract images', group: 'optimize', icon: 'imgOut', load: () => import('./optimize/extract-images') }),
  t({ id: 'extract-attachments', label: 'Extract attachments', group: 'optimize', icon: 'clip', load: () => import('./optimize/extract-attachments') }),
  t({ id: 'add-attachments', label: 'Add attachments', group: 'optimize', icon: 'attach', keywords: ['attach', 'embed file', 'include file'], load: () => import('./optimize/add-attachments') }),
  t({ id: 'word-count', label: 'Word count', group: 'optimize', icon: 'count', keywords: ['words', 'characters', 'reading time', 'length', 'statistics'], load: () => import('./optimize/word-count') }),
  t({ id: 'page-sizes', label: 'Page sizes', group: 'optimize', icon: 'ruler', keywords: ['dimensions', 'paper size', 'mm', 'inches'], load: () => import('./optimize/page-sizes') }),
  t({ id: 'list-links', label: 'List links', group: 'optimize', icon: 'link', keywords: ['url'], load: () => import('./optimize/list-links') }),
  // Protect and share
  t({ id: 'redact', label: 'Redact', group: 'protect', icon: 'redact', keywords: ['black out', 'hide', 'remove', 'censor'], load: () => import('./protect/redact') }),
  t({ id: 'protect', label: 'Add password', group: 'protect', icon: 'lock', keywords: ['encrypt', 'lock'], load: () => import('./protect/protect') }),
  t({ id: 'cert-lock', label: 'Lock for certificates', group: 'protect', icon: 'certSign', keywords: ['encrypt', 'certificate', 'recipients', 'cer', 'public key'], load: () => import('./protect/cert-lock') }),
  t({ id: 'protect-people', label: 'Protect for people', group: 'protect', icon: 'shield', keywords: ['rights', 'access', 'expire', 'revoke', 'drm', 'permissions', 'server'], load: () => import('./protect/rights') }),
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

/** Words that say nothing about which tool ("merge two pdfs into one"), and words that only help (pdf, file). */
const STOP = new Set(['a', 'an', 'the', 'to', 'of', 'my', 'in', 'on', 'for', 'and', 'with', 'into', 'from', 'as', 'me', 'i', 'how', 'two', 'one', 'some', 'all', 'this', 'it']);
const EXTRA = new Set(['pdf', 'file', 'document']);
/** The tool people mean by a word, first: "convert" is the conversions, "lock" is Add password. */
const PREFER: Record<string, string[]> = {
  convert: ['office-to-pdf', 'pdf-to-word', 'images-to-pdf', 'pdf-to-images', 'pdf-to-excel', 'pdf-to-ppt', 'html-to-pdf', 'text-to-pdf', 'pdf-to-markdown', 'to-markdown'],
  lock: ['protect'], password: ['protect', 'unlock'], compare: ['compare'], signature: ['sign'], sign: ['sign'], word: ['office-to-pdf', 'pdf-to-word'], fill: ['fill-form'],
};
/** One word in its plain form: lower case, a plural s taken off ("pdfs", "pages"). */
const stem = (w: string) => w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
const words = (s: string, plain = true) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => plain ? stem(w) : w);
/** True when a and b differ by one letter left out, added, changed, or two letters swapped. */
function oneSlip(a: string, b: string) {
  if (a === b || Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
/** How well one typed word fits a list of words: the whole word, its start, or with one slip; 0 for not at all. A word
 *  inside another word does not count ("word" is not in "password", "move" not in "remove"). */
const fit1 = (q: string, ws: string[], whole: number, start: number, slip: number) =>
  ws.includes(q) ? whole : q.length >= 2 && ws.some(w => w.startsWith(q)) ? start : ws.some(w => oneSlip(q, w)) ? slip : 0;
/* the word as typed and in its plain form: "pages" is "page", but "compres" is the start of "compress", not a plural */
const fit = (q: string, ws: string[], whole: number, start: number, slip: number) => Math.max(fit1(q, ws, whole, start, slip), fit1(stem(q), ws, whole, start, slip));

export function findTools(query: string): ToolDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return TOOLS.filter(visible);
  // each typed word is matched on its own, in any order: the tool's name counts most, then its search words, then its
  // id and group. Every word that says which tool must match; pdf, file and the like only add to the score.
  const typed = words(q, false), needed = typed.filter(w => !STOP.has(w) && !EXTRA.has(stem(w))), extra = typed.filter(w => EXTRA.has(stem(w))).map(stem);
  const must = needed.length ? needed : typed.filter(w => !STOP.has(w));
  // "jpg to pdf" and "pdf to jpg" are different tools: the side the pdf is on picks the direction
  const parts = q.split(/\bto\b/), wantTo = parts.length > 1 ? (/\bpdfs?\b/.test(parts[parts.length - 1]) ? 'to' : /\bpdfs?\b/.test(parts[0]) ? 'from' : '') : '';
  /* a word typed with one slip (singature) still picks the tool it means */
  const meant = typed.map(w => PREFER[stem(w)] ? stem(w) : Object.keys(PREFER).find(k => oneSlip(w, k)) ?? w);
  const score = (x: ToolDef) => {
    const name = words(x.label), keys = x.keywords.flatMap(k => words(k)), other = [...words(x.id), x.group];
    let s = 0;
    for (const w of must) {
      const best = Math.max(fit(w, name, 10, 8, 3), fit(w, keys, 7, 5, 2), other.includes(w) || other.includes(stem(w)) ? 4 : 0);
      if (!best) return -1;
      s += best;
    }
    for (const w of extra) if (name.includes(w) || keys.includes(w)) s += 1;
    if (x.label.toLowerCase().startsWith(q)) s += 5;
    const english = x.keywords[x.keywords.length - 1] ?? '';
    const dir = /\bto pdf$/i.test(english) ? 'to' : /^pdf to\b/i.test(english) ? 'from' : '';
    if (wantTo && dir === wantTo) s += 6;
    for (const w of meant) { const at = PREFER[w]?.indexOf(x.id) ?? -1; if (at >= 0) s += 20 - at; }
    return s;
  };
  const found = TOOLS.filter(visible).map(x => ({ x, s: score(x) })).filter(r => r.s >= 0).sort((a, b) => b.s - a.s).map(r => r.x);
  if (found.length || !must.length) return found;
  // a language written without spaces (Chinese): the typed text anywhere in a name or search word
  return TOOLS.filter(visible).filter(x => x.label.toLowerCase().includes(q) || x.keywords.some(k => k.toLowerCase().includes(q)));
}
