// What a file is cleaned of before Microsoft Office or LibreOffice converts it, so converting fetches nothing: no web,
// no local network, no network share (where Windows would send the person's sign-in), no other file on this PC.
//
// Backlog round 3 (T17 to T35): patching one regular expression at a time did not hold, so the clean-up follows what
// the file is, reads every XML part with a strict XML reader (xml-strict.ts) and refuses what it cannot read:
// - a package (Word, Excel, PowerPoint, OpenDocument, and a package inside one, such as a Word document imported into
//   another): every part is read; relationships to anything outside lose their address, formulas that fetch go
//   (from every element and attribute that holds a formula), Word fields that fetch lose their instruction, mail
//   merge and "update fields on open" go, linked pictures (VML, SVG, OpenDocument links) point nowhere; an HTML or
//   RTF part is cleaned as such a file is; MHTML, and a package with bytes before it, are refused
// - RTF: field instructions, the attached template and linked objects go, with binary data (\bin) understood
// - a web page, by what it is and not by its name: everything that would reach out goes
// - a text file Excel or LibreOffice Calc reads as a table: a cell whose formula fetches is kept as text
// The old binary formats (.doc, .ppt, .xls) cannot be changed here: Office and LibreOffice are told not to update
// links, not to recalculate, and not to run macros (src-tauri/src/office.rs); a .doc with a template elsewhere and a
// .ppt with a picture or object linked from elsewhere are refused (office-doc.ts).
import { onLinux } from '../../core/system';
import { strFromU8, strToU8 } from 'fflate';
import { FETCHES, ELSEWHERE } from '../../bricks/workbook';
import { t } from '../../i18n/i18n';
import { scanXml, Unreadable, applyEdits, type Edit } from './xml-strict';
import { checkBinaryDoc, DocRefused } from './office-doc';

const cannotCheck = () => new Error(t('it has a part this cannot check for outside links, so it was not converted'));

/* ---------- what fetches ---------- */

/** Functions that fetch or run something beside the ones a workbook brick knows (FETCHES). Add names here. */
const MORE_FETCHES = /\b(FILTERXML|CALL|REGISTER(?:\.ID)?|EXEC)\s*\(/i;
/** An OpenDocument formula's reference into another file ('file:///C:/b.ods'#$Sheet1.A1, 'http://…'). */
const ODF_ELSEWHERE = /'(?:[a-z][a-z0-9+.-]*:|\\\\)/i;
const bare = (f: string) => f.replace(/"(?:[^"]|"")*"/g, '""');
/** INDIRECT reads the place its text names, so there the text in quotes counts too ("'[Book.xlsx]Sheet1'!A1"). */
const namesElsewhere = (f: string) => /\bINDIRECT\s*\(/i.test(f) && (ELSEWHERE.test(f) || ODF_ELSEWHERE.test(f) || /[a-z][a-z0-9+.-]*:[\\/]/i.test(f));
/** A formula that gets something from the web, another program or another file when it is calculated. */
const fetchingFormula = (f: string) => namesElsewhere(f) || FETCHES.test(f) || MORE_FETCHES.test(f) || ELSEWHERE.test(bare(f)) || ODF_ELSEWHERE.test(bare(f));

/** Word fields that bring in a file, a picture or data from elsewhere when Word updates them. Add names here. */
const FIELD_FIRST = /^\s*(INCLUDEPICTURE|INCLUDETEXT|INCLUDE|IMPORT|LINK|DDE|DDEAUTO|DATABASE|RD)\b/i;
/* (names nothing else is called: a field that has one anywhere, also inside a nested field, is taken as fetching) */
const FIELD_ANY = /\b(INCLUDEPICTURE|INCLUDETEXT|DDEAUTO|DATABASE)\b/i;
const fetchingField = (instr: string) => FIELD_FIRST.test(instr) || FIELD_ANY.test(instr);

/** Elements whose text is a formula (Excel cells, conditional formats, validations, names, table columns, charts). */
const FORMULA_ELEMENTS = new Set(['f', 'formula', 'formula1', 'formula2', 'definedName', 'calculatedColumnFormula', 'totalsRowFormula']);
/** Attributes that hold a formula (pivot fields, form controls, external names; OpenDocument cells, names, conditions). */
const FORMULA_ATTRS = /^(formula|expression|condition|value|refersTo|fmla\w*)$/i;
/* (an equation's fraction is <m:f>, not a formula) */
const MATH_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math', SVG_NS = 'http://www.w3.org/2000/svg', XHTML_NS = 'http://www.w3.org/1999/xhtml';

/* tabs, line ends and other control characters inside an address are dropped by address readers */
const plain = (v: string) => v.replace(/[\u0000-\u001f\u007f]/g, '');
/** An address inside the package (Pictures/a.png, ./Object 1, #anchor): no scheme, not from the root or a share, not
 *  climbing out with "..". */
const inside = (v: string) => !/^\s*([a-z][a-z0-9+.-]*:|[\\/]|\.\.)|(^|[\\/])\.\.([\\/]|$)/i.test(plain(v));
/** A value that is an address outside (any attribute of an OpenDocument part is tested with it). */
const outside = (v: string) => /^\s*([a-z][a-z0-9+.-]*:\/\/|\\\\|file:|vnd\.sun\.star|ftp:|smb:)/i.test(plain(v));

/** Whether an address stays inside the page or drawing: a picture written in it, or a part of itself. */
const inPage = (v: string) => /^\s*data:image\/(png|jpe?g|gif|webp|svg\+xml|bmp);/i.test(v) || /^\s*#/.test(v);
/** A style without what it fetches: url(), and image-set() or any other function given a quoted address (round 3, SAFETY-4) */
/* (escapes are read first, as a program reading the style does: u\\72l( is url( ; and comments, which can split a word) */
const css = (raw: string) => raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\\([0-9a-f]{1,6})[ \t\r\n\f]?/gi, (_m, h: string) => { const c = parseInt(h, 16); return c && c <= 0x10FFFF && !(c >= 0xD800 && c <= 0xDFFF) ? String.fromCodePoint(c) : ''; }).replace(/\\([^\r\n0-9a-f])/gi, '$1').replace(/@import[^;]*;?/gi, '').replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (m, _q, u: string) => (inPage(u) ? m : 'none'))
  .replace(/(['"])([^'"]*)\1/g, (m, _q, u: string) => (/^\s*([a-z][a-z0-9+.-]*:|\/\/|\\)/i.test(u) && !inPage(u) ? '""' : m));
/** Attributes that hold a style, or one value of one (a drawing's fill="url(…)"). */
const CSS_ATTRS = /^(style|fill|stroke|filter|mask|clip-path|marker|marker-(start|mid|end)|cursor)$/i;
/* (text put back into a part read as Latin-1: what is not a byte is written as its number) */
const xmlText = (v: string) => v.replace(/[&<>"']|[^\u0000-\u00ff]/gu, c => `&#${c.codePointAt(0)};`);

/* ---------- one XML part ---------- */

/** `left`: counts what an OpenDocument file showed from outside itself and was taken out, to be said (Linux): pictures,
 *  and other content (a linked section, an object, a sheet, a DDE link). */
export interface Left { pictures: number; parts?: number }
/* the elements that bring content in; any other address taken out (a style's, a template's, an event's) shows nothing */
const ODF_PICTURE = /^(image|fill-image|background-image)$/, ODF_PART = /^(section-source|object|object-ole|plugin|applet|floating-frame|table-source|cell-range-source|dde-source)$/;
export interface PartKind { rels?: boolean; odf?: boolean; left?: Left }

interface Frame { local: string; at: number; contentAt: number; formula: boolean; instr: boolean; css: boolean; drop: boolean; cell: boolean; si?: string; text: string }
interface Field { instr: string; spans: [number, number][]; kids: Field[]; fetch?: boolean }

/** The part (as Latin-1) with everything that fetches taken out; the same string when nothing was. Throws Unreadable. */
export function cleanXml(src: string, kind: PartKind = {}): string {
  const edits: Edit[] = [];
  const stack: Frame[] = [];
  const fields: Field[] = [];
  const removedSi = new Set<string>(), followers: { si: string; at: number; end: number }[] = [];
  let collecting = 0;
  const blank = (f: Field) => { for (const [a, b] of f.spans) edits.push({ at: a, end: b, text: '' }); f.kids.forEach(blank); };
  const finish = (f: Field) => {
    f.fetch = fetchingField(f.instr) || f.kids.some(k => k.fetch);
    if (f.fetch) blank(f);
    const parent = fields[fields.length - 1];
    if (parent) parent.kids.push(f);
  };
  scanXml(src, {
    start(local, ns, attrs, at, end) {
      const parent = stack[stack.length - 1];
      let counted = false;
      for (const a of attrs) {
        const l = a.local.toLowerCase();
        if (a.name === 'xmlns' || a.name.startsWith('xmlns:')) continue;
        /* (a data connection or pivot table does not refresh by itself) */
        if (l === 'refreshonload' || l === 'refreshonopen') { if (a.value.trim() !== '0') edits.push({ at: a.vAt, end: a.vEnd, text: '0' }); continue; }
        if (FORMULA_ATTRS.test(a.local) && fetchingFormula(a.value)) { edits.push({ at: a.at, end: a.end, text: '' }); continue; }
        if (local === 'fldSimple' && l === 'instr' && fetchingField(a.value)) { edits.push({ at: a.vAt, end: a.vEnd, text: '' }); continue; }
        if (kind.rels) continue;
        if (kind.odf) {
          /* an href or xml:base anywhere, and any other attribute whose value is an outside address, except a hyperlink
             in the text (text:a, draw:a), which opens nothing by being converted */
          const link = /(^|:)href$/i.test(a.name) || a.name === 'xml:base' || outside(a.value);
          const hyperlink = local === 'a' && /(^|:)href$/i.test(a.name);
          if (link && !hyperlink && !inside(a.value)) {
            /* (LibreOffice does not open a file at all with a picture named as if it were in the package and is not; one
               with no address it leaves out. Windows is as it was) */
            edits.push({ at: a.vAt, end: a.vEnd, text: onLinux() ? '' : 'removed-link' });
            if (kind.left && ODF_PICTURE.test(local)) kind.left.pictures++;
            else if (kind.left && ODF_PART.test(local) && !counted) { counted = true; kind.left.parts = (kind.left.parts ?? 0) + 1; }
          }
        } else if ((l === 'href' || l === 'src' || a.name === 'xml:base') && !inside(a.value)) {
          /* a picture by its address (VML v:imagedata src, v:fill src, SVG image href), not by a relationship */
          edits.push({ at: a.vAt, end: a.vEnd, text: 'removed-link' });
          continue;
        }
        /* a style that draws with an address (style="fill:url(http://…)") */
        if (CSS_ATTRS.test(a.local)) { const now = css(a.value); if (now !== a.value) edits.push({ at: a.vAt, end: a.vEnd, text: xmlText(now) }); }
      }
      if (kind.rels && /^relationship$/i.test(local)) {
        const get = (n: string) => attrs.filter(a => a.local.toLowerCase() === n);
        const external = get('targetmode').some(a => /^\s*external\s*$/i.test(a.value)) || get('target').some(a => /^\s*([a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(plain(a.value)));
        /* a hyperlink stays: it opens nothing by being converted */
        if (external && !get('type').some(a => /\/hyperlink\s*$/i.test(a.value))) for (const a of get('target')) edits.push({ at: a.vAt, end: a.vEnd, text: 'removed-link' });
      }
      if (local === 'fldChar') {
        const type = attrs.find(a => a.local === 'fldCharType')?.value.trim();
        if (type === 'begin') fields.push({ instr: '', spans: [], kids: [] });
        else if (type === 'end' && fields.length) finish(fields.pop()!);
      }
      const formula = FORMULA_ELEMENTS.has(local) && ns !== MATH_NS, instr = local === 'instrText' || local === 'delInstrText';
      /* (a drawing's own style sheet; Word's and OpenDocument's styles are elements of the same name with no text) */
      const sheet = local === 'style' && (ns === SVG_NS || ns === XHTML_NS || !ns);
      if (formula || instr || sheet) collecting++;
      stack.push({
        local, at, contentAt: end, formula, instr, css: sheet, text: '',
        /* mail merge (Word runs its query against the data source on open) and "update every field on open" go */
        drop: local === 'mailMerge' || local === 'updateFields',
        cell: local === 'f' && parent?.local === 'c', si: local === 'f' ? attrs.find(a => a.local === 'si')?.value.trim() : undefined,
      });
    },
    text(v) {
      if (!collecting) return;
      for (const f of stack) if (f.formula || f.instr || f.css) f.text += v;
    },
    end(_local, at, end) {
      const f = stack.pop()!;
      if (f.formula || f.instr || f.css) collecting--;
      if (f.drop) { edits.push({ at: f.at, end, text: '' }); return; }
      if (f.formula) {
        if (fetchingFormula(f.text)) {
          /* a cell keeps its last value only; elsewhere the formula becomes 0 (an empty one is damage to Excel) */
          if (f.cell) { edits.push({ at: f.at, end, text: '' }); if (f.si) removedSi.add(f.si); }
          else if (at > f.contentAt) edits.push({ at: f.contentAt, end: at, text: '0' });
        } else if (f.cell && f.si) followers.push({ si: f.si, at: f.at, end });
      }
      if (f.css) { const now = css(f.text); if (now !== f.text && at > f.contentAt) edits.push({ at: f.contentAt, end: at, text: xmlText(now) }); }
      if (f.instr) {
        const top = fields[fields.length - 1];
        if (top) { top.instr += f.text; if (at > f.contentAt) top.spans.push([f.contentAt, at]); }
        else if (fetchingField(f.text) && at > f.contentAt) edits.push({ at: f.contentAt, end: at, text: '' });
      }
    },
  });
  while (fields.length) finish(fields.pop()!);
  /* cells that share a removed formula lose it too: without the first one Excel calls the file damaged */
  for (const x of followers) if (removedSi.has(x.si)) edits.push({ at: x.at, end: x.end, text: '' });
  return applyEdits(src, edits);
}

/** A part's bytes cleaned (the same array when nothing changed); a part that cannot be read stops the conversion. */
function cleanXmlBytes(data: Uint8Array, kind: PartKind): Uint8Array {
  const src = strFromU8(data, true);
  let out: string;
  try { out = cleanXml(src, kind); } catch (e) { if (e instanceof Unreadable) throw cannotCheck(); throw e; }
  return out === src ? data : strToU8(out, true);
}

/* ---------- what a file or part is ---------- */

export type Kind = 'zip' | 'zip-shifted' | 'ole' | 'rtf' | 'mhtml' | 'xml' | 'html' | 'text' | 'media';

const MEDIA: number[][] = [[0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff], [0x47, 0x49, 0x46, 0x38], [0x42, 0x4d], [0x49, 0x49, 0x2a, 0x00], [0x4d, 0x4d, 0x00, 0x2a], [0xd7, 0xcd, 0xc6, 0x9a], [0x01, 0x00, 0x09, 0x00], [0x01, 0x00, 0x00, 0x00], [0x52, 0x49, 0x46, 0x46], [0x49, 0x44, 0x33], [0x25, 0x50, 0x44, 0x46], [0x00, 0x01, 0x00, 0x00]];
const starts = (b: Uint8Array, sig: number[]) => sig.every((x, k) => b[k] === x);

/** The end record of a zip in the last 64 KB: a package that Office opens even with other bytes before it. */
function hasZipEnd(b: Uint8Array): boolean {
  for (let k = b.length - 22; k >= Math.max(0, b.length - 65557); k--) if (b[k] === 0x50 && b[k + 1] === 0x4b && b[k + 2] === 0x05 && b[k + 3] === 0x06) return true;
  return false;
}

/** The start of a file as text, read as its byte-order mark says (UTF-8 otherwise). */
function head(b: Uint8Array, size = 4096): string {
  const enc = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(b.subarray(0, size)).replace(/^\uFEFF/, '');
}

/** What a file is by its content, not its name. */
export function sniff(b: Uint8Array, part = false): Kind {
  if (b[0] === 0x50 && b[1] === 0x4b) return 'zip';
  if (starts(b, [0xd0, 0xcf, 0x11, 0xe0])) return 'ole';
  /* (a picture or sound inside a package is not looked into; a whole file with a zip at its end is refused whatever
     its first bytes look like) */
  const media = MEDIA.some(s => starts(b, s)) || (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70);
  if (part && media) return 'media';
  if (hasZipEnd(b)) return 'zip-shifted';
  if (media) return 'media';
  const h = head(b), s = h.trimStart();
  if (/^\{\\rtf/i.test(s)) return 'rtf';
  if (/^(?:[!-9;-~]+:[^\r\n]*\r?\n)+/.test(s) && /^(mime-version\s*:|content-type\s*:\s*multipart\/)/im.test(s)) return 'mhtml';
  if (s.startsWith('<')) {
    const root = /<([A-Za-z_][\w.:-]*)/.exec(s.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<![^>]*>/g, ''))?.[1] ?? '';
    if (/^(?:[\w.-]+:)?html$/i.test(root)) return 'html';
    return /^<\?(xml|mso-application)\b/i.test(s) ? 'xml' : 'html';
  }
  if (/<(html|head|body|meta)\b|<!doctype\s+html/i.test(h)) return 'html';
  return 'text';
}

/* ---------- packages ---------- */

const MAX_NESTED = 3;

/**
 * A package (zip) with every part cleaned; the same array when nothing changed. A package that cannot be unpacked, or
 * with a part that cannot be read, is refused: Office would open it (it repairs) and fetch what is in it.
 */
export async function offlinePackage(bytes: Uint8Array, depth = 0, left?: Left): Promise<Uint8Array> {
  const { zipSync } = await import('fflate'), { safeUnzip, TooBig } = await import('../../formats/zip');
  let files: Record<string, Uint8Array>, changed = false;
  /* (a part that is in it twice: only one of them is seen here, and the program may read the other, so it is packed anew) */
  try { files = safeUnzip(bytes, {}, () => { changed = true; }); } catch (e) { if (e instanceof TooBig) throw e; throw cannotCheck(); }
  const odf = (!!files.mimetype && /^application\/vnd\.oasis\.opendocument/.test(strFromU8(files.mimetype, true))) || 'META-INF/manifest.xml' in files;
  for (const [path, data] of Object.entries(files)) {
    if (!data.length || path.endsWith('/') || path === 'mimetype') continue;
    const now = await cleanPart(path, data, odf, depth, left);
    if (now !== data) { files[path] = now; changed = true; }
  }
  if (!changed) return bytes;
  /* the mimetype entry stays first and uncompressed (OpenDocument) */
  const { mimetype, ...rest } = files;
  return zipSync(mimetype ? { mimetype: [mimetype, { level: 0 }], ...rest } : rest);
}

async function cleanPart(path: string, data: Uint8Array, odf: boolean, depth: number, left?: Left): Promise<Uint8Array> {
  const lower = path.toLowerCase();
  if (/\.(xml|rels|vml|svg|rdf)$/.test(lower)) return cleanXmlBytes(data, { rels: lower.endsWith('.rels'), odf, left });
  switch (sniff(data, true)) {
    /* a package inside (a whole Word document imported by an altChunk, an embedded workbook) */
    case 'zip': if (depth >= MAX_NESTED) throw cannotCheck(); return offlinePackage(data, depth + 1, left);
    case 'zip-shifted': case 'mhtml': throw cannotCheck();
    case 'rtf': return offlineRtf(data);
    case 'xml': return cleanXmlBytes(data, { odf, left });
    case 'html': return offlineHtml(data);
    default: return data;
  }
}

/* ---------- a whole file ---------- */

/** Names Excel or LibreOffice Calc opens: text in one of them is read as a table. */
const SHEET_NAME = /^(csv|xls|xlsx|xlsm|ods)$/;

/** The file as it goes to Office: cleaned by what it is, or refused (an Error) when it cannot be checked. */
export async function cleanForOffice(name: string, bytes: Uint8Array, left?: Left): Promise<Uint8Array> {
  const ext = (/\.([^.\\/]+)$/.exec(name)?.[1] ?? '').toLowerCase();
  switch (sniff(bytes)) {
    case 'zip': return offlinePackage(bytes, 0, left);
    case 'zip-shifted': case 'mhtml': throw cannotCheck();
    /* a binary Word file whose template is on another computer or a website is refused, Word would fetch it on
       opening (T27-3); so is a binary PowerPoint file with a picture, sound, video or object linked from elsewhere,
       LibreOffice would fetch it (T27-2), whether Office or LibreOffice converts it; .xls is passed on as it is */
    case 'ole':
      try { return checkBinaryDoc(bytes); }
      catch (e) {
        if (e instanceof DocRefused && e.why === 'remote') throw new Error(t('it uses a template on another computer or a website, which Word would fetch, so it was not converted'));
        if (e instanceof DocRefused && e.why === 'linked') throw new Error(t('it has a picture or object linked from another computer or a website, which would be fetched, so it was not converted'));
        throw cannotCheck();
      }
    case 'media': return bytes;
    case 'rtf': return offlineRtf(bytes);
    case 'html': return offlineHtml(bytes);
    /* Word and Excel open their own XML formats whatever the name (Word 2003 XML, Excel 2003 XML, flat OPC) */
    case 'xml': if (ext === 'html' || ext === 'htm') return offlineHtml(bytes); throw cannotCheck();
    default:
      if (ext === 'html' || ext === 'htm') return offlineHtml(bytes);
      return SHEET_NAME.test(ext) ? offlineCsv(bytes) : bytes;
  }
}

/* ---------- RTF ---------- */

interface Group { at: number; end: number; first: string; drop: boolean; unlink: boolean; result?: [number, number] }

/** A control word or symbol at `i` (a "\"): where it ends, with the bytes of \binN binary data skipped. */
function control(text: string, i: number): { word: string; end: number } {
  const n = text.length, c = text.charCodeAt(i + 1);
  if (i + 1 >= n) return { word: '', end: n };
  if (!((c >= 65 && c <= 90) || (c >= 97 && c <= 122))) return { word: '', end: Math.min(n, c === 39 ? i + 4 : i + 2) };
  let k = i + 1;
  while (k < n && k - i <= 32 && /[a-zA-Z]/.test(text[k])) k++;
  const word = text.slice(i + 1, k).toLowerCase();
  const d = /^-?\d{1,10}/.exec(text.slice(k, k + 11))?.[0] ?? '';
  k += d.length;
  if (text[k] === ' ') k++;
  /* \binN: the next N bytes are data, not RTF (a brace or backslash in them is not one) */
  if (word === 'bin' && d && +d > 0) k = Math.min(n, k + +d);
  return { word, end: k };
}

/**
 * RTF with nothing that reaches outside. Read as groups, with escapes, \'hh and \bin data understood (round 3, T23-3,
 * T29-1, T30-1), so no spelling hides a group and binary data never ends or opens one:
 * - a group with a field instruction (\fldinst) goes, and its shown result stays, so no field (INCLUDEPICTURE,
 *   INCLUDE, INCLUDETEXT, LINK, DDE, IMPORT, …) can fetch anything
 * - a group with the attached template (\template) goes
 * - a linked object (\objautlink, \objlink, \linkself inside an \object group) is replaced by its shown result,
 *   itself cleaned; objects within objects past any real file's depth are left out
 */
export function offlineRtf(bytes: Uint8Array): Uint8Array {
  const text = strFromU8(bytes, true), n = text.length;
  const groups = new Map<number, Group>(), stack: Group[] = [];
  let i = 0, any = false;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 123) { const g: Group = { at: i, end: n, first: '', drop: false, unlink: false }; groups.set(i, g); stack.push(g); i++; continue; }
    if (c === 125) {
      const g = stack.pop();
      if (g) {
        g.end = i + 1;
        const p = stack[stack.length - 1];
        if (p && p.first === 'object' && g.first === 'result' && !p.result) p.result = [g.at, g.end];
      }
      i++; continue;
    }
    if (c === 92) {
      const { word, end } = control(text, i);
      const top = stack[stack.length - 1];
      if (word && top) {
        if (!top.first) top.first = word;
        if (word === 'fldinst' || word === 'template') { top.drop = true; any = true; }
        else if (word === 'objautlink' || word === 'objlink' || word === 'linkself') {
          const obj = [...stack].reverse().find(g => g.first === 'object');
          if (obj) obj.unlink = true; else top.drop = true;
          any = true;
        }
      }
      i = end; continue;
    }
    i++;
  }
  if (!any) return bytes;
  const emit = (from: number, to: number, deep: number): string => {
    let out = '', k = from, last = from;
    while (k < to) {
      const c = text.charCodeAt(k);
      if (c === 92) { k = control(text, k).end; continue; }
      if (c === 123) {
        const g = groups.get(k);
        if (g && (g.drop || g.unlink)) {
          out += text.slice(last, k);
          if (!g.drop && g.result && deep < 20) out += emit(g.result[0], g.result[1], deep + 1);
          k = last = Math.min(g.end, to);
          continue;
        }
      }
      k++;
    }
    return out + text.slice(last, Math.max(last, to));
  };
  return strToU8(emit(0, n, 0), true);
}

/* ---------- web pages ---------- */

const TRIGGER = /^[\s=+\-@]*[=+\-@]/;
/** A cell's text that Excel would take as a formula that fetches (=WEBSERVICE(…), -cmd|'…'!A1). */
const fetchingCell = (v: string) => TRIGGER.test(v) && fetchingFormula(v);

/**
 * A web page with everything that would make Office reach out taken away: scripts, frames, linked styles and fonts,
 * pictures from the web or from file paths (their alt text is kept), redirects, forms, CSS url() and @import, and a
 * formula that fetches (as text in a cell, or Excel's own x:fmla) when Excel opens the page as a table. Pictures
 * already inside the page (data:) stay. Links stay as links when they are web or mail links; they open nothing by
 * being converted.
 */
export function offlineHtml(bytes: Uint8Array): Uint8Array {
  const enc = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  const text = new TextDecoder(enc).decode(bytes);
  const doc = new DOMParser().parseFromString(text, 'text/html');
  doc.querySelectorAll('script, noscript, iframe, frame, frameset, object, embed, applet, link, base, form, portal, meta[http-equiv]').forEach(e => e.remove());
  /* Word reads what is in a comment made for it (<!--[if gte mso 9]>), and any comment may be one; a template's content is
     not reached by the search below */
  const comments = doc.createTreeWalker(doc, 128 /* NodeFilter.SHOW_COMMENT */), gone: Node[] = [];
  while (comments.nextNode()) gone.push(comments.currentNode);
  gone.forEach(c => c.parentNode?.removeChild(c));
  doc.querySelectorAll('template').forEach(e => e.remove());
  for (const el of doc.querySelectorAll<HTMLElement>('*')) {
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase(), v = a.value;
      if (n.startsWith('on')) { el.removeAttribute(a.name); continue; }
      if (fetchingCell(v)) { el.removeAttribute(a.name); continue; }
      if (CSS_ATTRS.test(n)) { el.setAttribute(a.name, css(v)); continue; }
      if (n === 'href' && el.tagName === 'A') { if (!/^\s*(https?:|mailto:|#)/i.test(v)) el.removeAttribute(a.name); continue; }
      // a srcset is a list of pictures: every one must be inside the page, not only the first (a data: picture
      // first and a web address after it would still be fetched). An unusual comma inside a data: picture only
      // makes it look remote, so the list is dropped: the safe side.
      if (n === 'srcset' || n === 'imagesrcset') { if (!v.split(/,\s+/).every(inPage)) el.removeAttribute(a.name); continue; }
      if (['src', 'href', 'background', 'poster', 'data', 'xlink:href', 'action', 'formaction', 'lowsrc', 'dynsrc', 'longdesc', 'cite'].includes(n) && !inPage(v)) {
        if (el.tagName === 'IMG' && n === 'src') el.replaceWith(doc.createTextNode(el.getAttribute('alt') ?? ''));
        else el.removeAttribute(a.name);
      }
    }
    for (const node of [...el.childNodes]) if (node.nodeType === 3 && fetchingCell(node.textContent ?? '')) node.textContent = (node.textContent ?? '').replace(/^[\s=+\-@]+/, m => m.replace(/[=+\-@]/g, ' '));
  }
  doc.querySelectorAll('style').forEach(st => { st.textContent = css(st.textContent ?? ''); });
  return new TextEncoder().encode(`<!DOCTYPE html>\n${doc.documentElement.outerHTML}`);
}

/* ---------- text read as a table ---------- */

/**
 * Text that Excel or LibreOffice Calc reads as a table (CSV, or text under a workbook's name), with every cell whose
 * formula fetches kept as text: its leading = + - @ become spaces, so the cell shows the formula and calculates
 * nothing (round 3, T22-2, T35-1). The cells are found as both programs could split the text: by commas, semicolons
 * or tabs, with a quote opening a cell at its start or after spaces; only those characters change, so the text keeps
 * its layout and every other byte.
 */
function offlineCsv(bytes: Uint8Array): Uint8Array {
  const u16 = bytes[0] === 0xff && bytes[1] === 0xfe ? 'le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'be' : '';
  const text = u16 ? new TextDecoder(u16 === 'le' ? 'utf-16le' : 'utf-16be', { ignoreBOM: true }).decode(bytes) : strFromU8(bytes, true);
  /* (the byte-order mark is no part of the first cell: Excel and Calc take it off before they read) */
  const start = u16 ? 1 : text.startsWith('\u00ef\u00bb\u00bf') ? 3 : 0;
  const drop = new Set<number>();
  for (const sep of [',', ';', '\t']) for (const blanks of [false, true]) csvCells(text, sep, blanks, drop, start);
  if (!drop.size) return bytes;
  const out = bytes.slice();
  for (const k of drop) {
    if (!u16) out[k] = 0x20;
    else { out[2 * k] = u16 === 'le' ? 0x20 : 0; out[2 * k + 1] = u16 === 'le' ? 0 : 0x20; }
  }
  return out;
}

/** Finds the cells of `text` split by `sep` and adds the places of the leading = + - @ of each fetching one to `drop`. */
function csvCells(text: string, sep: string, blanks: boolean, drop: Set<number>, start: number) {
  const n = text.length, end = (c: string) => c === sep || c === '\n' || c === '\r';
  let i = start;
  while (i <= n) {
    let k = i;
    if (blanks) while (k < n && (text[k] === ' ' || text[k] === '\t') && text[k] !== sep) k++;
    const quoted = text[k] === '"' && (blanks || k === i);
    let value: string, after: number;
    const lead: number[] = [];
    if (quoted) {
      let v = '', j = k + 1;
      for (;;) {
        const q = text.indexOf('"', j);
        if (q < 0) { v += text.slice(j); j = n; break; }
        v += text.slice(j, q);
        if (text[q + 1] === '"') { v += '"'; j = q + 2; continue; }
        j = q + 1; break;
      }
      let m = j;
      while (m < n && !end(text[m])) m++;
      value = v + text.slice(j, m); after = m;
      for (let p = k + 1; p < n && /[\s=+\-@]/.test(text[p]) && text[p] !== '"'; p++) if (/[=+\-@]/.test(text[p])) lead.push(p);
    } else {
      let m = i;
      while (m < n && !end(text[m])) m++;
      value = text.slice(i, m); after = m;
      for (let p = i; p < m && /[\s=+\-@]/.test(text[p]); p++) if (/[=+\-@]/.test(text[p])) lead.push(p);
    }
    if (lead.length && fetchingFormula(value)) for (const p of lead) drop.add(p);
    if (after >= n) break;
    i = after + (text[after] === '\r' && text[after + 1] === '\n' ? 2 : 1);
  }
}
