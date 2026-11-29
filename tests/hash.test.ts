import { describe, it, expect } from 'vitest';
import { md5, fingerprints } from '../src/inspect/hash';
const enc = (s: string) => new TextEncoder().encode(s);

describe('fingerprints', () => {
  it('MD5 matches the standard test values', () => {
    expect(md5(enc(''))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5(enc('The quick brown fox jumps over the lazy dog'))).toBe('9e107d9d372bb6826bd81d3542a419d6');
    expect(md5(enc('a'.repeat(1000)))).toBe('cabe45dcc9ae5b66ba86600cca6b8ba8');
  });
  it('SHA values come from the built-in crypto', async () => {
    const f = await fingerprints(enc('abc'));
    expect(f['SHA-256']).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(f['SHA-1']).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
  });
});
