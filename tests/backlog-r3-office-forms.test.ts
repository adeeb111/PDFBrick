// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { applyEdits, load } from '../src/forms/model';
import { radioOptions } from '../src/forms/choices';
import { checkSlides, lineUp } from '../src/workspaces/slide-check';
import { emptyPage, type DPage } from '../src/draw/model';

/* T101-3: names swapped in one save */
it('two field names swapped in one save both change', async () => {
  const d = await PDFDocument.create(), p = d.addPage([400, 400]), f = d.getForm();
  f.createTextField('A').addToPage(p, { x: 20, y: 300, width: 100, height: 20 }); f.getTextField('A').setText('was A');
  f.createTextField('B').addToPage(p, { x: 20, y: 200, width: 100, height: 20 }); f.getTextField('B').setText('was B');
  const out = await applyEdits(await d.save(), { add: [], remove: [], change: [{ name: 'A', rename: 'B' }, { name: 'B', rename: 'A' }], rules: {}, readerTotals: false });
  const g = (await load(out)).getForm();
  expect(g.getTextField('B').getText()).toBe('was A');
  expect(g.getTextField('A').getText()).toBe('was B');
});

/* T100-3: a made-up name never repeats a real one */
it('radio answers stay distinct when a button is named like a made-up one', () => {
  const f = (o: string[]) => ({ getOptions: () => o }) as never;
  expect(radioOptions(f(['Yes', 'Yes', 'Yes (2)']))).toEqual(['Yes', 'Yes (3)', 'Yes (2)']);
  expect(radioOptions(f(['A', 'A (2)', 'A']))).toEqual(['A', 'A (2)', 'A (3)']);
  expect(radioOptions(f(['Yes', 'Yes']))).toEqual(['Yes', 'Yes (2)']);
});

const size = { w: 960, h: 540 };
/* T6-3: colour set in the app (rgb) is checked */
it('Check slides reads rgb() text colour', () => {
  const p: DPage = { ...emptyPage(), frames: [{ id: 'f', x: 100, y: 100, w: 300, h: 60, html: '<p><span style="color: rgb(255, 230, 0); font-size: 14px">Hello</span></p>' } as never] };
  expect(checkSlides([p], () => size).some(i => i.kind === 'contrast')).toBe(true);
});

/* T97-1: a chain a little apart is lined up whole */
it('100, 103, 106 all line up', () => {
  const b = (id: string, x: number, y: number) => ({ id, text: '', shape: 'box' as const, x: x + 25, y: y + 25, w: 50, h: 50 });
  const p = { ...emptyPage(), boxes: [b('a', 100, 50), b('b', 103, 150), b('c', 106, 250)] };
  lineUp(p, checkSlides([p], () => size).filter(i => i.kind === 'align'));
  expect(p.boxes.map(q => q.x)).toEqual([125, 125, 125]);
});
