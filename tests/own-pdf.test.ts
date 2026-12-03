// @vitest-environment happy-dom
/* Part 2 of the 1.1 plan: Office to PDF without Office. Office (or LibreOffice) stays first on the desktop; PDFBrick
   lays out .docx, .pptx, .xlsx and .csv itself when neither is there, and in the web and phone apps. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/* what Office does in each test (a plain function: the converter is replaced by it) */
let office: (name: string, bytes: Uint8Array) => Promise<Uint8Array>, calls = 0;

vi.mock('../src/tools/convert/office-to-pdf', () => ({ convertWithOffice: (n: string, b: Uint8Array) => { calls++; return office(n, b); } }));
vi.mock('../src/office/sheet', () => ({ spreadsheetToPdf: async () => new Uint8Array([1, 2, 3]) }));

import { toPdf, OWN } from '../src/office/own-pdf';

const desktop = () => Object.assign(window, { __TAURI_INTERNALS__: {} });
beforeEach(() => { calls = 0; office = async () => { throw new Error('not set'); }; });
afterEach(() => { delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__; });

describe('which engine makes the PDF', () => {
  it('desktop with Office: Office', async () => {
    desktop(); office = async () => new Uint8Array([9]);
    expect(await toPdf('a.csv', new Uint8Array())).toEqual({ bytes: new Uint8Array([9]), engine: 'office' });
  });
  it('desktop without Office: PDFBrick, for the kinds it lays out', async () => {
    desktop(); office = async () => { throw new Error('no Office'); };
    expect((await toPdf('a.csv', new Uint8Array())).engine).toBe('pdfbrick');
  });
  it('desktop without Office: an old .doc still says Office is needed', async () => {
    desktop(); office = async () => { throw new Error('Microsoft Office or LibreOffice must be installed.'); };
    await expect(toPdf('a.doc', new Uint8Array())).rejects.toThrow(/LibreOffice/);
  });
  it('web and phone: PDFBrick, never Office', async () => {
    expect((await toPdf('a.xlsx', new Uint8Array())).engine).toBe('pdfbrick');
    expect(calls).toBe(0);
    await expect(toPdf('a.ppt', new Uint8Array())).rejects.toThrow(/desktop app/);
  });
  it('the kinds PDFBrick lays out', () => {
    for (const n of ['a.docx', 'b.PPTX', 'c.xlsx', 'd.xlsm', 'e.csv', 'f.tsv']) expect(OWN.test(n), n).toBe(true);
    for (const n of ['a.doc', 'b.ppt', 'c.xls', 'd.odt', 'e.rtf']) expect(OWN.test(n), n).toBe(false);
  });
});
