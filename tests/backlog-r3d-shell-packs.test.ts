// Round-3 backlog, phase 2: the Linux pack's download has a size cap, like the meaning model's (H8-2, in part).
import { describe, it, expect } from 'vitest';

type Packs = { MOST: number; capped(size: number): void; page(md: string): { name: string; about: string; examples: [string, string][] } | null };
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
  it('reads a tldr page into its name, what it does and its examples', async () => {
    const { page } = await load();
    const md = '# tar\n\n> Archiving utility.\n> More information: <https://example.org>.\n\n- Create an archive:\n\n`tar cf {{target.tar}} {{file1}}`\n';
    expect(page(md)).toEqual({ name: 'tar', about: 'Archiving utility.', examples: [['Create an archive', 'tar cf target.tar file1']] });
    expect(page('no heading')).toBeNull();
  });
});
