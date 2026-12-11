// Round-3 backlog, phase 2: the publish pipeline checks what the pages link to (H6-4).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const facts = { released_version: '1.0.0', release_status: 'stable release' };
const exe = { name: 'PDFBrick-Setup.exe', state: 'uploaded', browser_download_url: 'https://github.com/adeeb111/PDFBrick/releases/download/v1.0.0/PDFBrick-Setup.exe' };
const sum = { name: 'PDFBrick-Setup.exe.sha256', state: 'uploaded' };
const release = { tag_name: 'v1.0.0', draft: false, prerelease: false, published_at: '2026-12-02T23:59:09Z', assets: [exe, sum] };

describe('Download moves only to a release that has the installer and its checksum (H6-4)', () => {
  it('the release check asks for the .sha256 the pages link to', async () => {
    const { releaseProblems } = await import('../scripts/discovery-audit.mjs' as string) as { releaseProblems(f: object, r: object): string[] };
    expect(releaseProblems(facts, release)).toEqual([]);
    expect(releaseProblems(facts, { ...release, assets: [exe] }).join(' ')).toContain('PDFBrick-Setup.exe.sha256');
    expect(releaseProblems(facts, { ...release, assets: [exe, { ...sum, state: 'starter' }] }).length).toBe(1);
  });
  it('the release pick in pages.yml asks for both assets', () => {
    const pages = readFileSync('.github/workflows/pages.yml', 'utf8');
    expect(pages).toContain('any(.assets[]; .name == "PDFBrick-Setup.exe") and any(.assets[]; .name == "PDFBrick-Setup.exe.sha256")');
    /* the pages do link it, which is why it is required */
    expect(readFileSync('site/get.html', 'utf8')).toContain('PDFBrick-Setup.exe.sha256');
  });
});
