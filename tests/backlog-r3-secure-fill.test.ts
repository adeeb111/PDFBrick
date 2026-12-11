import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { PDFDocument, PDFRawStream, decodePDFRawStream, degrees } from 'pdf-lib';
import { fillForm } from '../src/core/pages-tools';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

describe('an answer that cannot be drawn (T20-13)', () => {
  it('leaves nothing of the old answer in the file', async () => {
    const d = await PDFDocument.create(), p = d.addPage(), f = d.getForm().createTextField('Side');
    f.addToPage(p, { x: 300, y: 300, width: 100, height: 20, rotate: degrees(90) });
    f.setText('OLDANSWER77');
    const r = await fillForm(await d.save(), { Side: 'অমিত' });
    expect(r.undrawn).toEqual(['Side']);
    const out = await PDFDocument.load(r.bytes);
    const texts = out.context.enumerateIndirectObjects().flatMap(([, o]) => { if (!(o instanceof PDFRawStream)) return []; try { return [Buffer.from(decodePDFRawStream(o).decode()).toString('latin1')]; } catch { return []; } });
    /* pdf-lib writes the answer in its drawing as hex */
    const hex = Buffer.from('OLDANSWER77').toString('hex').toUpperCase();
    expect(texts.some(s => s.includes('OLDANSWER77') || s.toUpperCase().includes(hex))).toBe(false);
  });
});
