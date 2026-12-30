import type { ToolContext } from '../types';
import { requireDoc, baseName } from '../organize/_shared';
import { PDFDocument, PDFName } from 'pdf-lib';
import { secureClean, otherDetails, CLEAN_DEFAULTS } from '../../secure/clean';
import { investigate } from '../../inspect/detective';
import { t } from '../../i18n/i18n';

/** Whether the properties or the XMP of a file say anything. */
async function namesIn(b: Uint8Array): Promise<boolean> {
  const d = await PDFDocument.load(b, { updateMetadata: false });
  return d.catalog.has(PDFName.of('Metadata')) || [d.getTitle(), d.getAuthor(), d.getSubject(), d.getKeywords(), d.getCreator(), d.getProducer()].some(x => x?.trim());
}

export async function run(ctx: ToolContext) {
  const id = requireDoc(ctx), d = CLEAN_DEFAULTS;
  const v = await ctx.form('Secure Export', [
    { k: 'note', text: 'Makes a clean copy for sharing. The file open here is not changed.' },
    { k: 'check', id: 'metadata', label: 'Remove properties and metadata (author, programs, dates, edit history)', value: d.metadata },
    { k: 'check', id: 'scripts', label: 'Remove JavaScript and actions that open programs or send data', value: d.scripts },
    { k: 'check', id: 'attachments', label: 'Remove attached files, sounds and movies', value: d.attachments },
    { k: 'check', id: 'layers', label: 'Remove hidden layers', value: d.layers },
    { k: 'check', id: 'hiddenText', label: 'Remove invisible text (also removes OCR text from scans)', value: d.hiddenText },
    { k: 'check', id: 'comments', label: 'Remove comments and markups', value: d.comments },
    { k: 'check', id: 'bookmarks', label: 'Remove bookmarks and alternate text (what screen readers read for pictures)', value: !!d.bookmarks },
    { k: 'check', id: 'forms', label: 'Flatten form fields (answers become fixed text)', value: d.forms },
    { k: 'check', id: 'pdfbrick', label: 'Remove PDFBrick editing data (drawings stay, but can no longer be edited)', value: d.pdfbrick },
    { k: 'note', text: 'Earlier versions saved inside the file and unused objects are always removed.' },
  ], 'Make clean copy');
  if (!v) return;
  /* the fields only: the page engine's own flattening draws every comment into the page too (one asked to be removed
     would stay readable for good) and takes the links away */
  let undrawn: string[] = [];
  const flatten = async (b: Uint8Array) => { const r = await (await import('../../core/pages-more')).flattenForms(b); undrawn = r.left; return r.bytes; };
  const { out, removed, left: kept } = await secureClean(ctx.controller.current(id).bytes, v as never, flatten);
  // check the copy like the PDF Detective would
  const left = (await investigate(out, ctx.renderer)).flatMap(s => s.findings.filter(f => f.level !== 'ok').map(f => [t('Still in the copy'), `${s.title}: ${f.title}`]));
  /* (the Detective tells of the author and the programs, but does not call them a finding) */
  if (otherDetails(await PDFDocument.load(out, { updateMetadata: false })).length || await namesIn(out)) left.push([t('Still in the copy'), t('Details about who made it, when or with what')]);
  left.unshift(...kept.map(k => [t('Still in the copy'), k]));
  ctx.download(`${baseName(ctx.docName())}-clean.pdf`, out);
  await ctx.report(t('Secure Export'), ['', t('What')], [...undrawn.map(n => [t('Not in the copy'), t('The answer in {name}: no font here has all its letters, so it could not be drawn on the page.', { name: n })]), ...removed.map(r => [t('Removed'), r]), ...left], kept.length ? t('Something chosen to be removed is still in the copy: PDFBrick could not follow it and left it as it was, so that nothing is damaged.') : left.length ? t('The points marked "Still in the copy" were not chosen, or PDFBrick does not remove them.') : t('The Detective found nothing else to report in the copy.'));
}
