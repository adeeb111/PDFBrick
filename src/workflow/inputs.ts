// Workflow Studio takes any file in: each one becomes a PDF first, then the steps run on it. Pictures become pages,
// workbooks and CSV become printed sheets, Word and PowerPoint go through Office or LibreOffice on the PC (desktop
// app), and plain text (configs, logs, notes) becomes monospaced pages. Anything else is named in the log and skipped.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const PICTURE = /\.(png|jpe?g|webp|gif|bmp)$/i, SHEET = /\.(xlsx|xlsm|csv|tsv)$/i, OFFICE = /\.(docx?|pptx?|ppsx?|odt|odp|ods|rtf|xls)$/i;
const TEXT = /\.(txt|log|cfg|conf|ini|md|markdown|json|xml|yaml|yml|csv|cli|text)$/i;

export async function asPdf(f: { name: string; bytes: Uint8Array }): Promise<{ name: string; bytes: Uint8Array } | string> {
  const pdfName = f.name.replace(/\.[^.]+$/, '') + '.pdf';
  if (/\.pdf$/i.test(f.name) || (f.bytes[0] === 0x25 && f.bytes[1] === 0x50 && f.bytes[2] === 0x44 && f.bytes[3] === 0x46)) return f;
  try {
    if (PICTURE.test(f.name)) {
      const { toEmbeddable } = await import('../tools/convert/images-to-pdf');
      const e = await toEmbeddable(f.name, f.bytes), d = await PDFDocument.create();
      const img = e.kind === 'png' ? await d.embedPng(e.bytes) : await d.embedJpg(e.bytes);
      const k = Math.min(0.75, 1440 / Math.max(img.width, img.height));
      d.addPage([img.width * k, img.height * k]).drawImage(img, { x: 0, y: 0, width: img.width * k, height: img.height * k });
      return { name: pdfName, bytes: await d.save() };
    }
    if (SHEET.test(f.name)) return { name: pdfName, bytes: await (await import('../office/sheet')).spreadsheetToPdf(f) };
    if (OFFICE.test(f.name)) return { name: pdfName, bytes: await (await import('../tools/convert/office-to-pdf')).convertWithOffice(f.name, f.bytes) };
    if (TEXT.test(f.name) || !f.bytes.subarray(0, 8000).includes(0)) return { name: pdfName, bytes: await textToPdf(f.name, new TextDecoder().decode(f.bytes)) };
  } catch (e) { return `${f.name} could not be made into a PDF: ${(e as Error).message}`; }
  return `${f.name} is not a kind of file a workflow can turn into a PDF. Open it in PDFBrick first, then run the workflow on the open files.`;
}

/** Plain text as A4 pages in a monospaced font, the file name on top, lines wrapped, page numbers at the foot. */
export async function textToPdf(name: string, text: string): Promise<Uint8Array> {
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Courier), bold = await d.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 48, size = 9, lh = size * 1.35, cols = Math.floor((W - 2 * M) / (size * 0.6));
  // the standard font has the Western characters only: anything else is shown as "?" rather than failing the page
  const safe = (s: string) => s.replace(/\t/g, '    ').replace(/[^\x20-\x7E -ÿ]/g, '?');
  const lines = text.replace(/\r\n?/g, '\n').split('\n').flatMap(l => { const s = safe(l); if (!s) return ['']; const out: string[] = []; for (let i = 0; i < s.length; i += cols) out.push(s.slice(i, i + cols)); return out; });
  const per = Math.floor((H - 2 * M - 24) / lh), pages = Math.max(1, Math.ceil(lines.length / per));
  for (let p = 0; p < pages; p++) {
    const pg = d.addPage([W, H]);
    pg.drawText(safe(name).slice(0, 90), { x: M, y: H - M, size: 10, font: bold, color: rgb(0.09, 0.09, 0.11) });
    lines.slice(p * per, (p + 1) * per).forEach((l, i) => pg.drawText(l, { x: M, y: H - M - 24 - i * lh, size, font, color: rgb(0.09, 0.09, 0.11) }));
    pg.drawText(`${p + 1} / ${pages}`, { x: W - M - 40, y: M / 2, size: 8, font, color: rgb(0.36, 0.38, 0.44) });
  }
  d.setTitle(name);
  return d.save();
}
