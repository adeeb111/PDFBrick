/* Form answers in scripts whose letters change with their neighbours (src/forms/draw-shaped.ts): drawn into the field,
   with their font, so every reader shows them (W02: the W-9 filled in Bengali was blank here and dots in Acrobat). */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { PDFDocument, PDFName, PDFDict, PDFRawStream, PDFBool, TextAlignment, decodePDFRawStream, degrees } from 'pdf-lib';
import { fillForm } from '../src/core/pages-tools';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

const form = async (make?: (d: PDFDocument) => void) => {
  const d = await PDFDocument.create(), p = d.addPage(), f = d.getForm();
  f.createTextField('Name').addToPage(p, { x: 72, y: 700, width: 200, height: 24 });
  const n = f.createTextField('Notes'); n.enableMultiline(); n.addToPage(p, { x: 72, y: 500, width: 120, height: 120 });
  for (const w of n.acroField.getWidgets()) w.setDefaultAppearance('0 g /Helv 0 Tf');
  f.acroForm.dict.set(PDFName.of('NeedAppearances'), PDFBool.True);
  make?.(d);
  return d.save({ updateFieldAppearances: false });
};
const drawn = async (bytes: Uint8Array, name: string) => {
  const d = await PDFDocument.load(bytes), w = d.getForm().getField(name).acroField.getWidgets()[0], n = w.dict.lookupMaybe(PDFName.of('AP'), PDFDict)?.lookup(PDFName.of('N'));
  if (!(n instanceof PDFRawStream)) return null;
  const ops = new TextDecoder('latin1').decode(decodePDFRawStream(n).decode());
  const fonts = n.dict.lookup(PDFName.of('Resources'), PDFDict).lookupMaybe(PDFName.of('Font'), PDFDict)?.values().map(r => String((d.context.lookup(r) as PDFDict).get(PDFName.of('BaseFont')))) ?? [];
  return { ops, fonts, need: d.getForm().acroForm.dict.get(PDFName.of('NeedAppearances')), x: [...ops.matchAll(/1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm/g)].map(m => [Number(m[1]), Number(m[2])]) };
};

describe('shaped form answers', () => {
  it('Bengali and Arabic are drawn with their own fonts, and the value is kept', async () => {
    for (const [v, font] of [['আমার সোনার বাংলা', /Bengali/], ['مرحبا بالعالم', /Arabic/]] as const) {
      const r = await fillForm(await form(), { Name: v }), a = (await drawn(r.bytes, 'Name'))!;
      expect(r.undrawn).toEqual([]);
      expect((await PDFDocument.load(r.bytes)).getForm().getTextField('Name').getText()).toBe(v);
      expect(a.fonts.join(' ')).toMatch(font);
      expect(a.ops).toMatch(/\/Tx BMC[\s\S]*Tj[\s\S]*EMC/);
      /* inside the box, and readers are no longer asked to draw it again */
      expect(a.x.length).toBeGreaterThan(4);
      for (const [x, y] of a.x) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(200); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(24); }
      expect(a.need).toBeUndefined();
    }
  });
  it('long answers wrap in a box of several lines', async () => {
    const a = (await drawn((await fillForm(await form(), { Notes: `${'আমার সোনার বাংলা '.repeat(4).trim()}\nশেষ` })).bytes, 'Notes'))!;
    expect(new Set(a.x.map(p => Math.round(p[1] / 8))).size).toBeGreaterThan(2);
    for (const [x, y] of a.x) { expect(x).toBeLessThan(120); expect(y).toBeGreaterThan(0); }
  });
  it('keeps the form’s alignment, size and colour', async () => {
    const bytes = await form(d => { const t = d.getForm().getTextField('Name'); t.setAlignment(TextAlignment.Right); for (const w of t.acroField.getWidgets()) w.setDefaultAppearance('0 0 1 rg /Helv 9 Tf'); });
    const a = (await drawn((await fillForm(bytes, { Name: 'অমিত' })).bytes, 'Name'))!;
    expect(Math.min(...a.x.map(p => p[0]))).toBeGreaterThan(150);
    expect(a.ops).toMatch(/0 0 1 rg/);
    expect(a.ops).toMatch(/\/PBF0 9 Tf/);
  });
  it('a field it cannot draw is still left for the reader, and said', async () => {
    const bytes = await form(d => d.getForm().createTextField('Side').addToPage(d.getPage(0), { x: 300, y: 300, width: 100, height: 20, rotate: degrees(90) }));
    const r = await fillForm(bytes, { Side: 'অমিত' });
    expect(r.undrawn).toEqual(['Side']);
    expect(await drawn(r.bytes, 'Side')).toBeNull();
  });
});
