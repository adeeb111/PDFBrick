// Workflow Studio takes any file in: each one becomes a PDF first, then the steps run on it. Pictures become pages,
// workbooks and CSV become printed sheets, Word and PowerPoint go through Office or LibreOffice on the PC (desktop
// app), and plain text (configs, logs, notes) becomes monospaced pages. Anything else is named in the log and skipped.
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFName, type PDFOperator } from 'pdf-lib';
import type { EmbeddedFont as EF } from '../text/embed';

const PICTURE = /\.(png|jpe?g|webp|gif|bmp)$/i, SHEET = /\.(xlsx|xlsm|csv|tsv)$/i, OFFICE = /\.(docx?|pptx?|ppsx?|odt|odp|ods|rtf|xls)$/i;
const TEXT = /\.(txt|log|cfg|conf|ini|md|markdown|json|xml|yaml|yml|csv|cli|text)$/i;

export async function asPdf(f: { name: string; bytes: Uint8Array }): Promise<{ name: string; bytes: Uint8Array } | string> {
  const pdfName = f.name.replace(/\.[^.]+$/, '') + '.pdf';
  if (/\.pdf$/i.test(f.name) || (f.bytes[0] === 0x25 && f.bytes[1] === 0x50 && f.bytes[2] === 0x44 && f.bytes[3] === 0x46)) return f;
  try {
    if (PICTURE.test(f.name)) {
      const { toEmbeddable, shownSize, drawPicture } = await import('../tools/convert/images-to-pdf');
      const e = await toEmbeddable(f.name, f.bytes), d = await PDFDocument.create();
      const img = e.kind === 'png' ? await d.embedPng(e.bytes) : await d.embedJpg(e.bytes);
      // upright as the photo's EXIF orientation says
      const [iw, ih] = shownSize(img, e.orient), k = Math.min(0.75, 1440 / Math.max(iw, ih));
      drawPicture(d.addPage([iw * k, ih * k]), img, 0, 0, iw * k, ih * k, e.orient);
      return { name: pdfName, bytes: await d.save() };
    }
    if (SHEET.test(f.name)) return { name: pdfName, bytes: await (await import('../office/sheet')).spreadsheetToPdf(f) };
    if (OFFICE.test(f.name)) return { name: pdfName, bytes: await (await import('../tools/convert/office-to-pdf')).convertWithOffice(f.name, f.bytes) };
    // text by its name first, then by what it is: UTF-16 (with its byte-order mark) or the whole file valid UTF-8 with
    // no control bytes; anything else is not turned into a page of garbled characters
    const text = asText(f.bytes, TEXT.test(f.name));
    if (text !== null) return { name: pdfName, bytes: await textToPdf(f.name, text) };
  } catch (e) { return `${f.name} could not be made into a PDF: ${(e as Error).message}`; }
  return `${f.name} is not a kind of file a workflow can turn into a PDF. Open it in PDFBrick first, then run the workflow on the open files.`;
}

/** The bytes as text, or null when they are not text. `named`: the file's name says text, so any bytes are decoded. */
export function asText(b: Uint8Array, named: boolean): string | null {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  if (named) return new TextDecoder().decode(b);
  if (b.includes(0)) return null;
  let t: string;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return null; }
  // control characters other than tab, line ends and form feed mean a binary file
  const ctl = (t.match(/[\x01-\x08\x0e-\x1f\x7f]/g) ?? []).length;
  return ctl > t.length / 1000 + 2 ? null : t;
}

/** Plain text as A4 pages in a monospaced font, the file name on top, lines wrapped, page numbers at the foot. Text in
 *  any language keeps its characters: when it has more than the standard fonts carry, the app's own fonts (Noto,
 *  with Bengali, Arabic and Devanagari) are embedded and the text is shaped, as Write does. */
export async function textToPdf(name: string, text: string): Promise<Uint8Array> {
  const western = (s: string) => !/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/.test(s);
  const d = await PDFDocument.create(), bold = await d.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 48, size = 9, lh = size * 1.35, cols = Math.floor((W - 2 * M) / (size * 0.6));
  const wrap = (l: string) => { const s = [...l.replace(/\t/g, '    ')]; if (!s.length) return ['']; const out: string[] = []; for (let i = 0; i < s.length; i += cols) out.push(s.slice(i, i + cols).join('')); return out; };
  const lines = text.replace(/\r\n?/g, '\n').split('\n').flatMap(wrap);
  const per = Math.floor((H - 2 * M - 24) / lh), pages = Math.max(1, Math.ceil(lines.length / per));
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

/** Draws each line with the first of the app's fonts that has all its characters, shaped by HarfBuzz. */
async function shapedWriter(d: PDFDocument): Promise<Writer> {
  const plain = await standardWriter(d);
  const { faceFor } = await import('../text/fonts');
  const { EmbeddedFont, gidHex } = await import('../text/embed');
  const L = await import('pdf-lib');
  // one embedded font per face, created once even when many lines ask for it at the same moment
  const byKey = new Map<string, Promise<EF>>();
  const pick = async (s: string) => {
    const f = await faceFor(s, 'Noto Sans Mono', false, false);
    if (!f) return null;
    if (!byKey.has(f.key)) byKey.set(f.key, EmbeddedFont.create(d, f.bytes));
    return byKey.get(f.key)!;
  };
  // loading a font is async and drawing is not: each line's drawing waits for its font, and done() waits for all
  const ready = new Map<string, Promise<EF | null>>();
  const fontFor = (s: string) => { if (!ready.has(s)) ready.set(s, pick(s)); return ready.get(s)!; };
  const names = new WeakMap<object, Map<EF, PDFName>>();
  const queue: Promise<void>[] = [];
  const w: Writer = (pg, s, x, y, size) => {
    queue.push(fontFor(s).then(ef => {
      // no font could be loaded: the standard one, with "?" for what it lacks, rather than losing the line
      if (!ef) { plain(pg, s.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?'), x, y, size); return; }
      let m = names.get(pg.node); if (!m) names.set(pg.node, (m = new Map()));
      if (!m.has(ef)) m.set(ef, pg.node.newFontDictionary(`PbT${m.size}`, ef.ref));
      const sh = ef.shape(s), k = size / ef.upem, ops: PDFOperator[] = [L.pushGraphicsState(), L.setFillingRgbColor(0.09, 0.09, 0.11), L.beginText(), L.setFontAndSize(m.get(ef)!, size)];
      let pen = 0;
      sh.gids.forEach((g, i) => { ops.push(L.setTextMatrix(1, 0, 0, 1, x + (pen + sh.dx[i]) * k, y + sh.dy[i] * k), L.showText(gidHex([g]))); pen += sh.adv[i]; });
      ops.push(L.endText(), L.popGraphicsState());
      pg.pushOperators(...ops);
    }));
  };
  w.done = async () => { await Promise.all(queue); for (const ef of byKey.values()) await (await ef).finalize(); };
  return w;
}
