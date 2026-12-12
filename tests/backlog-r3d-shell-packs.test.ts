// Round-3 backlog, phase 2: the Linux pack's download has a size cap and a fixed tldr commit and the pack's SHA-256, like the meaning model's (H8-2).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

type Packs = { COMMIT: string; SHA256: string; pinned(json: string): string; pack(files: Record<string, string>): { count: number; json: string }; MOST: number; capped(size: number): void; page(md: string): { name: string; about: string; examples: [string, string][] } | null };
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
  it('makes the pack from one fixed tldr commit and stops on any other pack (H8-2)', async () => {
    const { COMMIT, SHA256, pinned } = await load();
    expect(COMMIT).toMatch(/^[0-9a-f]{40}$/);
    expect(SHA256).toMatch(/^[0-9a-f]{64}$/);
    const src = readFileSync('scripts/fetch-packs.mjs', 'utf8');
    /* a release download can be replaced under the same tag, so none is used */
    expect(src).not.toMatch(/releases\//);
    expect(src).toContain("'fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', COMMIT");
    expect(src).toContain("'core.autocrlf=false'");
    expect(() => pinned('{}')).toThrow(/not the pack that was checked/);
  });
  it('builds the same pack whatever the line ends or the order the files come in', async () => {
    const { pack } = await load();
    const tar = '# tar\n\n> Archiving utility.\n\n- Create an archive:\n\n`tar cf {{a.tar}} {{f}}`\n';
    const lin = '# tar\n\n> Linux tar.\n\n- List:\n\n`tar tf {{a.tar}}`\n';
    const one = pack({ 'pages/common/tar.md': tar, 'pages/linux/tar.md': lin });
    const two = pack({ 'pages/linux/tar.md': lin.replace(/\n/g, '\r\n'), 'pages/common/tar.md': tar.replace(/\n/g, '\r\n') });
    expect(two.json).toBe(one.json);
    expect(one.count).toBe(1);
    expect(JSON.parse(one.json).pages[0].about).toBe('Linux tar.');
  });
  it('reads a tldr page into its name, what it does and its examples', async () => {
    const { page } = await load();
    const md = '# tar\n\n> Archiving utility.\n> More information: <https://example.org>.\n\n- Create an archive:\n\n`tar cf {{target.tar}} {{file1}}`\n';
    expect(page(md)).toEqual({ name: 'tar', about: 'Archiving utility.', examples: [['Create an archive', 'tar cf target.tar file1']] });
    expect(page('no heading')).toBeNull();
  });
});
