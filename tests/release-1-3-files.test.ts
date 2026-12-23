// Odd files and what is looked for in them, found in the check before 1.3: a crop box larger than the page, lines before
// a PDF's header, a wrong page count, and phone numbers from other countries.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFDict, PDFName, PDFNumber, rgb } from 'pdf-lib';
import { nodeRenderer } from './helpers/node-pdfium';
import { installCanvas } from './helpers/offscreen-canvas';
import { recover } from './helpers/recover-secret';
import { redact } from '../src/secure/redact';
import { visibleBox } from '../src/core/page-size';
import { bestReading, checkPdf, fromHeader } from '../src/core/damage';
import { PATTERNS } from '../src/secure/mark-words';
import { newSite, put, standalone } from '../src/web/site';
import type { Renderer } from '../src/engine/pdfium';
installCanvas();

describe('a crop box that reaches past the page', () => {
  it('is cut to the page, as the page is shown; an ordinary one is left as it is', async () => {
    const d = await PDFDocument.create(), p = d.addPage([400, 500]);
    p.setCropBox(-50, -50, 500, 600); expect(visibleBox(p)).toEqual({ x: 0, y: 0, width: 400, height: 500 });
    p.setCropBox(10, 20, 100, 200); expect(visibleBox(p)).toMatchObject({ x: 10, y: 20, width: 100, height: 200 });
    p.setCropBox(900, 900, 50, 50); expect(visibleBox(p)).toEqual({ x: 0, y: 0, width: 400, height: 500 });
  });
  it('Redact takes out what was marked, not what stands beside it', async () => {
    const d = await PDFDocument.create(), p = d.addPage([400, 500]);
    p.drawText('SECRET', { x: 100, y: 380, size: 20 }); p.drawText('KEPT', { x: 100, y: 330, size: 20, color: rgb(0, 0, 0) });
    p.setCropBox(-50, -50, 500, 600);
    const r = await nodeRenderer();
    const out = await redact(r as unknown as Renderer, await d.save(), new Map([[0, [{ x: 95, y: 98, w: 110, h: 28 }]]]) as never, false);
    expect((await recover(out.out, 'KEPT')).length).toBeGreaterThan(0); expect(await recover(out.out, 'SECRET')).toEqual([]);
  });
});

it('a file with many lines before its header opens from the header on', async () => {
  const d = await PDFDocument.create(); d.addPage(); const pdf = await d.save(), pre = new Uint8Array(3000).fill(65), all = new Uint8Array([...pre, ...pdf]);
  expect(fromHeader(all)).toEqual(pdf);
  expect(fromHeader(pdf)).toBe(pdf);
  const few = new Uint8Array([...pre.slice(0, 500), ...pdf]); expect(fromHeader(few)).toBe(few);
});

it('a file with a wrong page count, which the page renderer cannot read, opens with the right one', async () => {
  const d = await PDFDocument.create(); for (let i = 0; i < 3; i++) d.addPage().drawText(`p${i}`);
  await d.flush(); d.catalog.lookup(PDFName.of('Pages'), PDFDict).set(PDFName.of('Count'), PDFNumber.of(9));
  const best = await bestReading(await d.save(), async () => null);
  expect(best).toMatchObject({ pages: 3, declared: 9, repaired: true });
  expect(await checkPdf(best!.bytes)).toBe('ok');
});

it('phone numbers of other countries are found whole, and longer numbers and dates are not', () => {
  const re = () => new RegExp(PATTERNS.find(p => p[0] === 'phone')![2], 'g');
  for (const n of ['+44 20 7946 0958', '+33 1 23 45 67 89', '+49 (0)30 1234567', '020 7946 0958', '01 23 45 67 89', '613-555-0142', '+1 (613) 555-0142', '00 44 20 7946 0958']) expect(`Call ${n} today`.match(re())?.map(x => x.trim()), n).toEqual([n]);
  for (const n of ['IMSI 123456789012345', '2026-12-22', 'Total 1,234.50', '192.0.2.10', '12 34 56']) expect(n.match(re()), n).toBeNull();
});

it('looking at a web page here asks no other site for anything', () => {
  const s = newSite('x', [], x => x), page = 'index.html';
  put(s, page, new TextEncoder().encode('<!DOCTYPE html><html><head><link rel="preconnect" href="https://a.example"><link rel="stylesheet" href="//b.example/x.css"></head><body><iframe src="https://c.example/v"></iframe><p>Hi <a href="https://d.example">out</a></p></body></html>'));
  const out = standalone(s, page);
  expect(out).not.toMatch(/[abc]\.example/); expect(out).toContain('d.example');
});
