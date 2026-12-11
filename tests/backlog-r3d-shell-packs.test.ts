// Round-3 backlog, phase 2: the Linux pack's download has a size cap and a fixed release with its SHA-256, like the meaning model's (H8-2).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

type Packs = { TAG: string; SHA256: string; pinned(zip: Uint8Array): string; MOST: number; capped(size: number): void; page(md: string): { name: string; about: string; examples: [string, string][] } | null };
const load = () => import('../scripts/fetch-packs.mjs' as string) as Promise<Packs>;

describe('fetch-packs', () => {
  it('can be read without fetching, and stops at a zip over 80 MB', async () => {
    const { MOST, capped } = await load();
    expect(MOST).toBe(80 * 1024 * 1024);
    expect(() => capped(MOST + 1)).toThrow(/larger than expected/);
    expect(() => capped(MOST)).not.toThrow();
    /* a server that does not say the size is counted after the download */
    expect(() => capped(NaN)).not.toThrow();
  });
  it('fetches one tagged tldr release and stops on any other file (H8-2)', async () => {
    const { TAG, SHA256, pinned } = await load();
    expect(TAG).toMatch(/^v\d+\.\d+/);
    expect(SHA256).toMatch(/^[0-9a-f]{64}$/);
    const src = readFileSync('scripts/fetch-packs.mjs', 'utf8');
    expect(src).not.toMatch(/releases\/latest/);
    expect(src).toContain('releases/download/${TAG}/tldr.zip');
    expect(() => pinned(new Uint8Array([1, 2, 3]))).toThrow(/not the file that was checked/);
  });
  it('reads a tldr page into its name, what it does and its examples', async () => {
    const { page } = await load();
    const md = '# tar\n\n> Archiving utility.\n> More information: <https://example.org>.\n\n- Create an archive:\n\n`tar cf {{target.tar}} {{file1}}`\n';
    expect(page(md)).toEqual({ name: 'tar', about: 'Archiving utility.', examples: [['Create an archive', 'tar cf target.tar file1']] });
    expect(page('no heading')).toBeNull();
  });
});
