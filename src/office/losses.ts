import { ask } from '../app/form';
// What an Office file holds that PDFBrick's basic editors do not keep. Shown when the file
// opens and again before it is saved back, so nothing is lost silently.
import { unzipSync, strFromU8 } from 'fflate';
import { isPageNumberPart } from './pagenum';

// Keyed by the open document's id (two files of the same name keep their own warnings)
const byDoc = new Map<string, string[]>();
/** What we say when the file could not be looked into: never "nothing will be lost" by default. */
export const UNCHECKED = 'parts PDFBrick could not check';
// the XML read to look for tracked changes, animations and the like: at most this much in all, 16 MB per part
const PEEK_PART = 16 * 1024 * 1024, PEEK_ALL = 96 * 1024 * 1024, MAX_PARTS = 5000;

export function officeLosses(name: string, bytes: Uint8Array): string[] {
  const names: string[] = [], peek = /^(word\/document\.xml|word\/(header|footer)\d*\.xml|ppt\/slides\/slide\d+\.xml|xl\/worksheets\/sheet\d+\.xml)$/;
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
  if (has(/vbaProject\.bin$/)) out.push('macros');
  if (has(/\/charts\//)) out.push('charts');
  if (has(/\/diagrams\//)) out.push('SmartArt');
  if (has(/comments\d*\.xml$|\/comments\//)) out.push('comments');
  if (has(/\/embeddings\//)) out.push('embedded files');
  if (/\.docx$/i.test(name)) {
    if (inside(/^word\/document\.xml$/, /<w:(ins|del)\b/)) out.push('tracked changes');
    // a footer that only holds the page number comes back as page numbers
    if (Object.entries(files).some(([n, b]) => /^word\/(header|footer)\d*\.xml$/.test(n) && !isPageNumberPart(strFromU8(b)) && /<w:t[\s>]|<w:drawing|<w:pict/.test(strFromU8(b))) || names.some(n => /^word\/(header|footer)\d*\.xml$/.test(n) && !files[n])) out.push('headers and footers');
    if (inside(/^word\/document\.xml$/, /<w:txbxContent\b/)) out.push('text boxes');
    if (has(/^word\/(footnotes|endnotes)\.xml$/) && inside(/^word\/document\.xml$/, /<w:(footnote|endnote)Reference\b/)) out.push('footnotes');
    // hidden text is not shown (as in Word), so a copy saved here does not have it
    if (inside(/^word\/document\.xml$/, /<w:vanish\s*\/>|<w:vanish\s+w:val="(1|true|on)"/)) out.push('hidden text');
    // sections of another paper size or orientation: the document opens at the first section's size
    const doc = files['word/document.xml'] ? strFromU8(files['word/document.xml']) : '';
    if (new Set([...doc.matchAll(/<w:pgSz\b[^>]*?\bw:w="(\d+)"[^>]*?\bw:h="(\d+)"/g)].map(m => `${m[1]}x${m[2]}`)).size > 1) out.push('sections with another page size or orientation');
  }
  if (/\.pptx$/i.test(name)) {
    if (inside(/^ppt\/slides\//, /<p:timing\b/)) out.push('animations');
    if (inside(/^ppt\/slides\//, /<p:transition\b/)) out.push('slide transitions');
    if (has(/^ppt\/media\/.*\.(mp4|mov|wmv|avi|m4v|mp3|wav|m4a)$/i)) out.push('video and sound');
  }
  if (/\.xlsx|\.xlsm$/i.test(name)) {
    if (has(/^xl\/pivotTables\//)) out.push('pivot tables');
    if (inside(/^xl\/worksheets\//, /<conditionalFormatting\b/)) out.push('conditional formatting');
    if (inside(/^xl\/worksheets\//, /<dataValidations\b/)) out.push('data validation');
    if (inside(/^xl\/worksheets\//, /<mergeCells\b/)) out.push('merged cells');
    if (inside(/^xl\/worksheets\//, /<hyperlinks\b/)) out.push('cell links');
    // formulas that name a table (Table1[Value]) or another workbook ([1]Sheet!A1) refer to nothing once these go
    if (has(/^xl\/tables\//)) out.push('tables');
    if (has(/^xl\/externalLinks\//)) out.push('links to other workbooks');
  }
  if (over) out.push(UNCHECKED);
  return out;
}

const list = (l: string[]) => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
export const lossNote = (name: string, l: string[]) => `${name} has ${list(l)}, which PDFBrick does not keep. They stay in your original file; a copy saved here will not have them.`;

// a spreadsheet is not an open document: its warning is kept with the very file it came from (two files of the same
// name each keep their own)
const bySheet = new WeakMap<Uint8Array, string[]>();
export function rememberSheetLosses(file: Uint8Array, l: string[]) { if (l.length) bySheet.set(file, l); }
/** The warning for a spreadsheet's file, so the workbook can carry it (into a project and back). */
export const sheetLosses = (file: Uint8Array): string[] | undefined => bySheet.get(file);
/** Before saving a workbook as .xlsx: `l` is what its original file had that is not kept. True to go ahead. */
export async function okToSaveSheet(l: string[] | undefined, shownName: string): Promise<boolean> {
  return !l?.length || await ask(`${lossNote(shownName, l)}\n\nSave anyway?`);
}

/** key: the open document's id. */
export function rememberLosses(key: string, l: string[]) { if (l.length) byDoc.set(key, l); else byDoc.delete(key); }
/** Before saving back to an Office format: true to go ahead. */
export async function okToSave(key: string, shownName: string): Promise<boolean> {
  const l = byDoc.get(key);
  return !l || await ask(`${lossNote(shownName, l)}\n\nSave anyway?`);
}
