/* The bounded stream decoder every inspection engine uses (src/inspect/stream.ts): a small stream that unpacks to a
   huge one is cut at the ceiling, never unpacked whole; Preflight says when a page was too large to check in full. */
import { describe, it, expect } from 'vitest';
import { zlibSync } from 'fflate';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { decodeCapped } from '../src/inspect/stream';
import { preflight } from '../src/inspect/preflight';

/* 64 MB of spaces packs to about 64 KB */
let made: Uint8Array | undefined;
const bomb = () => (made ??= zlibSync(new Uint8Array(64 << 20).fill(0x20), { level: 9 }));

describe('decodeCapped', () => {
  it('stops a Flate bomb at the ceiling', async () => {
    const doc = await PDFDocument.create();
    const s = doc.context.stream(bomb(), { Filter: 'FlateDecode' }) as PDFRawStream;
    const d = decodeCapped(s, 1 << 20);
    expect(d.cut).toBe(true);
    expect(d.bytes.length).toBe(1 << 20);
  });
  it('unpacks a normal stream whole', async () => {
    const doc = await PDFDocument.create();
    const s = doc.context.stream(zlibSync(new TextEncoder().encode('BT /F1 12 Tf (Hi) Tj ET')), { Filter: 'FlateDecode' }) as PDFRawStream;
    const d = decodeCapped(s, 1 << 20);
    expect(d.cut).toBe(false);
    expect(new TextDecoder().decode(d.bytes)).toBe('BT /F1 12 Tf (Hi) Tj ET');
  });
  it('refuses a chain that could grow past the ceiling', async () => {
    const doc = await PDFDocument.create();
    const s = doc.context.stream(bomb(), { Filter: ['FlateDecode', 'ASCIIHexDecode'] }) as PDFRawStream;
    expect(() => decodeCapped(s, 1 << 20)).toThrow();
  });
});

describe('preflight on a bomb', () => {
  it('checks what it can and says the rest was too large', async () => {
    const doc = await PDFDocument.create(), p = doc.addPage([200, 200]);
    p.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(bomb(), { Filter: 'FlateDecode' })));
    const r = await preflight(await doc.save(), 'print');
    expect(r.checks.find(c => c.id === 'partly')?.level).toBe('info');
  }, 30_000);
});

describe('two filters in a row', () => {
  it('a stream packed twice is refused when it could grow past the ceiling', async () => {
    const doc = await PDFDocument.create();
    const s = doc.context.stream(zlibSync(bomb(), { level: 9 }), { Filter: ['FlateDecode', 'FlateDecode'] }) as PDFRawStream;
    expect(() => decodeCapped(s, 1 << 20)).toThrow();
  });
});
