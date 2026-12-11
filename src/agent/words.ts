// The words the agent understands, and how it reads a request despite misspellings: every word is put in a plain form
// (lower case, no accents, a plural or -ing taken off), then matched to the closest word it knows when it is off by a
// letter or two ("recipts" is "receipts", "comprss" is "compress"). Short words are left alone: "an" is never "on".

/** Words for kinds of file, as people say them (the kinds a flow can read: bricks/kinds.ts). */
export const KIND_WORDS: Record<string, 'pdf' | 'image' | 'word' | 'sheet' | 'slides' | 'text' | 'html'> = {
  pdf: 'pdf', pdfs: 'pdf',
  image: 'image', picture: 'image', photo: 'image', photograph: 'image', jpg: 'image', jpeg: 'image', png: 'image', screenshot: 'image', scan: 'image', receipt: 'image', pic: 'image', gif: 'image', bmp: 'image', webp: 'image',
  word: 'word', docx: 'word', document: 'word', letter: 'word', doc: 'word', odt: 'word', rtf: 'word',
  sheet: 'sheet', spreadsheet: 'sheet', excel: 'sheet', xlsx: 'sheet', workbook: 'sheet', csv: 'sheet', table: 'sheet', xls: 'sheet', xlsm: 'sheet', ods: 'sheet', tsv: 'sheet',
  slide: 'slides', powerpoint: 'slides', pptx: 'slides', presentation: 'slides', deck: 'slides', ppt: 'slides', ppsx: 'slides', odp: 'slides',
  text: 'text', txt: 'text', note: 'text', markdown: 'text', md: 'text', log: 'text', config: 'text', json: 'text', xml: 'text', yaml: 'text', yml: 'text', cfg: 'text', conf: 'text', ini: 'text',
  html: 'html', webpage: 'html', website: 'html', htm: 'html',
};

/** Each brick and the phrases that ask for it (all in plain form). A phrase of several words matches when its words
 *  come in that order, with at most one other word between them ("make them searchable", "number the pages"). */
export const BRICK_PHRASES: [string, string[]][] = [
  ['ocr', ['ocr', 'searchable', 'search', 'read text', 'recognize text', 'recognise text', 'selectable', 'copy text', 'text from scan', 'extract text', 'readable text']],
  ['compress', ['compress', 'small', 'smaller', 'shrink', 'reduce size', 'reduce', 'lighter', 'tiny', 'size down', 'email size', 'fit email', 'zip', 'squeeze', 'optimize', 'optimise']],
  ['rotate', ['rotate', 'turn page', 'sideway', 'upside down', 'landscape', 'portrait', 'straighten']],
  ['watermark', ['watermark', 'water mark']],
  ['stamp', ['stamp', 'mark as', 'mark them', 'mark it']],
  ['numbers', ['page number', 'number page', 'number the page', 'numbering', 'paginate', 'add number', 'number them']],
  ['metadata', ['properties', 'property', 'metadata', 'title', 'author', 'subject']],
  ['secure', ['clean', 'clean up', 'cleanup', 'hidden data', 'remove hidden', 'personal data', 'sanitize', 'sanitise', 'safe to share', 'share safely', 'strip metadata', 'remove metadata', 'privacy', 'anonymize', 'anonymise']],
  ['pdfa', ['pdfa', 'pdf/a', 'archive format', 'long term', 'archival', 'archiving']],
  ['protect', ['password', 'protect', 'lock', 'encrypt', 'secure with']],
  ['flatten', ['flatten', 'flat form']],
  ['nocomments', ['remove comment', 'delete comment', 'no comment', 'strip comment', 'without comment']],
  ['paper', ['fit to', 'paper size', 'a4', 'letter size', 'legal size', 'a3', 'a5', 'us letter', 'resize', 'paper to', 'to letter', 'to legal', 'on letter', 'on legal', 'letter paper', 'legal paper']],
  ['blank', ['blank page', 'empty page', 'append page']],
  ['booklet', ['booklet', 'imposition', 'fold']],
  ['reverse', ['reverse', 'backward', 'reverse order', 'flip order', 'last to first']],
  ['dark', ['dark', 'night', 'dark mode', 'dark reading', 'easy on the eye']],
  ['pages', ['first page', 'last page', 'only page', 'keep page', 'pages', 'page']],
  ['topdf', ['to pdf', 'into pdf', 'as pdf', 'make pdf', 'convert', 'each into pdf', 'pdf each', 'make them pdf', 'save as pdf']],
  ['combine', ['combine', 'merge', 'join', 'put together', 'one file', 'single file', 'into one', 'all together', 'together', 'bundle', 'gallery', 'one report', 'collect', 'compile', 'stitch', 'append']],
];

/** What Combine into makes, by the words for it. */
export const TARGET_WORDS: [string, string[]][] = [
  ['web', ['web page', 'webpage', 'html', 'website', 'site', 'web', 'browser', 'gallery']],
  ['sheet', ['sheet', 'spreadsheet', 'excel', 'workbook', 'xlsx', 'table', 'csv']],
  ['word', ['word', 'docx', 'document', 'doc', 'report']],
  ['pdf', ['pdf', 'one pdf', 'single pdf']],
];

/** Stamp words known by name, so a misspelling of one is read as it ("aproved"). Any other word said after "stamp" or
 *  "mark as" is stamped as said (understand.ts), so this list stays short: each word here is one more that others are
 *  corrected to. */
export const STAMPS = ['approved', 'paid', 'received', 'draft', 'copy', 'confidential', 'rejected', 'void'];

/** Words that are never "corrected", though a known word is a letter or two away ("switch" is not "stitch", "clear"
 *  is not "clean", "selected" is not "rejected"). Add a word here when the corrector gets one wrong. */
export const NEVER_FIX = new Set(['switch', 'switched', 'research', 'clear', 'cleared', 'select', 'selected', 'elect', 'elected']);

/** Words never corrected and never read as a brick (they glue a request together). */
const GLUE = new Set(['a', 'an', 'the', 'to', 'of', 'in', 'on', 'it', 'is', 'as', 'by', 'and', 'or', 'all', 'my', 'me', 'them', 'these', 'those', 'this', 'that', 'then', 'also', 'into', 'with', 'for', 'from', 'each', 'every', 'one', 'make', 'turn', 'put', 'please', 'can', 'you', 'i', 'want', 'need', 'some', 'only', 'first', 'last', 'just', 'now', 'again', 'but', 'instead', 'not', 'no', 'dont', 'without', 'remove', 'add', 'file', 'files', 'called', 'named', 'name', 'title', 'titled', 'so', 'they', 'are', 'be', 'too', 'very', 'up', 'out', 'do', 'get', 'give', 'let', 'after', 'before', 'both', 'plus', 'per']);

export const isGlue = (w: string) => GLUE.has(w);

/** Every word the agent knows, for correcting a misspelled one to. */
export const VOCAB: Set<string> = (() => {
  const v = new Set<string>(Object.keys(KIND_WORDS));
  for (const [, ps] of [...BRICK_PHRASES, ...TARGET_WORDS]) for (const p of ps) for (const w of p.split(' ')) v.add(w);
  for (const s of STAMPS) v.add(s);
  for (const w of ['page', 'pages', 'left', 'right', 'clockwise', 'anticlockwise', 'counterclockwise', 'strong', 'light', 'slightly', 'bit', 'maximum', 'smallest', 'odd', 'even', 'everything', 'receipts', 'invoices', 'invoice', 'contracts', 'contract', 'scans', 'photos', 'pictures', 'images', 'documents', 'saying', 'word', 'type', 'kind', 'date', 'order', 'start', 'end', 'beginning', 'top', 'bottom', 'centre', 'center', 'corner']) v.add(w);
  for (const g of GLUE) v.delete(g);
  return v;
})();

/** Plain form of a word: lower case, accents off, a plural or verb ending taken off when the rest is a known word. */
export function plain(w: string): string {
  w = w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (VOCAB.has(w) || GLUE.has(w)) return w;
  for (const [end, put] of [['ies', 'y'], ['es', ''], ['s', ''], ['ing', ''], ['ing', 'e'], ['ed', ''], ['ed', 'e'], ['er', ''], ['ly', '']] as const)
    if (w.endsWith(end) && w.length - end.length >= 3 && VOCAB.has(w.slice(0, -end.length) + put)) return w.slice(0, -end.length) + put;
  return w;
}

/** Edits between two words (a letter added, dropped, changed, or two swapped). */
export function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

export interface Token { said: string; word: string; fixed: boolean }

/** A request as words, each corrected to the closest known word when it is not one (and close enough). */
export function tokens(text: string): Token[] {
  const out: Token[] = [];
  for (const raw of text.replace(/[‘’]/g, "'").replace(/[“”"]/g, ' " ').split(/[^\p{L}\p{N}/"'-]+/u).filter(Boolean)) {
    const said = raw.replace(/^'+|'+$/g, '');
    if (!said) continue;
    const p = plain(said.replace(/'/g, ''));
    if (VOCAB.has(p) || GLUE.has(p) || /^\d/.test(p) || p.length <= 4 || NEVER_FIX.has(said.toLowerCase())) { out.push({ said, word: p, fixed: false }); continue; }
    // the closest known word, if near enough: one letter off for words of 5 or 6 letters, two for longer ones (a word of
    // 4 letters or fewer is never changed: "tidy" is not "tiny")
    const limit = p.length <= 6 ? 1 : 2;
    let best = '', bestD = limit + 1;
    for (const v of VOCAB) {
      if (Math.abs(v.length - p.length) > limit || v.length <= 4) continue;
      const dd = distance(p, v);
      /* (a tie goes to the word with the same first letter; never past the limit, which bestD starts one above) */
      if (dd > limit) continue;
      if (dd < bestD || (dd === bestD && v[0] === p[0] && best[0] !== p[0])) { best = v; bestD = dd; }
    }
    out.push(best ? { said, word: best, fixed: true } : { said, word: p, fixed: false });
  }
  return out;
}

/** Where a phrase is said: the index of its first word, or -1. Its words in order, with at most one word between. */
export function findPhrase(ws: string[], phrase: string): number {
  const p = phrase.split(' ');
  /* "pages" says "page", "page" says "pages" */
  const eq = (a: string | undefined, b: string) => a !== undefined && (a === b || a === `${b}s` || b === `${a}s`);
  for (let i = 0; i < ws.length; i++) {
    if (!eq(ws[i], p[0])) continue;
    let at = i, ok = true;
    for (let k = 1; k < p.length && ok; k++) {
      if (eq(ws[at + 1], p[k])) at += 1;
      else if (eq(ws[at + 2], p[k])) at += 2;
      else ok = false;
    }
    if (ok) return i;
  }
  return -1;
}
