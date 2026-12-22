// @vitest-environment happy-dom
/* Opening a PDF asks it four things from one reading of the file (1.3, item 6). */
import { it, expect, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { checkPdf } from '../src/core/damage';
import { DocumentController } from '../src/core/controller';
import { readStored } from '../src/draw/pdf';
import { keepReading, letReadingGo, readingOf } from '../src/core/reading';

const make = async () => { const d = await PDFDocument.create(); d.addPage(); d.addPage(); return d.save(); };
it('one reading for the whole opening, and none kept after it', async () => {
  const bytes = await make(), load = vi.spyOn(PDFDocument, 'load'), c = new DocumentController();
  keepReading();
  expect(await checkPdf(bytes)).toBe('ok');
  const id = await c.open('a.pdf', bytes);
  expect((await readStored(bytes)).deck).toBe(false);
  expect(c.current(id).pageCount).toBe(2);
  expect(load).toHaveBeenCalledTimes(1);
  letReadingGo(); await readingOf(bytes);
  expect(load).toHaveBeenCalledTimes(2);
  load.mockRestore();
});
it('outside an opening nothing is kept, and an opening that ends leaves the others theirs', async () => {
  const bytes = await make();
  expect(readingOf(bytes)).not.toBe(readingOf(bytes));
  keepReading(); keepReading(); const one = readingOf(bytes);
  letReadingGo(); expect(readingOf(bytes)).toBe(one);
  letReadingGo(); expect(readingOf(bytes)).not.toBe(one);
});
it('what is kept is a copy: the bytes given can change after', async () => {
  const bytes = await make(), c = new DocumentController(), id = await c.open('a.pdf', bytes);
  bytes.fill(0);
  expect(new TextDecoder().decode(c.current(id).bytes.slice(0, 5))).toBe('%PDF-');
});
it('a file cut short is still said to be damaged', async () => {
  const bytes = (await make()).slice(0, 200);
  await expect(new DocumentController().open('a.pdf', bytes)).rejects.toThrow();
});
