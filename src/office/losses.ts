import { ask } from '../app/form';
// What an Office file holds that PDFBrick's basic editors do not keep. Shown when the file
// opens and again before it is saved back, so nothing is lost silently.
import { unzipSync, strFromU8 } from 'fflate';
import { t, currentLang } from '../i18n/i18n';
import { parseXml, all } from '../formats/xmlite';
import { readPivot, fitsExcel } from './sheet-pivot';
import { bookmarksLost, parasIn, plainText } from './docx-keep';

// Keyed by the open document's id (two files of the same name keep their own warnings)
const byDoc = new Map<string, string[]>();
/** What we say when the file could not be looked into: never "nothing will be lost" by default. */
export const UNCHECKED = 'parts PDFBrick could not check';
// the XML read to look for tracked changes, animations and the like: at most this much in all, 16 MB per part
const PEEK_PART = 16 * 1024 * 1024, PEEK_ALL = 96 * 1024 * 1024, MAX_PARTS = 5000;

export function officeLosses(name: string, bytes: Uint8Array): string[] {
  const names: string[] = [], peek = /^(word\/document\.xml|word\/(header|footer)\d*\.xml|word\/(footnotes|endnotes)\.xml|ppt\/slides\/slide\d+\.xml|xl\/worksheets\/sheet\d+\.xml|xl\/pivotTables\/(_rels\/)?[^/]+\.xml(\.rels)?|xl\/pivotCache\/pivotCacheDefinition[^/]*\.xml)$/;
  let files: Record<string, Uint8Array>, budget = PEEK_ALL, over = false;
  try {
    let seen = 0;
    files = unzipSync(bytes, { filter: f => {
      /* (more entries than fit in the file, 46 bytes each at least: a lying directory, not walked for hours) */
      if (++seen * 46 > bytes.length) throw new Error('damaged');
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
  /* (one with a picture of it beside it, as Write saves them, is shown) */
  const drawn = inside(/^word\//, /<c:chart[\s>]/) && /\.docx$/i.test(name) && !Object.entries(files).some(([n, b]) => /^word\//.test(n) && /<c:chart\b/.test(strFromU8(b).replace(/<mc:Choice\b[^>]*>(?:(?!<\/mc:Choice>)[\s\S])*<\/mc:Choice><mc:Fallback><w:drawing>/g, '')));
  if (has(/\/charts\//) && !/\.xls[xm]$/i.test(name) && !drawn) out.push(t('charts'));
  if (has(/\/diagrams\//)) out.push('SmartArt');
  // Word's comments are read and written back (1.1); PowerPoint's are not
  if (!/\.docx$/i.test(name) && has(/comments\d*\.xml$|\/comments\//)) out.push(t('comments'));
  if (has(/\/embeddings\//) || (/\.docx$/i.test(name) && inside(/^word\/document\.xml$/, /<w:altChunk\b/))) out.push(t('embedded files'));
  if (/\.docx$/i.test(name)) {
    /* the body, the headers and footers, and the notes */
    const TEXTS = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/;
    // hidden text is not shown (as in Word): a PDF or a new file made here does not have it (saved back into the Word
    // file, the body's is kept: keptOnSave)
    if (inside(TEXTS, VANISH)) out.push(t('hidden text'));
    // tracked changes PDFBrick does not show: they are not in a copy saved here (inserted and deleted words are)
    /* the words under a phonetic guide (furigana, pinyin) are kept, the guide itself is not */
    if (inside(TEXTS, /<w:ruby\b/)) out.push(t('phonetic guides'));
    /* the page's layout, not shown here: kept when saved back into the Word file (office/package.ts keeps each section's
       settings), left out of a PDF or another kind of file */
    if (inside(/^word\/document\.xml$/, /<w:cols\b[^>]*\bw:num="([2-9]|\d\d+)"/)) out.push(t('text columns'));
    if (inside(/^word\/document\.xml$/, /<w:pgBorders\b[^>]*>\s*<w:(top|left|bottom|right)\b(?![^>]*w:val="(none|nil)")/)) out.push(t('page borders'));
    if (inside(/^word\/document\.xml$/, /<w:lnNumType\b[^>]*\bw:countBy="[1-9]/)) out.push(t('line numbers'));
    /* a drop cap's letter is read as the start of its paragraph, in the paragraph's own size */
    if (inside(TEXTS, /<w:framePr\b[^>]*\bw:dropCap="(drop|margin)"/)) out.push(t('drop caps'));
    if (inside(TEXTS, /<w:(rPrChange|pPrChange|sectPrChange|tblPrChange|trPrChange|tcPrChange|numberingChange)\b/)) out.push(t('tracked formatting changes'));
    if (inside(TEXTS, /<w:trPr\b[^>]*>(?:(?!<\/w:trPr>)[\s\S])*<w:(ins|del)\b|<w:(cellIns|cellDel|cellMerge)\b|<w:pPr\b[^>]*>(?:(?!<\/w:pPr>)[\s\S])*<w:rPr\b[^>]*>(?:(?!<\/w:rPr>)[\s\S])*<w:(ins|del)\b/)) out.push(t('tracked table rows and paragraph breaks'));
    if (inside(/^word\/(footnotes|endnotes)\.xml$/, /<w:commentRangeStart\b|<w:commentReference\b/)) out.push(t('the places of comments on footnotes'));
    if (inside(/^word\/document\.xml$/, /<wp:anchor\b(?:(?!<\/wp:anchor>)[\s\S])*txbxContent/)) out.push(t('text box positions (shown in line with the text)'));
    /* a choice of two (mc:AlternateContent) with no picture, text box, chart or SmartArt in it: a drawn shape, not
       shown here (office/docx-io.ts), put back as written when saved into the Word file */
    if (Object.entries(files).some(([n, b]) => TEXTS.test(n) && [...strFromU8(b).matchAll(/<mc:AlternateContent\b[\s\S]*?<\/mc:AlternateContent>/g)].some(m => !/<a:blip\b|<v:imagedata\b|<w:txbxContent\b|<c:chart\b|<dgm:/.test(m[0])))) out.push(t('shapes'));
  }
  if (/\.pptx$/i.test(name)) {
    if (inside(/^ppt\/slides\//, /<p:timing\b/)) out.push(t('animations'));
    if (inside(/^ppt\/slides\//, /presetClass="(emph|path)"/)) out.push(t('emphasis effects and motion paths'));
    if (inside(/^ppt\/slides\//, /<p:transition\b/)) out.push(t('slide transitions'));
    if (has(/^ppt\/media\/.*\.(mp4|mov|wmv|avi|m4v|mp3|wav|m4a)$/i)) out.push(t('video and sound'));
  }
  if (/\.xls[xm]$/i.test(name)) {
    /* Sheets writes merged cells, tables, data validation, the usual highlight rules and simple pivot tables itself
       (sheet-io.ts writeXlsx): only what it cannot write is listed */
    if (has(/^xl\/pivotTables\//) && !pivotsWritten(files)) out.push(t('pivot tables'));
    if (inside(/^xl\/worksheets\//, CF_UNREAD)) out.push(t('conditional formatting'));
    if (inside(/^xl\/worksheets\//, /<x14:dataValidations?\b/)) out.push(t('data validation'));
    if (inside(/^xl\/worksheets\//, /<hyperlinks\b/)) out.push(t('cell links'));
    // formulas that name a table (Table1[Value]) or another workbook ([1]Sheet!A1) keep only their saved value
    if (has(/^xl\/tables\//) && inside(/^xl\/worksheets\//, /<f\b[^>]*>[^<]*[A-Za-z_\\][\w.]*\[/)) out.push(t('tables'));
    if (has(/^xl\/externalLinks\//)) out.push(t('links to other workbooks'));
  }
  if (over) out.push(UNCHECKED);
  return out;
}

/* highlight rules Sheets does not read (icon sets, dates, errors), or Excel's newer ones kept in the extension list */
const CF_UNREAD = /<cfRule\b[^>]*\btype="(?!(cellIs|containsText|notContainsText|beginsWith|endsWith|duplicateValues|uniqueValues|top10|aboveAverage|expression|colorScale|dataBar|containsBlanks|notContainsBlanks)")|<x14:conditionalFormatting\b/;
/** Whether every pivot table in the workbook is one Sheets writes back as a pivot table: one field down the side, its
 *  source a range, no report filters, grouping or calculations (sheet-pivot.ts fitsExcel). */
function pivotsWritten(files: Record<string, Uint8Array>): boolean {
  const defs = Object.keys(files).filter(n => /^xl\/pivotTables\/[^/]+\.xml$/.test(n));
  if (!defs.length) return false;
  try {
    return defs.every(n => {
      const rel = files[n.replace(/([^/]+)$/, '_rels/$1.rels')], target = rel ? all(parseXml(strFromU8(rel)), 'Relationship').find(r => /\/pivotCacheDefinition$/.test(r.attrs.Type ?? ''))?.attrs.Target : undefined;
      const cp = target ? `xl/pivotCache/${target.split('/').pop()}` : '', cache = cp && files[cp] ? parseXml(strFromU8(files[cp])) : undefined;
      const pv = cache && readPivot(parseXml(strFromU8(files[n])), cache, n, cp);
      return !!pv && !pv.odd && !!pv.source?.ref && pv.values.length > 0 && fitsExcel(pv);
    });
  } catch { return false; }
}

/** Of what officeLosses found, what saving into the same kind of file keeps (the original's parts are laid back
 *  into what is saved: office/package.ts) and what is still lost. Excel keeps everything, since only the cells
 *  PDFBrick changed are written new; Word keeps its charts, SmartArt and embedded files (put back into the text as
 *  Word wrote them), but tracked formatting changes in paragraphs changed here are still lost. Hidden text in the body's
 *  paragraphs and tables changed here is put back where it was (office/docx-keep.ts floatBack), so it is kept; hidden
 *  text in a header, footer or note is still said, since one changed here is written new without it. `file`: the Word
 *  file, to see where its hidden text is (without it, hidden text is said wherever it is). */
export function keptOnSave(name: string, l: string[], file?: Uint8Array): { lost: string[]; kept: string[] } {
  /* (not an .xlsm: it is never written over, but saved as a new file, so all it has that is not kept is lost:
     office/newfile.ts asks this only of a file saved back into itself) */
  if (/\.xlsx$/i.test(name)) return { lost: [], kept: l.filter(x => x !== UNCHECKED) };
  /* Word: charts, SmartArt, embedded files and where text boxes float are kept (not shown here; laid back into the text as Word wrote them),
     and so are each section's columns, page borders and line numbers */
  if (/\.docx$/i.test(name)) { const keep = new Set([...(file && !hiddenOutsideBody(file) ? [t('hidden text')] : []), /* (a paragraph's or a row's own mark goes with it: docx-io data-mk) */ ...(file && !trackedCells(file) ? [t('tracked table rows and paragraph breaks')] : []), /* (one lost with a paragraph changed here is said then: fieldsAndLooksLost) */ ...(file && !formatsOutsideBody(file) ? [t('tracked formatting changes')] : []), t('charts'), 'SmartArt', t('shapes'), t('embedded files'), t('text box positions (shown in line with the text)'), t('text columns'), t('page borders'), t('line numbers')]); return { lost: l.filter(x => !keep.has(x)), kept: l.filter(x => keep.has(x)) }; }
  // PowerPoint: slides not changed here stay the file's own (animations, video, charts, SmartArt and all); what a
  // changed slide loses is said when it is saved
  if (/\.pptx$/i.test(name)) return { lost: l.filter(x => x === UNCHECKED), kept: l.filter(x => x !== UNCHECKED) };
  return { lost: l, kept: [] };
}

/* whether single cells were put in, taken out or merged as tracked changes: those marks are not kept */
function trackedCells(file: Uint8Array): boolean {
  try { return Object.values(unzipSync(file, { filter: f => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(f.name) && f.originalSize <= PEEK_PART })).some(b => /<w:(cellIns|cellDel|cellMerge)\b/.test(strFromU8(b))); } catch { return true; }
}

/* whether a header, footer or note has tracked formatting: one changed here is written new without it (true when it cannot be
   looked into) */
function formatsOutsideBody(file: Uint8Array): boolean {
  try { return Object.values(unzipSync(file, { filter: f => /^word\/(header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(f.name) && f.originalSize <= PEEK_PART })).some(b => /<w:\w+PrChange\b/.test(strFromU8(b))); } catch { return true; }
}

/* Word's hidden text setting on a run */
const VANISH = /<w:vanish\s*\/>|<w:vanish\s+w:val="(1|true|on)"/;
/** Whether a Word file has hidden text in a header, footer or note (true when it cannot be looked into). */
function hiddenOutsideBody(file: Uint8Array): boolean {
  try {
    const parts = unzipSync(file, { filter: f => /^word\/(header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(f.name) && f.originalSize <= PEEK_PART });
    return Object.values(parts).some(b => VANISH.test(strFromU8(b)));
  } catch { return true; }
}

/** What a Word file about to be saved has lost of paragraphs still in it: fields that became plain text, hidden text,
 *  borders, shading and tab stops. What went with words taken out here is not lost, and not named. */
export function fieldsAndLooksLost(original: Uint8Array, saved: Uint8Array): string[] {
  const read = (b: Uint8Array) => { const x = unzipSync(b, { filter: f => f.name === 'word/document.xml' })['word/document.xml']; return x ? parasIn(strFromU8(x)).map(xml => ({ xml, text: plainText(xml).trim() })) : []; };
  const whole = (b: Uint8Array) => strFromU8(unzipSync(b, { filter: f => f.name === 'word/document.xml' })['word/document.xml'] ?? new Uint8Array());
  let was: { xml: string; text: string }[], now: { xml: string; text: string }[], gone: string[], ties = 0;
  try { was = read(original); now = read(saved); const a = whole(original), b = whole(saved), n = (x: string) => x.split(':dataBinding ').length; gone = bookmarksLost(a, b); ties = n(a) - n(b); } catch { return []; }
  const byText = new Map<string, string>(); for (const q of now) byText.set(q.text, (byText.get(q.text) ?? '') + q.xml);
  /* (links and contents are written as Write's own) */
  const kinds = (x: string) => [...x.matchAll(/<w:instrText\b[^>]*>\s*([A-Za-z]+)|<w:fldSimple\b[^>]*\sw:instr="\s*([A-Za-z]+)/g)].map(m => (m[1] ?? m[2]).toUpperCase()).filter(k => !/^(HYPERLINK|TOC|PAGEREF|REF)$/.test(k));
  const shown = (x: string) => [...x.matchAll(/w:fldCharType="separate"([\s\S]*?)w:fldCharType="end"|<w:fldSimple\b[^>]*>([\s\S]*?)<\/w:fldSimple>/g)].map(m => plainText(m[1] ?? m[2]).trim()).filter(Boolean);
  /* (a column break, and a tracked change of a paragraph's settings, which Write does not show) */
  const ALSO = [[/<w:br\b[^>]*w:type="column"/, t('column breaks')], [/<w:pPrChange\b/, t('tracked formatting changes')]] as const;
  const LOOKS = [/<w:pBdr>/, /<w:pPr>(?:(?!<\/w:pPr>|<w:rPr>)[\s\S])*<w:shd\b/, /<w:tabs>/];
  const out = new Set<string>([...(gone.length ? [t('places that cross-references or links point at')] : []), ...(ties > 0 ? [t('form fields filled from the document’s data')] : [])]);
  for (const { xml, text } of was) {
    const f = kinds(xml), hid = VANISH.test(xml) && /<w:t\b/.test(xml), looks = LOOKS.filter(l => l.test(xml)), also = ALSO.filter(([l]) => l.test(xml));
    if (!text || (!f.length && !hid && !looks.length && !also.length)) continue;
    let mine = byText.get(text), whole = text;
    if (mine === undefined) { /* (changed: the paragraphs that hold a third or more of its words) */
      const bits = text.length < 12 ? [text] : Array.from({ length: Math.min(40, Math.floor((text.length - 12) / 4) + 1) }, (_, k) => text.slice(k * 4, k * 4 + 12));
      const l = now.filter(q => bits.some(s => q.text.includes(s))); if (bits.filter(s => l.some(q => q.text.includes(s))).length * 3 < bits.length) continue; mine = l.map(q => q.xml).join(''); whole = l.map(q => q.text).join(' '); }
    if (f.some(k => !kinds(mine!).includes(k)) && (f.includes('FORMTEXT') || shown(xml).some(s => whole.includes(s)))) out.add(t('fields'));
    if (hid && !VANISH.test(mine)) out.add(t('hidden text'));
    if (looks.some(l => !l.test(mine!))) out.add(t('paragraph borders, shading or tab stops'));
    for (const [l, what] of also) if (!l.test(mine)) out.add(what);
  }
  return [...out].sort();
}
/** Asked before a Word file that lost some of those is written: true to go ahead (asked once for the same). `over`: the
 *  file it was opened from is written over. */
export async function okToLose(key: string, shownName: string, original: Uint8Array | undefined, saved: Uint8Array, over: boolean): Promise<boolean> {
  const l = original ? fieldsAndLooksLost(original, saved) : [];
  if (!l.length || lostAgreed.get(key) === l.join()) return true;
  if (!(await (over ? ask(t('The saved file would have fewer of these than the one you opened: {things}. If you took them out yourself, save over it.', { things: list(l) }), t('Save over it')) : ask(t('{note}\n\nSave anyway?', { note: lossNote(shownName, l) }))))) return false;
  lostAgreed.set(key, l.join());
  return true;
}
const lostAgreed = new Map<string, string>();

/** Of what is kept, what is not shown here either: a presentation's transitions, animations, charts, SmartArt, video and
 *  sound are. */
export const unseen = (name: string, kept: string[]) => { const seen = new Set([t('animations'), t('slide transitions'), t('video and sound'), t('charts'), 'SmartArt']); return /\.pptx$/i.test(name) ? kept.filter(x => !seen.has(x)) : kept; };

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
  /* (asked once for each open document, not at every save) */
  if (!l || agreed.get(key) === l) return true;
  if (!(await ask(t('{note}\n\nSave anyway?', { note: lossNote(shownName, l) })))) return false;
  agreed.set(key, l);
  return true;
}
const agreed = new Map<string, string[]>();
/** The document closed. */
export function forgetLosses(key: string) { byDoc.delete(key); agreed.delete(key); lostAgreed.delete(key); }

/** Where a Word file takes its template from when that is another computer or a web site: Word fetches it as the file
 *  opens. (A template on this computer is the usual case, and is not named.) */
export function outsideTemplate(bytes: Uint8Array): string | undefined {
  try {
    let seen = 0;
    const z = unzipSync(bytes, { filter: f => { if (++seen * 46 > bytes.length) throw new Error('damaged'); return f.name === 'word/_rels/settings.xml.rels' && f.originalSize < 1_000_000; } }), rels = z['word/_rels/settings.xml.rels'];
    for (const [r] of (rels ? strFromU8(rels) : '').matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) {
      if (!/\bType\s*=\s*["'][^"']*\/attachedTemplate["']/.test(r)) continue;
      const to = (/\bTarget\s*=\s*["']([^"']*)["']/.exec(r)?.[1] ?? '').trim(), m = /^(?:https?|ftp):\/\/([^/?#]+)/i.exec(to) ?? /^(?:file:)?(?:\/\/|\\\\)([^/\\]+)/i.exec(to);
      /* (file:///C:/… is this computer; file://///server/… another) */
      const far = m?.[1] ?? /^file:\/{4,}([^/\\]+)/i.exec(to)?.[1] ?? /^file:\/*\\\\([^/\\]+)/i.exec(to)?.[1];
      if (far && !/^[a-z]:$/i.test(far)) return far.slice(0, 100);
    }
  } catch { /* not a package that can be read */ }
  return undefined;
}

/** The fonts a document's text names that PDFBrick does not have: one line saying so, or none. (Calibri and Cambria have
 *  stand-ins as wide as they are.) */
export async function fontsNotHere(html: string): Promise<string | undefined> {
  const { listFamilies } = await import('../text/fonts'), have = new Set((await listFamilies()).map(f => f.family.toLowerCase()));
  const named = [...new Set([...html.matchAll(/font-family:\s*(?:'|&quot;|&#39;)?([^'&;",<>]+)/g)].map(m => m[1].trim()))].filter(f => f && !have.has(f.toLowerCase()) && !/^(?:Calibri|Cambria|Cambria Math|monospace|serif|sans-serif)$/i.test(f));
  return named.length ? t('Fonts PDFBrick does not have: {fonts}. They look different here; a Word copy keeps them.', { fonts: named.slice(0, 6).join(', ') + (named.length > 6 ? ', …' : '') }) : undefined;
}
