// Office files to PDF with PDFBrick's own editors, for a PC without Microsoft Office or LibreOffice (and for the web
// and phone apps, which never use them): Word through Write, PowerPoint through Slides, Excel and CSV through Sheets'
// print layout. Office stays the first choice where it is installed, since it lays out its own files exactly; the
// message says which made the PDF.
import { onLinux } from '../core/system';
import { PDFDocument } from 'pdf-lib';
import type { ChartsDrawn, ImportedDoc } from './docx-io';
import { t, tn } from '../i18n/i18n';

/** The kinds PDFBrick can turn into a PDF itself. */
export const OWN = /\.(docx|pptx|ppsx|xlsx|xlsm|csv|tsv)$/i;
export type Engine = 'office' | 'pdfbrick';

/** A Word, PowerPoint or Excel file (or CSV) as a PDF, made by PDFBrick, with what it could not put in (`notes`, said
 *  to the person as opening the file says them). */
export async function ownPdf(name: string, bytes: Uint8Array, /** hidden slides too */ hidden = false): Promise<{ bytes: Uint8Array; notes: string[] }> {
  // a file protected with a password is an encrypted container, not a zip: said plainly, never "damaged"
  if (!bytes.length) throw new Error(t('{name} could not be opened: the file is empty.', { name }));
  if (/\.(docx|pptx|ppsx|xlsx|xlsm)$/i.test(name) && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new Error(t('{name} is protected with a password. Open it in Office, remove the password, and convert it again.', { name }));
  await (await import('../formats/open')).checkContents({ name: name.replace(/\.ppsx$/i, '.pptx'), bytes });
  const notes: string[] = []; let lost: string[] = [];
  if (/\.(docx|pptx|ppsx)$/i.test(name)) {
    const { officeLosses } = await import('./losses');
    /* charts and SmartArt are drawn on the slides here (pptx-io), so they are not among what the PDF leaves out */
    lost = officeLosses(name.replace(/\.ppsx$/i, '.pptx'), bytes).filter(l => !/\.(pptx|ppsx)$/i.test(name) || (l !== t('charts') && l !== 'SmartArt'));
  }
  const charts: ChartsDrawn = { svgs: [], simpler: 0, missed: 0 }, pdf = await draw(name, bytes, notes, hidden, charts);
  /* (Word's charts are drawn too: they are left out only when one could not be) */
  if (charts.svgs.length || charts.missed) lost = [...(charts.missed ? [t('charts')] : []), ...lost.filter(l => l !== t('charts'))];
  if (lost.length) notes.unshift((await import('./losses')).pdfLossNote(name, lost));
  if (charts.simpler) notes.push(tn(charts.simpler, '{name}: {n} chart is drawn as a simpler kind.', '{name}: {n} charts are drawn as a simpler kind.', { name }));
  return { bytes: pdf, notes };
}
/** Each of Word's charts as a picture in the place its mark keeps; one that cannot be made is counted as missed. */
async function chartPictures(d: ImportedDoc, charts: ChartsDrawn): Promise<void> {
  if (!charts.svgs.length) return;
  const { chartMark } = await import('./docx-io'), { chartPng } = await import('./chart'), made: string[] = [];
  for (const svg of charts.svgs) made.push(await chartPng(svg, 3).then(p => p.src, () => { charts.missed++; return ''; }));
  made.forEach((src, n) => { d.html = src ? d.html.replaceAll(`src="${chartMark(n)}"`, () => `src="${src}"`) : d.html.replace(new RegExp(`<img[^>]*src="${chartMark(n)}"[^>]*>`, 'g'), ''); });
}
async function draw(name: string, bytes: Uint8Array, notes: string[], hidden: boolean, charts: ChartsDrawn): Promise<Uint8Array> {
  if (/\.docx$/i.test(name)) {
    const { docxToHtml } = await import('./docx-io');
    const { wordPages, layOut, knownPaper } = await import('./newfile');
    await (await import('./shown-pictures')).readyPictures(bytes); const d = docxToHtml(bytes, charts); await chartPictures(d, charts);
    const w = await wordPages(d.html, d.page);
    /* the file's own paper (A5, Legal, a label), when its margins leave room for words; a file whose sections have
       papers of their own is laid out on A4 or Letter, and that is said */
    const m = d.page.margin, s = d.page.sides ?? [m, m, m], room = d.page.w - m - s[1], own = !knownPaper(d.page);
    if (own && !/data-sect=/.test(d.html) && room >= 36 && d.page.h - s[0] - s[2] >= 24) {
      w.page.frames[0].w = room;
      return layOut(new Map([[0, w.page]]), w.pdf, 'flatten', false, { w: d.page.w, h: d.page.h });
    }
    if (own) notes.push(t('{name} is on paper of another size ({w} × {h} mm); this PDF is on {paper}.', { name, w: Math.round(d.page.w / 72 * 25.4), h: Math.round(d.page.h / 72 * 25.4), paper: w.paper === 'letter' ? t('Letter') : 'A4' }));
    return layOut(new Map([[0, w.page]]), w.pdf, 'flatten');
  }
  if (/\.(pptx|ppsx)$/i.test(name)) {
    const { pptxToSlides, picturesToPng } = await import('./pptx-io');
    const { layOut } = await import('./newfile');
    const p = pptxToSlides(bytes);
    if (!p.slides.length) throw new Error(p.missing ? t('none of its slides could be read (the file is damaged)') : t('there are no slides in it (the file may be damaged)'));
    const lostPics = p.unreadable + await picturesToPng(p.slides, p.turns, p.crops);
    if (lostPics) notes.push(tn(lostPics, '{n} picture in a format PDFBrick cannot show (such as TIFF)', '{n} pictures in a format PDFBrick cannot show (such as TIFF)'));
    if (p.unseen) notes.push(tn(p.unseen, '{n} chart or linked picture whose contents are not in the file', '{n} charts or linked pictures whose contents are not in the file'));
    if (p.missing) notes.push(tn(p.missing, '{n} slide is missing from {name} (it may be damaged); the PDF has the rest.', '{n} slides are missing from {name} (it may be damaged); the PDF has the rest.', { name }));
    // hidden slides are left out, as PowerPoint leaves them out of its PDF (unless every slide is hidden)
    const shown = !hidden && p.hiddenAt.length < p.slides.length ? p.slides.filter((_, i) => !p.hiddenAt.includes(i)) : p.slides;
    if (shown.length < p.slides.length) notes.push(tn(p.slides.length - shown.length, '{n} hidden slide was left out, as PowerPoint does.', '{n} hidden slides were left out, as PowerPoint does.'));
    const doc = await PDFDocument.create();
    shown.forEach(() => doc.addPage([p.size.w, p.size.h]));
    /* speaker notes are not printed with the slides (PowerPoint prints them only on notes pages) */
    return layOut(new Map(shown.map((s, i) => [i, { ...s, notes: [] }])), await doc.save(), 'flatten', true);
  }
  if (/\.(xlsx|xlsm)$/i.test(name)) {
    /* charts and pictures print where Excel puts them; a picture that cannot be drawn is said */
    /* (only those pictures are unpacked here: the sheets are read, and the file checked, below) */
    const { safeUnzip } = await import('../formats/zip'), { readyPictures, shownAs } = await import('./shown-pictures'); await readyPictures(bytes);
    const odd = Object.values(safeUnzip(bytes, { want: k => /^xl\/media\/[^/]+$/i.test(k) && !/\.(png|jpe?g)$/i.test(k) })).filter(b => !shownAs(b)).length;
    if (odd) notes.push(tn(odd, '{name}: {n} picture in a format this PDF cannot hold (such as TIFF) is left out.', '{name}: {n} pictures in a format this PDF cannot hold (such as TIFF) are left out.', { name }));
  }
  if (/\.(xlsx|xlsm|csv|tsv)$/i.test(name)) return (await import('./sheet')).spreadsheetToPdf({ name, bytes });
  throw new Error(onLinux() ? t('PDFBrick cannot lay out this kind of file itself; LibreOffice is needed') : t('PDFBrick cannot lay out this kind of file itself; Microsoft Office or LibreOffice is needed'));
}

/** Office or LibreOffice on the PC first (desktop app); PDFBrick itself when neither is there, in the web and phone
 *  apps, and for the kinds it reads anyway when Office fails. `note`: what to say about how it was made. */
export async function toPdf(name: string, bytes: Uint8Array): Promise<{ bytes: Uint8Array; engine: Engine; note?: string; /** the note names something wrong or left out */ warn?: boolean }> {
  const desktop = '__TAURI_INTERNALS__' in window;
  /* (a file of Office 97 to 2003 is read here too, as today's kind) */
  const { isOld, fromOld, leftWords } = await import('./old-office'), old = isOld(name, bytes), takes = old || OWN.test(name);
  let failed = '';
  if (desktop && !noOffice) {
    try {
      const gone: { pictures: number; parts?: number } = { pictures: 0 }, pdf = await (await import('../tools/convert/office-to-pdf')).convertWithOffice(name, bytes, gone);
      const said = !onLinux() ? [] : [
        ...(gone.pictures ? [tn(gone.pictures, '{name}: {n} picture kept outside the file is left out.', '{name}: {n} pictures kept outside the file are left out.', { name })] : []),
        ...(gone.parts ? [tn(gone.parts, '{name}: {n} linked part (a section, a sheet or an object from another file) was not fetched, so it can be missing or out of date.', '{name}: {n} linked parts (sections, sheets or objects from other files) were not fetched, so they can be missing or out of date.', { name })] : [])];
      return said.length ? { bytes: pdf, engine: 'office', warn: true, note: said.join(' ') } : { bytes: pdf, engine: 'office' };
    }
    catch (e) {
      if (!takes) throw e;
      // Office missing is remembered (no more waiting on it this session); Office failing on this file is said
      const msg = String((e as Error)?.message ?? e), word = msg.includes(';') ? msg.slice(0, msg.indexOf(';')) : '';
      // missing: LibreOffice was not found, and Office either is not on a PC that is not Windows or could not even
      // be started (its COM class is not registered); any other Office error is about this file
      if (NOT_FOUND.test(msg) && (!word || /80040154|class not registered|REGDB_E_CLASSNOTREG|COM class factory|cannot create/i.test(word))) noOffice = true; else failed = msg;
    }
  } else if (!desktop && !takes) throw new Error(t('This kind of file needs the PDFBrick desktop app with Microsoft Office or LibreOffice on the PC: PDFBrick lays out .docx, .pptx, .xlsx and .csv itself, but not this kind.'));
  else if (desktop && !takes) throw new Error(onLinux() ? t('{name} was not converted: LibreOffice must be installed.', { name }) : t('{name} was not converted: {why}. Microsoft Office or LibreOffice must be installed.', { name, why: t('neither was found on this PC') }));
  let left: string[] = []; if (old) { const n = await fromOld(name, bytes); bytes = n.bytes; left = n.left; if (left.length) left = [t('Left out of {name}: {what}.', { name, what: leftWords(left) })]; name = n.name; }
  const own = await ownPdf(name, bytes);
  const said = failed ? t('Office could not convert {name} ({why}), so PDFBrick laid it out instead; it can look a little different.', { name, why: failed.replace(/[.\s]+$/, '') }) : ownNote(name);
  return { bytes: own.bytes, engine: 'pdfbrick', note: [said, ...left, ...own.notes].join(' '), warn: !!failed || own.notes.length + left.length > 0 };
}
/* Rust's message when neither Office nor LibreOffice is installed (src-tauri/src/office.rs) */
const NOT_FOUND = /neither Microsoft Office nor LibreOffice was found|LibreOffice was not found on this computer/i;
let noOffice = false;

/** Said after a file was made by PDFBrick rather than Office. */
const ownNote = (name: string) => t('{name} was laid out by PDFBrick itself, so it can look a little different from Office.', { name });
