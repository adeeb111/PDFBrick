// Workflow Studio takes any file in: each one becomes a PDF first, then the steps run on it. Pictures become pages,
// workbooks and CSV become printed sheets, Word and PowerPoint go through Office or LibreOffice on the PC (desktop
// app) or, without them, through PDFBrick's own Write and Slides, web pages are laid out by Write as the page they show,
// and plain text (configs, logs, notes) becomes monospaced pages. Anything else is named in the log and skipped.
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFName, type PDFOperator } from 'pdf-lib';
import type { EmbeddedFont as EF } from '../text/embed';
import { t } from '../i18n/i18n';

const PICTURE = /\.(png|jpe?g|webp|gif|bmp|hei[cf]|hif)$/i, SHEET = /\.(xlsx|xlsm|csv|tsv)$/i, OFFICE = /\.(docx?|pptx?|ppsx?|odt|odp|ods|rtf|xls)$/i;
const TEXT = /\.(txt|log|cfg|conf|ini|md|markdown|json|xml|yaml|yml|csv|cli|text)$/i;
const HTML = /\.(html?|xhtml)$/i;

export async function asPdf(f: { name: string; bytes: Uint8Array }): Promise<{ name: string; bytes: Uint8Array } | string> {
  /* (a name that is all extension, .bashrc or .env, keeps it: .bashrc.pdf, not .pdf) */
  const pdfName = f.name.replace(/(?<=[^.])\.[^.]+$/, '') + '.pdf';
  if (/\.pdf$/i.test(f.name) || (f.bytes[0] === 0x25 && f.bytes[1] === 0x50 && f.bytes[2] === 0x44 && f.bytes[3] === 0x46)) return f;
  try {
    if (PICTURE.test(f.name)) {
      const { embedPicture, drawPicture } = await import('../tools/convert/images-to-pdf');
      const d = await PDFDocument.create(), pic = await embedPicture(d, f.name, f.bytes);
      // upright as the photo's EXIF orientation says
      const k = Math.min(0.75, 1440 / Math.max(pic.w, pic.h));
      drawPicture(d.addPage([pic.w * k, pic.h * k]), pic, 0, 0, pic.w * k, pic.h * k);
      return { name: pdfName, bytes: await d.save() };
    }
    if (SHEET.test(f.name)) return { name: pdfName, bytes: await (await import('../office/sheet')).spreadsheetToPdf(f) };
    /* Office or LibreOffice on the PC; PDFBrick itself for .docx and .pptx when neither is there */
    if (OFFICE.test(f.name)) return { name: pdfName, bytes: (await (await import('../office/own-pdf')).toPdf(f.name, f.bytes)).bytes };
    /* a web page as the page it shows, not its markup: its body, with scripts, styles and web pictures taken out, laid
       out by Write as a document is */
    if (HTML.test(f.name)) return { name: pdfName, bytes: await htmlToPdf(f.bytes) };
    // text by its name first, then by what it is: UTF-16 (with its byte-order mark) or the whole file valid UTF-8 with
    // no control bytes; anything else is not turned into a page of garbled characters
    const text = asText(f.bytes, TEXT.test(f.name));
    if (text !== null) return { name: pdfName, bytes: await textToPdf(f.name, text) };
  } catch (e) { return t('{name} could not be made into a PDF: {why}', { name: f.name, why: (e as Error).message }); }
  return t('{name} is not a kind of file a workflow can turn into a PDF. Open it in PDFBrick first, then run the workflow on the open files.', { name: f.name });
}

/** A web page's body as Write lays it out, on the paper of the person's region. Nothing is fetched and nothing runs. */
async function htmlToPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const [{ readText }, { sanitizeHtml }, { blankDocument }, { layOut }, { regionPaper }] = await Promise.all([
    import('../formats/registry'), import('../text/sanitize'), import('../office/flow'), import('../office/newfile'), import('../office/paper')]);
  const text = readText(bytes).text, body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(text)?.[1] ?? text;
  const b = blankDocument(regionPaper(), sanitizeHtml(body, true) || '<p></p>');
  return layOut(new Map([[0, b.page]]), await b.pdf, 'flatten');
}

/** The bytes as text, or null when they are not text. `named`: the file's name says text, so any bytes are decoded. */
export function asText(b: Uint8Array, named: boolean): string | null {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  /* not UTF-8: Windows' own letters, as Notepad and many tools write them */
  if (named) { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } }
  if (b.includes(0)) return null;
  let t: string;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return null; }
  // control characters other than tab, line ends and form feed mean a binary file
  const ctl = (t.match(/[\x01-\x08\x0e-\x1f\x7f]/g) ?? []).length;
  return ctl > t.length / 1000 + 2 ? null : t;
}

/** Columns a character takes in a monospaced line: two for the East Asian wide and full-width ones (Chinese, Japanese,
 *  Korean, full-width forms, wide emoji), drawn about 1 em where the others are 0.6 em; one for the rest. */
export function colsOf(ch: string): number {
  const c = ch.codePointAt(0) ?? 0;
  return (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0x303e) || (c >= 0x3041 && c <= 0x33ff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x4e00 && c <= 0x9fff)
    || (c >= 0xa000 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60)
    || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1f64f) || (c >= 0x1f900 && c <= 0x1f9ff) || (c >= 0x20000 && c <= 0x3fffd) ? 2 : 1;
}

/** One line of text as the lines it takes on the page: a tab goes to the next stop, every 8 columns as editors and
 *  terminals have them, and the line is wrapped at `cols` columns, a wide character counting two (colsOf), so a line
 *  of Chinese stays inside the page and the columns after a tab stay lined up. */
export function wrapCols(l: string, cols: number): string[] {
  let s = '', at = 0;
  for (const ch of l) { if (ch === '\t') { const n = 8 - (at % 8); s += ' '.repeat(n); at += n; } else { s += ch; at += colsOf(ch); } }
  if (!s) return [''];
  const out: string[] = [];
  let cur = '', w = 0;
  for (const ch of s) { const k = colsOf(ch); if (w + k > cols && cur) { out.push(cur); cur = ''; w = 0; } cur += ch; w += k; }
  out.push(cur);
  return out;
}

/** Plain text as A4 pages in a monospaced font, the file name on top, lines wrapped, page numbers at the foot. Text in
 *  any language keeps its characters: when it has more than the standard fonts carry, the app's own fonts (Noto,
 *  with Bengali, Arabic and Devanagari) are embedded and the text is shaped, as Write does. */
export async function textToPdf(name: string, text: string): Promise<Uint8Array> {
  const western = (s: string) => !/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/.test(s);
  const d = await PDFDocument.create(), bold = await d.embedFont(StandardFonts.HelveticaBold);
  // the paper of the person's region (Letter in the Americas, A4 elsewhere)
  const { paperSize } = await import('../office/paper');
  const [W, H] = paperSize(), M = 48, size = 9, lh = size * 1.35, cols = Math.floor((W - 2 * M) / (size * 0.6));
  const wrap = (l: string) => wrapCols(l, cols);
  // a log of millions of lines would fill the memory before the first page: refused, with the number of pages
  const per = Math.floor((H - 2 * M - 24) / lh), most = 5000, tooLong = (n: number) => new Error(t('{n} pages of text, more than the limit of {max}', { n: Math.ceil(n), max: most }));
  if (text.length / cols / per > 2 * most) throw tooLong(text.length / cols / per);
  const lines = text.replace(/\r\n?/g, '\n').split('\n').flatMap(wrap);
  const pages = Math.max(1, Math.ceil(lines.length / per));
  if (pages > most) throw tooLong(pages);
  const ink = rgb(0.09, 0.09, 0.11);
  const draw = await (western(text) && western(name) ? standardWriter(d) : shapedWriter(d));
  for (let p = 0; p < pages; p++) {
    const pg = d.addPage([W, H]);
    if (western(name)) pg.drawText([...name].slice(0, 90).join(''), { x: M, y: H - M, size: 10, font: bold, color: ink });
    else draw(pg, [...name].slice(0, 90).join(''), M, H - M, 10);
    lines.slice(p * per, (p + 1) * per).forEach((l, i) => l && draw(pg, l, M, H - M - 24 - i * lh, size));
    pg.drawText(`${p + 1} / ${pages}`, { x: W - M - 40, y: M / 2, size: 8, font: bold, color: rgb(0.36, 0.38, 0.44) });
  }
  await draw.done?.();
  d.setTitle(name);
  return d.save();
}

type Writer = ((pg: PDFPage, s: string, x: number, y: number, size: number) => void) & { done?: () => Promise<void> };

async function standardWriter(d: PDFDocument): Promise<Writer> {
  const font = await d.embedFont(StandardFonts.Courier);
  return (pg, s, x, y, size) => pg.drawText(s, { x, y, size, font, color: rgb(0.09, 0.09, 0.11) });
}

/** Draws each line shaped by HarfBuzz: each part in the first of the app's fonts (then the PC's) that has its letters,
 *  and right-to-left words with the numbers and Latin words among them in the order they are read. */
async function shapedWriter(d: PDFDocument): Promise<Writer> {
  const plain = await standardWriter(d);
  const { shapeLine, noteMissing } = await import('../text/line');
  const { EmbeddedFont, gidHex, withSpans } = await import('../text/embed');
  const L = await import('pdf-lib');
  // one embedded font per face, created once even when many lines ask for it at the same moment
  const byKey = new Map<string, Promise<EF>>();
  const embed = (f: { key: string; bytes: Uint8Array }) => { if (!byKey.has(f.key)) byKey.set(f.key, EmbeddedFont.create(d, f.bytes)); return byKey.get(f.key)!; };
  const names = new WeakMap<object, Map<EF, PDFName>>();
  const queue: Promise<void>[] = [];
  // loading a font is async and drawing is not: each line's drawing waits for its fonts, and done() waits for all
  const w: Writer = (pg, s, x, y, size) => {
    queue.push(shapeLine(s, 'Noto Sans Mono', false, false, embed).then(line => {
      // no font could be loaded: the standard one, with "?" for what it lacks, rather than losing the line
      if (!line.pieces.length) { plain(pg, s.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?'), x, y, size); return; }
      noteMissing(line.missing);
      let m = names.get(pg.node); if (!m) names.set(pg.node, (m = new Map()));
      const ops: PDFOperator[] = [L.pushGraphicsState(), L.setFillingRgbColor(0.09, 0.09, 0.11), L.beginText()];
      for (const p of line.pieces) {
        if (!m.has(p.ef)) m.set(p.ef, pg.node.newFontDictionary(`PbT${m.size}`, p.ef.ref));
        const sh = p.sh, k = size / p.ef.upem;
        ops.push(L.setFontAndSize(m.get(p.ef)!, size));
        let pen = 0;
        // Arabic and Indic glyphs that are not their letters one by one carry the letters as ActualText
        ops.push(...withSpans(p.ef, sh, i => { const o = [L.setTextMatrix(1, 0, 0, 1, x + p.x * size + (pen + sh.dx[i]) * k, y + sh.dy[i] * k), L.showText(gidHex([sh.gids[i]]))]; pen += sh.adv[i]; return o; }));
      }
      ops.push(L.endText(), L.popGraphicsState());
      pg.pushOperators(...ops);
    }));
  };
  w.done = async () => { await Promise.all(queue); for (const ef of byKey.values()) await (await ef).finalize(); };
  return w;
}
