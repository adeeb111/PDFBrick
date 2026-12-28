import { onLinux } from '../../core/system';
import type { ToolContext } from '../types';
import { cleanForOffice, offlinePackage, sniff, type Left } from './office-clean';
import { t } from '../../i18n/i18n';

const isTauri = () => '__TAURI_INTERNALS__' in window;

/** An older Office file was let through to Office in this session (asked once). */
let oldOk = false;

/** Converts with Microsoft Office or LibreOffice already on the PC (both run offline). */
export async function convertWithOffice(name: string, bytes: Uint8Array, left?: Left): Promise<Uint8Array> {
  if (!isTauri()) throw new Error(t('Office files are converted by the desktop app, using Microsoft Office or LibreOffice on your PC.'));
  /* the file is cleaned by what it is, not by its name, so Office fetches nothing while converting it: a package (any
     part, a package inside it), RTF, a web page, or text Excel reads as a table; one that cannot be checked is not
     converted (round 3, T17 to T35). The old binary formats (.doc, .ppt, .xls) cannot be changed this way: Office and
     LibreOffice are told not to update links or recalculate (src-tauri/src/office.rs) */
  bytes = await cleanForOffice(name, bytes, left);
  /* the old binary formats are what most attacks on Office use, and PDFBrick can only check them for links, not clean
     them; Office itself cannot be shut in a sandbox (its Protected View refuses to export, and Windows starts it for
     PDFBrick, outside the limits PDFBrick sets on LibreOffice): the person is asked first, once a session */
  /* (an AI app cannot answer that for them) */
  if (sniff(bytes) === 'ole' && (window as unknown as { __PDFBRICK_CLI__?: { forAi?: boolean } }).__PDFBRICK_CLI__?.forAi) throw new Error(t('{name} is in an older Office format (.doc, .xls or .ppt), which AI apps may not have opened. Open it in PDFBrick yourself, or save it as .docx, .xlsx or .pptx first.', { name }));
  if (sniff(bytes) === 'ole' && !oldOk) {
    const { ask } = await import('../../app/form');
    if (!await ask(onLinux() ? t('{name} is in an older Office format (.doc, .xls or .ppt), which PDFBrick cannot clean. Converting it opens it in LibreOffice. Convert it only if you trust where it came from.', { name }) : t('{name} is in an older Office format (.doc, .xls or .ppt), which PDFBrick cannot clean. Converting it opens it in Microsoft Office or LibreOffice on this PC, outside PDFBrick\'s protections. Convert it only if you trust where it came from.', { name }), t('Convert'), { cancelFirst: true })) {
      throw new Error(onLinux() ? t('you chose not to open it in LibreOffice') : t('you chose not to open it in Office'));
    }
    oldOk = true;
  }
  const { invoke } = await import('@tauri-apps/api/core');
  // the file goes as a raw body with its name in a header (a list of numbers was slow for a large file)
  try { return new Uint8Array(await invoke<ArrayBuffer>('office_to_pdf', bytes, { headers: { 'x-name': encodeURIComponent(name) } })); }
  catch (e) { throw new Error(onLinux() ? t('{name} was not converted: {why}', { name, why: String(e) }) : t('{name} was not converted: {why}. Microsoft Office or LibreOffice must be installed.', { name, why: String(e) })); }
}

export async function run(ctx: ToolContext, accept = '.doc,.docx,.rtf,.odt,.txt,.ppt,.pptx,.pps,.ppsx,.odp,.xls,.xlsx,.xlsm,.ods,.csv') {
  /* Office or LibreOffice on the PC makes the PDF where it is installed; without them (and in the web and phone apps)
     PDFBrick lays out Word, PowerPoint and Excel files itself (office/own-pdf.ts) */
  const desktop = isTauri();
  // web pages are only made into PDFs by Office (HTML to PDF runs this with its own list)
  if (!desktop && /\.html?\b/.test(accept)) { ctx.toast(t('This one needs the PDFBrick Windows app, which uses Word or LibreOffice on your PC.'), 'bad'); return; }
  const { toPdf } = await import('../../office/own-pdf');
  const files = await ctx.pickFiles(desktop ? accept : '.docx,.pptx,.xlsx,.xlsm,.csv,.tsv', true);
  if (!files.length) return;
  for (const f of files) {
    ctx.toast(t('Converting {name}…', { name: f.name }));
    try {
      const out = await toPdf(f.name, f.bytes);
      await ctx.openAsNew(f.name.replace(/\.[^.]+$/, '.pdf'), out.bytes);
      if (out.note) ctx.toast(out.note, out.warn ? 'bad' : undefined);
    } catch (e) { ctx.toast(t('{name} could not be converted: {reason}', { name: f.name, reason: (e as Error).message }), 'bad'); }
  }
}

/* the clean-up itself (office-clean.ts); these names are kept for the callers and tests that use them */
export { offlineRtf, offlineHtml, offlinePackage, cleanForOffice, cleanXml } from './office-clean';

/** A Word, PowerPoint, Excel or OpenDocument package cleaned (every kind of part, whatever the package is); anything
 *  that is not a package is returned as it was. */
export async function offlineOoxml(bytes: Uint8Array): Promise<Uint8Array> {
  return bytes[0] === 0x50 && bytes[1] === 0x4b ? offlinePackage(bytes) : bytes;
}
export const offlineOdf = offlineOoxml;
