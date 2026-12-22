// The security review of 22 December 2026: words left in hidden places when the font writes glyph numbers (as most Office
// and browser PDFs do), a small PDF that unpacks to gigabytes, and web pages that call their server when looked at.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { zlibSync } from 'fflate';
import { PDFDocument, PDFName, PDFString, PDFDict, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { nodeRenderer } from './helpers/node-pdfium';
import { installCanvas } from './helpers/offscreen-canvas';
import { redact } from '../src/secure/redact';
import { drawnText, inFileData } from '../src/secure/find-elsewhere';
import { secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';
import { pdfMarks, ATTACHED } from '../src/search/marks';
import { webPreview } from '../src/library/web-preview';
import { elements } from '../src/web/brickweb/page';
installCanvas();

const NAME = 'Zebulon Quarrick', MARK = new Map([[0, [{ x: 95, y: 178, w: 220, h: 20 }]]]);
async function hidden(where: 'undrawn' | 'template', glyphs: boolean) {
  const doc = await PDFDocument.create(); doc.registerFontkit(fontkit as never);
  const font = glyphs ? await doc.embedFont(readFileSync('public/fonts/Carlito-Regular.ttf'), { subset: false }) : await doc.embedFont(StandardFonts.Helvetica);
  const p = doc.addPage([612, 792]);
  p.drawText(`Name: ${NAME} is here`, { x: 100, y: 600, size: 12, font });
  const res = doc.context.obj({ Font: { F1: font.ref } }), src = `BT /F1 12 Tf 10 10 Td ${font.encodeText(NAME)} Tj ET`;
  if (where === 'undrawn') p.node.setXObject(PDFName.of('Old'), doc.context.register(doc.context.flateStream(src, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 300, 50], Resources: res } as never)));
  else {
    const page = doc.context.register(doc.context.obj({ Type: 'Template', MediaBox: [0, 0, 612, 792], Resources: res, Contents: doc.context.register(doc.context.flateStream(src)) }));
    doc.catalog.set(PDFName.of('Names'), doc.context.obj({ Templates: { Names: [PDFString.of('T1'), page] } }));
  }
  return doc.save();
}

describe('Redact and a second copy written in glyph numbers', () => {
  for (const glyphs of [false, true]) {
    it(`a drawing no page shows is taken out (${glyphs ? 'glyph numbers' : 'plain letters'})`, async () => {
      const r = await redact(nodeRenderer(), await hidden('undrawn', glyphs), MARK, false, [NAME]);
      expect(r.passed).toBe(true);
      expect(await inFileData(r.out, [NAME])).toEqual([]);
    }, 60000);
    it(`a hidden page template that holds the name goes (${glyphs ? 'glyph numbers' : 'plain letters'})`, async () => {
      const r = await redact(nodeRenderer(), await hidden('template', glyphs), MARK, false, [NAME]);
      expect(r.passed).toBe(true);
      const names = (await PDFDocument.load(r.out)).catalog.lookup(PDFName.of('Names'));
      expect(names instanceof PDFDict && names.has(PDFName.of('Templates'))).toBe(false);
      expect(await inFileData(r.out, [NAME])).toEqual([]);
    }, 60000);
  }
  it('the font set before q is the font again after Q', () => {
    const f = { two: true, map: new Map([[1, 'A']]) };
    expect(drawnText('/F1 12 Tf q /F2 9 Tf (x) Tj Q <0001> Tj', n => (n === 'F1' ? f : null))).toBe('xA');
  });
});

it('Secure Export takes hidden page templates out, and says so', async () => {
  const r = await secureClean(await hidden('template', true), { ...CLEAN_DEFAULTS });
  expect(r.removed.join('\n')).toContain('Hidden page templates');
  const names = (await PDFDocument.load(r.out)).catalog.lookup(PDFName.of('Names'));
  expect(names instanceof PDFDict && names.has(PDFName.of('Templates'))).toBe(false);
});

it('a small PDF that unpacks to very much is read only as far as the limit', () => {
  const packed = (inner: Uint8Array) => { const z = zlibSync(inner, { level: 9 }); return new Uint8Array(Buffer.concat([Buffer.from('%PDF-1.7\n1 0 obj<</Type/ObjStm/N 1/First 5/Filter/FlateDecode>>stream\n'), z, Buffer.from('\nendstream endobj\n%%EOF')])); };
  const say = Buffer.from('<</EmbeddedFiles 3 0 R>>'), far = Buffer.alloc(40 << 20, 32);
  say.copy(far, 30 << 20);
  /* (past 16 MB nothing is looked at; before it, it is) */
  expect(pdfMarks(packed(far))).toBe(0);
  const near = Buffer.alloc(1 << 20, 32); say.copy(near, near.length - 40);
  expect(pdfMarks(packed(near))).toBe(ATTACHED);
});

describe('a web page that is only looked at names no other page to load', () => {
  const PAGES = ['<iframe src="https://x.example/f"></iframe>', '<IFRAME srcdoc="&lt;iframe src=https://x.example/f>"></IFRAME>', '<noscript><iframe src=https://x.example/f></iframe></noscript>', '<<script></script>iframe src=https://x.example/f>', '<template><iframe src=https://x.example/f></iframe></template>', '<iframe src=https://x.example/f>', '<link rel=preconnect href=https://x.example/>'];
  const frames = (html: string) => elements(html).filter(e => /^(iframe|frame|link)$/.test(e.tagName)).length;
  it('the preview of Your files', () => {
    for (const p of PAGES) expect(frames(webPreview(`<!doctype html><body><p>Hi</p>${p}`)), p).toBe(0);
    expect(webPreview('<p>Hi</p><!-- a note --><b>there</b>')).toBe('<p>Hi</p><!-- a note --><b>there</b>');
    expect(frames(webPreview('<frameset><frame src=https://x.example/f></frameset>'))).toBe(0);
  });
  it('a page of a .brickweb', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    const { wholePage, Finder } = await import('../src/web/brickweb/page');
    for (const p of PAGES) for (const marks of [true, false]) {
      const bytes = new TextEncoder().encode(`<!doctype html><body><p>Hi</p>${p}`);
      const files = { paths: () => ['index.html'], info: () => ({ size: bytes.length, type: 'text/html' }), read: async () => bytes };
      expect(frames((await wholePage(new Finder(files as never), 'index.html', marks)).html), p).toBe(0);
    }
  });
});
