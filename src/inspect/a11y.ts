// Accessibility check: what a screen reader and other assistive tools need from a PDF, read from the file's
// structure. It cannot judge everything (whether alt text is good, whether the reading order makes sense), and says so.
import { onLinux } from '../core/system';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFHexString, PDFBool, PDFStream, type PDFObject } from 'pdf-lib';
import { hasFontFile } from './font-doctor';
import { t, tn } from '../i18n/i18n';

export type A11yLevel = 'ok' | 'warn' | 'fail' | 'manual';
export interface A11yItem { check: string; level: A11yLevel; found: string; fix: string }

const str = (o: PDFObject | undefined) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText().trim() : '');

/** pageText: how many characters of text each page has (from the renderer), so scanned pages can be found. */
export async function accessibility(bytes: Uint8Array, pageText: number[]): Promise<A11yItem[]> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  const cat = doc.catalog, ctx = doc.context, out: A11yItem[] = [];
  const get = (d: PDFDict, k: string) => d.lookup(PDFName.of(k));

  // tags: the structure a screen reader reads
  const mark = get(cat, 'MarkInfo'), marked = mark instanceof PDFDict && get(mark, 'Marked') === PDFBool.True;
  const tree = get(cat, 'StructTreeRoot') as PDFDict | undefined;
  const tagged = marked && tree instanceof PDFDict;
  out.push(tagged
    ? { check: t('Tagged structure'), level: 'manual', found: t('The file is tagged. Whether the tags are right (headings, lists, tables, reading order) is not checked.'), fix: onLinux() ? t('Look through the tags, or read it with a screen reader (Orca).') : t('Look through the tags, or read it with a screen reader (Narrator on Windows).') }
    : { check: t('Tagged structure'), level: 'fail', found: t('The file is not tagged, so screen readers guess the order and meaning of the content.'), fix: t('Make it again from the original (Word: Save as PDF with "Document structure tags" on). PDFBrick cannot add tags yet.') });

  // language
  const lang = str(get(cat, 'Lang')), isCode = /^[a-z]{2,3}([-_][a-z0-9]{1,8})*$/i.test(lang);
  out.push(lang && !isCode ? { check: t('Language'), level: 'warn', found: t('The language is given as "{lang}", which is not a language code such as en or fr-CA, so a screen reader may read it with the wrong voice.', { lang }), fix: t('Set the language where the file was made, then make the PDF again.') }
    : lang ? { check: t('Language'), level: 'ok', found: t('Set to {lang}.', { lang }), fix: '' } : { check: t('Language'), level: 'fail', found: t('No document language, so a screen reader may read it with the wrong voice.'), fix: t('Set the language where the file was made, then make the PDF again.') });

  // title, shown instead of the file name
  const title = (doc.getTitle() ?? '').trim(), vp = get(cat, 'ViewerPreferences'), shows = vp instanceof PDFDict && get(vp, 'DisplayDocTitle') === PDFBool.True;
  out.push(!title ? { check: t('Title'), level: 'fail', found: t('No title.'), fix: t('Add one with Tools, Document properties.') }
    : shows ? { check: t('Title'), level: 'ok', found: t('"{title}", shown in the window title.', { title }), fix: '' }
    : { check: t('Title'), level: 'warn', found: t('"{title}", but viewers show the file name instead.', { title }), fix: t('Turn on "show the title" where the file was made (DisplayDocTitle).') });

  // text: scanned pages have none until OCR
  const empty = pageText.map((n, i) => (n < 3 ? i + 1 : 0)).filter(Boolean);
  out.push(!empty.length ? { check: t('Real text'), level: 'ok', found: t('Every page has text that can be read aloud.'), fix: '' }
    : { check: t('Real text'), level: 'manual', found: empty.length === pageText.length ? t('No page has text, or only a character or two (a page number). That is fine for a blank page or a picture, but text shown as a picture cannot be read aloud.')
      : tn(empty.length, 'Page {pages} has no text, or only a character or two (a page number). That is fine for a blank page or a picture, but text shown as a picture cannot be read aloud.', 'Pages {pages} have no text, or only a character or two (a page number). That is fine for a blank page or a picture, but text shown as a picture cannot be read aloud.', { pages: short(empty) }), fix: t('If a page shows text, run Make searchable (OCR). Give pictures alternate text where the file was made.') });

  // pictures: alternate text on Figure tags
  if (tagged) {
    let figures = 0, withAlt = 0;
    walk(tree!, ctx, d => { if (get(d, 'S')?.toString() === '/Figure') { figures++; if (str(get(d, 'Alt')) || str(get(d, 'ActualText'))) withAlt++; } });
    /* (whether a picture with no tag says something or is only decoration, a person must judge) */
    out.push(!figures && hasPictures(doc) ? { check: t('Pictures'), level: 'manual', found: t('The pages have pictures, but none is tagged as a figure, so a screen reader says nothing of them. That is fine for decoration only.'), fix: t('If a picture says something, add alt text where the file was made, then make the PDF again.') }
      : !figures ? { check: t('Pictures'), level: 'ok', found: t('No pictures are tagged as figures.'), fix: '' }
      : withAlt === figures ? { check: t('Pictures'), level: 'manual', found: tn(figures, 'All {n} pictures have alternate text.', 'All {n} pictures have alternate text.'), fix: t('Read it: alternate text should say what the picture shows or means.') }
      : { check: t('Pictures'), level: 'fail', found: tn(figures, '{missing} of {n} pictures have no alternate text.', '{missing} of {n} pictures have no alternate text.', { missing: figures - withAlt }), fix: t('Add alt text where the file was made, then make the PDF again.') });
  }

  // form fields: a name a screen reader can say
  const fields = doc.getForm().getFields();
  if (fields.length) {
    const unnamed = fields.filter(f => !str(f.acroField.dict.lookup(PDFName.of('TU')))).length;
    out.push(!unnamed ? { check: t('Form fields'), level: 'ok', found: tn(fields.length, 'All {n} fields have a description.', 'All {n} fields have a description.'), fix: '' }
      : { check: t('Form fields'), level: 'warn', found: tn(fields.length, '{missing} of {n} fields have no description (tooltip), so only their internal name is read.', '{missing} of {n} fields have no description (tooltip), so only their internal name is read.', { missing: unnamed }), fix: t('Give each field a tooltip where the form was made.') });
  }

  // tab order follows the structure on pages with links or fields
  // a page counts when it has at least one link or field; an empty /Annots list has nothing to tab to
  const tabStop = (p: (typeof pages)[number]) => {
    const a = p.node.lookup(PDFName.of('Annots'));
    return a instanceof PDFArray && a.asArray().some(r => { const d = doc.context.lookup(r); const s = d instanceof PDFDict ? d.get(PDFName.of('Subtype'))?.toString() : ''; return s === '/Link' || s === '/Widget'; });
  };
  const pages = doc.getPages(), withAnnots = pages.filter(tabStop);
  if (withAnnots.length) {
    const wrong = withAnnots.filter(p => p.node.lookup(PDFName.of('Tabs'))?.toString() !== '/S').length;
    out.push(!wrong ? { check: t('Tab order'), level: 'ok', found: t('Links and fields are reached in reading order.'), fix: '' }
      : { check: t('Tab order'), level: 'warn', found: tn(wrong, 'On {n} page, the Tab key may jump around links and fields.', 'On {n} pages, the Tab key may jump around links and fields.'), fix: t('Set tab order to "use document structure" where the file was made.') });
  }

  // fonts: embedded so the text maps to real characters
  // the fonts the pages use (not every font left in the file), each counted once; Type 3 fonts are drawn by the file
  // itself, and a font with no descriptor at all is not embedded
  let unembedded = 0;
  const seenFonts = new Set<PDFDict>();
  for (const res of resourcesOf(doc)) {
    const fonts = res.lookup(PDFName.of('Font'));
    if (fonts instanceof PDFDict) for (const key of fonts.keys()) {
      const f = fonts.lookup(key);
      if (!(f instanceof PDFDict) || seenFonts.has(f)) continue;
      seenFonts.add(f);
      if (f.get(PDFName.of('Subtype'))?.toString() === '/Type3') continue;
      const desc0 = f.lookup(PDFName.of('DescendantFonts'));
      const base = desc0 instanceof PDFArray ? desc0.lookup(0) : f;
      const fd = base instanceof PDFDict ? base.lookup(PDFName.of('FontDescriptor')) : undefined;
      if (!hasFontFile(fd)) unembedded++;
    }
  }
  out.push(!unembedded ? { check: t('Fonts'), level: 'ok', found: t('Fonts are embedded.'), fix: '' } : { check: t('Fonts'), level: 'warn', found: tn(unembedded, '{n} font is not embedded; text may not show or read the same everywhere.', '{n} fonts are not embedded; text may not show or read the same everywhere.'), fix: t('Save the PDF again from the program that made it with fonts embedded (in Word: Save as PDF with "ISO 19005 (PDF/A)" ticked), or print it to PDF.') });

  // what only a person can judge
  out.push({ check: t('Reading order and meaning'), level: 'manual', found: t('Not checked automatically.'), fix: onLinux() ? t('Read it with a screen reader (Orca), or check headings and order in the tags.') : t('Read it with a screen reader (Narrator on Windows), or check headings and order in the tags.') });
  out.push({ check: t('Colour and contrast'), level: 'manual', found: t('Not checked automatically.'), fix: t('Make sure nothing is said by colour alone and text stands out from its background.') });
  return out;
}

/* each element once: a damaged or crafted file's tags can point back at themselves (an element listing itself twice
   would otherwise be followed for ever), however deep it is */
function walk(root: PDFDict, ctx: PDFDocument['context'], fn: (d: PDFDict) => void) {
  const seen = new Set<PDFDict>(), todo = [root];
  for (let d = todo.pop(); d; d = todo.pop()) {
    if (seen.has(d)) continue;
    seen.add(d);
    fn(d);
    const k = d.lookup(PDFName.of('K'));
    for (const c of k instanceof PDFArray ? k.asArray().map(x => ctx.lookup(x)) : [k]) if (c instanceof PDFDict) todo.push(c);
  }
}

/** What the pages draw with, each set once: their own resources, those of the reused parts they draw (n-up pages, stamps
 *  and many converters put a page's words in one), however deep, and those of the looks of fields and comments. */
function resourcesOf(doc: PDFDocument): Set<PDFDict> {
  const out = new Set<PDFDict>(), todo: unknown[] = [];
  for (const p of doc.getPages()) {
    todo.push(p.node.Resources());
    const annots = p.node.lookup(PDFName.of('Annots'));
    if (annots instanceof PDFArray) for (const r of annots.asArray()) {
      const a = doc.context.lookup(r), ap = a instanceof PDFDict ? a.lookup(PDFName.of('AP')) : undefined, look = ap instanceof PDFDict ? ap.lookup(PDFName.of('N')) : undefined;
      /* (one look, or one for each state of a box) */
      for (const s of look instanceof PDFDict ? look.values().map(v => doc.context.lookup(v)) : [look]) if (s instanceof PDFStream) todo.push(s.dict.lookup(PDFName.of('Resources')));
    }
  }
  while (todo.length) {
    const res = todo.pop();
    if (!(res instanceof PDFDict) || out.has(res)) continue;
    out.add(res);
    const xos = res.lookup(PDFName.of('XObject'));
    if (xos instanceof PDFDict) for (const k of xos.keys()) { const xo = xos.lookup(k); if (xo instanceof PDFStream && xo.dict.get(PDFName.of('Subtype'))?.toString() === '/Form') todo.push(xo.dict.lookup(PDFName.of('Resources'))); }
  }
  return out;
}
const hasPictures = (doc: PDFDocument) => [...resourcesOf(doc)].some(res => { const xos = res.lookup(PDFName.of('XObject')); return xos instanceof PDFDict && xos.keys().some(k => { const xo = xos.lookup(k); return xo instanceof PDFStream && xo.dict.get(PDFName.of('Subtype'))?.toString() === '/Image'; }); });

const short = (p: number[]) => (p.length > 8 ? t('{pages} and {n} more', { pages: p.slice(0, 8).join(', '), n: p.length - 8 }) : p.join(', '));
