// @vitest-environment happy-dom
/* Form answers in and out (src/forms/xfa.ts): FDF files written and read back, an XFA form's kind and the answers in
   its datasets, and a static XFA form made plain when it is filled so every reader shows the answers. */
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { toFdf, readFdf, xfaKind, xfaAnswers } from '../src/forms/xfa';
import { readAnswers } from '../src/forms/data';
import { fillForm } from '../src/core/pages-tools';

const enc = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0) & 255);

async function xfaForm(withFields: boolean) {
  const doc = await PDFDocument.create(), page = doc.addPage();
  if (withFields) doc.getForm().createTextField('form1[0].Name[0]').addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
  else doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [] }));
  const ds = '<xfa:datasets xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/"><xfa:data><form1><Name>Adeeb</Name><City>Ottawa</City></form1></xfa:data></xfa:datasets>';
  const acro = doc.catalog.lookup(PDFName.of('AcroForm')) as never as { set: (k: PDFName, v: unknown) => void };
  acro.set(PDFName.of('XFA'), doc.context.obj([PDFString.of('datasets'), doc.context.register(doc.context.flateStream(ds))]));
  return doc.save({ updateFieldAppearances: false });
}

describe('FDF', () => {
  it('answers go out and come back, Bangla and line breaks too', () => {
    const a = { 'person.name': 'আদীব খান', note: 'line one\nline two', plain: 'A (b) \\ c' };
    expect(readFdf(enc(toFdf(a, 'x.pdf')))).toEqual(a);
  });
  it('nested fields from another program become dotted names', () => {
    const f = '%FDF-1.2\n1 0 obj\n<< /FDF << /Fields [ << /T (person) /Kids [ << /T (name) /V (Ann) >> << /T (age) /V (40) >> ] >> << /T (ok) /V /Yes >> ] >> >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF';
    expect(readAnswers('a.fdf', enc(f))).toEqual({ 'person.name': 'Ann', 'person.age': '40', ok: 'Yes' });
  });
});

describe('XFA', () => {
  it('a dynamic form: its kind and the answers in its datasets', async () => {
    const doc = await PDFDocument.load(await xfaForm(false));
    expect(xfaKind(doc)).toBe('dynamic');
    expect(xfaAnswers(doc)).toEqual({ 'form1.Name': 'Adeeb', 'form1.City': 'Ottawa' });
  });
  it('a static form filled: its XFA part goes, so every reader shows the answer', async () => {
    const bytes = await xfaForm(true);
    expect(xfaKind(await PDFDocument.load(bytes))).toBe('static');
    const r = await fillForm(bytes, { 'form1[0].Name[0]': 'Tandra' });
    expect(r.changed).toBe(1);
    expect(r.plain).toBe(true);
    expect(xfaKind(await PDFDocument.load(r.bytes))).toBe('none');
  });
});

describe('FDF from other programs, and for them', () => {
  it('a checkbox whose own "on" value is Agree', async () => {
    const r = await fillForm(new Uint8Array((await import('fs')).readFileSync('tests/fixtures/inspect/form-agree.pdf')), readAnswers('a.fdf', enc('%FDF-1.2\n1 0 obj\n<</FDF<</Fields[<</T(agree)/V/Agree>>]>>>>\nendobj\ntrailer\n<</Root 1 0 R>>\n%%EOF')));
    expect(r.changed).toBe(1);
  });
  it('boxes and radios as names, text line breaks as one string, lists as arrays', () => {
    const f = toFdf({ ok: 'yes', no: '', colour: 'Green', notes: 'a\nb', langs: 'French\nBangla' }, '', { ok: { kind: 'check', on: 'Agree' }, no: { kind: 'check' }, colour: { kind: 'radio' }, notes: { kind: 'text' }, langs: { kind: 'choice' } });
    expect(f).toContain('/T (ok) /V /Agree');
    expect(f).toContain('/T (no) /V /Off');
    expect(f).toContain('/T (colour) /V /Green');
    expect(f).toContain('/T (notes) /V (a\\rb)');
    expect(f).toContain('/T (langs) /V [(French) (Bangla)]');
    expect(readFdf(enc(f))).toMatchObject({ ok: 'Agree', colour: 'Green', notes: 'a\nb', langs: 'French\nBangla' });
  });
  it('fields kept as objects of their own, and a cut-off file says so', () => {
    const f = '%FDF-1.2\n1 0 obj\n<</FDF<</Fields 2 0 R>>>>\nendobj\n2 0 obj\n[3 0 R]\nendobj\n3 0 obj\n<</T(p)/Kids[4 0 R]>>\nendobj\n4 0 obj\n<</T(name)/V(Ann \\200)>>\nendobj\ntrailer\n<</Root 1 0 R>>\n%%EOF';
    expect(readFdf(enc(f))).toEqual({ 'p.name': 'Ann •' });
    expect(() => readFdf(enc('%FDF-1.2\n1 0 obj\n<</FDF<</Fields[<</T(q)/V<FEFF0041'))).toThrow(/cut off/);
    expect(() => readFdf(enc('%FDF-1.2\n1 0 obj\n<</FDF<</Fields' + '['.repeat(5000)))).toThrow(/cut off/);
  });
  it('a form saved as CSV with no answers comes back in', () => {
    expect(readAnswers('a.csv', enc('Name,City\r\n,\r\n'))).toEqual({ Name: '', City: '' });
  });
  it('XFA names: a repeated element is numbered as XFA does', async () => {
    const doc = await PDFDocument.create(); doc.addPage();
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [] }));
    const ds = '<xfa:datasets xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/"><xfa:data><form1><Row><Item>A</Item></Row><Row><Item>B</Item></Row><Rich><p>x</p>tail</Rich></form1></xfa:data></xfa:datasets>';
    (doc.catalog.lookup(PDFName.of('AcroForm')) as never as { set: (k: PDFName, v: unknown) => void }).set(PDFName.of('XFA'), doc.context.obj([PDFString.of('datasets'), doc.context.register(doc.context.flateStream(ds))]));
    expect(xfaAnswers(await PDFDocument.load(await doc.save({ updateFieldAppearances: false })))).toEqual({ 'form1.Row.Item': 'A', 'form1.Row[1].Item': 'B', 'form1.Rich': 'xtail' });
  });
});
