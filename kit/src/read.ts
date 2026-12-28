// The words of a file, part by part, with notes on what could not be read. What the file is, is told by its contents
// (identify.ts); Word, Excel, PowerPoint, OpenDocument, web pages and text are read by the app's search reader
// (src/search/extract.ts), the other kinds by their own reader first. PDFs: pdf.ts.
import { Refused, type Ops, type TextPart } from './types';
import { endOf, labelOf, namedText, PICTURE, tell } from './identify';
import { htmlUnits, MAX_TEXT, textUnits } from '../../src/search/extract';
import { zipNames } from '../../src/formats/registry';
import { TooBig } from '../../src/formats/zip';

type Read = { parts: TextPart[]; pages?: number; notes?: string[] };
const NO_PICTURES = 'Text in pictures is not read.', CUT = 'It is very long: only its first part was read.';
const win = (b: Uint8Array) => new TextDecoder('windows-1252').decode(b);

/** Several texts as one list of paragraphs, numbered on; stopped when there is too much. */
function chapters(texts: Iterable<string>, notes: string[]): TextPart[] {
  const parts: TextPart[] = []; let size = 0;
  for (const x of texts) for (const u of htmlUnits(x)) { if (size > MAX_TEXT) { notes.push(CUT); return parts; } size += u.text.length; parts.push({ where: `Paragraph ${parts.length + 1}`, text: u.text }); }
  return parts;
}
const office = (kind: string, bytes: Uint8Array): Read => {
  const parts = textUnits(`x.${kind}`, bytes), pages = kind === 'pptx' || kind === 'odp' ? Math.max(0, ...parts.map(p => p.page ?? 0)) : undefined, names = zipNames(bytes) ?? [];
  return { parts, ...(pages ? { pages } : {}), notes: names.some(n => /(^|\/)(media|Pictures)\/.+\.(png|jpe?g|gif|bmp|tiff?|webp|emf|wmf)$/i.test(n)) ? [NO_PICTURES] : [] };
};
const left = (what: string[]) => (what.length ? [`Not read: ${what.join(', ')}.`] : []);
type Mail = import('../../src/formats/mail').Mail;
const letter = (m: Mail, n: number): TextPart => ({ where: `Message ${n}`, text: [m.subject, `From: ${m.from}`, m.to && `To: ${m.to}`, m.cc && `Cc: ${m.cc}`, m.date && `Date: ${m.date}`, '', m.text.trim() || htmlUnits(m.html).map(u => u.text).join('\n'), m.attachments.length ? `\nAttached: ${m.attachments.map(a => a.name).join(', ')}` : ''].filter((l, i) => l || i === 5).join('\n').trim() });
const mailNotes = (list: Mail[]) => [...(list.some(m => m.attachments.length) ? ['Attachments are listed by name, not read.'] : []), ...(list.some(m => m.cut) ? ['It is cut short: the end of a message is missing.'] : [])];

/** The kinds read by a reader of their own. */
const READ: Record<string, (b: Uint8Array) => Promise<Read>> = {
  rtf: async b => { const { rtfToHtml } = await import('../../src/formats/rtf'), lost: import('../../src/formats/rtf').LeftOut = {}, notes: string[] = [], parts = chapters([rtfToHtml(win(b).trimStart(), lost)], notes); if (lost.cut) notes.push(CUT); return { parts, notes: [...notes, ...(lost.pictures ? [NO_PICTURES] : []), ...left([...(lost.notes ? ['footnotes'] : []), ...(lost.comments ? ['comments'] : []), ...(lost.hidden ? ['hidden text'] : [])])] }; },
  doc: async b => { const r = (await import('../../src/office/old-doc')).readDoc(b); return { ...office('docx', r.bytes), notes: left(r.left) }; },
  xls: async b => { const r = (await import('../../src/office/old-xls')).readXls(b); return { ...office('xlsx', r.bytes), notes: left(r.left) }; },
  ppt: async b => { const said = (await import('../../src/office/ppt-records')).pptWords(b); return { parts: said.map((text, i) => ({ where: `Slide ${i + 1}`, page: i + 1, text: text.replace(/\s*\n+\s*/g, ' ') })).filter(p => p.text), pages: said.length, notes: [NO_PICTURES] }; },
  epub: async b => {
    const { bookOf, chapterWords } = await import('../../src/formats/epub-book'), book = bookOf(b), notes: string[] = []; let missing = 0;
    const parts = chapters((function* () { for (const c of book.chapters()) if (c === null) missing++; else yield chapterWords(c); })(), notes);
    if (missing) notes.push(missing === 1 ? 'One chapter is missing from the file.' : `${missing} chapters are missing from the file.`);
    return { parts, notes };
  },
  mobi: async b => { const r = (await import('../../src/formats/mobi')).readMobi(b), notes = r.cut ? [CUT] : r.short ? ['It is cut short: the end of the book is missing.'] : []; return { parts: chapters([r.html], notes), notes }; },
  mhtml: async b => { const notes: string[] = []; return { parts: chapters([(await import('../../src/formats/webpage')).readWebPage(b).html], notes), notes }; },
  eml: async b => { const m = await (await import('../../src/formats/mail')).readMessage(b); return { parts: [letter(m, 1)], notes: mailNotes([m]) }; },
  mbox: async b => {
    const M = await import('../../src/formats/mail'), { messages, total } = M.splitMbox(b), list: Mail[] = [], parts: TextPart[] = [];
    for (const [i, raw] of messages.entries()) { try { const m = await M.readMessage(raw); list.push(m); parts.push(letter(m, i + 1)); } catch { /* told below */ } }
    return { parts, notes: [...mailNotes(list), ...(list.length < total ? [`Only ${list.length} of ${total} messages were read.`] : [])] };
  },
  msg: async b => {
    /* ([MS-OXMSG]: a stream for each thing the message says; …001F in UTF-16, …001E in Western letters) */
    const P = { subject: '0037', from: '0C1A', to: '0E04', cc: '0E03', text: '1000' }, name = (id: string, as: string) => `__substg1.0_${id}${as}`, HTML = name('1013', '0102'), RTF = name('1009', '0102');
    const st = (await import('../../src/tools/convert/office-doc')).rootStreams(b, [...Object.values(P).flatMap(id => [name(id, '001F'), name(id, '001E')]), HTML, RTF]), html = st.get(HTML);
    const say = (id: string) => { const w = st.get(name(id, '001F')), a = st.get(name(id, '001E')); return (w ? new TextDecoder('utf-16le').decode(w) : a ? win(a) : '').replace(/\0+$/, ''); };
    const m = { subject: say(P.subject), from: say(P.from), to: say(P.to), cc: say(P.cc), date: '', when: null, text: say(P.text), html: html ? win(html) : '', attachments: [] };
    return { parts: [letter(m, 1)], notes: ['Attachments are not read.', ...(!m.text && !m.html && st.has(RTF) ? ['The message itself is packed in a way that is not read.'] : [])] };
  },
};
const OFFICE = new Set(['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp']), XML = new Set(['xml', 'svg', 'gpx', 'kml', 'camt']);

async function readKind(kind: string, bytes: Uint8Array, ext: string, text: boolean, maxPages?: number): Promise<Read> {
  if (kind === 'pdf') return (await import('./pdf')).pdfText(bytes, maxPages);
  if (PICTURE.has(kind) || kind === 'cbz') return { parts: [], notes: [NO_PICTURES] };
  if (kind.startsWith('od')) { const found = new Set<string>(); await (await import('./look')).look(kind, bytes, found); if (found.has('locked')) throw new Refused('locked', 'It is locked with a password.'); }
  if (OFFICE.has(kind)) return office(kind, bytes);
  if (READ[kind]) try { return await READ[kind](bytes); } catch (e) { if (!text || kind === 'rtf') throw e; /* (a text that only begins like a message is still text) */ }
  /* (a log with a few zeros in it is still read, when its name says it is text) */
  if (!text && !(kind === 'unknown' && namedText(ext))) throw new Refused('unsupported', kind === 'unknown' ? 'This is no kind of file that can be read here.' : `There is no text to read in this kind of file: ${labelOf(kind)}.`);
  return { parts: textUnits(`x.${/^(x?html?|xml)$/.test(ext) ? ext : XML.has(kind) ? 'xml' : kind}`, bytes), notes: [...(text ? [] : ['Parts of it are not text.']), ...(bytes.length > MAX_TEXT ? [CUT] : [])] };
}

export async function readText({ name, bytes, maxPages }: Ops['readText']['in']): Promise<Ops['readText']['out']> {
  if (!bytes.length) throw new Refused('empty', 'The file is empty.');
  const { kind, text, seen } = await tell(name, bytes);
  if (seen.includes('locked')) throw new Refused('locked', 'It is locked with a password.');
  let r: Read; try { r = await readKind(kind, bytes, endOf(name), text, maxPages); }
  catch (e) {
    const m = String((e as Error)?.message ?? e); if (e instanceof Refused) throw e;
    if (e instanceof TooBig) throw new Refused('too-large', `It is not unpacked: ${m}.`);
    if (/\(DRM\)/.test(m)) throw new Refused('locked', 'It is copy-protected (DRM).'); if (/ 95 or older/.test(m)) throw new Refused('unsupported', 'It was saved by Office 95 or older, which is not read here.');
    throw e;
  }
  const notes = r.notes ?? []; let { parts } = r;
  if (kind !== 'pdf' && maxPages !== undefined && r.pages && r.pages > maxPages) { parts = parts.filter(p => (p.page ?? 0) <= maxPages); notes.push(`Only the first ${Math.max(0, Math.floor(maxPages))} of ${r.pages} slides were read.`); }
  if (!notes.includes(CUT) && parts.reduce((n, p) => n + p.text.length, 0) > MAX_TEXT) notes.push(CUT);
  return { kind, parts, ...(r.pages !== undefined ? { pages: r.pages } : {}), notes };
}
export const pdfLines = async (a: Ops['pdfLines']['in']): Promise<Ops['pdfLines']['out']> => (await import('./pdf')).pdfLines(a);
