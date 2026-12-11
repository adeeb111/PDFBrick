// Round-3 backlog, shell group: the build's model fetch checks a file already on disk as it checks a fetched one, and
// refuses a model whose numbers the app cannot read (H8-3, H8-4).
import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';

const mod = await import('../scripts/fetch-meaning.mjs' as string) as { check(n: string, b: Buffer): void; verify(n: string, b: Buffer, sums?: Record<string, string>): string };
const model = (dtype: string) => { const head = Buffer.from(JSON.stringify({ embeddings: { dtype, shape: [2, 4], data_offsets: [0, 8] } })); const n = Buffer.alloc(8); n.writeBigUInt64LE(BigInt(head.length)); return Buffer.concat([n, head, Buffer.alloc(8)]); };
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

describe('fetch-meaning', () => {
  it('H8-4: a model stored as anything but F32 or F16 is refused at build time', () => {
    const say = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(() => mod.check('model.safetensors', model('F32'))).not.toThrow();
      expect(() => mod.check('model.safetensors', model('F16'))).not.toThrow();
      expect(() => mod.check('model.safetensors', model('BF16'))).toThrow(/BF16/);
    } finally { say.mockRestore(); }
  });
  it('H8-3: a file is the tested one only if its SHA-256 matches (what a copy already on disk is now held to)', () => {
    const say = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const b = model('F32');
      expect(mod.verify('model.safetensors', b, { 'model.safetensors': sha(b) })).toBe(sha(b));
      expect(() => mod.verify('model.safetensors', b.subarray(0, b.length - 1), { 'model.safetensors': sha(b) })).toThrow(/not the file that was tested/);
    } finally { say.mockRestore(); }
  });
});

describe('qualification reports', () => {
  it('PB-D05: each report writes the number of rounds the test runs, not a fixed 3', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['office-cycles', 'office-cycles-word', 'office-cycles-word-2']) {
      const src = readFileSync(`tests/qualification/${f}.test.ts`, 'utf8');
      expect(src, f).toMatch(/rounds: ROUNDS\b/);
      expect(src, f).not.toMatch(/rounds: \d/);
    }
  });
});
