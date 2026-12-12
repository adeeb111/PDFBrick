// @vitest-environment happy-dom
/* Part 2 of the 1.1 plan: Office to PDF without Office. Office (or LibreOffice) stays first on the desktop; PDFBrick
   lays out .docx, .pptx, .xlsx and .csv itself when neither is there, and in the web and phone apps. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/* what Office does in each test (a plain function: the converter is replaced by it) */
let office: (name: string, bytes: Uint8Array) => Promise<Uint8Array>, calls = 0;

vi.mock('../src/tools/convert/office-to-pdf', () => ({ convertWithOffice: (n: string, b: Uint8Array) => { calls++; return office(n, b); } }));
vi.mock('../src/office/sheet', () => ({ spreadsheetToPdf: async () => new Uint8Array([1, 2, 3]) }));

import { toPdf, OWN, ownPdf } from '../src/office/own-pdf';
import { readFileSync } from 'node:fs';
import { unzipSync, zipSync } from 'fflate';

const desktop = () => Object.assign(window, { __TAURI_INTERNALS__: {} });
beforeEach(() => { calls = 0; office = async () => { throw new Error('not set'); }; });
afterEach(() => { delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__; });

describe('which engine makes the PDF', () => {
  it('desktop with Office: Office', async () => {
    desktop(); office = async () => new Uint8Array([9]);
    expect(await toPdf('a.csv', new Uint8Array())).toEqual({ bytes: new Uint8Array([9]), engine: 'office' });
  });
  it('desktop, Office fails on this file: PDFBrick, and the reason is said', async () => {
    desktop(); office = async () => { throw new Error('the conversion took too long and was stopped'); };
    const out = await toPdf('a.csv', new TextEncoder().encode('a,b\n1,2\n'));
    expect(out.engine).toBe('pdfbrick');
    expect(out.note).toMatch(/took too long/);
  });
  it('desktop without Office: an old .doc still says Office is needed', async () => {
    desktop(); office = async () => { throw new Error('Microsoft Office or LibreOffice must be installed.'); };
    await expect(toPdf('a.doc', new Uint8Array())).rejects.toThrow(/LibreOffice/);
  });
  it('web and phone: PDFBrick, never Office', async () => {
    expect((await toPdf('a.csv', new TextEncoder().encode('a,b\n'))).engine).toBe('pdfbrick');
    expect(calls).toBe(0);
    await expect(toPdf('a.ppt', new Uint8Array())).rejects.toThrow(/desktop app/);
  });
  it('desktop, Word fails on a file and LibreOffice is missing: Office is still asked next time', async () => {
    desktop(); office = async () => { throw new Error('Word could not open the file; neither Microsoft Office nor LibreOffice was found on this PC'); };
    const out = await toPdf('a.csv', new TextEncoder().encode('a,b\n'));
    expect(out.note).toMatch(/Word could not open/);
    expect(out.warn).toBe(true);
    office = async () => new Uint8Array([7]);
    expect((await toPdf('b.csv', new TextEncoder().encode('a,b\n'))).engine).toBe('office');
  });
  it('an empty file is said to be empty', async () => {
    await expect(toPdf('a.csv', new Uint8Array())).rejects.toThrow(/empty/);
  });
  it('desktop without Office: PDFBrick, and Office is not asked again', async () => {
    desktop(); office = async () => { throw new Error('a.csv was not converted: neither Microsoft Office nor LibreOffice was found on this PC.'); };
    const out = await toPdf('a.csv', new TextEncoder().encode('a,b\n1,2\n'));
    expect(out.engine).toBe('pdfbrick');
    expect(out.note).toMatch(/laid out by PDFBrick itself/);
    await toPdf('b.csv', new TextEncoder().encode('a,b\n'));
    expect(calls).toBe(1);
    await expect(toPdf('c.doc', new Uint8Array())).rejects.toThrow(/neither was found/);
  });
  it('a password-protected .docx is said to be one', async () => {
    await expect(toPdf('a.docx', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).rejects.toThrow(/password/);
  });
  it('the kinds PDFBrick lays out', () => {
    for (const n of ['a.docx', 'b.PPTX', 'c.xlsx', 'd.xlsm', 'e.csv', 'f.tsv']) expect(OWN.test(n), n).toBe(true);
    for (const n of ['a.doc', 'b.ppt', 'c.xls', 'd.odt', 'e.rtf']) expect(OWN.test(n), n).toBe(false);
  });
});

describe('an Excel file laid out by PDFBrick', () => {
  it('says how many of its pictures a PDF cannot hold (only the part names are read for it)', async () => {
    const z = unzipSync(new Uint8Array(readFileSync('tests/fixtures/office-corpus/budget.xlsx')));
    z['xl/media/image1.emf'] = new Uint8Array(50); z['xl/media/image2.wmf'] = new Uint8Array(50); z['xl/media/image3.png'] = new Uint8Array(50);
    const { notes } = await ownPdf('b.xlsx', zipSync(z));
    expect(notes.join(' ')).toMatch(/2 pictures in a format this PDF cannot hold/);
  });
});
