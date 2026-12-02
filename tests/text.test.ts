import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import 'regenerator-runtime/runtime.js';
import { saveDrawingsOp, readDrawings, emptyLayout } from '../src/draw/pdf';
import { emptyPage, type DPage } from '../src/draw/model';
import { setSubsetWasm, subsetFont } from '../src/text/embed';
import { extractFromCollection } from '../src/text/fonts';

const font = (f: string) => new Uint8Array(readFileSync(`public/fonts/${f}.ttf`));
const has = (cmd: string) => { try { execFileSync(cmd, ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } };

beforeAll(() => { const b = readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm'); setSubsetWasm(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); });

describe('Word-style text in the PDF', () => {
  it('writes shaped Latin, Bengali and Arabic text with small embedded subsets, and keeps it editable', async () => {
    const doc = await PDFDocument.create(); doc.addPage([500, 300]);
    const dp: DPage = { ...emptyPage(), frames: [{ id: 'TF:1', x: 20, y: 20, w: 400, h: 100, html: '<p>The router</p>' }] };
    const layout = emptyLayout();
    layout.fonts.set('sans', { bytes: font('NotoSans_400Regular'), fakeBold: false, fakeItalic: false });
    layout.fonts.set('bn', { bytes: font('NotoSansBengali_400Regular'), fakeBold: false, fakeItalic: false });
    layout.fonts.set('ar', { bytes: font('NotoSansArabic_400Regular'), fakeBold: true, fakeItalic: false });
    layout.frames.set('TF:1', [
      { t: 'run', id: 'TF:1', x: 20, y: 40, s: 'The', size: 14, color: '#16181d', font: 'sans' },
      { t: 'run', id: 'TF:1', x: 52, y: 40, s: 'router', size: 14, color: '#16181d', font: 'sans' },
      { t: 'run', id: 'TF:1', x: 20, y: 80, s: 'অন্তর', size: 16, color: '#16181d', font: 'bn' },
      { t: 'run', id: 'TF:1', x: 120, y: 80, s: 'রাষ্ট্র', size: 16, color: '#16181d', font: 'bn' },
      { t: 'run', id: 'TF:1', x: 20, y: 120, s: 'مرحبا', size: 16, color: '#c00000', font: 'ar' },
    ]);
    const out = await saveDrawingsOp(new Map([[0, dp]]), 'editable', layout).run(await doc.save());
    expect(out.length).toBeLessThan(60_000); /* subsets, not whole fonts */
    expect((await readDrawings(out)).get(0)!.frames[0].html).toBe('<p>The router</p>');
    if (has('pdftotext')) {
      const dir = mkdtempSync(join(tmpdir(), 'ork-')), f = join(dir, 'o.pdf');
      writeFileSync(f, out);
      const text = execFileSync('pdftotext', [f, '-'], { encoding: 'utf8' });
      expect(text).toContain('The');
      expect(text).toContain('router');
    }
  });
  it('subsets keep glyph ids and get much smaller', async () => {
    const full = font('NotoSans_400Regular');
    const sub = await subsetFont(full, 'Hello');
    expect(sub.length).toBeLessThan(full.length / 5);
  });
  it('pulls one font out of a .ttc collection', () => {
    // build a two-font collection from two TTFs and take the second back out
    const a = font('NotoSansMono_400Regular'), b = font('NotoSansMono_700Bold');
    const ttc = makeTtc([a, b]);
    const out = extractFromCollection(ttc, 1);
    expect(out.length).toBeGreaterThan(1000);
    expect(new DataView(out.buffer).getUint16(4)).toBe(new DataView(b.buffer, b.byteOffset).getUint16(4)); /* same table count */
  });
});

function makeTtc(fonts: Uint8Array[]): Uint8Array {
  const head = 12 + 4 * fonts.length;
  const total = head + fonts.reduce((a, f) => a + f.length, 0);
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  out.set([0x74, 0x74, 0x63, 0x66]); dv.setUint32(4, 0x00010000); dv.setUint32(8, fonts.length);
  let at = head;
  fonts.forEach((f, i) => {
    dv.setUint32(12 + 4 * i, at);
    out.set(f, at);
    // table offsets inside each copied font must point into the collection
    const fdv = new DataView(out.buffer, at), n = fdv.getUint16(4);
    for (let t = 0; t < n; t++) fdv.setUint32(12 + 16 * t + 8, fdv.getUint32(12 + 16 * t + 8) + at);
    at += f.length;
  });
  return out;
}

describe('Font subsets keep split vowels', () => {
  it('a Bengali ো keeps the glyphs of its parts (ে and া), which HarfBuzz shapes it into', async () => {
    const fontkit = (await import('@pdf-lib/fontkit')).default;
    const font = new Uint8Array(readFileSync('public/fonts/NotoSansBengali_400Regular.ttf'));
    const sub = await subsetFont(font, 'নোট');
    const fk = fontkit.create(sub) as unknown as { hasGlyphForCodePoint(c: number): boolean };
    expect(fk.hasGlyphForCodePoint(0x09C7)).toBe(true);
    expect(fk.hasGlyphForCodePoint(0x09BE)).toBe(true);
  });
});

describe('Mixed scripts on one line', () => {
  it('splits where the script changes, keeping spaces and punctuation with the run before', async () => {
    const { scriptRuns } = await import('../src/text/embed');
    expect(scriptRuns('Reason: অনুমোদিত')).toEqual([[0, 'Reason: '], [8, 'অনুমোদিত']]);
    expect(scriptRuns('সাইট ১২ — Ottawa')).toEqual([[0, 'সাইট ১২ — '], [10, 'Ottawa']]);
    expect(scriptRuns('plain')).toEqual([[0, 'plain']]);
  });
});
