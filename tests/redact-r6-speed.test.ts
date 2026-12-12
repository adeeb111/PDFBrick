// Round 6 (R5R-11): redacting one word in a LibreOffice file never finished. The box drawn over the mark is a stream
// pdf-lib packs as it writes; reading it for the fonts the page still uses gave its packed bytes, and a byte 0xA0 among
// them stopped the content reader moving on. Each case must finish in a few seconds.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { PDFArray, PDFDocument, PDFName, PDFStream, rgb } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { installCanvas } from './helpers/offscreen-canvas';
import { recover } from './helpers/recover-secret';
import { redact } from '../src/secure/redact';
import { plainContents } from '../src/inspect/stream';
installCanvas();

describe('redaction finishes', () => {
  it('a page whose content has a stray 0xA0 byte between operators', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]);
    const f = doc.context.register(doc.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica', Encoding: 'WinAnsiEncoding' }));
    page.node.set(PDFName.of('Resources'), doc.context.obj({ Font: { F1: f } }));
    const s = 'BT /F1 12 Tf 100 700 Td (Zeltrax) Tj ET   BT /F1 12 Tf 100 500 Td (Keep) Tj ET';
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(Uint8Array.from(s, c => c.charCodeAt(0)))));
    const t0 = Date.now();
    const r = await redact(nodeRenderer(), await doc.save({ useObjectStreams: false }), new Map([[0, [{ x: 98, y: 80, w: 50, h: 17 }]]]), false, []);
    expect(Date.now() - t0).toBeLessThan(10000);
    expect(r.passed).toBe(true);
    expect(await recover(r.out, 'Zeltrax')).toEqual([]);
  }, 15000);

  it('a box drawn by pdf-lib reads as its operators, not its packed bytes', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([612, 792]);
    page.drawRectangle({ x: 10, y: 10, width: 30, height: 30, color: rgb(0, 0, 0) });
    const c = page.node.Contents(), list = c instanceof PDFArray ? c.asArray().map(x => doc.context.lookup(x)) : [c];
    const text = list.map(st => new TextDecoder('latin1').decode(plainContents(st as PDFStream))).join('\n');
    expect(text).toMatch(/\bh\s+f\b/);
  });

  const W = '/home/claude/verapdf/in/w.pdf';
  it.skipIf(!existsSync(W))('the word "about" on page 1 of LibreOffice\'s w.pdf', async () => {
    const t0 = Date.now();
    const r = await redact(nodeRenderer(), new Uint8Array(readFileSync(W)), new Map([[0, [{ x: 132.224, y: 91.558764, w: 27.640000000000015, h: 14.284000000000006 }]]]), false, []);
    expect(Date.now() - t0).toBeLessThan(10000);
    expect(r.passed).toBe(true);
    expect(JSON.stringify(r.checks)).not.toContain('Pages turned into pictures');
  }, 15000);
});
