// What a PDF has beside the words on its pages: notes, ticks, signatures, hidden layers, and what is said when it is not read.
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFOperator, PDFOperatorNames, PDFString, StandardFonts, type PDFPage } from 'pdf-lib';
import { pdfLines, pdfText } from '../kit/src/pdf';
import { makeKit } from '../kit/src/client';
import { commentsDiffer } from '../src/inspect/beside';

const N = PDFName.of;
async function made(f: (d: PDFDocument, p: PDFPage) => void | Promise<void>, own?: boolean) { const d = await PDFDocument.create(), p = d.addPage([400, 400]); p.setFont(await d.embedFont(StandardFonts.Helvetica)); await f(d, p); return d.save({ updateFieldAppearances: !own, useObjectStreams: false }); }
const note = (d: PDFDocument, p: PDFPage, o: Record<string, unknown>) => p.node.addAnnot(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [20, 20, 120, 60], ...o } as never)));
/** A drawing of a note in a box: these words, or an empty frame. */
const drawing = (d: PDFDocument, p: PDFPage, words?: string) => { const F = p.node.Resources()!.lookup(N('Font')); return d.context.obj({ N: d.context.register(d.context.stream(words ? `BT /${(F as never as { keys(): PDFName[] }).keys()[0].toString().slice(1)} 10 Tf 5 5 Td (${words}) Tj ET` : '0 0 90 30 re S', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 100, 40], Resources: { Font: F as never } })) }); };
const at = (r: Awaited<ReturnType<typeof pdfText>>, where: string) => r.parts.find(p => p.where === where)?.text;

describe('beside the words of a PDF', () => {
  it('an answer after thousands of notes is read; more notes than are looked at are said', async () => {
    const r = await pdfText(await made((d, p) => { for (let i = 0; i < 5100; i++) note(d, p, { Contents: PDFString.of(`Note${i}.`) }); const f = d.getForm().createTextField('late'); f.setText('LateAnswer'); f.addToPage(p, { x: 80, y: 300, width: 200, height: 22 }); }));
    expect(at(r, 'Page 1')).toBe('LateAnswer'); expect(at(r, 'Page 1, comments')).toContain('Note5099.'); expect(r.notes).toEqual([]);
  }, 60_000);
  it('a note says who wrote it; a box or a stamp whose drawing leaves out its words has them as a comment, once', async () => {
    const r = await pdfText(await made((d, p) => {
      p.drawText('Body', { x: 20, y: 380, size: 12 });
      note(d, p, { Contents: PDFString.of('Please check'), T: PDFString.of('Ann') });
      note(d, p, { Subtype: 'FreeText', Rect: [20, 100, 120, 140], Contents: PDFString.of('Box words'), AP: drawing(d, p) });
      note(d, p, { Subtype: 'FreeText', Rect: [20, 200, 120, 240], Contents: PDFString.of('Shown words'), AP: drawing(d, p, 'Shown words') });
    }));
    expect(at(r, 'Page 1')).toBe('Body\nShown words'); expect(at(r, 'Page 1, comments')).toBe('Ann: Please check\nBox words');
  });
  it('a box ticked, a button chosen and a line chosen in a list come with their question', async () => {
    const b = await made((d, p) => {
      const form = d.getForm(), box = form.createCheckBox('agree'); box.addToPage(p, { x: 20, y: 300, width: 12, height: 12 }); box.check(); box.acroField.dict.set(N('TU'), PDFString.of('I agree to the terms:'));
      form.createCheckBox('no').addToPage(p, { x: 20, y: 280, width: 12, height: 12 });
      const pick = form.createRadioGroup('colour'); for (const [i, c] of ['Red', 'Blue'].entries()) pick.addOptionToPage(c, p, { x: 20 + 40 * i, y: 260, width: 12, height: 12 }); pick.select('Blue');
      const list = form.createOptionList('towns'); list.setOptions(['Alpha', 'Beta', 'Gamma']); list.enableMultiselect(); list.select(['Alpha', 'Beta']); list.addToPage(p, { x: 20, y: 100, width: 100, height: 80 });
    }), r = await pdfText(b);
    expect(at(r, 'Page 1, form')!.split('\n').map(l => l.replace('(0)', '').trim())).toEqual(expect.arrayContaining(['towns: Alpha, Beta', expect.stringMatching(/^I agree to the terms: ticked/)])); expect(at(r, 'Page 1, form')).toMatch(/^colour: /m); expect(at(r, 'Page 1, form')).not.toContain('no:');
    expect((await pdfLines({ bytes: b })).pages[0].form).toHaveLength(3);
  });
  it('a signature, a form with a second copy of its answers and a file put in are said', async () => {
    const r = await pdfText(await made(async (d, p) => {
      p.drawText('Contract', { x: 20, y: 380, size: 12 }); await d.attach(new Uint8Array([1, 2, 3]), 'secret.txt');
      const sig = d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('s1'), Rect: [0, 0, 0, 0], V: d.context.obj({ Type: 'Sig', SubFilter: 'adbe.pkcs7.detached', Name: PDFString.of('Synthetic Signer'), Reason: PDFString.of('Approved by the board'), M: PDFString.of("D:20260704120000+00'00'"), ByteRange: [0, 1, 2, 3], Contents: PDFString.of('x') }) } as never));
      const none = d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('s2'), Rect: [0, 0, 0, 0] })); p.node.addAnnot(sig); p.node.addAnnot(none);
      d.catalog.set(N('AcroForm'), d.context.obj({ Fields: [sig, none], XFA: d.context.register(d.context.stream('<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"><xfa:datasets xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/"/></xdp:xdp>')) }));
    }, true));
    expect(at(r, 'Page 1')).toBe('Contract');
    expect(r.notes).toEqual(['It has a digital signature (on 2026-07-04, reason: Approved by the board): who signed, and whether that still holds, is not read.', 'It is a form with a second copy of its answers inside (XFA): only what its pages show is read.', 'Files and objects put into it are not read.']);
  });
  it('words that do not show, not shown notes and layers turned off, are left out and said', async () => {
    const r = await pdfText(await made((d, p) => {
      p.drawText('Seen', { x: 20, y: 380, size: 12 });
      const layer = (name: string) => d.context.register(d.context.obj({ Type: 'OCG', Name: PDFString.of(name) })), off = layer('Draft'), on = layer('Final');
      d.catalog.set(N('OCProperties'), d.context.obj({ OCGs: [off, on], D: { OFF: [off], Order: [] } })); p.node.Resources()!.set(N('Properties'), d.context.obj({ L0: off, L1: on }));
      for (const [l, words, y] of [['L0', 'HiddenLayerWords', 300], ['L1', 'ShownLayerWords', 280]] as const) { p.pushOperators(PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [N('OC'), N(l)] as never)); p.drawText(words, { x: 20, y, size: 12 }); p.pushOperators(PDFOperator.of(PDFOperatorNames.EndMarkedContent)); }
      note(d, p, { Subtype: 'FreeText', F: 32, Rect: [20, 200, 120, 240], Contents: PDFString.of('No view'), AP: drawing(d, p, 'No view') });
      note(d, p, { Subtype: 'FreeText', F: 4, Rect: [20, 100, 120, 140], Contents: PDFString.of('In view'), AP: drawing(d, p, 'In view') });
    }));
    expect(at(r, 'Page 1')).toBe('Seen\nShownLayerWords\nIn view'); expect(r.parts).toHaveLength(1); expect(r.notes).toEqual(['Page 1 has words that do not show, which are not read.']);
  });
  it('a text longer than is read is said', async () => {
    const long = (n: number) => made((_, p) => p.drawText('A'.repeat(n) + 'TAIL', { x: 1, y: 100, size: 0.01 }));
    const r = await pdfText(await long(40_000)); expect(r.parts[0].text).not.toContain('TAIL'); expect(r.notes).toEqual(['Page 1 has a very long text: only its first part was read.']);
    const s = await pdfText(await long(5000)); expect(s.parts[0].text).toContain('TAIL'); expect(s.notes).toEqual([]);
  });
  it('a program that indexes gets the notes, the empty pages and what was left out too', async () => {
    const r = await pdfLines({ bytes: await made((d, p) => { p.drawText('Body', { x: 20, y: 380, size: 12 }); note(d, p, { Contents: PDFString.of('SECRETNOTE') }); d.addPage(); }) });
    expect(r).toEqual({ pages: [{ page: 1, lines: ['Body'], comments: ['SECRETNOTE'] }, { page: 2, lines: [] }], total: 2, empty: [2] });
  });
  it('two files alike but for a comment are told apart', async () => {
    const f = (c: string) => made((d, p) => { p.drawText('Body', { x: 20, y: 380, size: 12 }); note(d, p, { Contents: PDFString.of(c) }); }), a = await f('Agreed'), b = await f('Not agreed'), kit = makeKit();
    expect(await commentsDiffer(kit, a, b, [{ a: 0, b: 0 }])).toEqual([1]); expect(await commentsDiffer(kit, a, await f('Agreed'), [{ a: 0, b: 0 }])).toEqual([]);
  });
});
