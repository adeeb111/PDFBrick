// Round 3 follow-up (office group), T39-4b: a signature dictionary stored in a compressed object stream is not in the
// file's raw bytes; the signed-file check unpacks object streams (up to a cap) and finds it there.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFHexString, PDFNumber, PDFString } from 'pdf-lib';
import { zlibSync, strToU8 } from 'fflate';
import { looksSigned, holdsSignature, INFLATE_CAP } from '../src/inspect/looks-signed';
import { isSigned } from '../src/inspect/doc-tests';

const latin1 = (b: Uint8Array) => new TextDecoder('latin1').decode(b);

/** A one-page PDF written with object streams; with `sig`, a signature dictionary and the field that holds it. */
async function packed(sig: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  if (sig) {
    const ctx = doc.context;
    const v = ctx.register(ctx.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached', ByteRange: [0, 10, 20, 30].map(n => PDFNumber.of(n)), Contents: PDFHexString.of('00'.repeat(16)), M: PDFString.of('D:20260101000000Z') }));
    const field = ctx.register(ctx.obj({ FT: 'Sig', T: PDFString.of('Signature1'), V: v, Type: 'Annot', Subtype: 'Widget', Rect: [0, 0, 0, 0], P: doc.getPage(0).ref }));
    doc.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [field], SigFlags: 3 }));
  }
  return doc.save({ useObjectStreams: true });
}

describe('a signature packed in a compressed object stream (T39-4b)', () => {
  it('is not in the raw bytes, and is found', async () => {
    const b = await packed(true);
    expect(latin1(b)).not.toMatch(/\/ByteRange/);
    expect(latin1(b)).toMatch(/\/ObjStm/);
    expect(looksSigned(b)).toBe(true);
  });

  it('an unsigned file with object streams is not taken as signed', async () => {
    expect(looksSigned(await packed(false))).toBe(false);
  });

  it('a file that cannot be parsed is still read for a packed signature', async () => {
    /* (no PDF header: the PDF reader gives up, and the raw bytes are read instead) */
    const broken = async (sig: boolean) => { const b = await packed(sig); b.set(strToU8('XXXXX'), 0); return b; };
    expect(await isSigned(await broken(true))).toBe(true);
    expect(await isSigned(await broken(false))).toBe(false);
  });

  it('a hand-written object stream, with its name escaped and its length given indirectly', () => {
    const body = zlibSync(strToU8('5 0 <</Type/Sig/ByteRange[0 1 2 3]/Contents<00>>>'));
    const head = strToU8('%PDF-1.7\n4 0 obj\n<</Type/Obj#53tm/N 1/First 4/Filter/FlateDecode/Length 9 0 R>>\nstream\n');
    const tail = strToU8('\nendstream\nendobj\n%%EOF\n');
    const b = new Uint8Array(head.length + body.length + tail.length);
    b.set(head); b.set(body, head.length); b.set(tail, head.length + body.length);
    expect(looksSigned(b)).toBe(true);
  });

  it('what counts as a signature once unpacked', () => {
    expect(holdsSignature('<</Type /Sig /Contents <00>>>')).toBe(true);
    expect(holdsSignature('<</FT/Sig/T(S1)/V 12 0 R>>')).toBe(true);
    /* an empty signature field, and a form's flags, are no signature */
    expect(holdsSignature('<</FT/Sig/T(S1)/Rect[0 0 1 1]>> <</SigFlags 3>> <</Type/Signature>>')).toBe(false);
  });

  it('unpacking stops at the cap', () => {
    expect(INFLATE_CAP).toBe(64 << 20);
    /* 80 MB of spaces, then the signature: past the cap, so not unpacked that far */
    const big = new Uint8Array((80 << 20) + 64).fill(0x20);
    big.set(strToU8('/ByteRange [0 1 2 3]'), 80 << 20);
    const body = zlibSync(big, { level: 1 });
    const head = strToU8('%PDF-1.7\n4 0 obj\n<</Type/ObjStm/N 1/First 4/Filter/FlateDecode>>\nstream\n');
    const tail = strToU8('\nendstream\nendobj\n');
    const b = new Uint8Array(head.length + body.length + tail.length);
    b.set(head); b.set(body, head.length); b.set(tail, head.length + body.length);
    expect(looksSigned(b)).toBe(false);
  });
});
