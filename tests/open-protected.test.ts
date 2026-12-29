/* A PDF its publisher protected (DRM, or a certificate) is said to be protected, never called damaged: PDFBrick cannot
   unlock it, and there is nothing wrong with the file. Password locks and really damaged files stay as they were. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { checkPdf } from '../src/core/damage';
import { publisherLock } from '../src/core/publisher-lock';

const latin = (b: Uint8Array) => Buffer.from(b).toString('latin1'), bytes = (s: string) => new Uint8Array(Buffer.from(s, 'latin1'));
const fx = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/damaged/${n}`));

/** A synthetic protected file. `packed`: its page list sits in a scrambled object stream, as newer files have it. */
async function guarded(filter: string, packed: boolean): Promise<Uint8Array> {
  const d = await PDFDocument.create(); d.addPage(); d.addPage();
  let s = latin(await d.save({ useObjectStreams: packed }));
  if (packed) s = s.replace(/(\/Type \/ObjStm[\s\S]*?stream\r?\n)([\s\S]*?)(\r?\nendstream)/, (_, a: string, b: string, c: string) => a + [...b].map(x => String.fromCharCode(x.charCodeAt(0) ^ 0x5a)).join('') + c);
  s = s.replace(/\/Root (\d+ \d+ R)/, '/Root $1 /Encrypt 900 0 R');
  return bytes(s.replace(/%PDF-1\.7\n[^\n]*\n/, m => `${m}900 0 obj\n<< /Filter /${filter} /V 4 /Length 128 >>\nendobj\n`));
}

describe('a PDF protected by its publisher', () => {
  it.each([['Some.Handler', true, { by: 'drm' }], ['Some.Handler', false, { by: 'drm' }], ['FOPN_foweb', true, { by: 'drm', system: 'FileOpen' }], ['Adobe.PubSec', true, { by: 'certificate' }]] as const)('%s (packed: %s) is told as protected', async (filter, packed, lock) => {
    expect(await publisherLock(await guarded(filter, packed))).toEqual(lock);
  });
  it('one the reader stumbles over is told as protected too, where it was called damaged', async () => {
    const odd = (s: string) => bytes(s.replace(/\nxref\n/, '\n901 0 obj\n<< /Odd \nxref\n'));
    const locked = odd(latin(await guarded('Some.Handler', false)));
    expect(await checkPdf(locked)).toBe('damaged');
    expect(await publisherLock(locked)).toEqual({ by: 'drm' });
    expect(await publisherLock(odd(latin(await guarded('Standard', false))))).toBeNull();
  });
  it('a password lock, a whole file and a damaged file are not', async () => {
    for (const n of ['08-password-open-qa1234.pdf', '09-owner-locked-noprint.pdf', 'encrypted-objstm.pdf', 'owner-only-objstm.pdf', '01-multipage-bookmarks-links.pdf', '13-bitflipped.pdf', '10-truncated.pdf']) expect(await publisherLock(fx(n)), n).toBeNull();
    expect(await publisherLock(await guarded('Standard', true))).toBeNull();
  });
});
