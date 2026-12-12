// Review S-05 and S-06: objects nothing points to (an old form answer's drawing, a deleted page) are not kept in the
// saved file, and a signed file keeps its bytes.
import { it, expect, describe } from 'vitest';
import { PDFDocument, PDFRawStream, PDFName, PDFArray, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { fillForm } from '../src/core/pages-tools';
import { rotate, deletePages } from '../src/core/ops';
import { DocumentController, MemoryWriter, type Operation } from '../src/core/controller';
import { withoutUnusedObjects } from '../src/core/gc';
import { emptyPage, type DPage } from '../src/draw/model';
import { saveDrawingsOp } from '../src/draw/pdf';

const dec = (o: PDFRawStream) => { try { return new TextDecoder('latin1').decode(decodePDFRawStream(o).decode()); } catch { return ''; } };
/** How often a text is in the file: in any stream (as text or as hex) or in the raw bytes. */
async function hits(bytes: Uint8Array, needle: string) {
  const d = await PDFDocument.load(bytes, { updateMetadata: false });
  const hx = [...needle].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  const has = (s: string) => s.includes(needle) || s.toLowerCase().includes(hx);
  let n = 0;
  for (const [, o] of d.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && has(dec(o))) n++;
  if (new TextDecoder('latin1').decode(bytes).includes(needle)) n++;
  return n;
}
async function formPdf() {
  const doc = await PDFDocument.create(), page = doc.addPage([612, 792]);
  doc.getForm().createTextField('ssn').addToPage(page, { x: 50, y: 700, width: 200, height: 20 });
  return doc.save();
}
const fill = (v: string): Operation => ({ kind: 'fill-form', label: 'fill', run: async b => (await fillForm(b, { ssn: v })).bytes });
const limits = { maxRevisions: 30, maxRevisionBytes: 1e9, operationTimeoutMs: 60_000 };

describe('S-05 unused objects', () => {
  it('a corrected form answer leaves no copy of the old one', async () => {
    const r1 = await fillForm(await formPdf(), { ssn: '123-45-6789' });
    const r2 = await fillForm(r1.bytes, { ssn: 'XXX' });
    expect(await hits(r2.bytes, '123-45-6789')).toBe(0);
    expect((await PDFDocument.load(r2.bytes)).getForm().getTextField('ssn').getText()).toBe('XXX');
  }, 60_000);

  it('filling and saving 20 times does not grow the file, through the controller too', async () => {
    const c = new DocumentController(limits), w = new MemoryWriter();
    const id = await c.open('f.pdf', await formPdf());
    const sizes: number[] = [];
    for (let i = 0; i < 20; i++) {
      await c.apply(id, fill(`value-${i}-${'x'.repeat(i % 3)}`));
      await c.save(id, w);
      sizes.push(w.files.get('f.pdf')!.byteLength);
    }
    expect(sizes[19] - sizes[0]).toBeLessThan(100);
    expect(await hits(w.files.get('f.pdf')!, 'value-0-')).toBe(0);
  }, 60_000);

  it('an object nothing points to does not survive a change through the controller', async () => {
    const doc = await PDFDocument.create(); doc.addPage([300, 300]);
    doc.context.register(doc.context.flateStream('SECRET-ORPHAN'));
    const c = new DocumentController(limits);
    const id = await c.open('o.pdf', await doc.save());
    await c.apply(id, rotate([0], 90));
    expect(await hits(c.current(id).bytes, 'SECRET-ORPHAN')).toBe(0);
    expect(c.current(id).pageCount).toBe(1);
  }, 60_000);

  it('a new document is tidied when it is opened, a file from disk is kept as it is', async () => {
    const doc = await PDFDocument.create(); doc.addPage([300, 300]);
    doc.context.register(doc.context.flateStream('SECRET-ORPHAN'));
    const bytes = await doc.save(), c = new DocumentController(limits);
    const disk = await c.open('d.pdf', bytes), fresh = await c.open('n.pdf', bytes, false);
    expect(c.current(disk).bytes).toEqual(bytes);
    expect(await hits(c.current(fresh).bytes, 'SECRET-ORPHAN')).toBe(0);
  }, 60_000);

  it('a change that changes nothing stays no change', async () => {
    const doc = await PDFDocument.create(); doc.addPage([300, 300]);
    doc.context.register(doc.context.flateStream('SECRET-ORPHAN'));
    const c = new DocumentController(limits), id = await c.open('o.pdf', await doc.save());
    const base = c.current(id);
    expect(await c.apply(id, { kind: 'noop', label: 'nothing', run: async b => b })).toBe(base);
  }, 60_000);

  it('a signed file keeps its bytes, unused objects and all', async () => {
    const doc = await PDFDocument.create(); doc.addPage([300, 300]);
    doc.context.register(doc.context.flateStream('SECRET-ORPHAN'));
    const sig = doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 10, 20, 30] }));
    doc.catalog.set(PDFName.of('TestSig'), sig);
    const signed = await doc.save();
    const back = await PDFDocument.load(signed, { updateMetadata: false });
    expect(await withoutUnusedObjects(back, signed)).toBeNull();
    const c = new DocumentController(limits), id = await c.open('s.pdf', await formPdf());
    const rev = await c.apply(id, { kind: 'sign', label: 'signed', run: async () => signed });
    expect(rev.bytes).toEqual(signed);
  }, 60_000);

  it('a file written without object streams is written again without them', async () => {
    const doc = await PDFDocument.create(); doc.addPage([300, 300]);
    doc.context.register(doc.context.flateStream('SECRET-ORPHAN'));
    const bytes = await doc.save({ useObjectStreams: false });
    const out = await withoutUnusedObjects(await PDFDocument.load(bytes, { updateMetadata: false }), bytes);
    expect(out).not.toBeNull();
    expect(new TextDecoder('latin1').decode(out!)).toMatch(/\nxref\n/);
    expect(await hits(out!, 'SECRET-ORPHAN')).toBe(0);
  }, 60_000);
});

describe('S-06 deleted pages with saved editable drawings', () => {
  it("a deleted page's content leaves the file", async () => {
    const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 3; i++) doc.addPage([400, 400]).drawText(`CONFIDENTIAL-P${i + 1}`, { x: 40, y: 300, size: 14, font });
    const base = await doc.save();
    const pg: DPage = { ...emptyPage(), boxes: [{ id: 'A', text: 'box', shape: 'box', x: 100, y: 100, w: 100, h: 40 } as never] };
    const b1 = await saveDrawingsOp(new Map([[1, pg]]), 'editable').run(base, new AbortController().signal);
    const b2 = await deletePages([1]).run(b1);
    expect((await PDFDocument.load(b2)).getPageCount()).toBe(2);
    expect(await hits(b2, 'CONFIDENTIAL-P2')).toBe(0);
    expect(await hits(b2, 'CONFIDENTIAL-P3')).toBeGreaterThan(0);
    const next: DPage = { ...emptyPage(), boxes: [{ id: 'B', text: 'b', shape: 'box', x: 10, y: 10, w: 50, h: 20 } as never] };
    const b3 = await saveDrawingsOp(new Map([[0, next]]), 'editable').run(b2, new AbortController().signal);
    expect(await hits(b3, 'CONFIDENTIAL-P2')).toBe(0);
  }, 60_000);

  it('art drawn on a page that stays is still listed, so the next save replaces it', async () => {
    const doc = await PDFDocument.create(); for (let i = 0; i < 3; i++) doc.addPage([400, 400]);
    const pg: DPage = { ...emptyPage(), boxes: [{ id: 'A', text: 'box', shape: 'box', x: 100, y: 100, w: 100, h: 40 } as never] };
    const b1 = await saveDrawingsOp(new Map([[0, pg], [2, pg]]), 'editable').run(await doc.save(), new AbortController().signal);
    const b2 = await deletePages([1]).run(b1);
    const d2 = await PDFDocument.load(b2);
    expect((d2.catalog.lookup(PDFName.of('PDFBrickArt')) as PDFArray).size()).toBe(4);
  }, 60_000);
});
