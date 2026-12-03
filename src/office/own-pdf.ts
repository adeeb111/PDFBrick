// Office files to PDF with PDFBrick's own editors, for a PC without Microsoft Office or LibreOffice (and for the web
// and phone apps, which never use them): Word through Write, PowerPoint through Slides, Excel and CSV through Sheets'
// print layout. Office stays the first choice where it is installed, since it lays out its own files exactly; the
// message says which made the PDF.
import { PDFDocument } from 'pdf-lib';
import { t } from '../i18n/i18n';

/** The kinds PDFBrick can turn into a PDF itself. */
export const OWN = /\.(docx|pptx|xlsx|xlsm|csv|tsv)$/i;
export type Engine = 'office' | 'pdfbrick';

/** A Word, PowerPoint or Excel file (or CSV) as a PDF, made by PDFBrick. */
export async function ownPdf(name: string, bytes: Uint8Array): Promise<Uint8Array> {
  if (/\.docx$/i.test(name)) {
    const { docxToHtml } = await import('./docx-io');
    const { wordPages, layOut } = await import('./newfile');
    const d = docxToHtml(bytes);
    const w = await wordPages(d.html, d.page);
    return layOut(new Map([[0, w.page]]), w.pdf);
  }
  if (/\.pptx$/i.test(name)) {
    const { pptxToSlides, picturesToPng } = await import('./pptx-io');
    const { layOut } = await import('./newfile');
    const p = pptxToSlides(bytes);
    if (!p.slides.length) throw new Error(p.missing ? t('none of its slides could be read (the file is damaged)') : t('there are no slides in it (the file may be damaged)'));
    await picturesToPng(p.slides, p.turns, p.crops);
    const doc = await PDFDocument.create();
    p.slides.forEach(() => doc.addPage([p.size.w, p.size.h]));
    return layOut(new Map(p.slides.map((s, i) => [i, s])), await doc.save());
  }
  if (/\.(xlsx|xlsm|csv|tsv)$/i.test(name)) return (await import('./sheet')).spreadsheetToPdf({ name, bytes });
  throw new Error(t('PDFBrick cannot lay out this kind of file itself; Microsoft Office or LibreOffice is needed'));
}

/** Office or LibreOffice on the PC first (desktop app); PDFBrick itself when neither is there, in the web and phone
 *  apps, and for the kinds it reads anyway when Office fails. */
export async function toPdf(name: string, bytes: Uint8Array): Promise<{ bytes: Uint8Array; engine: Engine }> {
  const desktop = '__TAURI_INTERNALS__' in window;
  if (desktop) {
    try { return { bytes: await (await import('../tools/convert/office-to-pdf')).convertWithOffice(name, bytes), engine: 'office' }; }
    catch (e) { if (!OWN.test(name)) throw e; }
  } else if (!OWN.test(name)) throw new Error(t('{name} needs the PDFBrick desktop app with Microsoft Office or LibreOffice on the PC: PDFBrick lays out .docx, .pptx, .xlsx and .csv itself, but not this kind.', { name }));
  return { bytes: await ownPdf(name, bytes), engine: 'pdfbrick' };
}

/** Said after a file was made by PDFBrick rather than Office. */
export const ownNote = (name: string) => t('{name} was laid out by PDFBrick itself, so it can look a little different from Office.', { name });
