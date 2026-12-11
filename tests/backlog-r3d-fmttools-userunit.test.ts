// Round-3 backlog, approved decision T50-7: a page's shown size takes its /UserUnit into account, through one shared
// helper (src/core/page-size.ts) used by the stamping tools (Stamper.size, draw) and preflight's page sizes.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { userUnit, shownSize } from '../src/core/page-size';
import { shownMatrix } from '../src/draw/pdf';
import { Stamper } from '../src/tools/_text';
import { preflight } from '../src/inspect/preflight';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

describe('a page that sets /UserUnit (T50-7)', () => {
  it('is shown at its boxes times the unit', async () => {
    const d = await PDFDocument.create(), p = d.addPage([306, 396]), q = d.addPage([612, 792]);
    p.node.set(PDFName.of('UserUnit'), PDFNumber.of(2));
    expect(userUnit(p)).toBe(2);
    expect(userUnit(q)).toBe(1);
    expect(shownSize(p)).toEqual({ w: 612, h: 792 });
    expect(Stamper.size(p)).toEqual({ w: 612, h: 792 });
    expect(shownMatrix(p)).toEqual([0.5, 0, 0, -0.5, 0, 396]);
  });
  it('stamps in shown points, so a 12 pt page number is 12 pt as shown and lands where asked', async () => {
    const d = await PDFDocument.create(), p = d.addPage([306, 396]);
    p.node.set(PDFName.of('UserUnit'), PDFNumber.of(2));
    const st = new Stamper(d), { w, h } = Stamper.size(p);
    await st.draw(p, [{ s: '7', x: w / 2, y: h - 20, size: 12, color: '#000000', anchor: 'middle' }]);
    await st.finish();
    const out = await PDFDocument.load(await d.save());
    const text = out.context.enumerateIndirectObjects().flatMap(([, o]) => { if (!(o instanceof PDFRawStream)) return []; try { return [Buffer.from(decodePDFRawStream(o).decode()).toString('latin1')]; } catch { return []; } }).join('\n');
    expect(text).toMatch(/0\.5 0 0 -0\.5 0 396 cm/);
  });
  it('preflight counts a half-size page with /UserUnit 2 as the same paper', async () => {
    const d = await PDFDocument.create();
    d.addPage([612, 792]);
    d.addPage([306, 396]).node.set(PDFName.of('UserUnit'), PDFNumber.of(2));
    const r = await preflight(await d.save(), 'print');
    expect(r.checks.find(c => c.id === 'sizes')).toBeUndefined();
  });
});
