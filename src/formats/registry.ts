// Every kind of file PDFBrick opens, declared once: its name, its extensions, the pack it belongs to, what it becomes,
// and how to recognise its contents. The open dialog, the desktop app's file list, the opener, the content check and
// the website's format table are all made from this list, so they cannot drift apart. Plain data: no imports, so a
// script can read it too (scripts/formats.ts writes the website's table from it).

export type Into = 'PDF' | 'Write' | 'Sheets' | 'Slides' | 'Draw' | 'Viewer' | 'Inspect' | 'Project' | 'Web Studio' | 'Code' | 'Research' | 'Database';
export type Route = 'pdf' | 'office' | 'special' | 'visio' | 'capture' | 'project' | 'picture' | 'more';
export interface Format {
  id: string;
  name: string;
  exts: string[];
  /** the pack it turns on; none for the core */
  pack?: 'packNetwork' | 'packDev' | 'packOffice' | 'packFinance' | 'packMaps' | 'packResearch' | 'packMedia';
  into: Into;
  route: Route;
  /** one line for the website */
  what: string;
  /** how the contents start (hex bytes, or text), when the format has a fixed start; several = any of them */
  magic?: string[];
  /** text formats: how the text begins, ignoring leading blanks (lower case compare) */
  starts?: string[];
  /** a binary format with no fixed start (camera RAW, binary STL): the plain-text check does not apply */
  binary?: true;
  /** opened from PDFBrick, but not offered in Explorer's right-click menu (it would claim every such file on the PC) */
  menu?: false;
}

const zip = ['504b0304'];
export const FORMATS: Format[] = [
  { id: 'pdf', name: 'PDF', exts: ['pdf'], into: 'PDF', route: 'pdf', what: 'Edit, sign, redact, compress, OCR and every other tool here', magic: ['25504446'] },
  { id: 'docx', name: 'Word', exts: ['docx'], into: 'Write', route: 'office', what: 'Opens as a document; saves back to Word or PDF', magic: zip },
  { id: 'pptx', name: 'PowerPoint', exts: ['pptx'], into: 'Slides', route: 'office', what: 'Opens as slides; saves back to PowerPoint or PDF', magic: zip },
  { id: 'xlsx', name: 'Excel', exts: ['xlsx', 'xlsm'], into: 'Sheets', route: 'office', what: 'Formulas, styles and charts; saves back to Excel', magic: zip },
  { id: 'doc', name: 'Word 97-2003', exts: ['doc', 'dot'], into: 'Write', route: 'office', menu: false, what: 'Opens as an editable copy; saves as Word (.docx) or PDF', magic: ['d0cf11e0'] },
  { id: 'xls', name: 'Excel 97-2003', exts: ['xls', 'xlt'], into: 'Sheets', route: 'office', menu: false, what: 'Opens as an editable copy with its formulas; saves as Excel (.xlsx)', magic: ['d0cf11e0'] },
  { id: 'ppt', name: 'PowerPoint 97-2003', exts: ['ppt', 'pps', 'pot'], into: 'Slides', route: 'office', menu: false, what: 'Opens as an editable copy; saves as PowerPoint (.pptx) or PDF', magic: ['d0cf11e0'] },
  { id: 'csv', name: 'CSV and TSV tables', exts: ['csv', 'tsv'], into: 'Sheets', route: 'office', what: 'Opens as a sheet' },
  { id: 'md', name: 'Markdown', exts: ['md', 'markdown'], into: 'Write', route: 'office', what: 'Opens as a styled document', pack: 'packDev' },
  { id: 'json', name: 'JSON', exts: ['json'], into: 'Sheets', route: 'office', what: 'A list of records opens as a table', pack: 'packDev', starts: ['{', '['] },
  { id: 'picture', name: 'Pictures', exts: ['png', 'jpg', 'jpeg'], into: 'PDF', route: 'picture', what: 'Become PDF pages', magic: ['89504e47', 'ffd8ff'] },
  { id: 'vsdx', name: 'Visio', exts: ['vsdx'], into: 'Draw', route: 'visio', what: 'Shapes, connectors and text become an editable drawing', magic: zip },
  { id: 'drawio', name: 'draw.io diagrams', exts: ['drawio', 'dio'], into: 'Draw', route: 'more', what: 'Every page as an editable drawing: shapes, connectors that stay attached, labels', starts: ['<mxfile', '<mxgraphmodel', '<?xml'] },
  { id: 'excalidraw', name: 'Excalidraw drawings', exts: ['excalidraw'], into: 'Draw', route: 'more', what: 'Shapes, arrows, text and pen strokes, editable', starts: ['{'] },
  { id: 'svg', name: 'SVG pictures', exts: ['svg'], into: 'Draw', route: 'more', what: 'Shapes, lines and text you can edit (draw.io SVGs open as their diagram)', starts: ['<svg', '<?xml', '<!--'] },
  { id: 'mermaid', name: 'Mermaid flowcharts', exts: ['mmd', 'mermaid'], into: 'Draw', route: 'more', what: 'Laid out as an editable drawing' },
  { id: 'pictures-more', name: 'More pictures', exts: ['webp', 'gif', 'bmp', 'avif', 'ico'], into: 'PDF', route: 'more', what: 'Become PDF pages', binary: true },
  { id: 'text', name: 'Text, code and configs', exts: ['txt', 'text', 'log', 'cfg', 'conf', 'config', 'ini', 'toml', 'yaml', 'yml', 'env', 'properties', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd', 'py', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'css', 'scss', 'sql', 'go', 'rs', 'java', 'c', 'h', 'cpp', 'hpp', 'cs', 'rb', 'php', 'pl', 'lua', 'r', 'swift', 'kt', 'tf', 'diff', 'patch', 'tex', 'rst', 'adoc'], into: 'Code', route: 'more', menu: false, what: 'Line numbers and colours; saved back exactly as written' },
  { id: 'rtf', name: 'Rich text (RTF)', exts: ['rtf'], into: 'Write', route: 'more', what: 'Paragraphs, bold, italic and underline', starts: ['{\\rtf'] },
  { id: 'odt', name: 'OpenDocument text', exts: ['odt'], into: 'Write', route: 'more', what: 'Headings, paragraphs, lists and tables', magic: zip },
  { id: 'ods', name: 'OpenDocument spreadsheets', exts: ['ods'], into: 'Sheets', route: 'more', what: 'Every sheet with its cells', magic: zip },
  { id: 'odp', name: 'OpenDocument presentations', exts: ['odp'], into: 'PDF', route: 'more', menu: false, what: 'Made into a PDF by Microsoft Office or LibreOffice on the PC', magic: zip },
  { id: 'pcap', name: 'Packet captures', exts: ['pcap', 'pcapng', 'cap'], into: 'Inspect', route: 'capture', pack: 'packNetwork', what: 'Headers per layer, 4G/5G signalling, boxes and call flows', magic: ['d4c3b2a1', 'a1b2c3d4', '4d3cb2a1', 'a1b23c4d', '0a0d0d0a'] },
  { id: 'brick', name: 'PDFBrick projects', exts: ['brick'], into: 'Project', route: 'project', what: 'Files, workbooks and the story together', magic: zip },
  { id: 'brickweb', name: 'Websites in one file (.brickweb)', exts: ['brickweb'], into: 'Web Studio', route: 'special', what: 'Browse the whole site offline, check it, edit it and export it', magic: zip },
  { id: 'wacz', name: 'Web archives (WACZ, WARC)', exts: ['wacz', 'warc'], into: 'Web Studio', route: 'special', what: 'A captured website, browsed offline, edited and saved as one file', binary: true },
  { id: 'ics', name: 'Calendar', exts: ['ics'], into: 'Sheets', route: 'special', pack: 'packOffice', what: 'Events as rows', starts: ['begin:vcalendar'] },
  { id: 'vcf', name: 'Contacts', exts: ['vcf'], into: 'Sheets', route: 'special', pack: 'packOffice', what: 'Contacts as rows', starts: ['begin:vcard'] },
  { id: 'epub', name: 'EPUB ebooks', exts: ['epub'], into: 'Write', route: 'special', pack: 'packOffice', what: 'The book as an editable document', magic: zip },
  { id: 'mobi', name: 'MOBI ebooks', exts: ['mobi', 'azw', 'azw3', 'prc'], into: 'Write', route: 'special', pack: 'packOffice', what: 'The book as an editable document (not DRM-locked ones)', binary: true },
  { id: 'mail', name: 'Mail', exts: ['eml', 'mbox'], into: 'Write', route: 'special', pack: 'packOffice', what: 'Messages without scripts, links or remote pictures' },
  { id: 'html', name: 'Web pages', exts: ['html', 'htm', 'xhtml'], into: 'Web Studio', route: 'more', what: 'Edit it as it looks or as code; saving changes only what you changed' },
  { id: 'webpage', name: 'Saved web archives', exts: ['mhtml', 'mht'], into: 'Write', route: 'special', pack: 'packOffice', what: 'A saved page as an editable document; nothing on it runs' },
  { id: 'opml', name: 'Outlines (OPML)', exts: ['opml'], into: 'Write', route: 'special', pack: 'packOffice', what: 'An outline as a document with nested lists', starts: ['<?xml', '<opml'] },
  { id: 'gedcom', name: 'Family trees (GEDCOM)', exts: ['ged'], into: 'Sheets', route: 'special', pack: 'packOffice', what: 'People in a sheet and the family drawn as a tree', starts: ['0 head', '﻿0 head'] },
  { id: 'cbz', name: 'Comic books (CBZ)', exts: ['cbz'], into: 'PDF', route: 'special', pack: 'packMedia', what: 'The pages as a PDF', magic: zip },
  { id: 'ofx', name: 'Bank statements (OFX, QFX)', exts: ['ofx', 'qfx'], into: 'Sheets', route: 'special', pack: 'packFinance', what: 'Transactions with money-in, money-out and net formulas' },
  { id: 'qif', name: 'Bank statements (QIF)', exts: ['qif'], into: 'Sheets', route: 'special', pack: 'packFinance', what: 'Transactions with money-in, money-out and net formulas', starts: ['!'] },
  { id: 'camt', name: 'Bank statements (ISO 20022 CAMT.053)', exts: ['camt', 'camt053'], into: 'Sheets', route: 'special', pack: 'packFinance', what: 'Booked entries with money-in, money-out and net formulas', starts: ['<?xml', '<document'] },
  { id: 'map', name: 'Maps (GPX, KML, GeoJSON)', exts: ['gpx', 'kml', 'geojson'], into: 'Draw', route: 'special', pack: 'packMaps', what: 'Routes, places and areas drawn, offline' },
  { id: 'refs', name: 'References (BibTeX, RIS)', exts: ['bib', 'ris'], into: 'Research', route: 'special', pack: 'packResearch', what: 'Sources in Research, ready to cite in five styles' },
  { id: 'fasta', name: 'Sequences (FASTA)', exts: ['fasta', 'fa', 'fna', 'faa', 'ffn'], into: 'Sheets', route: 'special', pack: 'packResearch', what: 'Sequences with length and GC %', starts: ['>', ';'] },
  { id: 'stats', name: 'SPSS and Stata data', exts: ['sav', 'zsav', 'dta'], into: 'Sheets', route: 'special', pack: 'packResearch', what: 'Data with variable and value labels', magic: ['24464c32', '24464c33', '3c73746174615f6474613e', '710101', '710201', '720101', '720201', '730101', '730201'] },
  { id: 'subs', name: 'Subtitles (SRT, VTT)', exts: ['srt', 'vtt'], into: 'Write', route: 'special', pack: 'packMedia', what: 'A timed transcript' },
  { id: 'mesh', name: '3D models (STL, OBJ, GLB)', exts: ['stl', 'obj', 'glb'], into: 'Viewer', route: 'special', pack: 'packMedia', what: 'Turn it, then put its picture in a page', binary: true },
  { id: 'dxf', name: 'CAD drawings (DXF)', exts: ['dxf'], into: 'Draw', route: 'special', pack: 'packMedia', what: 'Lines, shapes and text you can edit' },
  { id: 'dicom', name: 'Medical images (DICOM)', exts: ['dcm', 'dicom'], into: 'Viewer', route: 'special', pack: 'packMedia', what: 'Brightness, contrast and fields; patient details hidden; not for diagnosis', binary: true },
  { id: 'heic', name: 'iPhone photos (HEIC)', exts: ['heic', 'heif', 'hif'], into: 'Viewer', route: 'special', pack: 'packMedia', what: 'The photo the right way up, with its camera, date and place; it can go into a drawing', binary: true },
  { id: 'tiff', name: 'TIFF pictures', exts: ['tif', 'tiff'], into: 'Viewer', route: 'special', menu: false, pack: 'packMedia', what: 'The picture (of several pages the first), with its details; it can go into a drawing', magic: ['49492a00', '4d4d002a'] },
  { id: 'psd', name: 'Photoshop', exts: ['psd', 'psb'], into: 'Viewer', route: 'special', pack: 'packMedia', what: 'The flattened picture (8 and 16-bit RGB, grey and CMYK) and the layer names', magic: ['38425053'] },
  { id: 'raw', name: 'Camera RAW', exts: ['cr2', 'cr3', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'dng', 'orf', 'rw2', 'raf', 'pef', 'srw', '3fr', 'iiq', 'erf', 'kdc', 'mrw', 'x3f'], into: 'Viewer', route: 'special', pack: 'packMedia', what: 'The camera\'s own preview and its details', binary: true },
  { id: 'notebook', name: 'Jupyter notebooks', exts: ['ipynb'], into: 'Write', route: 'special', pack: 'packDev', what: 'Text, code and results as a document; nothing is run', starts: ['{'] },
  { id: 'parquet', name: 'Parquet data', exts: ['parquet'], into: 'Sheets', route: 'special', pack: 'packDev', what: 'The first 20,000 rows', magic: ['50415231'] },
  { id: 'sqlite', name: 'SQLite databases', exts: ['sqlite', 'sqlite3', 'db3'], into: 'Database', route: 'special', pack: 'packOffice', what: 'Every table, with links between them; saves back as SQLite', magic: ['53514c69746520666f726d6174203300'] },
  { id: 'har', name: 'Browser network logs (HAR)', exts: ['har'], into: 'Sheets', route: 'special', pack: 'packNetwork', what: 'Every request with its timings, and a waterfall drawing', starts: ['{'] },
  { id: 'graph', name: 'Graphs (GraphML, GEXF)', exts: ['graphml', 'gexf'], into: 'Draw', route: 'special', pack: 'packDev', what: 'Nodes and edges laid out as an editable drawing', starts: ['<?xml', '<graphml', '<gexf'] },
];

/** Every extension, for the open dialog and the desktop app's file list. */
export const ALL_EXTS = FORMATS.flatMap(f => f.exts);
/** What a file picker for photos offers: every kind the kit opens. */
export const PHOTO_ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif', 'image/tiff', ...['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'tif', 'tiff', ...FORMATS.filter(f => ['heic', 'psd', 'raw'].includes(f.id)).flatMap(f => f.exts)].map(e => `.${e}`)].join();
/** The extensions Explorer's right-click menu offers PDFBrick for (not plain text and code: every PC has thousands). */
export const MENU_EXTS = FORMATS.filter(f => f.menu !== false).flatMap(f => f.exts);
/** Extensions too general to say what a file is (.xml can be anything): these open only when the contents name one of
 *  the formats above, and never get Explorer's "Open with PDFBrick" (that would claim every such file on the PC). */
export const BY_CONTENT = ['xml'];
/** What a file is by its contents alone, for the extensions above (a CAMT.053 bank statement saved as .xml): the
 *  extension it would have had, or undefined. */
export function byContent(b: Uint8Array): string | undefined {
  // what decides is the root element (its name without a prefix, and for CAMT its namespace); comments, the XML
  // declaration and a DOCTYPE before it say nothing, whatever they mention
  const head = decodeText(b.subarray(0, 8192)).replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[^>]*>/gi, '');
  const m = /<(?:[\w.-]+:)?([\w.-]+)([^>]*)>/.exec(head);
  if (!m) return undefined;
  const root = m[1].toLowerCase(), attrs = m[2].toLowerCase();
  if (root === 'document') return /urn:iso:std:iso:20022:tech:xsd:camt\.053/.test(attrs) ? 'camt' : undefined;
  return ['graphml', 'gexf', 'opml', 'gpx', 'kml'].includes(root) ? root : undefined;
}
/** Text in UTF-8, or UTF-16 when it starts with a byte-order mark (Windows tools save XML that way), or when it has
 *  none but every other byte is zero, as UTF-16 text in a Latin script is. */
export function decodeText(b: Uint8Array): string {
  return readText(b).text;
}
/** A file's text and the encoding it was read in. Text that is not valid UTF-8 is read as Windows-1252, what Excel
 *  and Notepad write on Windows in Western Europe and the Americas (Ren\u00E9 stays Ren\u00E9 rather than Ren?). A file cut in
 *  the middle of its last character is still UTF-8. */
export function readText(b: Uint8Array): { text: string; enc: string } {
  const wide = utf32(b); if (wide !== undefined) return { text: wide, enc: 'utf-32' };
  let enc = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : utf16Guess(b) ?? 'utf-8';
  if (enc === 'utf-8' && !validUtf8(b)) enc = 'windows-1252';
  return { text: new TextDecoder(enc).decode(b).replace(/^\uFEFF/, ''), enc };
}
/** Text in UTF-32, when its byte-order mark says so (no decoder of the browser's reads it). */
function utf32(b: Uint8Array): string | undefined {
  const little = b[0] === 0xff && b[1] === 0xfe && b[2] === 0 && b[3] === 0; if (b.length < 8 || !(little || (b[0] === 0 && b[1] === 0 && b[2] === 0xfe && b[3] === 0xff))) return undefined;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out: string[] = []; let run: number[] = [];
  for (let i = 4; i + 4 <= b.length; i += 4) { const c = v.getUint32(i, little); run.push(c > 0x10ffff || (c >= 0xd800 && c < 0xe000) ? 0xfffd : c); if (run.length === 8192) { out.push(String.fromCodePoint(...run)); run = []; } }
  return out.join('') + String.fromCodePoint(...run);
}
function validUtf8(b: Uint8Array): boolean {
  const strict = new TextDecoder('utf-8', { fatal: true });
  try { strict.decode(b); return true; } catch { /* perhaps only the last character is cut */ }
  // a last character cut short is UTF-8 only where other letters of the file are: a file of plain letters ending in one
  // byte of its own (Café) is Windows text
  try { return /[^ -]/.test(new TextDecoder('utf-8', { fatal: true }).decode(b, { stream: true })); } catch { return false; }
}
/** UTF-16 with no byte-order mark: in the first bytes, zeros on one side of each pair and almost none on the other. In
 *  a script of its own (Greek, Russian, Arabic, Hindi, Bangla…) only the spaces and line ends have a zero, and the same side
 *  of each other pair is a low number: then what it gives must be words. */
function utf16Guess(b: Uint8Array): 'utf-16le' | 'utf-16be' | undefined {
  const n = Math.min(b.length, 1024) & ~1; if (n < 8) return undefined;
  let even = 0, odd = 0;
  for (let i = 0; i < n; i += 2) { if (b[i] === 0) even++; if (b[i + 1] === 0) odd++; }
  const pairs = n / 2;
  if (odd > pairs * 0.4 && even < pairs * 0.05) return 'utf-16le'; if (even > pairs * 0.4 && odd < pairs * 0.05) return 'utf-16be';
  if (!odd === !even) return undefined;
  const enc = odd ? 'utf-16le' : 'utf-16be'; for (let i = odd ? 1 : 0; i < n; i += 2) if (b[i] > 0x20) return undefined;
  const s = new TextDecoder(enc).decode(b.subarray(0, n)); return (s.match(/[\p{L}\p{M}\p{N}\p{P}\s]/gu)?.length ?? 0) >= s.length * 0.95 ? enc : undefined;
}
/** A file's format by its extension; a file named only ".csv" is a CSV too. */
export const formatOf = (name: string) => { const dot = name.lastIndexOf('.'), e = dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''; return FORMATS.find(f => f.exts.includes(e)); };
export const routeOf = (name: string): Route | null => formatOf(name)?.route ?? null;

const hex = (b: Uint8Array, n: number) => Array.from(b.subarray(0, n), x => x.toString(16).padStart(2, '0')).join('');

/** A part's name in a ZIP as it is meant: some programs write \\ for / and pay no heed to small and capital letters, and
 *  Office opens their files. */
export const partName = (n: string) => { const s = n.replace(/\\/g, '/'); return s === '[content_types].xml' ? '[Content_Types].xml' : s === 'xl/sharedstrings.xml' ? 'xl/sharedStrings.xml' : s; };
/** The names inside a ZIP, read from its central directory (nothing is unpacked); null when it is not a readable ZIP. */
export const zipNames = (b: Uint8Array): string[] | null => zipDirectory(b)?.names ?? null;
/** The same, and whether a part is locked with a password. */
export function zipDirectory(b: Uint8Array): { names: string[]; locked: boolean } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // the end record is in the last 64 KB + 22 bytes
  let end = -1;
  /* (its comment, which comes after it, may hold the same letters, even a whole empty record: the right one is that whose
     comment ends the file and that points to a list of parts) */
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { const at = dv.getUint32(i + 16, true); if (i + 22 + dv.getUint16(i + 20, true) === b.length && at + 4 <= i && dv.getUint32(at, true) === 0x02014b50) { end = i; break; } if (end < 0) end = i; }
  if (end < 0) return null;
  const count = dv.getUint16(end + 10, true); let at = dv.getUint32(end + 16, true);
  const out: string[] = [], dec = new TextDecoder(); let locked = false;
  for (let k = 0; k < count; k++) {
    if (at + 46 > b.length || dv.getUint32(at, true) !== 0x02014b50) return out.length ? { names: out, locked } : null;
    if (dv.getUint16(at + 8, true) & 1) locked = true;
    const n = dv.getUint16(at + 28, true), x = dv.getUint16(at + 30, true), c = dv.getUint16(at + 32, true);
    out.push(partName(dec.decode(b.subarray(at + 46, at + 46 + n))));
    at += 46 + n + x + c;
  }
  return { names: out, locked };
}

/** Whether a ZIP starts as an OpenDocument file does: a first part named mimetype, stored as it is, that names an
 *  OpenDocument type. */
function odfMimetype(b: Uint8Array): boolean {
  if (b.length < 30 || b[0] !== 0x50 || b[1] !== 0x4b || b[2] !== 3 || b[3] !== 4) return false;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), n = dv.getUint16(26, true), x = dv.getUint16(28, true);
  if (dv.getUint16(8, true) !== 0 || n !== 8 || String.fromCharCode(...b.subarray(30, 38)) !== 'mimetype') return false;
  return String.fromCharCode(...b.subarray(38 + x, 38 + x + 35)).startsWith('application/vnd.oasis.opendocument.');
}

/** Which ZIP-based format a ZIP holds, by the parts inside it; undefined when it says nothing either way. */
export function zipKind(b: Uint8Array): string | undefined {
  const names = zipNames(b);
  if (!names) return undefined;
  const has = (n: string) => names.includes(n);
  /* an OpenDocument file says so first, in its stored mimetype part: never a comic book however many pictures it holds */
  if (odfMimetype(b)) return undefined;
  if (has('word/document.xml')) return 'docx';
  if (has('ppt/presentation.xml')) return 'pptx';
  if (has('xl/workbook.xml')) return 'xlsx';
  if (has('visio/document.xml')) return 'vsdx';
  if (has('META-INF/container.xml') || has('mimetype') && names.some(n => /\.opf$/i.test(n))) return 'epub';
  /* a website kept as one file and a project both have a manifest; only the website has an index beside it */
  if (has('datapackage.json') && names.some(n => /^archive\/.*\.warc(\.gz)?$/i.test(n))) return 'wacz';
  if (has('manifest.json')) return has('index.json') && has('mimetype') ? 'brickweb' : 'brick';
  /* an OpenDocument file (text, sheet, slides) is not a comic book however many pictures it holds */
  if (has('content.xml') && has('META-INF/manifest.xml')) return undefined;
  const files = names.filter(n => !n.endsWith('/'));
  if (files.length && files.filter(n => /\.(jpe?g|png|gif|webp|bmp)$/i.test(n)).length >= files.length * 0.8) return 'cbz';
  return undefined;
}

// a text file: no NUL bytes in its first 4 KB
const isText = (b: Uint8Array) => !b.subarray(0, 4096).includes(0);

/** Whether the contents look like the format. Formats with no fixed start are checked as text, unless binary. */
export function looksLike(f: Format, b: Uint8Array): boolean {
  if (f.magic) {
    const h = hex(b, 16);
    if (f.magic.some(m => h.startsWith(m))) {
      // ZIP-based formats share one start: the parts inside say which it really is
      if (f.magic === zip) { const k = zipKind(b); return !k || k === f.id; }
      return true;
    }
    if (!f.starts) return false;
  }
  if (f.starts) {
    // read as the reader will read it, so a UTF-16 file (Windows tools save calendars and contacts that way) is seen
    const head = decodeText(b.subarray(0, 1024)).replace(/^﻿/, '').trimStart().toLowerCase();
    return f.starts.some(s => head.startsWith(s.replace(/^﻿/, '')));
  }
  // a binary format with no fixed start of its own (RAW, STL, DICOM, MOBI) is still not a file whose start says it is
  // something else: a PDF or Word file with the wrong name is named and offered as what it is
  if (f.binary) { const other = sniff(b); return !(other && other.id !== f.id); }
  // a text format with no fixed start: binary contents (a PDF or a picture renamed .csv) are not it
  const other = sniff(b);
  return isText(b.subarray(0, b[0] === 0xff || b[0] === 0xfe || utf32(b.subarray(0, 8)) !== undefined ? 0 : 4096)) && !(other && other.id !== f.id);
}
/** What the contents really are, when the name says otherwise: the first format whose fixed start matches. */
export function sniff(b: Uint8Array): Format | undefined {
  const h = hex(b, 16);
  if (h.startsWith('504b0304')) { const k = zipKind(b); return k ? FORMATS.find(f => f.id === k) : undefined; }
  const hits = FORMATS.filter(f => f.magic && f.magic.some(m => m.length >= 6 && h.startsWith(m)));
  return hits.length === 1 ? hits[0] : undefined;
}
