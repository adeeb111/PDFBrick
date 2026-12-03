import { ask } from '../app/form';
// What an Office file holds that PDFBrick's basic editors do not keep. Shown when the file
// opens and again before it is saved back, so nothing is lost silently.
import { unzipSync, strFromU8 } from 'fflate';
import { t, currentLang } from '../i18n/i18n';

// Keyed by the open document's id (two files of the same name keep their own warnings)
const byDoc = new Map<string, string[]>();
/** What we say when the file could not be looked into: never "nothing will be lost" by default. */
export const UNCHECKED = 'parts PDFBrick could not check';
// the XML read to look for tracked changes, animations and the like: at most this much in all, 16 MB per part
const PEEK_PART = 16 * 1024 * 1024, PEEK_ALL = 96 * 1024 * 1024, MAX_PARTS = 5000;

export function officeLosses(name: string, bytes: Uint8Array): string[] {
  const names: string[] = [], peek = /^(word\/document\.xml|word\/(header|footer)\d*\.xml|word\/(footnotes|endnotes)\.xml|ppt\/slides\/slide\d+\.xml|xl\/worksheets\/sheet\d+\.xml)$/;
  let files: Record<string, Uint8Array>, budget = PEEK_ALL, over = false;
  try {
    files = unzipSync(bytes, { filter: f => {
      if (names.length >= MAX_PARTS) { over = true; return false; }
      names.push(f.name);
      if (!peek.test(f.name)) return false;
      if (f.originalSize > PEEK_PART || f.originalSize > budget) { over = true; return false; }
      budget -= f.originalSize; return true;
    } });
  } catch { return [UNCHECKED]; }
  const has = (re: RegExp) => names.some(n => re.test(n));
  const inside = (re: RegExp, tag: RegExp) => Object.entries(files).some(([n, b]) => re.test(n) && tag.test(strFromU8(b)));
  const out: string[] = [];
  if (has(/vbaProject\.bin$/)) out.push(t('macros'));
  /* an Excel workbook's charts are shown, printed and kept as they are (Sheets); Word's are not drawn */
  if (has(/\/charts\//) && !/\.xls[xm]$/i.test(name)) out.push(t('charts'));
  if (has(/\/diagrams\//)) out.push('SmartArt');
  // Word's comments are read and written back (1.1); PowerPoint's are not
  if (!/\.docx$/i.test(name) && has(/comments\d*\.xml$|\/comments\//)) out.push(t('comments'));
  if (has(/\/embeddings\//)) out.push(t('embedded files'));
  if (/\.docx$/i.test(name)) {
    // sections with headers of their own: PDFBrick keeps one set, the first section's (or the last's when the first has none)
    const docXml = files['word/document.xml'] ? strFromU8(files['word/document.xml']) : '';
    const refSets = [...docXml.matchAll(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g)].map(m => (m[0].match(/<w:(?:header|footer)Reference\b[^>]*>/g) ?? []).join(''));
    if (refSets.some(Boolean) && new Set(refSets).size > 1) out.push(t('headers that differ between sections'));
    // hidden text is not shown (as in Word), so a copy saved here does not have it
    if (inside(/^word\/document\.xml$/, /<w:vanish\s*\/>|<w:vanish\s+w:val="(1|true|on)"/)) out.push(t('hidden text'));
    // tracked changes PDFBrick does not show: they are not in a copy saved here (inserted and deleted words are)
    if (inside(/^word\/document\.xml$/, /<w:(rPrChange|pPrChange|sectPrChange|tblPrChange|trPrChange|tcPrChange|numberingChange)\b/)) out.push(t('tracked formatting changes'));
    if (inside(/^word\/document\.xml$/, /<w:trPr\b[^>]*>(?:(?!<\/w:trPr>)[\s\S])*<w:(ins|del)\b|<w:(cellIns|cellDel|cellMerge)\b|<w:pPr\b[^>]*>(?:(?!<\/w:pPr>)[\s\S])*<w:rPr\b[^>]*>(?:(?!<\/w:rPr>)[\s\S])*<w:(ins|del)\b/)) out.push(t('tracked table rows and paragraph breaks'));
    if (inside(/^word\/(footnotes|endnotes)\.xml$/, /<w:commentRangeStart\b|<w:commentReference\b/)) out.push(t('the places of comments on footnotes'));
    if (inside(/^word\/document\.xml$/, /<wp:anchor\b(?:(?!<\/wp:anchor>)[\s\S])*txbxContent/)) out.push(t('text box positions (shown in line with the text)'));
  }
  if (/\.pptx$/i.test(name)) {
    if (inside(/^ppt\/slides\//, /<p:timing\b/)) out.push(t('animations'));
    if (inside(/^ppt\/slides\//, /<p:transition\b/)) out.push(t('slide transitions'));
    if (has(/^ppt\/media\/.*\.(mp4|mov|wmv|avi|m4v|mp3|wav|m4a)$/i)) out.push(t('video and sound'));
  }
  if (/\.xlsx|\.xlsm$/i.test(name)) {
    if (has(/^xl\/pivotTables\//)) out.push(t('pivot tables'));
    if (inside(/^xl\/worksheets\//, /<conditionalFormatting\b/)) out.push(t('conditional formatting'));
    if (inside(/^xl\/worksheets\//, /<dataValidations\b/)) out.push(t('data validation'));
    if (inside(/^xl\/worksheets\//, /<mergeCells\b/)) out.push(t('merged cells'));
    if (inside(/^xl\/worksheets\//, /<hyperlinks\b/)) out.push(t('cell links'));
    // formulas that name a table (Table1[Value]) or another workbook ([1]Sheet!A1) refer to nothing once these go
    if (has(/^xl\/tables\//)) out.push(t('tables'));
    if (has(/^xl\/externalLinks\//)) out.push(t('links to other workbooks'));
  }
  if (over) out.push(UNCHECKED);
  return out;
}

/** Of what officeLosses found, what saving into the same kind of file keeps (the original's parts are laid back
 *  into what is saved: office/package.ts) and what is still lost. Excel keeps everything, since only the cells
 *  PDFBrick changed are written new; Word (whose headers and footers PDFBrick now reads and writes) keeps its other parts
 *  too, but what lives in the text itself (comments' places, tracked changes) is still lost. */
export function keptOnSave(name: string, l: string[]): { lost: string[]; kept: string[] } {
  if (/\.xlsx$/i.test(name)) return { lost: [], kept: l.filter(x => x !== UNCHECKED) };
  if (/\.docx$/i.test(name)) return { lost: l, kept: [] };
  // PowerPoint: slides not changed here stay the file's own (animations, video, charts, SmartArt and all); what a
  // changed slide loses is said when it is saved
  if (/\.pptx$/i.test(name)) return { lost: l.filter(x => x === UNCHECKED), kept: l.filter(x => x !== UNCHECKED) };
  return { lost: l, kept: [] };
}

// English keeps its "a, b and c"; other languages join the list their own way
const list = (l: string[]) => currentLang() !== 'en' ? new Intl.ListFormat(currentLang(), { type: 'conjunction' }).format(l) : l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
/** UNCHECKED is kept in English as a marker, and said in the chosen language here. */
export const lossWord = (x: string) => (x === UNCHECKED ? t('parts PDFBrick could not check') : x);
/** What a PDF made from the file leaves out (Office to PDF). */
export const pdfLossNote = (name: string, l: string[]) => t('{name} has {things}, which this PDF leaves out.', { name, things: list(l.map(lossWord)) });
export const lossNote = (name: string, l: string[]) => t('{name} has {things}, which PDFBrick does not keep. They stay in your original file; a copy saved here will not have them.', { name, things: list(l.map(lossWord)) });

// a spreadsheet is not an open document: its warning is kept with the very file it came from (two files of the same
// name each keep their own)
const bySheet = new WeakMap<Uint8Array, string[]>();
export function rememberSheetLosses(file: Uint8Array, l: string[]) { if (l.length) bySheet.set(file, l); }
/** The warning for a spreadsheet's file, so the workbook can carry it (into a project and back). */
export const sheetLosses = (file: Uint8Array): string[] | undefined => bySheet.get(file);
/** Before saving a workbook as .xlsx: `l` is what its original file had that is not kept. True to go ahead. */
export async function okToSaveSheet(l: string[] | undefined, shownName: string): Promise<boolean> {
  return !l?.length || await ask(t('{note}\n\nSave anyway?', { note: lossNote(shownName, l) }));
}

/** key: the open document's id. */
export function rememberLosses(key: string, l: string[]) { if (l.length) byDoc.set(key, l); else byDoc.delete(key); }
/** What the open document's original Office file had that PDFBrick does not keep (none: undefined). */
export const docLosses = (key: string) => byDoc.get(key);
/** Before saving back to an Office format: true to go ahead. */
export async function okToSave(key: string, shownName: string): Promise<boolean> {
  const l = byDoc.get(key);
  return !l || await ask(t('{note}\n\nSave anyway?', { note: lossNote(shownName, l) }));
}
