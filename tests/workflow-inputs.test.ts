// @vitest-environment happy-dom
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { PDFDocument } from 'pdf-lib';
import { asPdf } from '../src/workflow/inputs';

// the bundled fonts and the subsetter, read from disk as the app fetches them (every test here may need them)
beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

describe('Workflow Studio takes any file', () => {
  it('turns a config file into monospaced PDF pages', async () => {
    const cfg = Array.from({ length: 200 }, (_, i) => `interface 1/1/${i}\n  description "uplink ${i} — Ottawa"\n  no shutdown`).join('\n');
    const r = await asPdf({ name: 'pe1.cfg', bytes: new TextEncoder().encode(cfg) });
    if (typeof r === 'string') throw new Error(r);
    expect(r.name).toBe('pe1.pdf');
    expect((await PDFDocument.load(r.bytes)).getPageCount()).toBeGreaterThan(5);
  });
  it('keeps characters in any language (Bengali, Arabic, dashes) instead of question marks', async () => {
    const { textToPdf } = await import('../src/workflow/inputs');
    const bytes = await textToPdf('নোট.txt', 'সাইট ১২ — টাওয়ার\nمرحبا\nplain line');
    const doc = await PDFDocument.load(bytes);
    const { PDFDict, PDFName } = await import('pdf-lib');
    const fonts = doc.context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFDict ? String(o.get(PDFName.of('BaseFont')) ?? '') : '')).join(' ');
    expect(fonts).toMatch(/NotoSansBengali/);
    expect(fonts).toMatch(/NotoSansArabic/);
    expect(doc.getPageCount()).toBe(1);
  });
  it('names the PDF of a file whose name is all extension after it (.bashrc.pdf, never .pdf)', async () => {
    const dot = await asPdf({ name: '.bashrc', bytes: new TextEncoder().encode('alias ll=ls\n') });
    if (typeof dot === 'string') throw new Error(dot);
    expect(dot.name).toBe('.bashrc.pdf');
    const plain = await asPdf({ name: 'notes.v2.txt', bytes: new TextEncoder().encode('x') });
    if (typeof plain === 'string') throw new Error(plain);
    expect(plain.name).toBe('notes.v2.pdf');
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
