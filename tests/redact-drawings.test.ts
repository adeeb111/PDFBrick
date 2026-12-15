// Redact and PDFBrick's own drawings: a text box kept editable holds its words in the file beside the page, and a later
// save draws it again from there. After redacting, none of that may be left.
import { it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { emptyPage, type DPage } from '../src/draw/model';
import { saveDrawingsOp, readDrawings } from '../src/draw/pdf';
import { nodeRenderer } from './helpers/node-pdfium';
import { redact } from '../src/secure/redact';

it('a redacted page keeps no editable copy of a drawing\'s words, nor the list a save would draw it again from', async () => {
  const d = await PDFDocument.create(); d.addPage([400, 400]);
  const page: DPage = { ...emptyPage(), boxes: [{ id: 'A', text: 'Jane Roe', shape: 'box', x: 100, y: 100, w: 160, h: 40 } as never] };
  const bytes = await saveDrawingsOp(new Map([[0, page]]), 'editable').run(await d.save(), new AbortController().signal);
  expect([...(await readDrawings(bytes)).values()][0].boxes[0].text).toBe('Jane Roe');
  /* the mark over the whole box, as the page is shown (y down): a box running past the mark's edge would make the page
     a picture */
  const res = await redact(nodeRenderer(), bytes, new Map([[0, [{ x: 10, y: 74, w: 280, h: 52 }]]]), false, ['Jane Roe']);
  expect(res.passed).toBe(true);
  expect((await readDrawings(res.out)).size).toBe(0);
  const back = await PDFDocument.load(res.out);
  for (const k of ['PDFBrickDrawing', 'PDFBrickArt']) expect(back.catalog.get(PDFName.of(k))).toBeUndefined();
  for (const [, o] of back.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream) expect(new TextDecoder('latin1').decode(decodePDFRawStream(o).decode())).not.toMatch(/Jane Roe/);
}, 60_000);
