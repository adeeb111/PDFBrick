/* Inspect ▸ Structure's reading of a file's own bytes (src/inspect/structure-scan.ts): saves counted by the chain of
   cross-reference sections, not by %%EOF; objects a later save deleted or changed; streams that pack objects; the
   hint stream of a linearized file. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { scanFile } from '../src/inspect/structure-scan';

const scan = (f: string) => scanFile(new Uint8Array(readFileSync(`tests/fixtures/inspect/${f}`)));

describe('structure scan', () => {
  it('a %%EOF inside a stream is not a save', () => { expect(scan('eofinstream.pdf').saves).toBe(1); });
  it('a linearized file saved once says once, and its hint stream is known', () => {
    const s = scan('lin.pdf');
    expect(s.saves).toBe(1);
    expect(s.hints.size).toBe(1);
    expect(s.versions).toEqual([]);
  });
  it('an incremental update: two saves, a deleted object, a changed one', () => {
    const s = scan('incr.pdf');
    expect(s.saves).toBe(2);
    expect(s.freed.has('5 0')).toBe(true);
    expect(s.replaced.has('4 0')).toBe(true);
    expect(s.earlier).toBeGreaterThan(0);
    expect(s.versions.length).toBe(1);
  });
  it('a cross-reference stream that deletes an object packed in an object stream', () => {
    const s = scan('xrefstm-free.pdf');
    expect(s.saves).toBe(2);
    expect(s.freed.has('5 0')).toBe(true);
  });
  it('text inside a stream that looks like an object start is not one', () => {
    const b = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Length 20 >>\nstream\n\n9 0 obj\n9 0 obj\nendstream\nendobj\nxref\n0 2\n0000000000 65535 f \n0000000009 00000 n \ntrailer\n<< /Size 2 >>\nstartxref\n80\n%%EOF\n');
    expect(scanFile(b).earlier).toBe(0);
  });
  it('object and cross-reference streams are found', () => {
    const kinds = scan('objstm.pdf').packed.map(p => p.kind).sort();
    expect(kinds).toEqual(['ObjStm', 'XRef']);
  });
});

describe('saves with something after the last one', () => {
  it('padding after the last %%EOF', () => { const s = scan('nulpad.pdf'); expect(s.saves).toBe(2); expect(s.versions.length).toBe(1); });
  it('a save cut short: the complete ones are still found', () => { const s = scan('broken.pdf'); expect(s.saves).toBe(2); expect(s.versions.length).toBeGreaterThan(0); });
});
