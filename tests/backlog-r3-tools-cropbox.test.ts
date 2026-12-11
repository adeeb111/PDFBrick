// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { PDFDocument, StandardFonts, PDFOperator, PDFNumber } from 'pdf-lib';
import { Stamper } from '../src/tools/_text';
import { preflight } from '../src/inspect/preflight';
import { shownWidth } from '../src/inspect/detective';
import { hiddenPages } from '../src/agent/hidden';

vi.mock('../src/app/state', () => ({ state: { prefs: {} }, controller: {}, renderer: {} }));
const { printMarks } = await import('../src/publish/build');

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));

describe('Sizes on a cropped page', () => {
  it('stamps lay out on the page as shown (T49-1)', async () => {
    const d = await PDFDocument.create();
    const p = d.addPage([612, 792]); p.setCropBox(72, 72, 468, 648);
    expect(Stamper.size(p)).toEqual({ w: 468, h: 648 });
  });
  it('print marks frame the page as shown, not the hidden media area (T49-2)', async () => {
    const d = await PDFDocument.create();
    d.addPage([612, 792]).setCropBox(72, 72, 468, 648);
    const out = await PDFDocument.load(await printMarks(await d.save(), 9, true));
    const tb = out.getPage(0).getTrimBox(), cb = out.getPage(0).getCropBox();
    expect([tb.x, tb.y, tb.width, tb.height]).toEqual([72, 72, 468, 648]);
    expect([cb.x, cb.y, cb.width, cb.height]).toEqual([72 - 27, 72 - 27, 468 + 54, 648 + 54]);
  });
  it('print preflight sees pages cropped to another size (T49-7)', async () => {
    const d = await PDFDocument.create();
    d.addPage([595, 842]); d.addPage([595, 842]); d.addPage([595, 842]).setCropBox(0, 0, 420, 595);
    const r = await preflight(await d.save(), 'print');
    const sizes = r.checks.find(c => c.id === 'sizes');
    expect(sizes?.level).toBe('warn');
  });
  it('a cropped searchable scan is read as OCR, not as hidden text (T50-2)', async () => {
    const d = await PDFDocument.create();
    const p = d.addPage([612, 792]); p.setCropBox(72, 72, 468, 648);
    p.drawImage(await d.embedPng(PNG), { x: 72, y: 72, width: 468, height: 648 });
    const font = await d.embedFont(StandardFonts.Helvetica);
    p.pushOperators(PDFOperator.of('BT' as never), PDFOperator.of('Tr' as never, [PDFNumber.of(3)]));
    p.drawText('scanned words', { x: 100, y: 400, font, size: 12 });
    p.pushOperators(PDFOperator.of('ET' as never));
    expect(shownWidth(p)).toBe(468);
    const hidden = await hiddenPages(await d.save(), [1]);
    expect(hidden.get(1)).toBeUndefined();
  });
});
