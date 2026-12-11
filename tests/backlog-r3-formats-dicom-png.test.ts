// Round-3 backlog, formats group: DICOM (T41-1 bits stored, T41-2 nested sequences, T112-1 cut header) and cleaning a
// damaged PNG (T105-7).
import { describe, it, expect } from 'vitest';
import { readDicom } from '../src/formats/dicom';
import { cleanPicture } from '../src/formats/photo-meta';

const LONG = new Set(['OB', 'OW', 'SQ', 'UN', 'UT']);
/** One explicit-VR little-endian element; len -1 writes the undefined length (for a sequence). */
function el(g: number, e: number, vr: string, body: number[], len = body.length) {
  const long = LONG.has(vr), h = new Uint8Array(long ? 12 : 8), d = new DataView(h.buffer);
  d.setUint16(0, g, true); d.setUint16(2, e, true); h[4] = vr.charCodeAt(0); h[5] = vr.charCodeAt(1);
  if (long) d.setUint32(8, len < 0 ? 0xFFFFFFFF : len, true); else d.setUint16(6, len, true);
  return [...h, ...body];
}
const us = (v: number) => [v & 255, v >> 8];
const mark = (e: number, len: number) => { const h = new Uint8Array(8), d = new DataView(h.buffer); d.setUint16(0, 0xFFFE, true); d.setUint16(2, e, true); d.setUint32(4, len, true); return [...h]; };
const ITEM = () => mark(0xE000, 0xFFFFFFFF), ITEM_END = () => mark(0xE00D, 0), SEQ_END = () => mark(0xE0DD, 0);
function dcm(...parts: number[][]) {
  const pre = new Uint8Array(132); pre.set([68, 73, 67, 77], 128);
  const syntax = [...new TextEncoder().encode('1.2.840.10008.1.2.1'), 0];
  return new Uint8Array([...pre, ...el(2, 0x10, 'UI', syntax), ...parts.flat()]);
}

describe('DICOM', () => {
  it('a signed 12-bit picture keeps its negative values (T41-1)', () => {
    const d = readDicom(dcm(el(0x28, 0x10, 'US', us(1)), el(0x28, 0x11, 'US', us(2)), el(0x28, 0x100, 'US', us(16)), el(0x28, 0x101, 'US', us(12)),
      el(0x28, 0x102, 'US', us(11)), el(0x28, 0x103, 'US', us(1)), el(0x7FE0, 0x10, 'OW', [0xFF, 0x0F, 0x00, 0x08])));
    expect([...d.image!.data]).toEqual([-1, -2048]);
  });
  it('unsigned 12-bit values read as before', () => {
    const d = readDicom(dcm(el(0x28, 0x10, 'US', us(1)), el(0x28, 0x11, 'US', us(2)), el(0x28, 0x100, 'US', us(16)), el(0x28, 0x101, 'US', us(12)),
      el(0x28, 0x103, 'US', us(0)), el(0x7FE0, 0x10, 'OW', [0xFF, 0x0F, 0x00, 0x08])));
    expect([...d.image!.data]).toEqual([4095, 2048]);
  });
  it("a sequence inside a sequence does not let the inner item's fields reach the top level (T41-2)", () => {
    const icon = el(0x88, 0x200, 'SQ', [...ITEM(), ...el(0x10, 0x10, 'SQ', [...ITEM(), ...el(8, 0x60, 'CS', [...'CT'].map(c => c.charCodeAt(0))), ...ITEM_END(), ...SEQ_END()], -1),
      ...el(0x28, 0x10, 'US', us(1)), ...ITEM_END(), ...SEQ_END()], -1);
    const d = readDicom(dcm(icon, el(0x28, 0x10, 'US', us(2)), el(0x28, 0x11, 'US', us(3)), el(0x28, 0x100, 'US', us(8)), el(0x7FE0, 0x10, 'OB', [1, 2, 3, 4, 5, 6])));
    expect(d.tags.filter(x => x.name === 'Rows').map(x => x.value)).toEqual(['2']);
    expect(d.image).toMatchObject({ w: 3, h: 2 });
  });
  it('a file cut inside a long field header says what is missing instead of refusing (T112-1)', () => {
    const whole = dcm(el(0x28, 0x10, 'US', us(1)), el(0x7FE0, 0x10, 'OB', [1, 2]));
    const d = readDicom(whole.subarray(0, whole.length - 4));
    expect(d.cut).toMatch(/7FE0,0010/);
    expect(d.tags.some(x => x.name === 'Rows')).toBe(true);
  });
});

/** A PNG made of chunks [type, data]. */
function png(chunks: [string, number[], number?][]) {
  const out: number[] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
  for (const [type, data, said] of chunks) { const n = said ?? data.length; out.push(n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255, ...[...type].map(c => c.charCodeAt(0)), ...data, 0, 0, 0, 0); }
  return new Uint8Array(out);
}
const has = (b: Uint8Array, s: string) => new TextDecoder('latin1').decode(b).includes(s);

describe('cleaning a damaged PNG (T105-7)', () => {
  it('a text part whose length runs past the end still goes, with the text before it', () => {
    const b = png([['IHDR', new Array(13).fill(0)], ['tEXt', [...'Author\0Me'].map(c => c.charCodeAt(0))], ['IDAT', [1, 2, 3]], ['tEXt', [...'GPS\0here'].map(c => c.charCodeAt(0))]]);
    const cut = b.subarray(0, b.length - 4);
    const view = new DataView(cut.buffer, cut.byteOffset); view.setUint32(cut.length - 16, 1000);
    const out = cleanPicture(cut);
    expect(has(out, 'Author')).toBe(false);
    expect(has(out, 'GPS')).toBe(false);
    expect(has(out, 'IDAT')).toBe(true);
  });
  it('a PNG with no end part is cleaned too', () => {
    const out = cleanPicture(png([['IHDR', new Array(13).fill(0)], ['tEXt', [...'Author\0Me'].map(c => c.charCodeAt(0))], ['IDAT', [1, 2, 3]]]));
    expect(has(out, 'Author')).toBe(false);
    expect(has(out, 'IDAT')).toBe(true);
  });
});
