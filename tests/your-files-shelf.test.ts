// @vitest-environment happy-dom
// Your files: the marks a PDF has (search/marks.ts), the Shelf and the names Rename suggests (library/shelf.ts).
import { describe, it, expect, beforeEach } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { pdfMarks, LOCKED, SIGNED, FORM, ATTACHED } from '../src/search/marks';
import { shelf, shelve, unshelve, reshelve, clearShelf, SHELF_MOST, suggestName, nameProblem, cleanPart } from '../src/library/shelf';

const enc = (s: string) => new TextEncoder().encode(s);

describe('pdfMarks', () => {
  it('finds nothing in a plain PDF', async () => {
    const d = await PDFDocument.create(); d.addPage();
    expect(pdfMarks(await d.save())).toBe(0);
  });
  it('finds form fields, also packed in object streams', async () => {
    const d = await PDFDocument.create(), p = d.addPage();
    d.getForm().createTextField('name').addToPage(p, { x: 50, y: 50 });
    const packed = await d.save({ useObjectStreams: true }), plain = await d.save({ useObjectStreams: false });
    expect(pdfMarks(packed) & FORM).toBe(FORM);
    expect(pdfMarks(plain) & FORM).toBe(FORM);
  });
  it('does not take an empty form for one with fields', () => {
    expect(pdfMarks(enc('%PDF-1.7\n1 0 obj << /Type /Catalog /AcroForm << /Fields [ ] >> >> endobj\n%%EOF')) & FORM).toBe(0);
  });
  it('finds attached files', async () => {
    const d = await PDFDocument.create(); d.addPage();
    await d.attach(enc('a,b\n1,2'), 'data.csv', { mimeType: 'text/csv' });
    expect(pdfMarks(await d.save()) & ATTACHED).toBe(ATTACHED);
  });
  it('finds a password and a signature', () => {
    expect(pdfMarks(enc('%PDF-1.7\ntrailer << /Root 1 0 R /Encrypt 5 0 R >>\n%%EOF')) & LOCKED).toBe(LOCKED);
    expect(pdfMarks(enc('%PDF-1.7\n7 0 obj << /Type /Sig /ByteRange [0 100 200 50] /Contents <00> >> endobj\n%%EOF')) & SIGNED).toBe(SIGNED);
  });
  it('is not fooled by a broken object stream', () => {
    expect(pdfMarks(enc('%PDF-1.7\n3 0 obj << /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode >> stream\nnot zlib\nendstream endobj\n%%EOF'))).toBe(0);
  });
});

describe('Shelf', () => {
  beforeEach(() => { localStorage.clear(); });
  it('holds each file once, keeps its order, and is kept', () => {
    expect(shelve(['C:\\a.pdf', 'C:\\b.pdf', 'C:\\a.pdf'])).toEqual({ added: 2, full: false });
    expect(shelve(['C:\\b.pdf', 'C:\\c.pdf']).added).toBe(1);
    expect(shelf()).toEqual(['C:\\a.pdf', 'C:\\b.pdf', 'C:\\c.pdf']);
    unshelve(['C:\\b.pdf']);
    reshelve('C:\\a.pdf', 'C:\\2026-01-02_x.pdf');
    expect(shelf()).toEqual(['C:\\2026-01-02_x.pdf', 'C:\\c.pdf']);
    clearShelf(); expect(shelf()).toEqual([]);
  });
  it(`holds at most ${SHELF_MOST} files, and says so`, () => {
    const r = shelve(Array.from({ length: SHELF_MOST + 5 }, (_, i) => `C:\\f${i}.pdf`));
    expect(r).toEqual({ added: SHELF_MOST, full: true });
    expect(shelf().length).toBe(SHELF_MOST);
  });
  it('survives a broken saved list', () => {
    localStorage.setItem('pdfbrick.files.shelf', '{oops'); expect(shelf()).toEqual([]);
    localStorage.setItem('pdfbrick.files.shelf', '[1, "C:\\\\x.pdf"]'); expect(shelf()).toEqual(['C:\\x.pdf']);
  });
});

describe('Rename names', () => {
  it('makes a name from date, who, kind and amount, keeping the ending', () => {
    expect(suggestName({ name: 'scan001.pdf', date: '2026-12-15', from: 'Northline', kind: 'Bills', amount: 89.99 })).toBe('2026-12-15_Northline_Bills_89.99.pdf');
    expect(suggestName({ name: 'IMG_4721.JPG', date: '2026-12-18', from: 'Sample Wholesale', amount: 143.2 })).toBe('2026-12-18_Sample-Wholesale_143.20.JPG');
  });
  it('leaves out what is not known, and gives up when too little is known', () => {
    expect(suggestName({ name: 'a.pdf', date: '2026-12-15' })).toBeNull();
    expect(suggestName({ name: 'a.pdf', from: 'ACME', kind: 'Contracts' })).toBe('ACME_Contracts.pdf');
    expect(suggestName({ name: 'a.pdf', date: '15/12/2026', from: 'ACME' })).toBeNull();
  });
  it('never puts a folder sign or a reserved letter in a name', () => {
    const n = suggestName({ name: 'x.pdf', from: 'A/B: "C"? <D>', kind: 'Bills' })!;
    expect(n).toBe('A-B-C-D_Bills.pdf');
    expect(nameProblem(n, '.pdf')).toBeNull();
    expect(cleanPart('  dots... ')).toBe('dots');
  });
  it('says why a name cannot be used', () => {
    expect(nameProblem('a.pdf', '.pdf')).toBeNull();
    expect(nameProblem('a.docx', '.pdf')).toBe('ending');
    expect(nameProblem('a?.pdf', '.pdf')).toBe('letters');
    expect(nameProblem('con.pdf', '.pdf')).toBe('reserved');
    expect(nameProblem('.pdf', '.pdf')).toBe('dots');
    expect(nameProblem('', '.pdf')).toBe('length');
  });
});
