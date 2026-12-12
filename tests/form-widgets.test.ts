// Form Studio sees every box of a field: a field shown on several pages (or a radio group's buttons) lists each box,
// and moving one moves that box only, on its own page (H3-14; it once showed and moved the first box only).
import { it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { fieldsOf, applyEdits, load } from '../src/forms/model';

async function twoPageForm() {
  const d = await PDFDocument.create(), form = d.getForm();
  const p1 = d.addPage([612, 792]), p2 = d.addPage([612, 792]);
  const name = form.createTextField('Name');
  name.addToPage(p1, { x: 50, y: 700, width: 120, height: 20, borderWidth: 0 });
  name.addToPage(p2, { x: 300, y: 100, width: 150, height: 24, borderWidth: 0 });
  form.createTextField('Alone').addToPage(p1, { x: 50, y: 600, width: 100, height: 20, borderWidth: 0 });
  return d.save();
}

it('lists each box of a field shown on two pages', async () => {
  const f = fieldsOf(await load(await twoPageForm()));
  const name = f.find(x => x.name === 'Name')!;
  expect(name).toMatchObject({ page: 0, x: 50, y: 72, w: 120, h: 20 });
  expect(name.more).toEqual([{ page: 1, x: 300, y: 668, w: 150, h: 24 }]);
  expect(f.find(x => x.name === 'Alone')!.more).toBeUndefined();
});

it('moves the second box on its own page and leaves the first where it was', async () => {
  const bytes = await twoPageForm();
  const out = await applyEdits(bytes, { add: [], remove: [], rules: {}, readerTotals: false,
    change: [{ name: 'Name', rect: { x: 50, y: 72, w: 120, h: 20 }, more: [{ page: 1, x: 10, y: 20, w: 200, h: 30 }] }] });
  const name = fieldsOf(await load(out)).find(x => x.name === 'Name')!;
  expect(name).toMatchObject({ page: 0, x: 50, y: 72, w: 120, h: 20 });
  expect(name.more).toEqual([{ page: 1, x: 10, y: 20, w: 200, h: 30 }]);
});

it('a radio group shows each of its buttons', async () => {
  const d = await PDFDocument.create(), p = d.addPage([612, 792]);
  const g = d.getForm().createRadioGroup('Size');
  g.addOptionToPage('S', p, { x: 50, y: 700, width: 14, height: 14, borderWidth: 0 });
  g.addOptionToPage('M', p, { x: 80, y: 700, width: 14, height: 14, borderWidth: 0 });
  g.addOptionToPage('L', p, { x: 110, y: 700, width: 14, height: 14, borderWidth: 0 });
  const size = fieldsOf(await load(await d.save())).find(x => x.name === 'Size')!;
  expect([size.x, ...size.more!.map(b => b.x)]).toEqual([50, 80, 110]);
});
