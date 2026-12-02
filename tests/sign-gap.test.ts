import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFNumber, degrees } from 'pdf-lib';
import { readIdentity } from '../src/secure/certs';
import { signPdf, checkSignatures } from '../src/secure/sign-pdf';
import { judge } from '../src/secure/sig-words';

const id = readIdentity(new Uint8Array(fs.readFileSync('tests/fixtures/sign/signer-aes.p12')), 'test-only');
const plain = async (rotate = 0) => { const d = await PDFDocument.create(); d.addPage([612, 792]).setRotation(degrees(rotate)); return d.save(); };
const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b);

describe('signatures', () => {
  it('text written into the unsigned padding after signing makes the signature not valid, and is not shown (PT-039)', async () => {
    const signed = await signPdf(await plain(), id, { visible: 'none' });
    const t = latin(signed), r = /\/ByteRange\s*\[\s*0\s+(\d+)\s+(\d+)/.exec(t)!;
    const gapEnd = Number(r[2]) - 1, zeros = t.lastIndexOf('00000000000000000000000000000000000000000000000000000000000000000000000000000000', gapEnd);
    const inject = '> /Reason (Approved: pay 1,000,000 dollars) /Location (Head office) /Junk <';
    const bytes = signed.slice();
    for (let i = 0; i < inject.length; i++) bytes[zeros + i] = inject.charCodeAt(i);
    const [s] = await checkSignatures(bytes);
    expect(s.reason).toBe('');
    expect(s.location).toBe('');
    expect(judge(s).verdict).toBe('bad');
    // the untouched file still checks
    expect(judge((await checkSignatures(signed))[0]).verdict).not.toBe('bad');
  });

  it('a box at the bottom right of a turned page is at the bottom right as shown, and drawn upright (PT-280)', async () => {
    const signed = await signPdf(await plain(90), id, { visible: 'bottom-right' });
    const d = await PDFDocument.load(signed);
    const w = [...d.context.enumerateIndirectObjects()].map(([, o]) => o).find(o => o instanceof PDFDict && o.get(PDFName.of('FT'))?.toString() === '/Sig') as PDFDict;
    const [x1, y1, x2, y2] = (w.lookup(PDFName.of('Rect')) as PDFArray).asArray().map(n => (n as PDFNumber).asNumber());
    // turned 90 degrees: shown x runs along PDF y, shown y down along PDF x. Bottom right as shown = high PDF x, high PDF y
    expect(x2 - x1).toBe(54); expect(y2 - y1).toBe(200);
    expect(x2).toBeGreaterThan(560); expect(y2).toBeGreaterThan(700);
    const ap = ((w.lookup(PDFName.of('AP')) as PDFDict).lookup(PDFName.of('N')) as unknown as { dict: PDFDict }).dict;
    expect(ap.lookup(PDFName.of('Matrix'))?.toString()).toBe('[ 0 1 -1 0 0 0 ]');
  });
});
