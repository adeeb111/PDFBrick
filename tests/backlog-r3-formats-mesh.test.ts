// Round-3 backlog, formats group: OBJ and GLB reading (T127-5, T105-2, T107-4, T40-5, T107-3, T105-1, T114-1, T114-2).
import { describe, it, expect } from 'vitest';
import { strToU8 } from 'fflate';
import { readMesh, MAX_TRIS } from '../src/formats/mesh';

const enc = (s: string) => new TextEncoder().encode(s);

/** A GLB with the given accessors and data block; one triangle primitive using POSITION 0 (and indices when given). */
function glb(accessors: object[], bin: Uint8Array, bufferViews: object[], indices?: number) {
  const json = { asset: { version: '2.0' }, buffers: [{ byteLength: bin.length }], bufferViews, accessors, meshes: [{ primitives: [{ attributes: { POSITION: 0 }, ...(indices != null ? { indices } : {}) }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] };
  const j = strToU8(JSON.stringify(json)), jl = (j.length + 3) & ~3, bl = (bin.length + 3) & ~3, out = new Uint8Array(12 + 8 + jl + 8 + bl), d = new DataView(out.buffer);
  d.setUint32(0, 0x46546C67, true); d.setUint32(4, 2, true); d.setUint32(8, out.length, true);
  d.setUint32(12, jl, true); d.setUint32(16, 0x4E4F534A, true); out.fill(0x20, 20, 20 + jl); out.set(j, 20);
  d.setUint32(20 + jl, bl, true); d.setUint32(24 + jl, 0x004E4942, true); out.set(bin, 28 + jl);
  return out;
}
const tri = new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
const view = [{ buffer: 0, byteOffset: 0, byteLength: 36 }];

describe('OBJ', () => {
  it('a face line with a trailing comment still opens (T127-5)', () => {
    expect(readMesh('c.obj', enc('v 0 0 0\nv 1 0 0\nv 0 1 0 # top\nf 1 2 3 # a comment\n')).tri.length).toBe(3);
  });
  it('a vertex without three numbers leaves out the faces that use it, counted, and keeps the others (T105-2)', () => {
    const m = readMesh('n.obj', enc('v 0 0 0\nv 1 0 0\nv 0 1 0\nv 1 x 1\nf 1 2 3\nf 1 2 4\n'));
    expect(m.tri.length).toBe(3);
    expect(m.skipped).toBe(1);
    expect([...m.pos].every(Number.isFinite)).toBe(true);
  });
  it('refuses more vertices than a model may hold (T107-4)', () => {
    const many = 'v 0 0 0\n'.repeat(MAX_TRIS * 3 + 1) + 'f 1 2 3\n';
    expect(() => readMesh('big.obj', enc(many))).toThrow(/million triangles/);
  });
});

describe('GLB accessors', () => {
  it('reads a valid model', () => {
    expect(readMesh('ok.glb', glb([{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }], tri, view)).tri.length).toBe(3);
  });
  it('an accessor with no buffer view and no sparse data is zeros, as glTF says (T40-5)', () => {
    const m = readMesh('z.glb', glb([{ componentType: 5126, count: 3, type: 'VEC3' }], tri, view));
    expect(m.tri.length).toBe(3);
    expect([...m.pos].every(x => x === 0)).toBe(true);
  });
  it('a count larger than the data block is refused before any room is made for it (T107-3, T105-1)', () => {
    expect(() => readMesh('big.glb', glb([{ bufferView: 0, componentType: 5126, count: 10_000_000, type: 'VEC3' }], tri, view))).toThrow(/damaged or cut short|million/);
    expect(() => readMesh('past.glb', glb([{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3' }], tri, view))).toThrow(/damaged or cut short/);
  });
  it('a negative count or a missing accessor is a worded damage error (T114-2, T114-1)', () => {
    expect(() => readMesh('neg.glb', glb([{ bufferView: 0, componentType: 5126, count: -1, type: 'VEC3' }], tri, view))).toThrow(/damaged or cut short/);
    expect(() => readMesh('none.glb', glb([], tri, view))).toThrow(/damaged or cut short/);
    expect(() => readMesh('idx.glb', glb([{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }], tri, view, 5))).toThrow(/damaged or cut short/);
  });
});
