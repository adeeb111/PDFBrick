// Owner decisions of 2026-12-12: Secure Export removing metadata also clears who wrote each kept comment and when; a
// comment flagged hidden counts as hidden content; Redact also reaches an annotation's own name (/NM).
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString } from 'pdf-lib';
import { secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';
import { blankElsewhere, leftElsewhere } from '../src/secure/find-elsewhere';

/** A page with a visible comment (and its pop-up), a hidden one (with its pop-up), a no-view one and a form field. */
async function commented() {
  const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([600, 800]);
  const note = (text: string, f: number) => {
    const a = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 30, 30], F: f, Contents: PDFString.of(text), T: PDFString.of('Jane Roe'), M: PDFString.of('D:20261201120000Z'), CreationDate: PDFString.of('D:20261201110000Z'), NM: PDFString.of(`note-${text}`) }));
    const pop = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Popup', Rect: [40, 40, 200, 120], Parent: a, T: PDFString.of('Jane Roe') }));
    ctx.lookup(a, PDFDict).set(PDFName.of('Popup'), pop);
    return [a, pop];
  };
  const field = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of('author'), Rect: [10, 100, 200, 120] }));
  p.node.set(PDFName.of('Annots'), ctx.obj([...note('Shown', 4), ...note('Secret', 2), ...note('Unviewed', 32), field]));
  doc.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [field] }));
  return doc.save();
}
const annotsOf = async (b: Uint8Array) => {
  const d = await PDFDocument.load(b, { updateMetadata: false });
  const a = d.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray);
  return a.asArray().map((_, i) => a.lookup(i, PDFDict));
};
const str = (d: PDFDict, k: string) => (d.lookup(PDFName.of(k)) as PDFString | undefined)?.decodeText();

describe('Secure Export: comments', () => {
  it('takes hidden and no-view comments with their pop-ups, and the author and dates of the comments it keeps', async () => {
    const { out, removed } = await secureClean(await commented(), { ...CLEAN_DEFAULTS });
    const as = await annotsOf(out);
    const notes = as.filter(a => a.get(PDFName.of('Subtype'))?.toString() === '/Text');
    expect(notes.map(a => str(a, 'Contents'))).toEqual(['Shown']);
    expect(as.filter(a => a.get(PDFName.of('Subtype'))?.toString() === '/Popup')).toHaveLength(1);
    for (const k of ['T', 'M', 'CreationDate']) expect(notes[0].get(PDFName.of(k))).toBeUndefined();
    /* (a form field's /T is its name, not an author) */
    expect(str(as.find(a => a.get(PDFName.of('Subtype'))?.toString() === '/Widget')!, 'T')).toBe('author');
    expect(removed.join(' ')).toMatch(/2 hidden comments/);
    expect(removed.join(' ')).toMatch(/Author and date of 1 comment/);
  });
  it('keeps them as they are when metadata and hidden content are left', async () => {
    const { out } = await secureClean(await commented(), { ...CLEAN_DEFAULTS, metadata: false, hiddenText: false });
    const notes = (await annotsOf(out)).filter(a => a.get(PDFName.of('Subtype'))?.toString() === '/Text');
    expect(notes.map(a => str(a, 'Contents'))).toEqual(['Shown', 'Secret', 'Unviewed']);
    expect(str(notes[0], 'T')).toBe('Jane Roe');
  });
});

describe('Redact: an annotation\'s own name', () => {
  it('blanks the words in /NM of a comment and of a field box, and the check sees nothing left', async () => {
    const doc = await PDFDocument.create(), ctx = doc.context, p = doc.addPage([600, 800]);
    const c = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 30, 30], NM: PDFString.of('review by Jane Roe 3') }));
    const w = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of('f1'), Rect: [10, 100, 200, 120], NM: PDFString.of('jane roe box') }));
    p.node.set(PDFName.of('Annots'), ctx.obj([c, w]));
    expect(leftElsewhere(doc, ['Jane Roe'])).toBe(true);
    expect(blankElsewhere(doc, ['Jane Roe'])).toBeGreaterThan(0);
    expect(leftElsewhere(doc, ['Jane Roe'])).toBe(false);
    for (const r of [c, w]) expect(str(ctx.lookup(r, PDFDict), 'NM')).not.toMatch(/jane roe/i);
  });
});
