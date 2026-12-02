// Accessibility check: what a screen reader and other assistive tools need from a PDF, read from the file's
// structure. It cannot judge everything (whether alt text is good, whether the reading order makes sense), and says so.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFHexString, PDFBool, PDFStream, type PDFObject } from 'pdf-lib';

export type A11yLevel = 'ok' | 'warn' | 'fail' | 'manual';
export interface A11yItem { check: string; level: A11yLevel; found: string; fix: string }

const str = (o: PDFObject | undefined) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '');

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
    ? { check: 'Tagged structure', level: 'manual', found: 'The file is tagged. Whether the tags are right (headings, lists, tables, reading order) is not checked.', fix: 'Look through the tags, or read it with a screen reader (Narrator on Windows).' }
    : { check: 'Tagged structure', level: 'fail', found: 'The file is not tagged, so screen readers guess the order and meaning of the content.', fix: 'Make it again from the original (Word: Save as PDF with "Document structure tags" on). PDFBrick cannot add tags yet.' });

  // language
  const lang = str(get(cat, 'Lang'));
  out.push(lang ? { check: 'Language', level: 'ok', found: `Set to ${lang}.`, fix: '' } : { check: 'Language', level: 'fail', found: 'No document language, so a screen reader may read it with the wrong voice.', fix: 'Set the language where the file was made, then make the PDF again.' });

  // title, shown instead of the file name
  const title = doc.getTitle() ?? '', vp = get(cat, 'ViewerPreferences'), shows = vp instanceof PDFDict && get(vp, 'DisplayDocTitle') === PDFBool.True;
  out.push(!title ? { check: 'Title', level: 'fail', found: 'No title.', fix: 'Add one with Tools, Document properties.' }
    : shows ? { check: 'Title', level: 'ok', found: `"${title}", shown in the window title.`, fix: '' }
    : { check: 'Title', level: 'warn', found: `"${title}", but viewers show the file name instead.`, fix: 'Turn on "show the title" where the file was made (DisplayDocTitle).' });

  // text: scanned pages have none until OCR
  const empty = pageText.map((n, i) => (n < 3 ? i + 1 : 0)).filter(Boolean);
  out.push(!empty.length ? { check: 'Real text', level: 'ok', found: 'Every page has text that can be read aloud.', fix: '' }
    : { check: 'Real text', level: 'manual', found: `${empty.length === pageText.length ? 'No page has' : `Page${empty.length > 1 ? 's' : ''} ${short(empty)} ${empty.length > 1 ? 'have' : 'has'}`} no text, or only a character or two (a page number). That is fine for a blank page or a picture, but text shown as a picture cannot be read aloud.`, fix: 'If a page shows text, run Make searchable (OCR). Give pictures alternate text where the file was made.' });

  // pictures: alternate text on Figure tags
  if (tagged) {
    let figures = 0, withAlt = 0;
    walk(tree!, ctx, d => { if (get(d, 'S')?.toString() === '/Figure') { figures++; if (str(get(d, 'Alt')) || str(get(d, 'ActualText'))) withAlt++; } });
    out.push(!figures ? { check: 'Pictures', level: 'ok', found: 'No pictures are tagged as figures.', fix: '' }
      : withAlt === figures ? { check: 'Pictures', level: 'manual', found: `All ${figures} pictures have alternate text.`, fix: 'Read it: alternate text should say what the picture shows or means.' }
      : { check: 'Pictures', level: 'fail', found: `${figures - withAlt} of ${figures} pictures have no alternate text.`, fix: 'Add alt text where the file was made, then make the PDF again.' });
  }

  // form fields: a name a screen reader can say
  const fields = doc.getForm().getFields();
  if (fields.length) {
    const unnamed = fields.filter(f => !str(f.acroField.dict.lookup(PDFName.of('TU')))).length;
    out.push(!unnamed ? { check: 'Form fields', level: 'ok', found: `All ${fields.length} fields have a description.`, fix: '' }
      : { check: 'Form fields', level: 'warn', found: `${unnamed} of ${fields.length} fields have no description (tooltip), so only their internal name is read.`, fix: 'Give each field a tooltip where the form was made.' });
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
    out.push(!wrong ? { check: 'Tab order', level: 'ok', found: 'Links and fields are reached in reading order.', fix: '' }
      : { check: 'Tab order', level: 'warn', found: `On ${wrong} page${wrong > 1 ? 's' : ''}, the Tab key may jump around links and fields.`, fix: 'Set tab order to "use document structure" where the file was made.' });
  }

  // fonts: embedded so the text maps to real characters
  // the fonts the pages use (not every font left in the file), each counted once; Type 3 fonts are drawn by the file
  // itself, and a font with no descriptor at all is not embedded
  let unembedded = 0;
  const seenFonts = new Set<PDFDict>(), seenRes = new Set<PDFDict>();
  // the page's own fonts and those of the form XObjects it draws (n-up pages, stamps and many converters put a page's
  // words in one), each set of resources looked at once
  const fontSets = (res: unknown, depth: number): PDFDict[] => {
    if (!(res instanceof PDFDict) || seenRes.has(res) || depth > 8) return [];
    seenRes.add(res);
    const out: PDFDict[] = [], fonts = res.lookup(PDFName.of('Font')), xos = res.lookup(PDFName.of('XObject'));
    if (fonts instanceof PDFDict) out.push(fonts);
    if (xos instanceof PDFDict) for (const k of xos.keys()) {
      const xo = xos.lookup(k);
      if (xo instanceof PDFStream && xo.dict.get(PDFName.of('Subtype'))?.toString() === '/Form') out.push(...fontSets(xo.dict.lookup(PDFName.of('Resources')), depth + 1));
    }
    return out;
  };
  for (const p of pages) for (const fonts of fontSets(p.node.Resources(), 0)) {
    for (const key of fonts.keys()) {
      const f = fonts.lookup(key);
      if (!(f instanceof PDFDict) || seenFonts.has(f)) continue;
      seenFonts.add(f);
      if (f.get(PDFName.of('Subtype'))?.toString() === '/Type3') continue;
      const desc0 = f.lookup(PDFName.of('DescendantFonts'));
      const base = desc0 instanceof PDFArray ? desc0.lookup(0) : f;
      const fd = base instanceof PDFDict ? base.lookup(PDFName.of('FontDescriptor')) : undefined;
      if (!(fd instanceof PDFDict) || (!fd.get(PDFName.of('FontFile')) && !fd.get(PDFName.of('FontFile2')) && !fd.get(PDFName.of('FontFile3')))) unembedded++;
    }
  }
  out.push(!unembedded ? { check: 'Fonts', level: 'ok', found: 'Fonts are embedded.', fix: '' } : { check: 'Fonts', level: 'warn', found: `${unembedded} font${unembedded > 1 ? 's are' : ' is'} not embedded; text may not show or read the same everywhere.`, fix: 'Save the PDF again from the program that made it with fonts embedded (in Word: Save as PDF with "ISO 19005 (PDF/A)" ticked), or print it to PDF.' });

  // what only a person can judge
  out.push({ check: 'Reading order and meaning', level: 'manual', found: 'Not checked automatically.', fix: 'Read it with a screen reader (Narrator on Windows), or check headings and order in the tags.' });
  out.push({ check: 'Colour and contrast', level: 'manual', found: 'Not checked automatically.', fix: 'Make sure nothing is said by colour alone and text stands out from its background.' });
  return out;
}

function walk(d: PDFDict, ctx: PDFDocument['context'], fn: (d: PDFDict) => void, depth = 0) {
  if (depth > 60) return;
  fn(d);
  const k = d.lookup(PDFName.of('K'));
  const list = k instanceof PDFArray ? k.asArray().map(x => ctx.lookup(x)) : [k];
  for (const c of list) if (c instanceof PDFDict) walk(c, ctx, fn, depth + 1);
}

const short = (p: number[]) => (p.length > 8 ? `${p.slice(0, 8).join(', ')} and ${p.length - 8} more` : p.join(', '));
