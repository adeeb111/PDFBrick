// What a merge, an extract or a split cannot take along is said, not dropped in silence (src/core/carry-left.ts).
import { expect, it } from 'vitest';
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';
import { merge } from '../src/core/ops';
import { leftOfPages } from '../src/core/carry-left';

const N = PDFName.of, blank = async () => { const d = await PDFDocument.create(); d.addPage([200, 200]); return d.save(); };
async function form(f: (d: PDFDocument, fields: { push(r: never): void }, acro: { set(k: PDFName, v: never): void }) => void) {
  const d = await PDFDocument.create(), p = d.addPage([200, 200]); d.getForm().createTextField('seen').addToPage(p, { x: 10, y: 10, width: 80, height: 20 });
  const acro = d.catalog.lookup(N('AcroForm')) as PDFDict; f(d, acro.lookup(N('Fields')) as never, acro as never); return d.save({ updateFieldAppearances: false });
}
const add = (d: PDFDocument, o: object) => d.context.register(d.context.obj(o as never)) as never;
const signed = () => form((d, l) => l.push(add(d, { FT: 'Sig', T: PDFString.of('s'), V: { Type: 'Sig', Contents: PDFHexString.of('00') } })));

it('signatures, a second form, answers without a box and what attached files are for are each said by the file they are in', async () => {
  const files = [
    { name: 'signed.pdf', bytes: await signed() },
    { name: 'xfa.pdf', bytes: await form((_d, _l, a) => a.set(N('XFA'), PDFString.of('<x/>') as never)) },
    { name: 'hidden.pdf', bytes: await form((d, l) => l.push(add(d, { FT: 'Tx', T: PDFString.of('h'), V: PDFString.of('secret') }))) },
    { name: 'invoice.pdf', bytes: await (async () => { const d = await PDFDocument.load(await blank()); d.catalog.set(N('AF'), d.context.obj([])); return d.save(); })() },
    { name: 'plain.pdf', bytes: await form(() => {}) },
  ];
  const op = merge(files); await op.run(await blank());
  expect(op.left.map(s => files.findIndex(f => s.includes(f.name)))).toEqual([0, 1, 2, 3]);
  expect(op.left[0]).toMatch(/no longer counts/);
  expect(await leftOfPages(files[0].bytes, 'signed.pdf')).toMatch(/no longer counts/); expect(await leftOfPages(files[2].bytes, 'hidden.pdf')).toBe('');
});
