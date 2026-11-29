// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { PDFDocument } from 'pdf-lib';
import { asPdf } from '../src/workflow/inputs';

describe('Workflow Studio takes any file', () => {
  it('turns a config file into monospaced PDF pages', async () => {
    const cfg = Array.from({ length: 200 }, (_, i) => `interface 1/1/${i}\n  description "uplink ${i} — Kanata"\n  no shutdown`).join('\n');
    const r = await asPdf({ name: 'pe1.cfg', bytes: new TextEncoder().encode(cfg) });
    if (typeof r === 'string') throw new Error(r);
    expect(r.name).toBe('pe1.pdf');
    expect((await PDFDocument.load(r.bytes)).getPageCount()).toBeGreaterThan(5);
  });
  it('makes a picture a page, keeps a PDF as it is, and names what it cannot take', async () => {
    const jpg = await asPdf({ name: 'photo.jpg', bytes: new Uint8Array(fs.readFileSync('tests/fixtures/photo.jpg')) });
    if (typeof jpg === 'string') throw new Error(jpg);
    expect((await PDFDocument.load(jpg.bytes)).getPageCount()).toBe(1);
    const pdf = { name: 'a.pdf', bytes: new TextEncoder().encode('%PDF-1.7') };
    expect(await asPdf(pdf)).toBe(pdf);
    expect(await asPdf({ name: 'x.bin', bytes: new Uint8Array([0, 1, 2, 0]) })).toMatch(/Open it in PDFBrick first/);
  });
});
