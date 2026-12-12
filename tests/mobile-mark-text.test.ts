// @vitest-environment happy-dom
// Phone Mark ▸ Text writes what the phone's keyboard typed in any language: Helvetica could only write Western
// letters, so Bengali, Arabic or Chinese text (or a curly quote from the keyboard) failed the whole Done with
// "WinAnsi cannot encode", and every mark on every page was lost.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import fs from 'fs';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { writeMarks, type Mark } from '../src/mobile/pageedit';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});

const content = (d: PDFDocument, i = 0) => {
  const c = d.getPage(i).node.Contents()!;
  const parts = c instanceof PDFArray ? c.asArray().map(r => d.context.lookup(r)) : [c];
  return parts.map(s => (s instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()) : '')).join('\n');
};

describe('phone marks: typed text', () => {
  it('writes Bengali, Arabic and a curly quote, with the ink beside it', async () => {
    const src = await PDFDocument.create(); src.addPage([300, 400]); src.addPage([300, 400]);
    const marks = new Map<number, Mark[]>([
      [0, [{ kind: 'text', u: 20, v: 30, text: 'আমার নাম\nمرحبا “ok”', color: '#1B1D21', size: 12 }]],
      [1, [{ kind: 'ink', pts: [[10, 10], [50, 50]], color: '#C9302C', width: 2, hl: false }]],
    ]);
    const out = await PDFDocument.load(await writeMarks(await src.save(), marks));
    const text = content(out, 0);
    /* two lines of shown glyphs (hex glyph ids), in embedded fonts, not one Helvetica string */
    expect((text.match(/Tj/g) ?? []).length).toBeGreaterThan(1);
    expect(new TextDecoder('latin1').decode(await out.save({ useObjectStreams: false }))).toMatch(/FontFile2/);
    expect(content(out, 1)).toMatch(/ l\b|\bl\n| l /);
  });
  it('puts a line of Latin text where the screen showed it (baseline 0.8 of the size below the tap)', async () => {
    const src = await PDFDocument.create(); src.addPage([300, 400]);
    const out = await PDFDocument.load(await writeMarks(await src.save(), new Map([[0, [{ kind: 'text', u: 20, v: 30, text: 'Hi', color: '#000000', size: 10 } as Mark]]])));
    const text = content(out);
    /* the shown page is the page as is (y down from the top): the line's anchor is 30 + 8 - 3.5 down */
    expect(text).toMatch(/1 0 0 1 20 34\.5 cm/);
    expect(text).toMatch(/1 0 0 -1 0 3\.5 Tm/);
  });
});
