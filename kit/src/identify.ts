// What a file is, by its contents. The formats PDFBrick opens are told by the app's own list (src/formats/registry.ts);
// the rest here: old Office files by what is packed in them, photos and RAW, video, archives, programs, text.
// `quick`: only the kind and whether the name is right, from the first and last bytes (the app asks this for every file it
// opens); otherwise also pages, macros, a password and a missing end.
import { Refused, type Identified, type Ops } from './types';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../../src/formats/zip';
import { photoKind, PHOTO_LABELS } from '../../src/formats/photo-kind';
import { BY_CONTENT, byContent, decodeText, FORMATS, formatOf, looksLike, sniff, zipDirectory, zipKind } from '../../src/formats/registry';

const LABEL: Record<string, string> = {
  pdf: 'PDF', docx: 'Word document', xlsx: 'Excel workbook', pptx: 'PowerPoint presentation', doc: 'Word document (97-2003)', xls: 'Excel workbook (97-2003)', ppt: 'PowerPoint presentation (97-2003)', msg: 'Outlook message', vsd: 'Visio drawing (2003-2010)', pub: 'Publisher document', office: 'Office file', xlsb: 'Excel workbook (binary)', vsdx: 'Visio drawing', xps: 'XPS document',
  odt: 'OpenDocument text', ods: 'OpenDocument spreadsheet', odp: 'OpenDocument presentation', odg: 'OpenDocument drawing', odb: 'OpenDocument database', odc: 'OpenDocument chart', odi: 'OpenDocument picture', odf: 'OpenDocument formula', epub: 'EPUB ebook', mobi: 'MOBI ebook', cbz: 'Comic book (CBZ)', pages: 'Apple Pages document', numbers: 'Apple Numbers spreadsheet', key: 'Apple Keynote presentation', iwork: 'Apple iWork document', kmz: 'Map (KMZ)', brick: 'PDFBrick project', brickweb: 'Website in one file', wacz: 'Web archive', warc: 'Web archive (WARC)', rtf: 'Rich text (RTF)',
  ...PHOTO_LABELS, bmp: 'Bitmap picture', ico: 'Icon', jxl: 'JPEG XL picture', jp2: 'JPEG 2000 picture', svg: 'SVG picture', emf: 'Windows drawing (EMF)', wmf: 'Windows drawing (WMF)', dcm: 'Medical image (DICOM)',
  mp4: 'Video (MP4)', mov: 'Video (QuickTime)', mkv: 'Video (Matroska)', webm: 'Video (WebM)', avi: 'Video (AVI)', wmv: 'Windows Media file', flv: 'Video (Flash)', mpg: 'Video (MPEG)', mp3: 'Sound (MP3)', m4a: 'Sound (M4A)', wav: 'Sound (WAV)', flac: 'Sound (FLAC)', ogg: 'Sound (Ogg)', mid: 'Music (MIDI)',
  zip: 'ZIP archive', '7z': '7-Zip archive', rar: 'RAR archive', gz: 'Gzip archive', bz2: 'Bzip2 archive', xz: 'XZ archive', tar: 'TAR archive', cab: 'Cabinet archive', iso: 'Disc image',
  exe: 'Windows program', msi: 'Windows installer', elf: 'Linux program', macho: 'Mac program', jar: 'Java program', apk: 'Android app', class: 'Java program', lnk: 'Windows shortcut', script: 'Script', wasm: 'WebAssembly program',
  ttf: 'Font', otf: 'Font', woff: 'Web font', woff2: 'Web font', sqlite: 'SQLite database', parquet: 'Parquet data', pcap: 'Packet capture', pcapng: 'Packet capture', sav: 'SPSS data', dta: 'Stata data', stl: '3D model (STL)', glb: '3D model (GLB)', obj: '3D model (OBJ)', dxf: 'CAD drawing (DXF)',
  html: 'Web page', mhtml: 'Saved web page', xml: 'XML file', json: 'JSON data', geojson: 'Map (GeoJSON)', gpx: 'Map (GPX)', kml: 'Map (KML)', ipynb: 'Jupyter notebook', har: 'Browser network log (HAR)', excalidraw: 'Excalidraw drawing', drawio: 'draw.io diagram', graphml: 'Graph (GraphML)', gexf: 'Graph (GEXF)', opml: 'Outline (OPML)', camt: 'Bank statement (CAMT.053)', ics: 'Calendar', vcf: 'Contacts', eml: 'E-mail message', mbox: 'Mailbox', ged: 'Family tree (GEDCOM)', srt: 'Subtitles', vtt: 'Subtitles', ps: 'PostScript file', csv: 'Table (CSV)', tsv: 'Table (TSV)', md: 'Markdown text', txt: 'Plain text', unknown: 'Unknown kind of file',
};
const PROGRAM = new Set(['exe', 'msi', 'elf', 'macho', 'jar', 'apk', 'class', 'lnk', 'script', 'wasm']);
export const PICTURE = new Set([...Object.keys(PHOTO_LABELS), 'bmp', 'ico', 'jxl', 'jp2', 'emf', 'wmf', 'dcm']);
const RAW = 'cr2 cr3 nef nrw arw srf sr2 dng orf rw2 raf pef srw 3fr iiq erf kdc dcr mrw x3f';
/** Other endings a kind is rightly named with (a RAW file is a TIFF, and not every camera's says which). */
const ALSO: Record<string, string> = { office: 'doc dot docx docm dotx dotm xls xlt xlsx xlsm xltx xltm xlsb ppt pps pot pptx pptm ppsx potx', docx: 'docm dotx dotm', xlsx: 'xlsm xltx xltm xlam', pptx: 'pptm ppsx ppsm potx potm', doc: 'dot wbk', xls: 'xlt xla', ppt: 'pps pot', vsdx: 'vsdm vstx vssx', vsd: 'vst vss', odt: 'ott odm', ods: 'ots', odp: 'otp', odg: 'otg', rtf: 'doc', jpeg: 'jpg jpe jfif', tiff: `tif ${RAW}`, heic: 'heif hif', raw: RAW, bmp: 'dib', jp2: 'j2k jpx jpf', ico: 'cur', dcm: 'dicom', psd: 'psb', mp4: 'm4v mov m4a 3gp', mov: 'qt mp4', m4a: 'mp4 m4b aac', mpg: 'mpeg vob', wmv: 'wma asf', ogg: 'ogv oga opus', mkv: 'mka', mid: 'midi', wav: 'wave', gz: 'tgz', exe: 'dll scr sys com ocx cpl', msi: 'msp mst', elf: 'so o bin', macho: 'dylib', script: 'sh bash zsh py pl rb js mjs ts php lua r', ttf: 'ttc otf', html: 'htm xhtml doc xls', mhtml: 'mht', json: 'geojson ipynb har excalidraw map webmanifest', mobi: 'azw azw3 prc', sqlite: 'sqlite3 db3 db', pcap: 'cap pcapng', pcapng: 'pcap cap', sav: 'zsav', drawio: 'dio xml', camt: 'camt053 xml', csv: 'tsv txt', tsv: 'csv txt', ps: 'eps ai', md: 'markdown' };
/** Endings that are another way to write one: the kind they stand for. */
const SAME: Record<string, string> = { htm: 'html', xhtml: 'html', mht: 'mhtml', markdown: 'md', text: 'txt', dio: 'drawio', camt053: 'camt' };
/** Endings of text files the app's list does not have (the folder search reads them). */
const TEXT = ['cjs', 'dart', 'vue'];
/** Whether a name says the file is text. */
export const namedText = (ext: string) => { const f = formatOf(`x.${ext}`); return TEXT.includes(ext) || BY_CONTENT.includes(ext) || (!!f && !f.magic && !f.binary); };

type Told = { kind: string; warnings?: string[] };
const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Video and sound in the boxes HEIC uses too: the brand at the start says which. */
const boxKind = (b: Uint8Array) => { const brand = ascii(b, 8, 4); return brand === 'qt  ' ? 'mov' : /^M4[AB] $/.test(brand) ? 'm4a' : /^jp[2xm] $/.test(brand) ? 'jp2' : 'mp4'; };
/** What an OpenDocument file or a book that was packed again by another program says it is: its mimetype part is then
 *  packed, or not the first one; without that, its list of parts says it. */
function packedType(b: Uint8Array): string {
  try {
    const z = safeUnzip(b, { want: n => n === 'mimetype' || n === 'META-INF/manifest.xml', maxEntry: 2 * 1024 * 1024 }), said = z.mimetype && strFromU8(z.mimetype).trim();
    return said || (/<manifest:file-entry\b(?=[^>]*full-path="\/")[^>]*media-type="([^"]+)"/.exec(z['META-INF/manifest.xml'] ? strFromU8(z['META-INF/manifest.xml']) : '')?.[1] ?? '');
  } catch { return ''; }
}
/** What a ZIP is by the parts in it, also those the app's list does not open; `names` of one cut short are those found
 *  before the cut. */
function zipTold(b: Uint8Array, names: string[], whole: boolean): string {
  const has = (n: string) => names.includes(n), some = (re: RegExp) => names.some(n => re.test(n));
  const type = names[0] === 'mimetype' && b[8] === 0 ? ascii(b, 30 + view(b).getUint16(26, true) + view(b).getUint16(28, true), 60) : whole && (has('mimetype') || has('META-INF/manifest.xml')) ? packedType(b) : '', odf = /^application\/vnd\.oasis\.opendocument\.(text|spreadsheet|presentation|graphics|base|database|chart|image|formula)/.exec(type)?.[1];
  if (odf) return { text: 'odt', spreadsheet: 'ods', presentation: 'odp', graphics: 'odg', base: 'odb', database: 'odb', chart: 'odc', image: 'odi', formula: 'odf' }[odf]!;
  const known = whole ? zipKind(b) : has('word/document.xml') || some(/^word\//) ? 'docx' : some(/^ppt\//) ? 'pptx' : has('xl/workbook.bin') ? 'xlsb' : some(/^xl\//) ? 'xlsx' : some(/^visio\//) ? 'vsdx' : type.startsWith('application/epub') ? 'epub' : undefined;
  if (known && known !== 'cbz') return known;
  if (has('xl/workbook.bin')) return 'xlsb'; if (some(/^(Documents\/1\/)?FixedDoc(ument)?Seq(uence)?\.fdseq$/i)) return 'xps';
  if (has('AndroidManifest.xml')) return 'apk'; if (has('META-INF/MANIFEST.MF') && some(/\.class$/)) return 'jar';
  if (some(/^Index\/.*\.iwa$/) || has('Index.zip')) return 'iwork'; if (names.length < 200 && some(/^[^/]+\.kml$/i)) return 'kmz';
  return known ?? 'zip';
}
/** The names of the parts at the start of a ZIP whose directory (at its end) is missing. */
function zipStart(b: Uint8Array): string[] {
  const v = view(b), out: string[] = [], dec = new TextDecoder(), most = Math.min(b.length - 30, 4 * 1024 * 1024);
  for (let i = 0; i < most && out.length < 500; i++) if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 3 && b[i + 3] === 4) { const n = v.getUint16(i + 26, true); if (n && n < 300) out.push(dec.decode(b.subarray(i + 30, i + 30 + n))); i += 29; }
  return out;
}
const OLD: [RegExp, string][] = [[/^WordDocument$/i, 'doc'], [/^(Workbook|Book)$/i, 'xls'], [/^PowerPoint Document$/i, 'ppt'], [/^VisioDocument$/i, 'vsd'], [/^Quill$/i, 'pub'], [/^__properties_version1\.0$/, 'msg'], [/^\u4840/, 'msi']];

/** The kind by first bytes that say it for sure; null for text and for what is not known. */
async function binaryKind(b: Uint8Array, ext: string, head: string): Promise<Told | null> {
  const a = ascii(b, 0, 16), hex = Array.from(b.subarray(0, 8), x => x.toString(16).padStart(2, '0')).join(''), is = (h: string) => hex.startsWith(h);
  if (a.startsWith('%PDF-')) return { kind: 'pdf' };
  if (is('504b0304')) {
    const dir = zipDirectory(b), names = dir ? dir.names : zipStart(b), kind = zipTold(b, names, !!dir);
    /* (a comic book is any ZIP of pictures, whatever lies beside them; Apple's three kinds look alike) */
    const named = (kind === 'iwork' && /^(pages|numbers|key)$/.test(ext)) || (kind === 'zip' && ext === 'cbz' && names.some(n => /\.(jpe?g|png|gif|webp)$/i.test(n)));
    return { kind: named ? ext : kind, warnings: dir ? [] : ['cut'] };
  }
  if (is('504b0506')) return { kind: 'zip', warnings: b.length < 22 ? ['cut'] : [] };
  if (is('d0cf11e0')) {
    let names: string[]; try { names = (await import('../../src/tools/convert/office-doc')).compoundNames(b); } catch { return { kind: 'office', warnings: ['cut'] }; }
    /* (Word, Excel or PowerPoint with a password: which one stays hidden, and its name proves nothing) */
    if (names.some(n => /^EncryptedPackage$/i.test(n))) return { kind: 'office', warnings: ['locked'] };
    return { kind: OLD.find(([re]) => names.some(n => re.test(n)))?.[1] ?? 'office', warnings: names.some(n => /^(Macros|_VBA_PROJECT|_VBA_PROJECT_CUR|VBA)$/i.test(n)) ? ['macros'] : [] };
  }
  /* (one that is cut short in its header is told by the start of it) */
  let photo: string | null = null; try { photo = photoKind(b); } catch { /* told below, or not at all */ } if (photo) return { kind: photo };
  const by: [boolean, string][] = [
    [a.startsWith('RIFF') && a.slice(8, 12) === 'WAVE', 'wav'], [a.startsWith('RIFF') && a.slice(8, 12) === 'AVI ', 'avi'],
    [is('ff0a') || is('0000000c4a584c20'), 'jxl'], [is('0000000c6a502020') || is('ff4fff51'), 'jp2'],
    [a.startsWith('BM') && b.length > 26 && [12, 40, 52, 56, 64, 108, 124].includes(view(b).getUint32(14, true)), 'bmp'], [is('00000100') && b.length > 22 && b[4] > 0 && b[5] === 0 && b[9] === 0, 'ico'], [is('d7cdc69a'), 'wmf'], [is('01000000') && b.length > 44 && ascii(b, 40, 4) === ' EMF', 'emf'],
    [b.length > 132 && ascii(b, 128, 4) === 'DICM', 'dcm'], [/^(BOOKMOBI|TEXtREAd)$/.test(ascii(b, 60, 8)), 'mobi'], [a.startsWith('SQLite format 3\0'), 'sqlite'], [a.startsWith('PAR1'), 'parquet'], [is('0a0d0d0a'), 'pcapng'], [is('d4c3b2a1') || is('a1b2c3d4') || is('4d3cb2a1') || is('a1b23c4d'), 'pcap'], [/^\$FL[23]/.test(a), 'sav'], [a.startsWith('glTF'), 'glb'],
    [is('1f8b'), 'gz'], [is('377abcaf271c'), '7z'], [a.startsWith('Rar!\x1a\x07'), 'rar'], [/^BZh[1-9]1AY/.test(a), 'bz2'], [is('fd377a585a00'), 'xz'], [a.startsWith('MSCF'), 'cab'], [b.length > 262 && ascii(b, 257, 5) === 'ustar', 'tar'], [b.length > 32774 && ascii(b, 32769, 5) === 'CD001', 'iso'],
    [is('1a45dfa3'), ascii(b, 0, 64).includes('webm') ? 'webm' : 'mkv'], [is('3026b2758e66cf11'), 'wmv'], [a.startsWith('FLV\x01'), 'flv'], [is('000001ba') || is('000001b3'), 'mpg'], [a.startsWith('fLaC'), 'flac'], [a.startsWith('OggS'), 'ogg'], [a.startsWith('MThd'), 'mid'], [a.startsWith('ID3') || (b[0] === 0xff && /^f[ab23]$/.test(hex.slice(2, 4)) && b.length > 400), 'mp3'],
    [a.startsWith('\x7fELF'), 'elf'], [is('feedface') || is('feedfacf') || is('cefaedfe') || is('cffaedfe') || (is('cafebabe') && b[4] === 0 && b[5] === 0 && b[6] === 0 && b[7] < 20), 'macho'], [is('cafebabe'), 'class'], [is('4c0000000114'), 'lnk'], [is('0061736d'), 'wasm'],
    [a.startsWith('MZ') && b.length > 64 && b.subarray(0, 4096).includes(0), 'exe'], [is('0001000000') || a.startsWith('true\0') || a.startsWith('ttcf\0'), 'ttf'], [a.startsWith('OTTO\0'), 'otf'], [a.startsWith('wOFF'), 'woff'], [a.startsWith('wOF2'), 'woff2'],
  ];
  const got = by.find(x => x[0])?.[1]; if (got) return { kind: got };
  if (b.length >= 12 && ascii(b, 4, 4) === 'ftyp') return { kind: boxKind(b) };
  if (b.length > 84 && view(b).getUint32(80, true) > 0 && b.length === 84 + 50 * view(b).getUint32(80, true)) return { kind: 'stl' };
  /* (a few letters before its start, as some mail and web programs leave them) */
  const pdfAt = head.indexOf('%PDF-'); if (pdfAt > 0 && pdfAt < 1024 && /%%EOF|startxref/.test(ascii(b, Math.max(0, b.length - 2048), 2048))) return { kind: 'pdf' };
  return null;
}
/** Whether it is text: no zeros in it (but UTF-16 has them), and hardly any codes that are not letters. */
function isText(b: Uint8Array, s: string): boolean {
  if (b.subarray(0, 4096).includes(0) && s.slice(0, 2048).includes('\0')) return false;
  const odd = s.match(/[\x00-\x08\x0e-\x1a\x1c-\x1f\x7f\ufffd]/g)?.length ?? 0; return odd <= s.length / 100;
}
/** What kind of text, when it says so itself. */
function textKind(s: string, b: Uint8Array): string | null {
  const h = s.trimStart(), low = h.slice(0, 2000).toLowerCase();
  if (/^\{\\rtf/.test(h)) return 'rtf'; if (h.startsWith('%!PS')) return 'ps'; if (/^WARC\/\d/.test(h)) return 'warc'; if (/^#!\s*\/\S/.test(h)) return 'script';
  if (/^begin:vcalendar/i.test(h)) return 'ics'; if (/^begin:vcard/i.test(h)) return 'vcf'; if (/^0 head\b/i.test(h)) return 'ged'; if (/^webvtt\b/i.test(h)) return 'vtt'; if (/^\d+\r?\n\d\d:\d\d:\d\d[,.]\d{3} --> /.test(h)) return 'srt';
  if (h.startsWith('<')) {
    const bare = low.replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/(<!doctype[^>[]*)\[[\s\S]*?\]\s*(?=>)/, '$1').trimStart();
    if (/^(<!doctype html|<html|<head|<body)\b/.test(bare)) return 'html'; if (/^(<!doctype svg[^>]*>\s*)?<(\w+:)?svg\b/.test(bare)) return 'svg'; if (/^<(mxfile|mxgraphmodel)\b/.test(bare)) return 'drawio';
    const real = byContent(b); if (real) return real; if (/^<\?xml\b/.test(low)) return 'xml'; return null;
  }
  if (/^[{[]/.test(h)) { const first = h.slice(0, 4000); if (!/^(\{\s*("|\})|\[\s*(["{[\]\d-]|true|false|null))/.test(h)) return null; return /"type"\s*:\s*"(FeatureCollection|Feature)"/.test(first) ? 'geojson' : /"type"\s*:\s*"excalidraw"/.test(first) ? 'excalidraw' : /^\{\s*"log"\s*:\s*\{/.test(first) ? 'har' : /^\{\s*"(cells|nbformat|metadata)"\s*:/.test(first) && /"(cell_type|nbformat|kernelspec)"/.test(first) ? 'ipynb' : 'json'; }
  if (/^From \S.*\d{4}( [+-]\d{4})?\r?\n/.test(h)) return 'mbox';
  const top = h.split(/\r?\n\r?\n/)[0], heads = top.split(/\r?\n/);
  if (heads.length > 1 && heads.every(l => /^[!-9;-~]+:/.test(l) || /^[ \t]/.test(l)) && /^(mime-version|content-type|received|message-id|from|return-path|snapshot-content-location)\s*:/im.test(top) && /^(from|date|subject|received|mime-version)\s*:/im.test(top)) return /^(content-type:\s*multipart\/related|snapshot-content-location:)/im.test(top) && !/^(to|received|message-id)\s*:/im.test(top) ? 'mhtml' : /^(from|received|message-id|return-path)\s*:/im.test(top) ? 'eml' : null;
  return null;
}

/** A name's ending, in small letters. */
export const endOf = (name: string) => { const dot = name.lastIndexOf('.'); return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''; };
/** The kind of a text. A script, a table or a note says nothing of itself: it is what its name says, when that is a kind
 *  of text and the text can be it. A name that only says "text" gives way to what the text says. */
function kindOfText(s: string, b: Uint8Array, ext: string, fits: boolean): string {
  const said = formatOf(`x.${ext}`), own = textKind(s, b), named = said ? !said.magic && fits && (!said.binary || said.id === 'mesh') : TEXT.includes(ext);
  if (own === 'rtf' || !named) return own ?? (ext === 'xml' && /^<[A-Za-z_!]/.test(s.trimStart()) ? 'xml' : 'txt');
  /* (a mailbox and a message are told apart by what they say; a message with few headers is one by its name) */
  if (said?.id === 'mail') return own ?? (/^(from|to|subject|date|cc|message-id|received|reply-to)[ \t]*:/im.test(s.split(/\r?\n\r?\n/)[0]) ? 'eml' : 'txt');
  /* (a web page saved as a note or a table: a page that was not there, say. A program's own file may begin as one does) */
  if (own === 'html' && ['md', 'markdown', 'csv', 'tsv'].includes(ext)) return own;
  return own && !['script', 'json', 'xml'].includes(own) && ['txt', 'text', 'log'].includes(ext) ? own : SAME[ext] ?? ext;
}
/** The kind, whether the name fits it, and the ending PDFBrick opens such contents by. */
export async function tell(name: string, b: Uint8Array): Promise<{ kind: string; fits: boolean; opensAs?: string; /** it is text */ text: boolean; /** what was noticed on the way (look.ts) */ seen: string[] }> {
  const ext = endOf(name), said = formatOf(name), fits = !said || looksLike(said, b);
  /* (a general ending, .xml, opens only as what the text in it names) */
  const head = decodeText(b.subarray(0, 8192)), bin = await binaryKind(b, ext, head), text = !bin && isText(b, head);
  /* (of a format with several endings the one of this kind; a kind that says for sure what it is, such as OpenDocument, by itself) */
  const own = bin && formatOf(`x.${bin.kind}`) ? bin.kind : undefined, opensAs = BY_CONTENT.includes(ext) && !own ? byContent(b) : own ?? sniff(b)?.exts[0] ?? byContent(b);
  return { kind: bin?.kind ?? (text ? kindOfText(head, b, ext, fits) : 'unknown'), fits, opensAs, text, seen: bin?.warnings ?? [] };
}
export const labelOf = (kind: string) => LABEL[kind] ?? (formatOf(`x.${kind}`)?.id === 'text' || TEXT.includes(kind) ? `Text or code (.${kind})` : formatOf(`x.${kind}`)?.name ?? `${kind.toUpperCase()} file`);
/** The endings that say something about a file, so that a wrong one is told. */
const KNOWN = new Set([...FORMATS.flatMap(f => f.exts), ...Object.keys(LABEL), ...Object.values(ALSO).flatMap(v => v.split(' '))].filter(e => !['office', 'unknown', 'iwork', 'script', 'macho', 'elf', 'class', 'bin', 'o', 'com', 'xml'].includes(e)));
/* (.xml says no more than that it is text) */
const rightEnding = (ext: string, kind: string, text = true) => (ext === 'xml' && !text ? false : !KNOWN.has(ext)) || (SAME[ext] ?? ext) === kind || (ALSO[kind] ?? '').split(' ').includes(ext) || (kind === 'txt' && ext === 'log');

export async function identify({ name, bytes: b, quick }: Ops['identify']['in']): Promise<Identified> {
  if (!b.length) throw new Refused('empty', 'The file is empty.');
  const told = await tell(name, b), { kind, opensAs, seen } = told, right = rightEnding(endOf(name), kind, told.text), fits = quick ? told.fits : right && (told.fits || kind !== 'unknown'), base = { kind, label: labelOf(kind), size: b.length, fits, ...(opensAs ? { opensAs } : {}) };
  if (quick) return { ...base, warnings: [] };
  const ext = endOf(name), warnings: string[] = [], found = new Set(seen); let pages: number | undefined;
  if (!right) warnings.push(kind === 'unknown' ? `Its name ends in .${ext}, but its contents do not look like that.` : `Its name ends in .${ext}, but it is: ${base.label}.`);
  /* (a file made to trip a reader costs what is looked for here, never the answer) */
  try { pages = await (await import('./look')).look(kind, b, found); } catch { /* the kind is known */ }
  if (found.has('macros')) warnings.push('It has macros inside.');
  if (found.has('locked')) warnings.push('It is locked with a password.'); else if (found.has('drm')) warnings.push('It is copy-protected (DRM).'); else if (found.has('limited')) warnings.push('It limits what may be done with it, such as printing or copying.');
  if (found.has('cut')) warnings.push('It looks cut short: its end is missing.');
  if (PROGRAM.has(kind)) warnings.push('It looks like a program. Open it only if you trust where it came from.');
  return { ...base, ...(pages ? { pages } : {}), warnings };
}
